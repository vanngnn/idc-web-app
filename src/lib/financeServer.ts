import "server-only";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { and, eq, inArray, like, ne } from "drizzle-orm";
import { db, t } from "@/db";
import { canByCode, type CurrentUser } from "./auth";
import { financeAccess, portfolio, type Job } from "./portfolio";
import { workingYear } from "./numbering";
import { hasAgency } from "./workspace";
import { foldersFor } from "./docFolders";

// ───────── permissions ─────────

/** Accounting approves expenses, pays reimbursements and issues / settles advances. */
export const canApproveFinance = (u: CurrentUser) =>
  u.role === "ADMIN" || (u.role === "ACCOUNTANT" && canByCode(u, "ACCOUNTING", "FULL"));

/** Sees every expense, receipt, reimbursement and advance (not only their own). */
export const seesAllFinance = (u: CurrentUser) => canApproveFinance(u) || financeAccess(u);

// ───────── references: EXP27-0001, RMB27-001, ADV27-001 ─────────

export function nextFinanceRef(kind: "EXP" | "RMB" | "ADV") {
  const year = workingYear("AGY");
  const prefix = `${kind}${String(year).slice(-2)}-`;
  const col = kind === "EXP" ? t.expenses.ref : kind === "RMB" ? t.reimbursements.ref : t.advances.ref;
  const table = kind === "EXP" ? t.expenses : kind === "RMB" ? t.reimbursements : t.advances;
  const rows = db.select({ ref: col }).from(table).where(like(col, prefix + "%")).all();
  const n = rows.reduce((m, r) => Math.max(m, Number(r.ref.slice(prefix.length)) || 0), 0);
  return prefix + String(n + 1).padStart(kind === "EXP" ? 4 : 3, "0");
}

// ───────── file storage (stored once per SHA-256) ─────────

const dataDir = () =>
  process.env.FILES_DIR ||
  path.join(path.dirname(process.env.DATABASE_FILE || path.join(process.cwd(), "data", "idc.db")));

const safeExt = (name: string) => (path.extname(name).toLowerCase().match(/^\.[a-z0-9]{1,6}$/) ? path.extname(name).toLowerCase() : "");

export function storeReceipt(buf: Buffer, name: string) {
  const sha256 = crypto.createHash("sha256").update(buf).digest("hex");
  const dir = path.join(dataDir(), "receipts");
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, sha256 + safeExt(name));
  if (!fs.existsSync(file)) fs.writeFileSync(file, buf);
  return { sha256, stored: path.basename(file) };
}

export function receiptPath(sha256: string, name: string) {
  return path.join(dataDir(), "receipts", sha256 + safeExt(name));
}

/** Job documents live in data/job-files/<job code>/<folder>/ — real folders, one set per job. */
export function jobFolderDir(code: string, folder?: string) {
  const base = path.join(dataDir(), "job-files", code.replace(/[^A-Za-z0-9-]/g, "_"));
  return folder ? path.join(base, folder.replace(/[^a-z0-9-]/gi, "_")) : base;
}

export function storeJobFile(code: string, folder: string, buf: Buffer, name: string) {
  const dir = jobFolderDir(code, folder);
  fs.mkdirSync(dir, { recursive: true });
  const clean = name.replace(/[\\/:*?"<>|]/g, "-").trim() || "file";
  const stored = `${Date.now()}-${crypto.randomBytes(3).toString("hex")}-${clean}`;
  fs.writeFileSync(path.join(dir, stored), buf);
  return stored;
}

// ───────── allocation targets ─────────

/** A target is "masterId" (general AGY cost) or "masterId:serviceJobId". */
export type Target = { masterId: string; serviceJobId: string | null };

export function parseTargets(values: string[], u: CurrentUser): Target[] | string {
  const visible = new Map(portfolio(u).map((j) => [j.id, j]));
  const seen = new Set<string>();
  const out: Target[] = [];
  for (const v of values) {
    if (!v || seen.has(v)) continue;
    seen.add(v);
    const [masterId, serviceJobId = null] = v.split(":");
    const master = visible.get(masterId);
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

export function findDuplicates(e: {
  id?: string;
  amountVnd: number;
  expenseDate: string;
  merchant: string | null;
  invoiceNo: string | null;
  employeeId: string | null;
  hashes: string[];
}): DupFlag[] {
  const flags = new Map<string, DupFlag>();
  const others = db
    .select()
    .from(t.expenses)
    .where(e.id ? and(ne(t.expenses.id, e.id), ne(t.expenses.status, "REJECTED")) : ne(t.expenses.status, "REJECTED"))
    .all();
  if (e.hashes.length) {
    const files = db.select().from(t.expenseFiles).where(inArray(t.expenseFiles.sha256, e.hashes)).all();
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
      o.amountVnd === e.amountVnd &&
      o.expenseDate === e.expenseDate &&
      ((norm(e.merchant) && norm(o.merchant) === norm(e.merchant)) || (e.employeeId && o.employeeId === e.employeeId))
    )
      flags.set(o.id, { id: o.id, ref: o.ref, reason: "amount" });
  }
  return [...flags.values()];
}

export function duplicatesOf(expenseId: string) {
  const e = db.select().from(t.expenses).where(eq(t.expenses.id, expenseId)).get();
  if (!e) return [];
  const hashes = db.select({ h: t.expenseFiles.sha256 }).from(t.expenseFiles).where(eq(t.expenseFiles.expenseId, e.id)).all().map((x) => x.h);
  return findDuplicates({ ...e, hashes });
}

export const dupReason = (r: DupFlag["reason"], vi: boolean) =>
  r === "file"
    ? vi ? "cùng tệp biên lai" : "same receipt file"
    : r === "invoice"
      ? vi ? "cùng số hóa đơn" : "same invoice number"
      : vi ? "cùng ngày & số tiền" : "same date & amount";

// ───────── advances ─────────

/** Approved expenses paid from an advance, and what is left to settle. */
export function advanceBalance(a: typeof t.advances.$inferSelect) {
  const exps = db.select().from(t.expenses).where(eq(t.expenses.advanceId, a.id)).all();
  const applied = exps.filter((x) => x.status === "APPROVED").reduce((s, x) => s + x.amountVnd, 0);
  const pending = exps.filter((x) => x.status === "SUBMITTED").reduce((s, x) => s + x.amountVnd, 0);
  const issued = a.status === "ISSUED" || a.status === "SETTLED" ? a.amountVnd : 0;
  // > 0: employee still holds company money; < 0: company owes the employee
  const balance = issued - applied - a.refundedVnd + a.extraPaidVnd;
  return { applied, pending, issued, balance, count: exps.length };
}

// ───────── job finance (master AGY + its services) ─────────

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
export function jobFinance(master: Job, all: Job[]) {
  const kids = all.filter((x) => x.masterId === master.id);
  const ids = [master.id, ...kids.map((k) => k.id)];
  const allocs = db
    .select({ a: t.expenseAllocations, e: t.expenses })
    .from(t.expenseAllocations)
    .innerJoin(t.expenses, eq(t.expenses.id, t.expenseAllocations.expenseId))
    .where(eq(t.expenseAllocations.masterId, master.id))
    .all();
  const invoices = db
    .select()
    .from(t.records)
    .all()
    .filter((r) => r.kind === "invoice" && r.state === "issued" && r.jobId && ids.includes(r.jobId));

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
      reimbursable: sum((x) => x.e.status === "APPROVED" && x.e.paidBy === "EMPLOYEE" && !x.e.reimbursementId),
    });
  };
  if (hasAgency(master)) line(master.id, master.code, "AGY");
  for (const k of kids) line(k.id, k.code, k.service);
  line("general", master.code, null);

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
  if (!hasAgency(master))
    total.revenue += invoices.filter((r) => r.jobId === master.id).reduce((s, r) => s + (r.amount || 0), 0);

  const advanceRows = db.select().from(t.advances).where(eq(t.advances.masterId, master.id)).all();
  const advances = advanceRows
    .filter((a) => a.status === "ISSUED")
    .reduce((s, a) => s + Math.max(0, advanceBalance(a).balance), 0);

  return { lines, total: { ...total, profit: total.revenue - total.expenses, advances }, allocs };
}

/** Create a job's document folders on disk as soon as the job exists. */
export function ensureJobFolders(code: string, service: string | null) {
  try {
    for (const [key] of foldersFor(service)) fs.mkdirSync(jobFolderDir(code, key), { recursive: true });
  } catch {
    /* folders are also created on first upload */
  }
}
