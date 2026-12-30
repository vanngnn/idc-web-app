import "server-only";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { and, eq, inArray, like, ne } from "drizzle-orm";
import { db, t, first } from "@/db";
import { canByCode, type CurrentUser } from "./auth";
import { financeAccess, portfolio, type Job } from "./portfolio";
import { workingYear } from "./numbering";
import { hasAgency, isDirect } from "./workspace";
import { sheetJobs } from "./sheetServer";
import { leftOn, paidParts } from "./payrollBooks";
import { foldersFor } from "./docFolders";

// ───────── permissions ─────────

/** Accounting approves expenses, pays reimbursements and issues / settles advances. */
export const canApproveFinance = (u: CurrentUser) =>
  u.role === "ADMIN" || (u.role === "ACCOUNTANT" && canByCode(u, "ACCOUNTING", "FULL"));

/** Sees every expense, receipt, reimbursement and advance (not only their own). */
export const seesAllFinance = (u: CurrentUser) => canApproveFinance(u) || financeAccess(u);

// ───────── references: EXP27-0001, RMB27-001, ADV27-001 ─────────

export async function nextFinanceRef(kind: "EXP" | "RMB" | "ADV") {
  const year = (await workingYear("AGY"));
  const prefix = `${kind}${String(year).slice(-2)}-`;
  const col = kind === "EXP" ? t.expenses.ref : kind === "RMB" ? t.reimbursements.ref : t.advances.ref;
  const table = kind === "EXP" ? t.expenses : kind === "RMB" ? t.reimbursements : t.advances;
  const rows = (await db.select({ ref: col }).from(table).where(like(col, prefix + "%")));
  const n = rows.reduce((m, r) => Math.max(m, Number(r.ref.slice(prefix.length)) || 0), 0);
  return prefix + String(n + 1).padStart(kind === "EXP" ? 4 : 3, "0");
}

// ───────── allocation targets ─────────

/** A target is "masterId" (general AGY cost) or "masterId:serviceJobId". A customer's own job is both: "id:id". */
export type Target = { masterId: string; serviceJobId: string | null };

export async function parseTargets(values: string[], u: CurrentUser): Promise<Target[] | string> {
  const visible = new Map((await portfolio(u)).map((j) => [j.id, j]));
  const seen = new Set<string>();
  const out: Target[] = [];
  for (const v of values) {
    if (!v || seen.has(v)) continue;
    seen.add(v);
    const [masterId, serviceJobId = null] = v.split(":");
    const master = visible.get(masterId);
    if (master && isDirect(master)) {
      if (serviceJobId && serviceJobId !== master.id) return "service";
      if (!out.some((x) => x.masterId === master.id)) out.push({ masterId, serviceJobId: master.id });
      continue;
    }
    if (!master || master.service !== "AGY" || master.masterId) return "AGY";
    if (serviceJobId) {
      const s = visible.get(serviceJobId);
      // the service must belong to the chosen master (Agency = the master itself)
      const ok = s && (s.id === master.id ? hasAgency(master) : s.masterId === master.id);
      if (!ok) return "service";
    }
    out.push({ masterId, serviceJobId });
  }
  return out;
}

// ───────── duplicate detection (flag only, never blocks) ─────────

export type DupFlag = { id: string; ref: string; reason: "file" | "invoice" | "amount" };

export async function findDuplicates(e: {
  id?: string;
  amountVnd: number;
  expenseDate: string;
  merchant: string | null;
  invoiceNo: string | null;
  employeeId: string | null;
  hashes: string[];
}): Promise<DupFlag[]> {
  const flags = new Map<string, DupFlag>();
  const sheetJob = await sheetJobs();
  const others = (await db
      .select()
      .from(t.expenses)
      .where(e.id ? and(ne(t.expenses.id, e.id), ne(t.expenses.status, "REJECTED")) : ne(t.expenses.status, "REJECTED")));
  if (e.hashes.length) {
    const files = (await db.select().from(t.expenseFiles).where(inArray(t.expenseFiles.sha256, e.hashes)));
    for (const f of files) {
      const o = others.find((x) => x.id === f.expenseId);
      if (o) flags.set(o.id, { id: o.id, ref: o.ref, reason: "file" });
    }
  }
  const norm = (s: string | null) => (s ?? "").toLowerCase().replace(/\s+/g, " ").trim();
  for (const o of others) {
    if (flags.has(o.id)) continue;
    if (norm(e.invoiceNo) && norm(o.invoiceNo) === norm(e.invoiceNo) && (!norm(e.merchant) || norm(o.merchant) === norm(e.merchant)))
      flags.set(o.id, { id: o.id, ref: o.ref, reason: "invoice" });
    else if (
      // equal amounts on one day are normal when they are for different Refs
      !(e.id && sheetJob.has(e.id) && sheetJob.has(o.id) && sheetJob.get(o.id) !== sheetJob.get(e.id)) &&
      o.amountVnd === e.amountVnd &&
      o.expenseDate === e.expenseDate &&
      ((norm(e.merchant) && norm(o.merchant) === norm(e.merchant)) || (e.employeeId && o.employeeId === e.employeeId))
    )
      flags.set(o.id, { id: o.id, ref: o.ref, reason: "amount" });
  }
  return [...flags.values()];
}

export async function duplicatesOf(expenseId: string) {
  const e = (await first(db.select().from(t.expenses).where(eq(t.expenses.id, expenseId))));
  if (!e) return [];
  const hashes = (await db.select({ h: t.expenseFiles.sha256 }).from(t.expenseFiles).where(eq(t.expenseFiles.expenseId, e.id))).map((x) => x.h);
  return (await findDuplicates({ ...e, hashes }));
}

export const dupReason = (r: DupFlag["reason"], vi: boolean) =>
  r === "file"
    ? vi ? "cùng tệp biên lai" : "same receipt file"
    : r === "invoice"
      ? vi ? "cùng số hóa đơn" : "same invoice number"
      : vi ? "cùng ngày & số tiền" : "same date & amount";

// ───────── advances ─────────

/** Approved expenses paid from an advance, and what is left to settle. */
export async function advanceBalance(a: typeof t.advances.$inferSelect) {
  const exps = (await db.select().from(t.expenses).where(eq(t.expenses.advanceId, a.id)));
  const applied = exps.filter((x) => x.status === "APPROVED").reduce((s, x) => s + x.amountVnd, 0);
  const pending = exps.filter((x) => x.status === "SUBMITTED").reduce((s, x) => s + x.amountVnd, 0);
  const issued = a.status === "ISSUED" || a.status === "SETTLED" ? a.amountVnd : 0;
  // > 0: employee still holds company money; < 0: company owes the employee
  const balance = issued - applied - a.refundedVnd + a.extraPaidVnd;
  return { applied, pending, issued, balance, count: exps.length };
}

// ───────── job finance (an AGY and the older services under it, or a customer's own job) ─────────

export type ServiceLine = {
  key: string; // service job id, or "general"
  code: string;
  service: string | null; // AGY | CC | DN | SPP | null (general AGY cost)
  revenue: number;
  expenses: number; // approved
  pending: number; // submitted, not yet approved
  reimbursable: number; // approved employee-paid, not yet reimbursed
};

/** Revenue: issued client invoices (existing invoice records). Costs: approved expense allocations. */
export async function jobFinance(master: Job, all: Job[]) {
  const kids = all.filter((x) => x.masterId === master.id);
  const ids = [master.id, ...kids.map((k) => k.id)];
  const allocs = (await db
      .select({ a: t.expenseAllocations, e: t.expenses })
      .from(t.expenseAllocations)
      .innerJoin(t.expenses, eq(t.expenses.id, t.expenseAllocations.expenseId))
      .where(eq(t.expenseAllocations.masterId, master.id)));
  const invoices = (await db
      .select()
      .from(t.records))
    .filter((r) => r.kind === "invoice" && r.state === "issued" && r.jobId && ids.includes(r.jobId));

  const parts = await paidParts();
  const lines: ServiceLine[] = [];
  const line = (key: string, code: string, service: string | null) => {
    const mine = allocs.filter((x) => (key === "general" ? !x.a.serviceJobId : x.a.serviceJobId === key));
    const sum = (f: (x: (typeof mine)[number]) => boolean) => mine.filter(f).reduce((s, x) => s + x.a.amountVnd, 0);
    lines.push({
      key,
      code,
      service,
      revenue: invoices
        .filter((r) => (key === "general" ? false : r.jobId === key))
        .reduce((s, r) => s + (r.amount || 0), 0),
      expenses: sum((x) => x.e.status === "APPROVED"),
      pending: sum((x) => x.e.status === "SUBMITTED"),
      reimbursable: mine.reduce((s, { a, e }) => s + (e.status === "APPROVED" && e.paidBy === "EMPLOYEE" && !e.reimbursementId && e.amountVnd ? Math.round((a.amountVnd * leftOn(e, parts)) / e.amountVnd) : 0), 0),
    });
  };
  const direct = isDirect(master);
  if (direct || hasAgency(master)) line(master.id, master.code, master.service);
  for (const k of kids) line(k.id, k.code, k.service);
  if (!direct) line("general", master.code, null);

  const total = lines.reduce(
    (s, l) => ({
      revenue: s.revenue + l.revenue,
      expenses: s.expenses + l.expenses,
      pending: s.pending + l.pending,
      reimbursable: s.reimbursable + l.reimbursable,
    }),
    { revenue: 0, expenses: 0, pending: 0, reimbursable: 0 },
  );
  // invoices on a master without the Agency service still count as job revenue
  if (!direct && !hasAgency(master))
    total.revenue += invoices.filter((r) => r.jobId === master.id).reduce((s, r) => s + (r.amount || 0), 0);

  const advanceRows = (await db.select().from(t.advances).where(eq(t.advances.masterId, master.id)));
  const issuedRows = advanceRows.filter((a) => a.status === "ISSUED");
  const advances = (await Promise.all(issuedRows.map((a) => advanceBalance(a)))).reduce(
    (s, b) => s + Math.max(0, b.balance),
    0,
  );

  return { lines, total: { ...total, profit: total.revenue - total.expenses, advances }, allocs };
}

/** Create a job's document folders on disk as soon as the job exists. */
