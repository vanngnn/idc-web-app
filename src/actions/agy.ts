"use server";

import { revalidatePath } from "next/cache";
import { and, eq, ne, sql } from "drizzle-orm";
import { db, t, first, one } from "@/db";
import { requireUser, canByCode, canEditJobDept, canEditOtherServices } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { str } from "@/lib/format";
import { nextJobCode, workingYear } from "@/lib/numbering";
import { portfolio } from "@/lib/portfolio";
import { getT } from "@/lib/i18n-server";
import { cleanVessel } from "@/lib/fleet";
import { ensureVessel, loadFleet } from "@/lib/fleetServer";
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

  const vessel = cleanVessel(f("vesselName") ?? "");
  const customerId = f("customerId");
  const wanted = [...new Set(fd.getAll("services").map(String))].filter((c): c is Service => codes.includes(c as Service));
  if (!vessel || !customerId || customerId === PENDING || wanted.length === 0) return { error: tr("err.required") };

  const customer = (await first(db.select().from(t.customers).where(eq(t.customers.id, customerId))));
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
    const q = (await first(db.select().from(t.records).where(eq(t.records.id, quoteId))));
    if (q?.kind !== "quote" || q.state !== "accepted" || q.service !== "AGY" || q.customerId !== customerId)
      return { error: vi ? "Báo giá không hợp lệ cho hồ sơ này" : "This quotation can't be used for this job" };
  }

  // Same vessel visit already open? Ask before creating a second master record.
  if (fd.get("allowDuplicate") !== "1") {
    const norm = (x: string | null) => (x ?? "").toUpperCase().replace(/\s+/g, " ").trim();
    const days = (a: string, b: string) => Math.abs(Date.parse(a) - Date.parse(b)) / 86_400_000;
    const dup = (await portfolio(user)).find(
      (j) =>
        j.service === "AGY" &&
        !j.masterId &&
        active(j) &&
        norm(j.vesselName) === norm(vessel) &&
        (!eta || !j.eta || days(eta, j.eta) <= 7),
    );
    if (dup) {
      const c = (await first(db.select().from(t.customers).where(eq(t.customers.id, dup.customerId))));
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
  const deptOf = async (c: Service) =>
    (await first(db.select().from(t.departments).where(eq(t.departments.code, services[c]))))?.id ?? null;

  // checked before the transaction: a missing table would end it
  const fleet = await loadFleet();
  const id = await db.transaction(
      async () => {
        // continue from the latest AGY reference (AGY27-009 -> AGY27-010);
        // linked services are numbered in the same year as their master
        const year = (await workingYear("AGY"));
        const code = (await nextJobCode("AGY", year));
        const master = (await one(db
                .insert(t.jobs)
                .values({
                  code,
                  title: vessel,
                  service: "AGY",
                  masterId: null,
                  status: "OPEN",
                  customerId,
                  createdById: user.id,
                  departmentId: await deptOf("AGY"),
                  vesselName: vessel,
                  port,
                  eta,
                  etd,
                  assigneeId,
                  note,
                  instructions: JSON.stringify({ requested: wanted.join(",") }),
                })
                .returning({ id: t.jobs.id })));
        // the owner comes from the vessel list; a new vessel is added to it
        const owner = fleet && (await ensureVessel(vessel, user.id, f("ownerId")));
        // keep the Trip Account ledger in step, as the old AGY form did
        await db.insert(t.agencyCalls)
                    .values({ year, ref: code, vesselName: vessel, owner: owner?.code ?? null, port, arrivalDate: eta, departureDate: etd });
        (await audit(user.id, "job.create", "Job", `${code} · ${customer.shortName} · ${wanted.join("+")}`, master.id));

        for (const c of wanted) {
          if (c === "AGY") continue;
          const childCode = (await nextJobCode(c, year));
          const child = (await one(db
                    .insert(t.jobs)
                    .values({
                      code: childCode,
                      title: `${serviceName(c, lang)} · ${vessel}`,
                      service: c,
                      masterId: master.id,
                      status: "OPEN",
                      customerId,
                      createdById: user.id,
                      departmentId: await deptOf(c),
                      vesselName: vessel,
                      port,
                      eta,
                      etd,
                      instructions: "{}",
                    })
                    .returning({ id: t.jobs.id })));
          (await audit(user.id, "job.create", "Job", `${childCode} → ${code}`, child.id));
        }
        if (quoteId)
          await db.update(t.records).set({ state: "converted", jobId: master.id }).where(eq(t.records.id, quoteId));
        return master.id;
      }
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
  const dup = (await first(db
      .select()
      .from(t.customers)
      .where(and(sql`lower(${t.customers.name}) = lower(${n})`, ne(t.customers.id, PENDING)))));
  if (dup) return { error: lang === "vi" ? `Khách hàng "${dup.name}" đã tồn tại` : `Client "${dup.name}" already exists` };
  if (c && (await first(db.select().from(t.customers).where(eq(t.customers.code, c))))) return { error: tr("err.codeTaken") };
  const row = (await one(db.insert(t.customers).values({ name: n, shortName: s, code: c, createdById: user.id }).returning()));
  (await audit(user.id, "customer.create", "Customer", n, row.id));
  revalidatePath("/", "layout");
  return { ok: true, customer: { id: row.id, name: row.shortName } };
}

/** "Gán khách hàng": set the client of an AGY job and every service linked to it. */
export async function assignClient(jobId: string, customerId: string): Promise<{ ok?: boolean; error?: string }> {
  const user = await requireUser();
  const { t: tr } = await getT();
  const job = (await first(db.select().from(t.jobs).where(eq(t.jobs.id, jobId))));
  if (!job || job.service !== "AGY" || job.masterId) return { error: "Not found" };
  if (!canEditJobDept(user, job.departmentId)) return { error: tr("c.noPermission") };
  const customer = (await first(db.select().from(t.customers).where(eq(t.customers.id, customerId))));
  if (!customer || customer.id === PENDING) return { error: tr("err.required") };
  await db.transaction(async () => {
        await db.update(t.jobs).set({ customerId }).where(eq(t.jobs.id, jobId));
        await db.update(t.jobs).set({ customerId }).where(eq(t.jobs.masterId, jobId));
      });
  (await audit(user.id, "job.update", "Job", `${job.code}; client: ${customer.shortName}`, jobId));
  revalidatePath("/", "layout");
  return { ok: true };
}

/** Add the Agency service to an existing master AGY job (when it wasn't requested at creation). */
export async function addAgencyService(jobId: string): Promise<{ ok?: boolean; error?: string }> {
  const user = await requireUser();
  const { t: tr } = await getT();
  const job = (await first(db.select().from(t.jobs).where(eq(t.jobs.id, jobId))));
  if (!job || job.service !== "AGY" || job.masterId) return { error: "Not found" };
  if (!canEditJobDept(user, job.departmentId)) return { error: tr("c.noPermission") };
  const v = detailValues(job.instructions);
  const requested = new Set((v.requested ?? "AGY").split(",").filter(Boolean));
  requested.add("AGY");
  await db.update(t.jobs)
        // the Agency service gets its own creation time when it is added after the master
        .set({
          instructions: JSON.stringify({ ...v, requested: [...requested].join(","), agencyAt: new Date().toISOString() }),
        })
        .where(eq(t.jobs.id, jobId));
  (await audit(user.id, "job.update", "Job", `${job.code}; + AGY`, jobId));
  revalidatePath("/", "layout");
  return { ok: true };
}
