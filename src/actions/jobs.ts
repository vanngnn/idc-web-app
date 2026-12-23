"use server";
import { revalidatePath } from "next/cache";
import { eq } from "drizzle-orm";
import { db, t } from "@/db";
import type { JobStatus } from "@/db/schema";
import { requireUser, canEditJobDept, canViewDept } from "@/lib/auth";
import { audit, diff } from "@/lib/audit";
import { str } from "@/lib/format";
import { nextJobCode, workingYear, yearOfCode } from "@/lib/numbering";
import { ensureJobFolders } from "@/lib/financeServer";
import { getT } from "@/lib/i18n-server";
import {
  detailValues,
  details,
  services,
  active,
  codes,
  type Service,
} from "@/lib/workspace";

export type ActionResult = { ok?: boolean; error?: string; id?: string };
export async function saveJob(
  _prev: ActionResult | undefined,
  fd: FormData,
): Promise<ActionResult> {
  const user = await requireUser(),
    { t: tr } = await getT();
  const field = (k: string) => str(fd.get(k));
  const denied = { error: tr("job.block") };
  const result = db.transaction(
    () => {
      const id = field("id"),
        title = field("title");
      const find = (key: string) =>
        db.select().from(t.jobs).where(eq(t.jobs.id, key)).get();
      const old = id ? find(id) : undefined;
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
        : db
            .select()
            .from(t.departments)
            .where(eq(t.departments.code, services[service]))
            .get()?.id;
      if (!old && (!dept || !canEditJobDept(user, dept))) return denied;
      const masterId = old
        ? old.masterId
        : service === "AGY"
          ? null
          : field("masterId");
      const master = masterId ? find(masterId) : null;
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
        db
          .select()
          .from(t.jobs)
          .where(eq(t.jobs.masterId, old.id))
          .all()
          .some(active)
      )
        return denied;
      if (
        old &&
        old.customerId !== "pending-client" &&
        old.customerId !== customerId
      ) {
        const linked = db
          .select()
          .from(t.jobs)
          .where(eq(t.jobs.masterId, old.id))
          .all()
          .map((x) => x.id);
        if (
          db
            .select()
            .from(t.records)
            .all()
            .some(
              (r) =>
                r.jobId && (r.jobId === old.id || linked.includes(r.jobId)),
            )
        )
          return denied;
      }
      const quoteId = field("quoteId");
      if (quoteId) {
        const q = db
          .select()
          .from(t.records)
          .where(eq(t.records.id, quoteId))
          .get();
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
      const year = (master && yearOfCode(master.code)) || workingYear(service),
        code = old?.code ?? nextJobCode(service, year);
      const folderUrl = field("folderUrl");
      if (folderUrl && !/^https?:\/\//i.test(folderUrl))
        return { error: "https://…" };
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
        folderUrl,
        note: field("note"),
        instructions: JSON.stringify({
          // keep bookkeeping keys such as "requested" that the form doesn't edit
          ...(old ? detailValues(old.instructions) : {}),
          ...Object.fromEntries(
            [...(details[service] || []).map(([key]) => key), "extra"].map(
              (key) => [key, field(key) || ""],
            ),
          ),
        }),
      };
      if (values.eta && values.etd && values.eta > values.etd)
        return { error: "ETA > ETD" };
      const row = old
        ? db
            .update(t.jobs)
            .set(values)
            .where(eq(t.jobs.id, old.id))
            .returning()
            .get()
        : db
            .insert(t.jobs)
            .values({ ...values, createdById: user.id })
            .returning()
            .get();
      // Linked CC / DN / SPP records always follow the master AGY's client.
      if (old && !old.masterId)
        db.update(t.jobs)
          .set({ customerId, vesselName: values.vesselName, port: values.port })
          .where(eq(t.jobs.masterId, old.id))
          .run();
      if (!old && service === "AGY")
        db.insert(t.agencyCalls)
          .values({
            year,
            ref: code,
            vesselName: values.vesselName || title,
            port: values.port,
            arrivalDate: values.eta,
            departureDate: values.etd,
          })
          .run();
      if (!old) ensureJobFolders(code, service);
      if (quoteId)
        db.update(t.records)
          .set({ state: "converted", jobId: row.id })
          .where(eq(t.records.id, quoteId))
          .run();
      audit(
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
      );
      return { ok: true, id: row.id };
    },
    { behavior: "immediate" },
  );
  revalidatePath("/", "layout");
  return result;
}
