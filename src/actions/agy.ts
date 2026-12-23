"use server";

import { revalidatePath } from "next/cache";
import { and, eq, ne, sql } from "drizzle-orm";
import { db, t } from "@/db";
import { requireUser, canByCode, canEditJobDept, canEditOtherServices } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { str } from "@/lib/format";
import { nextJobCode, workingYear } from "@/lib/numbering";
import { portfolio } from "@/lib/portfolio";
import { ensureJobFolders } from "@/lib/financeServer";
import { getT } from "@/lib/i18n-server";
import { active, codes, detailValues, serviceName, services, type Service } from "@/lib/workspace";

export type Duplicate = { id: string; code: string; vessel: string; eta: string | null; client: string };
export type CreateResult = { ok?: boolean; error?: string; id?: string; duplicate?: Duplicate };

const PENDING = "pending-client";

/**
 * "Tạo AGY mới": creates the master AGY job and, for every extra service ticked
 * (Crew Change, Dunnage, Spare Parts), a linked record that inherits the client,
 * vessel and port from the master. Each service keeps its own numbering.
 */
export async function createAgyJob(_prev: CreateResult | undefined, fd: FormData): Promise<CreateResult> {
  const user = await requireUser();
  const { t: tr, lang } = await getT();
  const vi = lang === "vi";
  const f = (k: string) => str(fd.get(k));

  const vessel = f("vesselName")?.toUpperCase();
  const customerId = f("customerId");
  const wanted = [...new Set(fd.getAll("services").map(String))].filter((c): c is Service => codes.includes(c as Service));
  if (!vessel || !customerId || customerId === PENDING || wanted.length === 0) return { error: tr("err.required") };

  const customer = db.select().from(t.customers).where(eq(t.customers.id, customerId)).get();
  if (!customer) return { error: vi ? "Không tìm thấy khách hàng" : "Client not found" };

  if (!canByCode(user, "AGENCY", "FULL")) return { error: tr("c.noPermission") };
  const denied = wanted.filter((c) => c !== "AGY" && !canByCode(user, services[c], "FULL"));
  if (denied.length)
    return {
      error:
        (vi ? "Bạn không có quyền tạo: " : "You can't create: ") + denied.map((c) => serviceName(c, lang)).join(", "),
    };

  const eta = f("eta"),
    etd = f("etd");
  if (eta && etd && eta > etd) return { error: vi ? "ETA phải trước ETD" : "ETA must be before ETD" };

  // An accepted quotation can be converted into this AGY job.
  const quoteId = f("quoteId");
  if (quoteId) {
    const q = db.select().from(t.records).where(eq(t.records.id, quoteId)).get();
    if (q?.kind !== "quote" || q.state !== "accepted" || q.service !== "AGY" || q.customerId !== customerId)
      return { error: vi ? "Báo giá không hợp lệ cho hồ sơ này" : "This quotation can't be used for this job" };
  }

  // Same vessel visit already open? Ask before creating a second master record.
  if (fd.get("allowDuplicate") !== "1") {
    const norm = (x: string | null) => (x ?? "").toUpperCase().replace(/\s+/g, " ").trim();
    const days = (a: string, b: string) => Math.abs(Date.parse(a) - Date.parse(b)) / 86_400_000;
    const dup = portfolio(user).find(
      (j) =>
        j.service === "AGY" &&
        !j.masterId &&
        active(j) &&
        norm(j.vesselName) === norm(vessel) &&
        (!eta || !j.eta || days(eta, j.eta) <= 7),
    );
    if (dup) {
      const c = db.select().from(t.customers).where(eq(t.customers.id, dup.customerId)).get();
      return {
        duplicate: {
          id: dup.id,
          code: dup.code,
          vessel: dup.vesselName ?? vessel,
          eta: dup.eta,
          client: c && c.id !== PENDING ? c.shortName : "",
        },
      };
    }
  }

  const port = f("port"),
    assigneeId = f("assigneeId"),
    note = f("note");
  const deptOf = (c: Service) =>
    db.select().from(t.departments).where(eq(t.departments.code, services[c])).get()?.id ?? null;

  const id = db.transaction(
    () => {
      // continue from the latest AGY reference (AGY27-009 -> AGY27-010);
      // linked services are numbered in the same year as their master
      const year = workingYear("AGY");
      const code = nextJobCode("AGY", year);
      const master = db
        .insert(t.jobs)
        .values({
          code,
          title: vessel,
          service: "AGY",
          masterId: null,
          status: "OPEN",
          customerId,
          createdById: user.id,
          departmentId: deptOf("AGY"),
          vesselName: vessel,
          port,
          eta,
          etd,
          assigneeId,
          note,
          instructions: JSON.stringify({ requested: wanted.join(",") }),
        })
        .returning({ id: t.jobs.id })
        .get();
      // keep the Trip Account ledger in step, as the old AGY form did
      db.insert(t.agencyCalls)
        .values({ year, ref: code, vesselName: vessel, port, arrivalDate: eta, departureDate: etd })
        .run();
      audit(user.id, "job.create", "Job", `${code} · ${customer.shortName} · ${wanted.join("+")}`, master.id);
      ensureJobFolders(code, "AGY");

      for (const c of wanted) {
        if (c === "AGY") continue;
        const childCode = nextJobCode(c, year);
        const child = db
          .insert(t.jobs)
          .values({
            code: childCode,
            title: `${serviceName(c, lang)} · ${vessel}`,
            service: c,
            masterId: master.id,
            status: "OPEN",
            customerId,
            createdById: user.id,
            departmentId: deptOf(c),
            vesselName: vessel,
            port,
            eta,
            etd,
            instructions: "{}",
          })
          .returning({ id: t.jobs.id })
          .get();
        audit(user.id, "job.create", "Job", `${childCode} → ${code}`, child.id);
        ensureJobFolders(childCode, c);
      }
      if (quoteId)
        db.update(t.records).set({ state: "converted", jobId: master.id }).where(eq(t.records.id, quoteId)).run();
      return master.id;
    },
    { behavior: "immediate" },
  );

  revalidatePath("/", "layout");
  return { ok: true, id };
}

/** "+ Thêm khách hàng mới" from inside the AGY form, without leaving it. */
export async function quickCreateCustomer(
  name: string,
  shortName?: string,
  code?: string,
): Promise<{ ok?: boolean; error?: string; customer?: { id: string; name: string } }> {
  const user = await requireUser();
  const { t: tr, lang } = await getT();
  if (!canByCode(user, "AGENCY", "FULL") && !canEditOtherServices(user)) return { error: tr("c.noPermission") };
  const n = name.trim(),
    s = (shortName ?? "").trim() || n,
    c = (code ?? "").trim() || null;
  if (!n) return { error: tr("err.required") };
  const dup = db
    .select()
    .from(t.customers)
    .where(and(sql`lower(${t.customers.name}) = lower(${n})`, ne(t.customers.id, PENDING)))
    .get();
  if (dup) return { error: lang === "vi" ? `Khách hàng "${dup.name}" đã tồn tại` : `Client "${dup.name}" already exists` };
  if (c && db.select().from(t.customers).where(eq(t.customers.code, c)).get()) return { error: tr("err.codeTaken") };
  const row = db.insert(t.customers).values({ name: n, shortName: s, code: c, createdById: user.id }).returning().get();
  audit(user.id, "customer.create", "Customer", n, row.id);
  revalidatePath("/", "layout");
  return { ok: true, customer: { id: row.id, name: row.shortName } };
}

/** "Gán khách hàng": set the client of an AGY job and every service linked to it. */
export async function assignClient(jobId: string, customerId: string): Promise<{ ok?: boolean; error?: string }> {
  const user = await requireUser();
  const { t: tr } = await getT();
  const job = db.select().from(t.jobs).where(eq(t.jobs.id, jobId)).get();
  if (!job || job.service !== "AGY" || job.masterId) return { error: "Not found" };
  if (!canEditJobDept(user, job.departmentId)) return { error: tr("c.noPermission") };
  const customer = db.select().from(t.customers).where(eq(t.customers.id, customerId)).get();
  if (!customer || customer.id === PENDING) return { error: tr("err.required") };
  db.transaction(() => {
    db.update(t.jobs).set({ customerId }).where(eq(t.jobs.id, jobId)).run();
    db.update(t.jobs).set({ customerId }).where(eq(t.jobs.masterId, jobId)).run();
  });
  audit(user.id, "job.update", "Job", `${job.code}; client: ${customer.shortName}`, jobId);
  revalidatePath("/", "layout");
  return { ok: true };
}

/** Add the Agency service to an existing master AGY job (when it wasn't requested at creation). */
export async function addAgencyService(jobId: string): Promise<{ ok?: boolean; error?: string }> {
  const user = await requireUser();
  const { t: tr } = await getT();
  const job = db.select().from(t.jobs).where(eq(t.jobs.id, jobId)).get();
  if (!job || job.service !== "AGY" || job.masterId) return { error: "Not found" };
  if (!canEditJobDept(user, job.departmentId)) return { error: tr("c.noPermission") };
  const v = detailValues(job.instructions);
  const requested = new Set((v.requested ?? "AGY").split(",").filter(Boolean));
  requested.add("AGY");
  db.update(t.jobs)
    // the Agency service gets its own creation time when it is added after the master
    .set({
      instructions: JSON.stringify({ ...v, requested: [...requested].join(","), agencyAt: new Date().toISOString() }),
    })
    .where(eq(t.jobs.id, jobId))
    .run();
  audit(user.id, "job.update", "Job", `${job.code}; + AGY`, jobId);
  revalidatePath("/", "layout");
  return { ok: true };
}
