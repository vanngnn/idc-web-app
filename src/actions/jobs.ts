"use server";
import { revalidatePath } from "next/cache";
import { eq } from "drizzle-orm";
import { db, t, first, one } from "@/db";
import type { JobStatus } from "@/db/schema";
import { requireUser, canEditJobDept, canViewDept } from "@/lib/auth";
import { audit, diff } from "@/lib/audit";
import { str } from "@/lib/format";
import { nextJobCode, workingYear, yearOfCode } from "@/lib/numbering";
import { getT } from "@/lib/i18n-server";
import { ensureVessel, loadFleet } from "@/lib/fleetServer";
import { crewCount } from "@/lib/crew";
import {
  detailValues,
  details,
  hasItems,
  itemSummary,
  readItems,
  services,
  active,
  codes,
  type Service,
} from "@/lib/workspace";

export type ActionResult = { ok?: boolean; error?: string; id?: string; code?: string };
export async function saveJob(
  _prev: ActionResult | undefined,
  fd: FormData,
): Promise<ActionResult> {
  const user = await requireUser(),
    { t: tr } = await getT();
  const field = (k: string) => str(fd.get(k));
  const denied = { error: tr("job.block") };
  // checked before the transaction: a missing table would end it
  const fleet = await loadFleet();
  const result = await db.transaction(
      async () => {
        const id = field("id"),
          title = field("title");
        const find = async (key: string) =>
          (await first(db.select().from(t.jobs).where(eq(t.jobs.id, key))));
        const old = id ? await find(id) : undefined;
        if (id && (!old || !canEditJobDept(user, old.departmentId)))
          return denied;
        const service = (
          old ? old.service : field("service") || "AGY"
        ) as Service;
        if (!old && !codes.includes(service)) return denied;
        // Master AGY jobs are only created through the "Tạo AGY" form (createAgyJob).
        if (!old && service === "AGY") return denied;
        const dept = old
          ? old.departmentId
          : (await first(db
                        .select()
                        .from(t.departments)
                        .where(eq(t.departments.code, services[service]))))?.id;
        if (!old && (!dept || !canEditJobDept(user, dept))) return denied;
        const masterId = old
          ? old.masterId
          : service === "AGY"
            ? null
            : field("masterId");
        const master = masterId ? await find(masterId) : null;
        if (
          !old &&
          service !== "AGY" &&
          (!master ||
            master.service !== "AGY" ||
            !canViewDept(user, master.departmentId) ||
            !active(master))
        )
          return denied;
        const customerId = master?.customerId || field("customerId");
        if (!title || !customerId || customerId === "pending-client")
          return { error: tr("err.required") };
        const status = (field("status") || "OPEN") as JobStatus;
        if (!["OPEN", "IN_PROGRESS", "DONE", "CANCELLED"].includes(status))
          return denied;
        if (master && !active(master) && active({ status })) return denied;
        if (
          old &&
          !active({ status }) &&
          (await db
                      .select()
                      .from(t.jobs)
                      .where(eq(t.jobs.masterId, old.id)))
            .some(active)
        )
          return denied;
        if (
          old &&
          old.customerId !== "pending-client" &&
          old.customerId !== customerId
        ) {
          const linked = (await db
                    .select()
                    .from(t.jobs)
                    .where(eq(t.jobs.masterId, old.id)))
            .map((x) => x.id);
          if (
            (await db
                          .select()
                          .from(t.records))
              .some(
                (r) =>
                  r.jobId && (r.jobId === old.id || linked.includes(r.jobId)),
              )
          )
            return denied;
        }
        const quoteId = field("quoteId");
        if (quoteId) {
          const q = (await first(db
                    .select()
                    .from(t.records)
                    .where(eq(t.records.id, quoteId))));
          if (
            old ||
            q?.kind !== "quote" ||
            q.state !== "accepted" ||
            q.service !== service ||
            q.customerId !== customerId
          )
            return denied;
        }
        // linked services take their master's year; masters continue from the latest reference
        const year = (master && yearOfCode(master.code)) || (await workingYear(service)),
          code = old?.code ?? (await nextJobCode(service, year));
        // Dunnage and spare parts: the item list, plus a summary of it in the plain detail fields
        const items = hasItems(service) ? readItems(field("items")) : [];
        if (items.some((x) => !x.name)) return { error: tr("job.itemName") };
        // Crew change: the number of people can't be lower than the crew already listed
        const saved = old ? detailValues(old.instructions) : {};
        const crew = (kind: "crewOn" | "crewOff", key: "on" | "off") =>
          saved[kind] ? { [key]: String(crewCount(kind, { ...saved, [key]: field(key) || "" })) } : {};
        const values = {
          code,
          title,
          service,
          masterId,
          status,
          customerId,
          departmentId: dept,
          vesselName: master ? master.vesselName : field("vesselName") || title,
          port: master ? master.port : field("port"),
          eta: field("eta") ?? (!old && master ? master.eta : null),
          etd: field("etd") ?? (!old && master ? master.etd : null),
          assigneeId: field("assigneeId"),
          note: field("note"),
          instructions: JSON.stringify({
            // keep bookkeeping keys such as "requested" that the form doesn't edit
            ...(old ? detailValues(old.instructions) : {}),
            ...Object.fromEntries(
              [...(details[service] || []).map(([key]) => key), "extra"].map(
                (key) => [key, field(key) || ""],
              ),
            ),
            ...(service === "CC" ? { ...crew("crewOn", "on"), ...crew("crewOff", "off") } : {}),
            ...(!hasItems(service)
              ? {}
              : fd.has("items")
                ? { ...itemSummary(service, items), items: JSON.stringify(items) }
                : { items: "" }),
          }),
        };
        if (values.eta && values.etd && values.eta > values.etd)
          return { error: "ETA > ETD" };
        const row = old
          ? (await one(db
                        .update(t.jobs)
                        .set(values)
                        .where(eq(t.jobs.id, old.id))
                        .returning()))
          : (await one(db
                        .insert(t.jobs)
                        .values({ ...values, createdById: user.id })
                        .returning()));
        // Linked CC / DN / SPP records always follow the master AGY's client.
        if (old && !old.masterId)
          await db.update(t.jobs)
                      .set({ customerId, vesselName: values.vesselName, port: values.port })
                      .where(eq(t.jobs.masterId, old.id));
        // vessels named on AGY jobs are kept in the vessel list
        const owner = fleet && service === "AGY" && !masterId && values.vesselName && values.vesselName !== old?.vesselName ? await ensureVessel(values.vesselName, user.id) : null;
        if (!old && service === "AGY")
          await db.insert(t.agencyCalls)
                      .values({
                        year,
                        ref: code,
                        vesselName: values.vesselName || title,
                        owner: owner ? owner.code : null,
                        port: values.port,
                        arrivalDate: values.eta,
                        departureDate: values.etd,
                      });
        if (quoteId)
          await db.update(t.records)
                      .set({ state: "converted", jobId: row.id })
                      .where(eq(t.records.id, quoteId));
        (await audit(
                    user.id,
                    old ? "job.update" : "job.create",
                    "Job",
                    old
                      ? code +
                          " " +
                          diff(old, values, [
                            "status",
                            "title",
                            "assigneeId",
                            "customerId",
                            "eta",
                            "etd",
                            "port",
                            "instructions",
                          ])
                      : code,
                    row.id,
                  ));
        return { ok: true, id: row.id, code: row.code };
      }
    );
  // Converting a quotation to a CC, DN or SPP record removes the button that opened the form, and
  // with it the confirmation. That form refreshes the page itself once it is closed.
  const confirming = "ok" in result && result.ok && !!field("quoteId") && ["CC", "DN", "SPP"].includes(field("service") ?? "");
  if (!confirming) revalidatePath("/", "layout");
  return result;
}

/** Puts someone in charge of a job, or nobody when `userId` is empty. */
export async function assignJob(jobId: string, userId: string): Promise<{ ok?: boolean; error?: string }> {
  const user = await requireUser(),
    { t: tr } = await getT();
  const job = await first(db.select().from(t.jobs).where(eq(t.jobs.id, String(jobId))));
  if (!job || !canEditJobDept(user, job.departmentId)) return { error: tr("c.noPermission") };
  const people = await db.select({ id: t.users.id, name: t.users.fullName, active: t.users.active }).from(t.users);
  const next = people.find((x) => x.id === userId && x.active);
  if (userId && !next) return { error: tr("c.noPermission") };
  await db.update(t.jobs).set({ assigneeId: next?.id ?? null }).where(eq(t.jobs.id, job.id));
  await audit(user.id, "job.update", "Job", `${job.code} assigneeId: ${people.find((x) => x.id === job.assigneeId)?.name ?? "-"} -> ${next?.name ?? "-"}`, job.id);
  revalidatePath("/", "layout");
  return { ok: true };
}
