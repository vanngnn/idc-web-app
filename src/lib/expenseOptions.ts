import "server-only";
import { eq } from "drizzle-orm";
import { db, t, first } from "@/db";
import type { CurrentUser } from "./auth";
import { portfolio } from "./portfolio";
import { hasAgency, isDirect, serviceName } from "./workspace";
import { advanceBalance, canApproveFinance } from "./financeServer";
import { getActiveUsers } from "./data";
import type { Lang } from "./i18n";

export type MasterTarget = {
  id: string;
  code: string;
  vessel: string;
  client: string;
  /** a customer's own job: charged as a whole */
  direct: boolean;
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
export async function expenseFormData(u: CurrentUser, lang: Lang): Promise<ExpenseFormData> {
  const all = (await portfolio(u));
  const customers = new Map((await db.select().from(t.customers)).map((c) => [c.id, c.shortName]));
  const masters = all
    .filter((j) => ((j.service === "AGY" && !j.masterId) || isDirect(j)) && j.status !== "CANCELLED")
    .map((m) => ({
      id: m.id,
      code: m.code,
      vessel: m.vesselName || m.title,
      client: m.customerId === "pending-client" ? "" : (customers.get(m.customerId) ?? ""),
      direct: isDirect(m),
      services: [
        ...(isDirect(m) ? [{ id: m.id, code: m.code, label: serviceName(m.service, lang) }] : []),
        ...(hasAgency(m) ? [{ id: m.id, code: m.code, label: serviceName("AGY", lang) }] : []),
        ...all
          .filter((c) => c.masterId === m.id && c.status !== "CANCELLED")
          .map((c) => ({ id: c.id, code: c.code, label: serviceName(c.service, lang) })),
      ],
    }));
  const accountant = canApproveFinance(u);
  const advances = (await db
      .select()
      .from(t.advances)
      .where(eq(t.advances.status, "ISSUED")))
    .filter((a) => accountant || a.employeeId === u.id);
  const advanceList = await Promise.all(
    advances.map(async (a) => ({ id: a.id, ref: a.ref, employeeId: a.employeeId, balance: (await advanceBalance(a)).balance, purpose: a.purpose })),
  );
  return {
    me: { id: u.id, name: u.fullName },
    accountant,
    users: (await getActiveUsers()).map((x) => ({ id: x.id, name: x.fullName })),
    masters,
    advances: advanceList,
  };
}

/** Saved expense, in the shape the form edits. */
export async function expenseForEdit(id: string) {
  const e = (await first(db.select().from(t.expenses).where(eq(t.expenses.id, id))));
  if (!e) return null;
  const allocs = (await db.select().from(t.expenseAllocations).where(eq(t.expenseAllocations.expenseId, id)));
  const files = (await db.select().from(t.expenseFiles).where(eq(t.expenseFiles.expenseId, id)));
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
export type ExpenseEdit = NonNullable<Awaited<ReturnType<typeof expenseForEdit>>>;
