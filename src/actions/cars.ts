"use server";
import { revalidatePath } from "next/cache";
import { and, eq } from "drizzle-orm";
import { db, t, first } from "@/db";
import { canEditJobDept, requireUser, type CurrentUser } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { TRIP_SERVICES, carLabel, hours, repairDays } from "@/lib/cars";
import { carBusy, loadPersonal, loadRepairs, ownsTrip, plansCars, storePersonal, storeRepairs } from "@/lib/carsServer";
import { cleanTrip, crewLines, vehicleName, withCrewLine } from "@/lib/crew";
import { getLang } from "@/lib/i18n-server";
import { detailValues } from "@/lib/workspace";
import type { CrewResult } from "./crew";

/** The trip's fields with this car and these times, or what is wrong with them. */
async function withCar(u: CurrentUser, vi: boolean, id: string, old: Record<string, string>, sent: { vehicle: string; time: string; end: string }): Promise<{ f: Record<string, string> } | { error: string }> {
  const f: Record<string, string> = { ...old, vehicle: vehicleName(String(sent?.vehicle ?? "").trim().slice(0, 200)) };
  if (!f.vehicle) return { f };
  // only the times are checked: the rest of an older trip may lack fields that are asked for now
  const fixed: Record<string, string> = { date: f.date ?? "", time: String(sent.time ?? ""), end: String(sent.end ?? "") };
  const clean = cleanTrip((k) => fixed[k] ?? "", true);
  if ("bad" in clean) return { error: vi ? `Kiểm tra lại: ${clean.bad.vi}` : `Check this field: ${clean.bad.en}` };
  f.time = clean.f.time;
  f.end = clean.f.end;
  const busy = await carBusy(u, vi, id, f);
  return busy ? { error: busy } : { f };
}

/** Gives a trip a car with its times, or takes the car away when `vehicle` is empty. A personal trip has no job. */
export async function assignCar(jobId: string, id: string, sent: { vehicle: string; time: string; end: string }): Promise<CrewResult> {
  const u = await requireUser(),
    vi = (await getLang()) === "vi",
    gone = { error: vi ? "Chuyến này không còn nữa. Tải lại trang." : "This trip no longer exists. Reload the page." };
  const result: CrewResult = await db.transaction(async () => {
    if (!jobId) {
      const list = await loadPersonal(),
        old = list.find((x) => x.id === id);
      if (!old) return gone;
      if (!ownsTrip(u, old)) return { error: notYours(vi) };
      const next = await withCar(u, vi, id, old.f, sent);
      if ("error" in next) return next;
      await storePersonal(list.map((x) => (x === old ? { ...old, f: next.f } : x)));
      await audit(u.id, "car.personal", "Car", `${old.f.date} ${old.f.vehicle || "-"} -> ${next.f.vehicle || "-"}`, id);
      return { ok: true };
    }
    const job = await first(db.select().from(t.jobs).where(eq(t.jobs.id, String(jobId))));
    if (!job || !TRIP_SERVICES.includes(job.service ?? "") || !canEditJobDept(u, job.departmentId)) return { error: vi ? "Bạn không có quyền sửa hồ sơ này" : "You can't edit this job" };
    const values = detailValues(job.instructions),
      old = crewLines("trips", values).find((x) => x.id === id);
    if (!old) return gone;
    const next = await withCar(u, vi, id, old.f, sent);
    if ("error" in next) return next;
    const { f } = next;
    await db.update(t.jobs).set({ instructions: JSON.stringify(withCrewLine(values, "trips", id, { ...old, f })) }).where(eq(t.jobs.id, job.id));
    await audit(u.id, "crew.update", "Job", `${job.code} / trip / ${f.from} → ${f.to}: ${old.f.vehicle || "-"} -> ${f.vehicle ? `${f.vehicle} ${hours(f)}` : "-"}`, job.id);
    return { ok: true };
  });
  if (result.ok) revalidatePath("/", "layout");
  return result;
}

const notYours = (vi: boolean) => (vi ? "Bạn chỉ sửa được chuyến cá nhân của mình" : "You can only change your own personal trips");

/** Books a company car for private use, or changes the booking with this id. Everyone books for themselves; people who plan trips can book for others. */
export async function savePersonal(id: string, sent: Record<string, string>): Promise<CrewResult> {
  const u = await requireUser(),
    vi = (await getLang()) === "vi",
    get = (k: string) => (typeof sent?.[k] === "string" ? sent[k].trim() : "");
  const clean = cleanTrip(get, true);
  if ("bad" in clean) return { error: vi ? `Kiểm tra lại: ${clean.bad.vi}` : `Check this field: ${clean.bad.en}` };
  const f: Record<string, string> = { ...clean.f, vehicle: vehicleName(get("vehicle").slice(0, 200)), note: get("note").slice(0, 200) };
  const result: CrewResult = await db.transaction(async () => {
    const list = await loadPersonal(),
      old = id ? list.find((x) => x.id === id) : undefined;
    if (id && !old) return { error: vi ? "Chuyến này không còn nữa. Tải lại trang." : "This trip no longer exists. Reload the page." };
    const by = get("by") || old?.by || u.id;
    if ((old && !ownsTrip(u, old)) || !ownsTrip(u, { id: "", by, f })) return { error: notYours(vi) };
    if (by !== old?.by && !(await first(db.select({ id: t.users.id }).from(t.users).where(and(eq(t.users.id, by), eq(t.users.active, true)))))) return { error: vi ? "Dữ liệu không hợp lệ" : "Invalid data" };
    const busy = await carBusy(u, vi, id, f);
    if (busy) return { error: busy };
    const next = { id: old?.id ?? crypto.randomUUID(), by, f };
    await storePersonal(old ? list.map((x) => (x === old ? next : x)) : [...list, next]);
    await audit(u.id, "car.personal", "Car", `${f.date} ${hours(f)} ${f.vehicle}`.trim(), next.id);
    return { ok: true };
  });
  if (result.ok) revalidatePath("/cars");
  return result;
}
export async function removePersonal(id: string): Promise<CrewResult> {
  const u = await requireUser(),
    vi = (await getLang()) === "vi";
  const result: CrewResult = await db.transaction(async () => {
    const list = await loadPersonal(),
      old = list.find((x) => x.id === id);
    if (!old) return { ok: true };
    if (!ownsTrip(u, old)) return { error: notYours(vi) };
    await storePersonal(list.filter((x) => x !== old));
    await audit(u.id, "car.personal.delete", "Car", `${old.f.date} ${hours(old.f)}`, id);
    return { ok: true };
  });
  if (result.ok) revalidatePath("/cars");
  return result;
}

/** Takes a car off the road for some days. */
export async function addRepair(sent: { car: string; from: string; to: string; note: string }): Promise<CrewResult> {
  const u = await requireUser(),
    vi = (await getLang()) === "vi";
  if (!plansCars(u)) return { error: vi ? "Bạn không có quyền sửa lịch xe" : "You can't change the car schedule" };
  const text = (v: unknown, n: number) => String(v ?? "").trim().slice(0, n),
    day = (v: string) => /^\d{4}-\d\d-\d\d$/.test(v) && !Number.isNaN(Date.parse(v));
  const r = { id: crypto.randomUUID(), car: vehicleName(text(sent?.car, 200)), from: text(sent?.from, 10), to: text(sent?.to, 10) || text(sent?.from, 10), note: text(sent?.note, 200) };
  if (!r.car) return { error: vi ? "Chọn xe" : "Choose a car" };
  if (!day(r.from) || !day(r.to) || r.to < r.from) return { error: vi ? "Kiểm tra lại ngày bảo dưỡng" : "Check the maintenance dates" };
  await db.transaction(async () => {
    await storeRepairs([...(await loadRepairs()), r]);
    await audit(u.id, "car.maintenance", "Car", `${carLabel(r.car)} ${repairDays(r)} ${r.note}`.trim(), r.id);
  });
  revalidatePath("/", "layout");
  return { ok: true };
}
export async function removeRepair(id: string): Promise<CrewResult> {
  const u = await requireUser(),
    vi = (await getLang()) === "vi";
  if (!plansCars(u)) return { error: vi ? "Bạn không có quyền sửa lịch xe" : "You can't change the car schedule" };
  await db.transaction(async () => {
    const list = await loadRepairs(),
      old = list.find((r) => r.id === id);
    if (!old) return;
    await storeRepairs(list.filter((r) => r !== old));
    await audit(u.id, "car.maintenance.delete", "Car", `${carLabel(old.car)} ${repairDays(old)}`, id);
  });
  revalidatePath("/", "layout");
  return { ok: true };
}
