import "server-only";
import { isNull } from "drizzle-orm";
import { db, t } from "@/db";
import { canByCode, canEditOtherServices, canViewOtherServices, type CurrentUser } from "./auth";
import { crewLines } from "./crew";
import { deliveriesOf } from "./dunnage";
import { listExpenses } from "./expenseQueries";
import { seesAllFinance } from "./financeServer";
import { balance, financeAccess, portfolio } from "./portfolio";
import { canViewStock, loadStock, missingTable } from "./stockServer";
import { detailValues, itemsOf } from "./workspace";
import { findVendor } from "./vendors";

export type Vendor = typeof t.vendors.$inferSelect;

export const canViewVendors = (u: CurrentUser) => canViewOtherServices(u);
export const canEditVendors = (u: CurrentUser) => canEditOtherServices(u) || canByCode(u, "ACCOUNTING", "FULL");
/** Bank details decide where money is sent: accounting changes them, and only finance sees them. */
export const canEditBank = (u: CurrentUser) => canByCode(u, "ACCOUNTING", "FULL");
export const canViewBank = (u: CurrentUser) => canEditBank(u) || financeAccess(u);

/** Null before the supplier tables exist in this database. */
export async function loadVendors(): Promise<Vendor[] | null> {
  try {
    return (await db.select().from(t.vendors)).sort((a, b) => a.code.localeCompare(b.code, undefined, { numeric: true }));
  } catch (e) {
    if (missingTable(e)) return null;
    throw e;
  }
}
export const loadPrices = () => db.select().from(t.vendorPrices).where(isNull(t.vendorPrices.deletedAt));

/** Finds the supplier behind a name typed elsewhere, for linking to its profile. */
export async function vendorFinder(u: CurrentUser) {
  const list = canViewVendors(u) ? ((await loadVendors()) ?? []) : [];
  return (name: string | null | undefined) => findVendor(list, name);
}

export type Use = { key: string; date: string; what: string; ref: string; href: string };

/** Everything recorded elsewhere under this supplier's names, limited to what the user may see. */
export async function vendorActivity(u: CurrentUser, v: Vendor, all: Vendor[], vi: boolean) {
  const l = (a: string, b: string) => (vi ? a : b);
  const mine = (name: string | null | undefined) => findVendor(all, name)?.id === v.id;
  const money = seesAllFinance(u);
  const [expenses, jobs, stock, records] = await Promise.all([listExpenses(u), portfolio(u), canViewStock(u) ? loadStock() : null, money ? db.select().from(t.records) : []]);

  const uses: Use[] = [];
  for (const j of jobs) {
    const values = detailValues(j.instructions);
    const add = (key: string, date: string | null | undefined, what: string, tab: string) => uses.push({ key: j.id + key, date: date || "", what: `${what} · ${j.vesselName || j.title}`, ref: j.code, href: `/jobs/${j.id}${tab && "?tab=" + tab}` });
    if (j.service === "DN" || j.service === "SPP")
      for (const x of itemsOf(j.service, values)) if (mine(x.supplier)) add(x.id, values.delivery, `${x.name}${x.quantity ? ` ${x.quantity} ${x.unit}`.trimEnd() : ""}`, j.service === "DN" ? "materials" : "");
    if (j.service === "DN") for (const d of deliveriesOf(values)) if (mine(d.boat)) add(d.id, d.date, `${l("Đò cấp hàng", "Delivery boat")} ${d.ref}`, "deliveries");
    if (j.service === "CC") {
      for (const x of crewLines("hotels", values)) if (mine(x.f.name)) add(x.id, x.f.checkIn || x.f.checkOut, l("Khách sạn", "Hotel"), "hotel");
      for (const x of crewLines("trips", values)) if (mine(x.f.vendor)) add(x.id, x.f.date, `${l("Xe", "Transport")} ${x.f.from} → ${x.f.to}`, "transport");
      for (const x of crewLines("flights", values)) if (mine(x.f.vendor)) add(x.id, x.f.date, `${l("Vé máy bay", "Flight")} ${x.f.number}`, "flights");
    }
  }
  uses.sort((a, b) => b.date.localeCompare(a.date));

  const own = expenses.filter((e) => mine(e.merchant) && (e.status !== "DRAFT" || e.createdById === u.id));
  const bills = records.filter((r) => r.kind === "expense" && mine(r.title));
  return {
    /** may see every expense, so totals are complete */
    money,
    expenses: own,
    slips: (stock?.entries ?? []).filter((e) => e.type === "IN" && mine(e.party)),
    uses,
    /** the older ledger behind Phải trả and Giao dịch */
    bills: bills.filter((r) => r.state === "approved").map((r) => ({ r, left: balance(r, records) })),
    payments: records.filter((r) => r.kind === "payment" && r.state === "posted" && bills.some((b) => b.id === r.sourceId)),
    unpaid: own.filter((e) => e.paidBy === "SUPPLIER" && e.status === "APPROVED" && !e.supplierPaidAt),
  };
}
