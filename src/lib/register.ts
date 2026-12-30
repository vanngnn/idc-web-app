import "server-only";
import { db, t } from "@/db";
import { canByCode, type CurrentUser } from "./auth";
import { carriedOver, tripData } from "./accountsServer";
import { dayOf } from "./dates";
import { listExpenses } from "./expenseQueries";
import { categoryName } from "./finance";
import { portfolio, type Job } from "./portfolio";
import { loadStock } from "./stockServer";
import { loadTripRates } from "./tripServer";
import { hasAgency } from "./workspace";

/** One cost, or one job's share of a cost split over several jobs. */
export type Cost = {
  key: string;
  /** the same for every share of one expense */
  of: string;
  date: string;
  masterId: string | null;
  /** the service it is for; null = the whole voyage, or no job */
  jobId: string | null;
  ref: string;
  /** AGY takes the voyage's general costs too; empty for overhead */
  service: string;
  href?: string;
  what: string;
  sub: string;
  group: "STAFF" | "VENDOR" | "MATERIAL" | "COMPANY";
  who: string;
  amount: number;
  status: "SUBMITTED" | "APPROVED" | "RETURNED" | "REJECTED" | "DRAFT";
  /** page of the expense itself */
  link?: string;
  noReceipt?: boolean;
  unpriced?: boolean;
};

/**
 * The company's costs from every module: staff and supplier expenses, materials delivered to ships, older cost
 * records. Buying stock is not a cost here, it becomes one when the material is delivered; paying isn't either.
 */
export async function loadCosts(u: CurrentUser, vi: boolean): Promise<Cost[]> {
  const l = (a: string, b: string) => (vi ? a : b);
  const [jobs, expenses, stock, records, priceOf] = await Promise.all([portfolio(u), listExpenses(u), loadStock(), db.select().from(t.records), loadPrices()]);
  const byId = new Map(jobs.map((j) => [j.id, j]));
  const out: Cost[] = [];
  for (const e of expenses) {
    if (e.status === "DRAFT") continue;
    const staff = e.paidBy === "EMPLOYEE" || e.paidBy === "ADVANCE";
    const base = {
      of: e.id,
      date: e.expenseDate,
      what: e.title,
      sub: categoryName(e.category, vi),
      group: staff ? "STAFF" : e.paidBy === "SUPPLIER" || e.merchant ? "VENDOR" : "COMPANY",
      who: (staff ? e.employee : e.merchant) || e.merchant || e.employee || "—",
      status: e.status,
      link: "/expenses/" + e.id,
      noReceipt: !e.files,
    } as const;
    if (e.overhead || !e.lines.length) out.push({ ...base, key: e.id, masterId: null, jobId: null, service: "", ref: l("Chi phí chung", "Overhead"), amount: e.amountVnd });
    else
      e.lines.forEach((x, i) => {
        const id = x.serviceJobId ?? x.masterId;
        out.push({ ...base, key: e.id + i, masterId: x.masterId, jobId: x.serviceJobId, ref: x.serviceCode ?? x.masterCode, service: byId.get(id)?.service ?? "AGY", href: byId.has(id) ? "/jobs/" + id : undefined, amount: x.amountVnd });
      });
  }
  for (const d of stock?.entries ?? []) {
    const j = d.type === "SHIP" && d.done ? byId.get(d.jobId) : undefined;
    if (!j) continue;
    const priced = d.lines.map((x) => ({ x, price: x.material ? priceOf(x.material, d.date) : null }));
    out.push({
      key: d.jobId + d.id,
      of: d.jobId + d.id,
      date: d.date,
      masterId: j.masterId ?? j.id,
      jobId: j.id,
      ref: j.code,
      service: j.service ?? "",
      href: "/jobs/" + j.id,
      what: l("Vật tư đã cấp", "Materials supplied"),
      sub: d.lines.map((x) => `${x.qty.toLocaleString("vi-VN")} ${x.unit} ${x.name}`).join(", "),
      group: "MATERIAL",
      who: l("Xuất kho", "From stock"),
      amount: priced.reduce((n, p) => n + Math.round(p.x.qty * (p.price ?? 0)), 0),
      status: "APPROVED",
      unpriced: priced.some((p) => p.price === null),
    });
  }
  for (const r of records) {
    const j = byId.get(r.jobId ?? "");
    if (!j || r.kind !== "expense" || r.state !== "approved") continue;
    out.push({ key: r.id, of: r.id, date: dayOf(r.createdAt), masterId: j.masterId ?? j.id, jobId: j.id, ref: j.code, service: j.service ?? "", href: "/jobs/" + j.id, what: r.title, sub: r.note ?? "", group: "VENDOR", who: r.title, amount: r.amount ?? 0, status: "APPROVED" });
  }
  return out.sort((a, b) => b.date.localeCompare(a.date) || a.key.localeCompare(b.key));
}

/** What a material cost on a day: the latest purchase up to then, else the reference buying price. */
async function loadPrices() {
  const stock = await loadStock();
  if (!stock) return () => null;
  const lines = await db.select().from(t.stockLines);
  const bought = stock.entries.filter((e) => e.type === "IN" && e.done).sort((a, b) => b.date.localeCompare(a.date) || b.ref.localeCompare(a.ref));
  const day = new Map(bought.map((e, i) => [e.id, { date: e.date, i }]));
  const list = lines.filter((x) => x.price !== null && day.has(x.moveId)).sort((a, b) => day.get(a.moveId)!.i - day.get(b.moveId)!.i);
  return (material: string, date: string): number | null =>
    list.find((x) => x.materialId === material && day.get(x.moveId)!.date <= date)?.price ?? stock.materials.find((m) => m.id === material)?.buyPrice ?? null;
}

export type Filter = { tab?: string; from?: string; to?: string; ref?: string; service?: string; status?: string; q?: string };
export function filterCosts(rows: Cost[], f: Filter) {
  const q = (f.q ?? f.ref ?? "").trim().toLowerCase();
  const group = { staff: "STAFF", vendor: "VENDOR", material: "MATERIAL" }[f.tab ?? ""];
  return rows
    .filter((c) => (f.status ? c.status === f.status : c.status === "APPROVED" || c.status === "SUBMITTED"))
    .filter((c) => !group || c.group === group)
    .filter((c) => (!f.from || c.date >= f.from) && (!f.to || c.date <= f.to))
    .filter((c) => !f.service || c.service === f.service)
    .filter((c) => !q || [c.ref, c.what, c.sub, c.who].join(" ").toLowerCase().includes(q));
}

export type Figures = { revenue: number; cost: number; pending: number };
export type ProfitLine = Figures & { job: Job; /** costs of the whole voyage, not of one service */ general?: boolean };
export type Voyage = Figures & { job: Job; lines: ProfitLine[]; /** Trip Account in USD that couldn't be turned into VND */ noRate?: number };

export const add = (rows: Figures[]): Figures =>
  rows.reduce<Figures>((s, x) => ({ revenue: s.revenue + x.revenue, cost: s.cost + x.cost, pending: s.pending + x.pending }), { revenue: 0, cost: 0, pending: 0 });

export type ProfitFilter = { from?: string; to?: string; customer?: string; service?: string; q?: string };
/**
 * Revenue and cost of each voyage and its services, in VND.
 * Revenue: the Trip Account (without debts carried over from earlier voyages) and issued invoices.
 * Cost: approved costs of the register, so its total and this one agree.
 */
export async function loadProfit(u: CurrentUser, vi: boolean, f: ProfitFilter = {}, only?: Set<string>) {
  const [every, costs, records, calls, trips, rates] = await Promise.all([portfolio(u), loadCosts(u, vi), db.select().from(t.records), canByCode(u, "AGENCY", "VIEW") ? db.select().from(t.agencyCalls) : [], tripData(), loadTripRates()]);
  const jobs = only ? every.filter((j) => only.has(j.id)) : every;
  const call = new Map(calls.map((c) => [c.ref, c]));
  const days = Object.keys(rates).sort();
  const noRate = new Map<string, number>();
  const tripRevenue = (j: Job) => {
    const c = j.service === "AGY" && !j.masterId ? call.get(j.code) : undefined;
    if (!c?.tripAccount) return 0;
    const trip = trips.get(j.id),
      amount = c.tripAccount - carriedOver(trip, c.currency);
    if (c.currency === "VND") return Math.round(amount);
    const day = c.departureDate ?? c.arrivalDate ?? dayOf(c.createdAt);
    const rate = trip?.data.fx ?? rates[days.filter((d) => d <= day).at(-1) ?? ""];
    if (rate) return Math.round(amount * rate);
    noRate.set(j.id, amount);
    return 0;
  };
  const costOf = (own: (c: Cost) => boolean) => {
    const sum = (s: string) => costs.filter((c) => c.status === s && own(c)).reduce((n, c) => n + c.amount, 0);
    return { cost: sum("APPROVED"), pending: sum("SUBMITTED") };
  };
  const line = (j: Job): ProfitLine => ({
    job: j,
    revenue: tripRevenue(j) + records.filter((r) => r.kind === "invoice" && r.state === "issued" && r.jobId === j.id).reduce((n, r) => n + (r.amount ?? 0), 0),
    ...costOf((c) => c.jobId === j.id),
  });
  const ids = new Set(jobs.map((j) => j.id));
  const q = (f.q ?? "").trim().toLowerCase();
  const day = (j: Job) => {
    const c = call.get(j.code);
    return c?.departureDate ?? c?.arrivalDate ?? j.etd ?? j.eta ?? dayOf(j.createdAt);
  };
  const voyages: Voyage[] = jobs
    // a service whose voyage is not in the list stands on its own
    .filter((j) => !j.masterId || !ids.has(j.masterId))
    .filter((j) => (!f.from || day(j).slice(0, 10) >= f.from) && (!f.to || day(j).slice(0, 10) <= f.to) && (!f.customer || j.customerId === f.customer))
    .map((j) => {
      let lines = [line(j), ...jobs.filter((k) => k.masterId === j.id).map(line)];
      if (!j.masterId && j.service === "AGY") {
        const general = costOf((c) => c.masterId === j.id && !c.jobId);
        // without the Agency service, the voyage's own row holds only its general costs
        if (!hasAgency(j)) lines[0] = { ...lines[0], cost: lines[0].cost + general.cost, pending: lines[0].pending + general.pending, general: true };
        else if (general.cost || general.pending) lines.push({ job: j, revenue: 0, ...general, general: true });
      }
      if (f.service) lines = lines.filter((x) => (x.job.service ?? "") === f.service);
      return { job: j, lines, noRate: f.service && f.service !== "AGY" ? undefined : noRate.get(j.id), ...add(lines) };
    })
    .filter((v) => v.lines.length)
    .filter((v) => !q || [v.job.vesselName, v.job.title, ...v.lines.map((x) => x.job.code)].join(" ").toLowerCase().includes(q));
  const filtered = only || f.from || f.to || f.customer || f.service || q;
  return { voyages, overhead: filtered ? undefined : { revenue: 0, ...costOf((c) => !c.masterId && !c.jobId) } };
}
