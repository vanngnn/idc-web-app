"use server";
import { revalidatePath } from "next/cache";
import { and, eq, isNull } from "drizzle-orm";
import { db, t, first, one } from "@/db";
import { requireUser, canEditJobDept } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { getLang } from "@/lib/i18n-server";
import { detailValues } from "@/lib/workspace";
import { TRIP_SERVICES } from "@/lib/cars";
import { carBusy } from "@/lib/carsServer";
import { storeJobFile } from "@/lib/storage";
import { INVOICE_FOLDER, PASSPORT_FOLDER, cleanPerson, cleanTrip, crewLines, withCrewLine, withPerson, withoutPerson, vehicleName, RANKS, type CrewLine, type SignerKind } from "@/lib/crew";

export type CrewResult = { ok?: boolean; error?: string };

/** Adds a trip to a crew change (or to a dunnage or spare parts order), or changes the one with this id. */
export async function saveCrewTrip(jobId: string, id: string, sent: Record<string, unknown>): Promise<CrewResult> {
  return changeTrips(jobId, id, sent ?? {});
}
export async function removeCrewTrip(jobId: string, id: string): Promise<CrewResult> {
  return changeTrips(jobId, id, null);
}
async function changeTrips(jobId: string, id: string, sent: Record<string, unknown> | null): Promise<CrewResult> {
  const { u, vi, denied } = await editableCrew(jobId);
  const result: CrewResult = await db.transaction(async () => {
    // read inside the transaction, so two people adding at once don't overwrite each other
    const job = await first(db.select().from(t.jobs).where(eq(t.jobs.id, String(jobId))));
    if (!job || !TRIP_SERVICES.includes(job.service ?? "") || !canEditJobDept(u, job.departmentId)) return denied;
    const values = detailValues(job.instructions),
      old = id ? crewLines("trips", values).find((x) => x.id === id) : undefined;
    if ((id || !sent) && !old) return { error: vi ? "Chuyến này không còn nữa. Tải lại trang." : "This trip no longer exists. Reload the page." };
    let line: CrewLine | null = null;
    if (sent) {
      const clean = cleanTrip((key) => (typeof sent[key] === "string" ? sent[key] : ""), false, job.service !== "CC");
      if ("bad" in clean) return { error: vi ? `Kiểm tra lại: ${clean.bad.vi}` : `Check this field: ${clean.bad.en}` };
      if (clean.f.pic && clean.f.pic !== old?.f.pic && !(await first(db.select({ id: t.users.id }).from(t.users).where(and(eq(t.users.id, clean.f.pic), eq(t.users.active, true)))))) return { error: vi ? "Dữ liệu không hợp lệ" : "Invalid data" };
      // an older clash doesn't stop changes to the rest of the trip
      if (!old || ["vehicle", "date", "time", "end"].some((k) => (k === "vehicle" ? vehicleName(old.f[k]) : old.f[k] ?? "") !== clean.f[k])) {
        const busy = await carBusy(u, vi, old?.id ?? "", clean.f);
        if (busy) return { error: busy };
      }
      line = { id: old?.id ?? crypto.randomUUID(), crew: old?.crew ?? [], f: clean.f };
    }
    await db.update(t.jobs).set({ instructions: JSON.stringify(withCrewLine(values, "trips", line?.id ?? id, line)) }).where(eq(t.jobs.id, job.id));
    const f = (line ?? old!).f;
    await audit(u.id, `crew.${!line ? "delete" : old ? "update" : "add"}`, "Job", `${job.code} / trip / ${f.from} → ${f.to}`, job.id);
    return { ok: true };
  });
  if (result.ok) revalidatePath("/", "layout");
  return result;
}

// ───────── on-signers and off-signers ─────────

const MAX = 25 * 1024 * 1024;
const LIST = { crewOn: "on-signers", crewOff: "off-signers" };

/** The crew change, when this user may edit it. */
async function editableCrew(jobId: string) {
  const u = await requireUser(),
    vi = (await getLang()) === "vi";
  const job = await first(db.select().from(t.jobs).where(eq(t.jobs.id, String(jobId))));
  return { u, vi, job: job && job.service === "CC" && canEditJobDept(u, job.departmentId) ? job : null, denied: { error: vi ? "Bạn không có quyền sửa hồ sơ này" : "You can't edit this job" } };
}

/** Stores one passport, or one invoice of the Hóa đơn tab. */
export async function uploadCrewFile(jobId: string, folder: typeof PASSPORT_FOLDER | typeof INVOICE_FOLDER, fd: FormData): Promise<{ id?: string; error?: string }> {
  const { u, vi, job, denied } = await editableCrew(jobId);
  if (!job) return denied;
  if (folder !== PASSPORT_FOLDER && folder !== INVOICE_FOLDER) return { error: vi ? "Dữ liệu không hợp lệ" : "Invalid data" };
  const file = fd.get("file");
  if (!(file instanceof File) || !file.size) return { error: vi ? "Chưa chọn tệp" : "No file chosen" };
  if (file.size > MAX) return { error: vi ? `${file.name} lớn hơn 25 MB` : `${file.name} is over 25 MB` };
  const buf = Buffer.from(await file.arrayBuffer());
  const mime = buf.subarray(0, 1024).includes("%PDF-") ? "application/pdf" : buf.subarray(0, 4).toString("hex") === "89504e47" ? "image/png" : buf.subarray(0, 2).toString("hex") === "ffd8" ? "image/jpeg" : "";
  if (!mime) return { error: vi ? `${file.name} không phải PDF, JPG hoặc PNG` : `${file.name} isn't a PDF, JPG or PNG` };
  const name = file.name.normalize("NFC");
  const stored = await storeJobFile(job.code, folder, buf, name, mime);
  const row = await one(db.insert(t.jobFiles).values({ jobId: job.id, folder, fileName: name, storedName: stored, mime, size: buf.length, uploadedById: u.id }).returning({ id: t.jobFiles.id }));
  await audit(u.id, "document.upload", "Job", `${job.code} / ${folder} / ${name}`, job.id);
  if (folder === INVOICE_FOLDER) revalidatePath("/", "layout");
  return { id: row.id };
}

/** Takes passports off the documents once nobody on the crew change is linked to them. */
async function binPassports(jobId: string, values: Record<string, string>, ids: string[], userId: string) {
  const used = [...crewLines("crewOn", values), ...crewLines("crewOff", values)].map((x) => x.f.file);
  for (const id of new Set(ids.filter((x) => x && !used.includes(x))))
    await db.update(t.jobFiles).set({ deletedAt: new Date(), deletedById: userId }).where(and(eq(t.jobFiles.id, id), eq(t.jobFiles.jobId, jobId), eq(t.jobFiles.folder, PASSPORT_FOLDER), isNull(t.jobFiles.deletedAt)));
}

export type PersonInput = { /** empty for someone new */ id: string; /** line this person fills in */ slot?: string; f: Record<string, string> };
/** Adds or changes crew members, all together or not at all. */
export async function savePeople(jobId: string, kind: SignerKind, people: PersonInput[]): Promise<CrewResult> {
  const { u, vi, denied } = await editableCrew(jobId);
  const invalid = { error: vi ? "Dữ liệu không hợp lệ" : "Invalid data" };
  if (!(kind in LIST) || !Array.isArray(people) || !people.length || people.length > 60) return invalid;
  const result: CrewResult = await db.transaction(async () => {
    const job = await first(db.select().from(t.jobs).where(eq(t.jobs.id, jobId)));
    if (!job || job.service !== "CC" || !canEditJobDept(u, job.departmentId)) return denied;
    let values = detailValues(job.instructions);
    const files = new Set((await db.select({ id: t.jobFiles.id }).from(t.jobFiles).where(and(eq(t.jobFiles.jobId, job.id), eq(t.jobFiles.folder, PASSPORT_FOLDER), isNull(t.jobFiles.deletedAt)))).map((x) => x.id));
    const log: string[] = [],
      dropped: string[] = [];
    for (const x of people) {
      const old = x?.id ? crewLines(kind, values).find((o) => o.id === x.id) : undefined;
      if (x?.id && !old) return { error: vi ? "Người này không còn trong danh sách. Tải lại trang." : "This person is no longer on the list. Reload the page." };
      const clean = cleanPerson((k) => (typeof x?.f?.[k] === "string" ? x.f[k] : ""));
      if ("bad" in clean) return { error: `${typeof x?.f?.name === "string" && x.f.name ? x.f.name.slice(0, 60) + ": " : ""}${clean.text[vi ? 0 : 1]}` };
      const f = clean.f;
      if (f.file && !files.has(f.file)) return invalid;
      const twin = f.passport && crewLines(kind, values).find((o) => o.id !== x.id && o.f.passport === f.passport);
      if (twin) return { error: vi ? `${f.name}: số hộ chiếu này đã có trong danh sách (${twin.f.name})` : `${f.name}: this passport number is already on the list (${twin.f.name})` };
      if (old?.f.file && old.f.file !== f.file) dropped.push(old.f.file);
      values = withPerson(values, kind, old?.id ?? crypto.randomUUID(), f, typeof x.slot === "string" ? x.slot : "");
      // passport numbers are left out of the activity log
      log.push(`crew.${old ? "update" : "add"}|${job.code} / ${LIST[kind]} / ${[f.name, f.nationality, f.rank].filter(Boolean).join(" ")}`);
    }
    await db.update(t.jobs).set({ instructions: JSON.stringify(values) }).where(eq(t.jobs.id, job.id));
    await binPassports(job.id, values, dropped, u.id);
    for (const x of log) {
      const [what, text] = x.split("|");
      await audit(u.id, what, "Job", text, job.id);
    }
    return { ok: true };
  });
  if (result.ok) revalidatePath("/", "layout");
  return result;
}

/** Changes only someone's rank, from the list itself. */
export async function setRank(jobId: string, kind: SignerKind, id: string, rank: string): Promise<CrewResult> {
  const { u, vi, denied } = await editableCrew(jobId);
  if (!(kind in LIST) || (rank && !RANKS.some(([, r]) => r.includes(rank)))) return { error: vi ? "Dữ liệu không hợp lệ" : "Invalid data" };
  const result: CrewResult = await db.transaction(async () => {
    const job = await first(db.select().from(t.jobs).where(eq(t.jobs.id, jobId)));
    if (!job || job.service !== "CC" || !canEditJobDept(u, job.departmentId)) return denied;
    const values = detailValues(job.instructions),
      old = crewLines(kind, values).find((x) => x.id === id && x.f.name);
    if (!old) return { error: vi ? "Người này không còn trong danh sách. Tải lại trang." : "This person is no longer on the list. Reload the page." };
    await db.update(t.jobs).set({ instructions: JSON.stringify(withCrewLine(values, kind, id, { ...old, f: { ...old.f, rank } })) }).where(eq(t.jobs.id, job.id));
    await audit(u.id, "crew.update", "Job", `${job.code} / ${LIST[kind]} / ${old.f.name}: rank ${old.f.rank || "-"} -> ${rank || "-"}`, job.id);
    return { ok: true };
  });
  if (result.ok) revalidatePath("/", "layout");
  return result;
}

/** Takes one person, or one planned place, off the list; a passport nobody else uses goes with them. */
export async function removePerson(jobId: string, kind: SignerKind, id: string): Promise<CrewResult> {
  const { u, vi, denied } = await editableCrew(jobId);
  if (!(kind in LIST)) return denied;
  const result: CrewResult = await db.transaction(async () => {
    const job = await first(db.select().from(t.jobs).where(eq(t.jobs.id, jobId)));
    if (!job || job.service !== "CC" || !canEditJobDept(u, job.departmentId)) return denied;
    const values = detailValues(job.instructions),
      old = crewLines(kind, values).find((x) => x.id === id);
    if (!old) return { error: vi ? "Người này không còn trong danh sách. Tải lại trang." : "This person is no longer on the list. Reload the page." };
    const next = withoutPerson(values, kind, id);
    await db.update(t.jobs).set({ instructions: JSON.stringify(next) }).where(eq(t.jobs.id, job.id));
    if (old.f.file) await binPassports(job.id, next, [old.f.file], u.id);
    await audit(u.id, "crew.delete", "Job", `${job.code} / ${LIST[kind]} / ${[old.f.name, old.f.nationality, old.f.rank].filter(Boolean).join(" ")}`, job.id);
    return { ok: true };
  });
  if (result.ok) revalidatePath("/", "layout");
  return result;
}
