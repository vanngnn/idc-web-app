"use server";
import { revalidatePath } from "next/cache";
import { eq } from "drizzle-orm";
import { db, t, first } from "@/db";
import { requireUser, canEditJobDept } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { getLang } from "@/lib/i18n-server";
import { detailValues } from "@/lib/workspace";
import { CREW_KINDS, cleanCrewLine, crewLines, withCrewLine, type CrewKind } from "@/lib/crew";

export type CrewResult = { ok?: boolean; error?: string };

/**
 * Adds or changes lines of a crew change's lists (`entries`, a JSON array, saved together or not
 * at all), or deletes the one line named by `kind` and `remove`.
 */
export async function saveCrewLines(_prev: CrewResult | undefined, fd: FormData): Promise<CrewResult> {
  const u = await requireUser(),
    vi = (await getLang()) === "vi";
  const denied = { error: vi ? "Bạn không có quyền sửa hồ sơ này" : "You can't edit this job" };
  const gone = { error: vi ? "Mục này không còn nữa. Tải lại trang." : "This entry no longer exists. Reload the page." };
  const invalid = { error: vi ? "Dữ liệu không hợp lệ" : "Invalid data" };
  const text = (v: unknown) => (typeof v === "string" ? v : "");

  let entries: { kind: CrewKind; id: string; crew: string[]; f: Record<string, unknown> }[] = [];
  const remove = text(fd.get("remove"));
  if (!remove) {
    try {
      const list: unknown = JSON.parse(text(fd.get("entries")));
      if (!Array.isArray(list) || !list.length || list.length > 50) return invalid;
      entries = list.map((x) => ({
        kind: x?.kind,
        id: text(x?.id),
        crew: Array.isArray(x?.crew) ? x.crew.map(String) : [],
        f: x?.f && typeof x.f === "object" ? x.f : {},
      }));
    } catch {
      return invalid;
    }
  }
  const removeKind = text(fd.get("kind")) as CrewKind;
  if ((remove ? [removeKind] : entries.map((x) => x.kind)).some((k) => !CREW_KINDS.includes(k))) return invalid;

  const result: CrewResult = await db.transaction(async () => {
    // read inside the transaction, so two people adding at once don't overwrite each other
    const job = await first(db.select().from(t.jobs).where(eq(t.jobs.id, text(fd.get("jobId")))));
    if (!job || job.service !== "CC" || !canEditJobDept(u, job.departmentId)) return denied;
    let values = detailValues(job.instructions);
    const log: [string, CrewKind, Record<string, string>][] = [];

    if (remove) {
      const old = crewLines(removeKind, values).find((x) => x.id === remove);
      if (!old) return gone;
      values = withCrewLine(values, removeKind, remove, null);
      log.push(["delete", removeKind, old.f]);
    }
    for (const x of entries) {
      const old = x.id ? crewLines(x.kind, values).find((o) => o.id === x.id) : undefined;
      if (x.id && !old) return gone;
      const clean = cleanCrewLine(x.kind, (key) => text(x.f[key]));
      if ("bad" in clean) return { error: vi ? `Kiểm tra lại: ${clean.bad.vi}` : `Check this field: ${clean.bad.en}` };
      const known = [...crewLines("crewOn", values), ...crewLines("crewOff", values)].map((c) => c.id);
      const line = {
        id: old?.id ?? crypto.randomUUID(),
        crew: x.kind === "crewOn" || x.kind === "crewOff" ? [] : x.crew.filter((c) => known.includes(c)),
        f: clean.f,
      };
      values = withCrewLine(values, x.kind, line.id, line);
      log.push([old ? "update" : "add", x.kind, line.f]);
    }
    await db.update(t.jobs).set({ instructions: JSON.stringify(values) }).where(eq(t.jobs.id, job.id));
    for (const [what, kind, f] of log) {
      const list = { crewOn: "on-signers", crewOff: "off-signers", flights: "flight", trips: "trip", hotels: "hotel" }[kind];
      const name = f.qty ? `${f.qty} ${f.nationality} ${f.rank}`.trim() : f.number || f.name || `${f.from} → ${f.to}`;
      await audit(u.id, `crew.${what}`, "Job", `${job.code} / ${list} / ${name}`, job.id);
    }
    return { ok: true };
  });
  if (result.ok) revalidatePath("/", "layout");
  return result;
}
