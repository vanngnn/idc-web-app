import "server-only";
import { eq } from "drizzle-orm";
import { db, t } from "@/db";
import type { CurrentUser } from "./auth";
import { portfolio } from "./portfolio";
import { hasAgency, serviceName } from "./workspace";
import { advanceBalance, canApproveFinance } from "./financeServer";
import { getActiveUsers } from "./data";
import type { Lang } from "./i18n";

export type MasterTarget = {
  id: string;
  code: string;
  vessel: string;
  client: string;
  /** selectable services: Agency (the master itself, if requested) and its CC/DN/SPP records */
  services: { id: string; code: string; label: string }[];
};

export type ExpenseFormData = {
  me: { id: string; name: string };
  accountant: boolean;
  users: { id: string; name: string }[];
  masters: MasterTarget[];
  advances: { id: string; ref: string; employeeId: string; balance: number; purpose: string }[];
};

/** Everything the expense form needs to offer, limited to what this user may see. */
export function expenseFormData(u: CurrentUser, lang: Lang): ExpenseFormData {
  const all = portfolio(u);
  const customers = new Map(db.select().from(t.customers).all().map((c) => [c.id, c.shortName]));
  const masters = all
    .filter((j) => j.service === "AGY" && !j.masterId && j.status !== "CANCELLED")
    .map((m) => ({
      id: m.id,
      code: m.code,
      vessel: m.vesselName || m.title,
      client: m.customerId === "pending-client" ? "" : (customers.get(m.customerId) ?? ""),
      services: [
        ...(hasAgency(m) ? [{ id: m.id, code: m.code, label: serviceName("AGY", lang) }] : []),
        ...all
          .filter((c) => c.masterId === m.id && c.status !== "CANCELLED")
          .map((c) => ({ id: c.id, code: c.code, label: serviceName(c.service, lang) })),
      ],
    }));
  const accountant = canApproveFinance(u);
  const advances = db
    .select()
    .from(t.advances)
    .where(eq(t.advances.status, "ISSUED"))
    .all()
    .filter((a) => accountant || a.employeeId === u.id)
    .map((a) => ({ id: a.id, ref: a.ref, employeeId: a.employeeId, balance: advanceBalance(a).balance, purpose: a.purpose }));
  return {
    me: { id: u.id, name: u.fullName },
    accountant,
    users: getActiveUsers().map((x) => ({ id: x.id, name: x.fullName })),
    masters,
    advances,
  };
}

/** Saved expense, in the shape the form edits. */
export function expenseForEdit(id: string) {
  const e = db.select().from(t.expenses).where(eq(t.expenses.id, id)).get();
  if (!e) return null;
  const allocs = db.select().from(t.expenseAllocations).where(eq(t.expenseAllocations.expenseId, id)).all();
  const files = db.select().from(t.expenseFiles).where(eq(t.expenseFiles.expenseId, id)).all();
  return {
    id: e.id,
    ref: e.ref,
    status: e.status,
    title: e.title,
    category: e.category,
    expenseDate: e.expenseDate,
    amount: e.amount,
    currency: e.currency,
    exchangeRate: e.exchangeRate,
    merchant: e.merchant,
    invoiceNo: e.invoiceNo,
    paidBy: e.paidBy,
    employeeId: e.employeeId,
    advanceId: e.advanceId,
    overhead: e.overhead,
    billable: e.billable,
    note: e.note,
    targets: allocs.map((a) => (a.serviceJobId ? `${a.masterId}:${a.serviceJobId}` : a.masterId)),
    files: files.map((f) => ({ id: f.id, name: f.fileName, size: f.size })),
  };
}
export type ExpenseEdit = NonNullable<ReturnType<typeof expenseForEdit>>;
