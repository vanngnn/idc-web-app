import "server-only";
import { eq } from "drizzle-orm";
import { db, t } from "@/db";
import { cash, tidy, type Account, type InvoiceLine, type Charge, type Cur, type Paid } from "./accounts";
import { canByCode, type CurrentUser } from "./auth";
import { loadBooks, type Books } from "./books";
import { dayOf } from "./dates";
import { chargedText } from "./expenseText";
import { listExpenses } from "./expenseQueries";
import { vnd } from "./finance";
import { loadDueDates, loadInvoiceDetails, loadPayments, loadStockCosts, type Payment } from "./paymentsServer";
import { portfolio } from "./portfolio";
import { nameKey, placeName, type StockEntry } from "./stock";
import { loadStock, missingTable } from "./stockServer";
import { SECTIONS, convert, tripTotals, type TripData } from "./trip";
import { tripAccountName } from "./agy";
import { ENTRY } from "./vendorLedger";
import { loadVendorEntries } from "./vendorLedgerServer";
import { loadVendors } from "./vendorServer";
import { findVendor, vendorLabel } from "./vendors";

export type Accounts = { accounts: Account[]; /** the payments table exists */ ready: boolean; /** some debts are hidden from this user */ partial: boolean };
type Draft = Omit<Charge, "paid" | "left"> & { paid: Omit<Paid, "charge" | "ref">[] };

const fromPayment = (p: Payment, users: Map<string, string>, vi: boolean, books: Books | null): Draft["paid"][number] => ({
  id: p.id, batch: p.batch, at: new Date(p.createdAt).toISOString(), date: p.date, amount: p.amount, what: "", method: p.method === "DIRECT" ? (vi ? "Khách trả thẳng vendor" : "Client paid the vendor") : p.method === "CASH" ? (vi ? "Tiền mặt" : "Cash") : vi ? "Chuyển khoản" : "Bank transfer", account: p.account ?? "", reference: p.reference ?? "", note: p.note ?? "", by: users.get(p.createdById ?? "") ?? "", removable: true, how: p.method, direct: p.method === "DIRECT", advance: books?.advances.get(p.id),
});
const older = (id: string, date: string, amount: number, what: string, note = ""): Draft["paid"][number] => ({ id, batch: "", at: "", date, amount, what, method: "", account: "", reference: "", note, by: "", removable: false });

/** Puts debts together per partner and currency. */
function collect() {
  const map = new Map<string, Account>();
  return {
    add(who: Pick<Account, "id" | "name" | "short" | "profile">, currency: Cur, d: Draft) {
      const k = who.id + "|" + currency;
      const a = map.get(k) ?? { ...who, currency, charges: [], paid: [], total: 0, got: 0, left: 0, open: 0 };
      map.set(k, a);
      const paid = tidy(d.paid.reduce((n, p) => n + p.amount, 0), currency),
        left = tidy(d.amount - paid, currency);
      a.charges.push({ ...d, paid, left });
      a.paid.push(...d.paid.map((p) => ({ ...p, charge: d.key, ref: d.ref })));
      a.total = tidy(a.total + d.amount, currency);
      a.got = tidy(a.got + paid, currency);
      a.left = tidy(a.total - a.got, currency);
      if (left > 0) a.open++;
    },
    /** money that isn't given to a Ref yet */
    free(who: Pick<Account, "id" | "name" | "short" | "profile">, currency: Cur, p: Draft["paid"][number]) {
      const k = who.id + "|" + currency;
      const a = map.get(k) ?? { ...who, currency, charges: [], paid: [], total: 0, got: 0, left: 0, open: 0 };
      map.set(k, a);
      a.paid.push({ ...p, charge: "", ref: "", free: true });
      a.free = tidy((a.free ?? 0) + p.amount, currency);
      if (p.advance !== undefined) a.prepaid = tidy((a.prepaid ?? 0) + p.amount, currency);
      a.got = tidy(a.got + p.amount, currency);
      a.left = tidy(a.total - a.got, currency);
    },
    list: () =>
      [...map.values()]
        .map((a) => ({ ...a, charges: a.charges.sort((x, y) => y.date.localeCompare(x.date) || y.ref.localeCompare(x.ref)), paid: a.paid.sort((x, y) => y.date.localeCompare(x.date)) }))
        .sort((a, b) => Number(b.open > 0) - Number(a.open > 0) || a.name.localeCompare(b.name, "vi") || a.currency.localeCompare(b.currency)),
  };
}

const userNames = async () => new Map((await db.select({ id: t.users.id, n: t.users.fullName }).from(t.users)).map((x) => [x.id, x.n]));

/** Every Trip Account by job, however far along. */
export async function tripData() {
  try {
    return new Map((await db.select().from(t.tripAccounts)).map((r) => [r.jobId, { status: r.status, data: JSON.parse(r.data) as TripData }]));
  } catch (e) {
    if (missingTable(e)) return new Map<string, { status: string; data: TripData }>();
    throw e;
  }
}
/**
 * Part of a Trip Account's total carried over from earlier voyages, in its own currency. The AGY list holds the
 * total of the last approved version, so that version counts even while the Trip Account is open for changes.
 */
export function carriedOver(x: { status: string; data: TripData } | undefined, currency: string) {
  const v = x?.data.versions?.[0];
  if (!x || (!v && x.status !== "APPROVED") || (v?.currency ?? x.data.currency) !== currency) return 0;
  const n = v?.carried ?? convert(x.data.outstanding, x.data.outstandingCurrency ?? "USD", x.data.currency, x.data.fx) ?? 0;
  return currency === "USD" ? n / 100 : n;
}
/** What a voyage cost by section, when that adds up to the amount on the AGY list. */
function tripLines(x: { status: string; data: TripData } | undefined, currency: Cur, amount: number, vi: boolean): InvoiceLine[] {
  const v = x?.data.versions?.[0];
  if (!x || (v?.currency ?? x.data.currency) !== currency) return [];
  const now = tripTotals(x.data),
    parts = v?.parts ?? (x.status === "APPROVED" ? { PORT: now.port, CARGO: now.cargo, VESSEL: now.vessel, AGENCY: now.agency } : null);
  if (!parts) return [];
  const names = { ...SECTIONS, AGENCY: ["Phí đại lý", "Agency Fee"] },
    lines = (["PORT", "CARGO", "VESSEL", "AGENCY"] as const).filter((k) => parts[k]).map((k) => ({ text: vi ? names[k][0] : names[k][1], amount: currency === "USD" ? parts[k] / 100 : parts[k] }));
  return tidy(lines.reduce((n, y) => n + y.amount, 0), currency) === amount ? lines : [];
}
export const invoiceLines = (json: string | undefined): InvoiceLine[] => (json ? (JSON.parse(json) as InvoiceLine[]) : []);

/** `all`: every department's jobs, for a client's balance that must be complete whoever asks; callers show nothing else of it. */
export async function loadReceivables(u: CurrentUser, vi: boolean, all = false): Promise<Accounts> {
  const agency = all || canByCode(u, "AGENCY", "VIEW");
  const [every, allowed, records, calls, trips, customers, payments, users, details, dues, books] = await Promise.all([
    db.select().from(t.jobs),
    all ? null : portfolio(u),
    db.select().from(t.records),
    agency ? db.select().from(t.agencyCalls) : [],
    tripData(),
    db.select().from(t.customers),
    loadPayments(),
    userNames(),
    loadInvoiceDetails(),
    loadDueDates(),
    loadBooks(),
  ]);
  const jobs = allowed ?? every;
  const l = (a: string, b: string) => (vi ? a : b);
  const out = collect();
  const customerOf = (id: string | null | undefined) => customers.find((c) => c.id === id && c.id !== "pending-client");
  const byName = (s: string | null) => (s ? customers.find((c) => c.id !== "pending-client" && [c.name, c.shortName].some((n) => nameKey(n) === nameKey(s))) : undefined);
  const who = (c: (typeof customers)[number] | undefined, name: string | null) =>
    c ? { id: c.id, name: c.name, short: c.shortName, profile: "/customers/" + c.id } : { id: "ten:" + nameKey(name ?? ""), name: name || l("Chưa có khách hàng", "No client yet"), short: name ?? "" };
  const paidFor = (type: string, id: string) => (payments ?? []).filter((p) => p.targetType === type && p.targetId === id).map((p) => fromPayment(p, users, vi, books));
  const byCode = new Map(jobs.map((j) => [j.code, j])),
    byId = new Map(jobs.map((j) => [j.id, j])),
    owner = new Map(every.map((j) => [j.code, j.customerId]));

  for (const c of calls) {
    const paid = [
      ...(c.advanceAmount ? [older(c.id + "a", c.advanceDate ?? "", c.advanceAmount, l("Tạm ứng (danh sách AGY)", "Advance (AGY list)"))] : []),
      ...(c.payment1Amount ? [older(c.id + "1", c.payment1Date ?? "", c.payment1Amount, l("Thanh toán lần 1 (danh sách AGY)", "Payment 1 (AGY list)"))] : []),
      ...(c.payment2Amount ? [older(c.id + "2", c.payment2Date ?? "", c.payment2Amount, l("Thanh toán lần 2 (danh sách AGY)", "Payment 2 (AGY list)"))] : []),
      ...paidFor("call", c.id),
    ];
    const j = byCode.get(c.ref);
    if (c.tripAccount === null && !paid.length && !j) continue;
    const trip = j && trips.get(j.id);
    const notes: string[] = [];
    // an earlier balance printed on the Trip Account is owed on its own Ref already
    const carried = c.tripAccount === null ? 0 : carriedOver(trip, c.currency),
      amount = tidy((c.tripAccount ?? 0) - carried, c.currency);
    if (carried) notes.push(l(`Trip Account ghi ${cash(c.tripAccount!, c.currency)}, gồm ${cash(carried, c.currency)} dư nợ kỳ trước. Phần này không tính lại ở đây.`, `The Trip Account says ${cash(c.tripAccount!, c.currency)}, including ${cash(carried, c.currency)} owed from before. That part isn't counted again here.`));
    if (trip && trip.data.currency === c.currency) {
      const said = tripTotals(trip.data).remitted / (c.currency === "USD" ? 100 : 1),
        got = paid.reduce((n, p) => n + p.amount, 0);
      if (said > got + 0.004) notes.push(l(`Trip Account ghi đã nhận ${cash(said, c.currency)}, ở đây mới có ${cash(got, c.currency)}`, `The Trip Account says ${cash(said, c.currency)} was received; only ${cash(got, c.currency)} is recorded here`));
    }
    out.add(who(customerOf(owner.get(c.ref)) ?? byName(c.owner), c.owner), c.currency, {
      key: "call:" + c.id,
      date: c.departureDate ?? c.arrivalDate ?? dayOf(c.createdAt),
      ref: c.ref,
      href: j ? "/jobs/" + j.id : `/agy?year=${c.year}&q=${encodeURIComponent(c.ref)}`,
      title: "Trip Account",
      sub: c.vesselName,
      amount,
      service: "AGY",
      vessel: c.vesselName,
      due: dues?.get("call:" + c.id) ?? "",
      jobHref: j && "/jobs/" + j.id,
      lines: tripLines(trip, c.currency, amount, vi),
      pdf: c.tripAccountPdf ? { href: "/api/trip-accounts/" + c.id, name: tripAccountName(c) } : undefined,
      noTa: c.tripAccount === null,
      notes,
      paid,
    });
  }
  for (const r of records) {
    const j = byId.get(r.jobId ?? "");
    if (!j || r.kind !== "invoice" || r.state !== "issued") continue;
    const d = details?.get(r.id);
    out.add(who(customerOf(r.customerId) ?? customerOf(j.customerId), null), d?.currency ?? "VND", {
      key: "inv:" + r.id,
      date: d?.issuedOn ?? dayOf(r.createdAt),
      ref: j.code,
      href: "/jobs/" + j.id,
      title: `${l("Hóa đơn", "Invoice")} ${r.title}`,
      sub: j.vesselName || j.title,
      amount: d?.amount ?? r.amount ?? 0,
      service: j.service ?? "",
      vessel: j.vesselName || j.title,
      due: r.date ?? "",
      jobHref: "/jobs/" + j.id,
      lines: invoiceLines(d?.lines),
      notes: r.date ? [`${l("Hạn", "Due")} ${r.date.split("-").reverse().join("/")}`] : [],
      paid: [...records.filter((x) => x.sourceId === r.id && x.state === "posted").map((x) => older(x.id, x.date || dayOf(x.createdAt), x.amount ?? 0, l("Thu", "Received"), x.note ?? "")), ...paidFor("inv", r.id)],
    });
  }
  for (const p of payments ?? []) if (p.targetType === "cus") out.free(p.targetId!.startsWith("ten:") ? { id: p.targetId!, name: p.party, short: p.party } : who(customerOf(p.targetId), p.party), p.currency, fromPayment(p, users, vi, books));
  return { accounts: out.list().filter((a) => a.total || a.got), ready: payments !== null, partial: !agency };
}

/** What a client owed on everything but one voyage, and what came in for that voyage: for its Trip Account. */
export async function balanceBefore(u: CurrentUser, customerId: string, ref: string, currency: Cur) {
  const mine = (await loadReceivables(u, true, true)).accounts.filter((a) => a.id === customerId),
    a = mine.find((x) => x.currency === currency);
  // an advance for another voyage waits for that voyage's own Trip Account
  const others = (a?.charges ?? []).filter((c) => c.ref !== ref && !c.noTa).reduce((n, c) => n + c.left, 0);
  return { owed: tidy(others - (a?.free ?? 0), currency), received: mine.flatMap((x) => x.paid.filter((p) => p.ref === ref && p.charge.startsWith("call:")).map((p) => ({ id: "p-" + p.id, date: p.date, amount: p.amount, currency: x.currency }))) };
}

/** Lines of a stock purchase with their price on the day. */
export async function purchaseCost(ids?: string) {
  const [lines, extra] = await Promise.all([ids ? db.select().from(t.stockLines).where(eq(t.stockLines.moveId, ids)) : db.select().from(t.stockLines), loadStockCosts()]);
  const map = new Map<string, typeof lines>();
  for (const x of lines) map.set(x.moveId, [...(map.get(x.moveId) ?? []), x]);
  return (moveId: string) => {
    const own = map.get(moveId) ?? [];
    const goods = own.reduce((n, x) => n + Math.round(x.qty * (x.price ?? 0)), 0);
    return { lines: own, goods, extra: extra.get(moveId) ?? 0, total: goods + (extra.get(moveId) ?? 0), unpriced: own.some((x) => x.price === null) };
  };
}
export const orderName = (e: Pick<StockEntry, "orderNo" | "ref">, vi: boolean) => (e.orderNo ? (/^\d+$/.test(e.orderNo) ? `${vi ? "Đơn" : "Order"} ${e.orderNo}` : e.orderNo) : e.ref);

export async function loadPayables(u: CurrentUser, vi: boolean): Promise<Accounts & { /** supplier expenses still to be approved, by account */ waiting: Map<string, number> }> {
  const [jobs, records, expenses, stock, cost, vendors, payments, users, entries, books] = await Promise.all([portfolio(u), db.select().from(t.records), listExpenses(u), loadStock(), purchaseCost(), loadVendors(), loadPayments(), userNames(), loadVendorEntries(), loadBooks()]);
  const l = (a: string, b: string) => (vi ? a : b);
  const out = collect();
  const who = (name: string | null) => {
    const v = findVendor(vendors ?? [], name);
    return v ? { id: v.id, name: v.name, short: vendorLabel(v), profile: "/vendors/" + v.id } : { id: "ten:" + nameKey(name ?? ""), name: name || l("Chưa ghi nhà cung cấp", "No supplier given"), short: name ?? "" };
  };
  const paidFor = (type: string, id: string) => (payments ?? []).filter((p) => p.targetType === type && p.targetId === id).map((p) => fromPayment(p, users, vi, books));
  const waiting = new Map<string, number>();
  for (const e of expenses) {
    if (e.paidBy !== "SUPPLIER") continue;
    const w = who(e.merchant);
    if (e.status === "SUBMITTED") waiting.set(w.id, (waiting.get(w.id) ?? 0) + 1);
    if (e.status !== "APPROVED") continue;
    const paid = paidFor("exp", e.id);
    out.add(w, "VND", {
      key: "exp:" + e.id,
      date: e.expenseDate,
      ref: chargedText(e, vi),
      title: e.invoiceNo ? `${l("HĐ", "Inv.")} ${e.invoiceNo}` : e.ref,
      sub: e.title,
      amount: e.amountVnd,
      notes: [],
      paid: paid.length ? paid : e.supplierPaidAt ? [older(e.id, dayOf(e.supplierPaidAt), e.amountVnd, l("Đã trả", "Paid"))] : [],
    });
  }
  for (const e of stock?.entries ?? []) {
    if (e.type !== "IN" || !e.done || !e.party) continue;
    const c = cost(e.id);
    out.add(who(e.party), "VND", {
      key: "nk:" + e.id,
      date: e.date,
      ref: `${l("Nhập", "Into")} ${placeName(e.to, vi).toLowerCase()}`,
      title: orderName(e, vi),
      sub: e.lines.map((x) => `${x.qty.toLocaleString("vi-VN")} ${x.unit} ${x.name}`).join(", "),
      amount: c.total,
      unpriced: c.unpriced,
      notes: c.unpriced ? [l("Có vật tư chưa có đơn giá", "Some materials have no price")] : [],
      paid: paidFor("nk", e.id),
    });
  }
  const byId = new Map(jobs.map((j) => [j.id, j]));
  for (const r of records) {
    const j = byId.get(r.jobId ?? "");
    if (!j || r.kind !== "expense" || r.state !== "approved") continue;
    out.add(who(r.title), "VND", {
      key: "rec:" + r.id,
      date: dayOf(r.createdAt),
      ref: j.code,
      href: "/jobs/" + j.id,
      title: r.title,
      sub: r.note ?? "",
      amount: r.amount ?? 0,
      notes: [],
      paid: [...records.filter((x) => x.sourceId === r.id && x.state === "posted").map((x) => older(x.id, x.date || dayOf(x.createdAt), x.amount ?? 0, l("Chi", "Paid"), x.note ?? "")), ...paidFor("rec", r.id)],
    });
  }
  for (const e of entries ?? []) {
    const j = byId.get(e.jobId ?? ""),
      v = (vendors ?? []).find((x) => x.id === e.vendor);
    out.add(who(v?.name ?? e.party), "VND", {
      key: "ent:" + e.id,
      date: e.date,
      ref: j?.code ?? "",
      href: j && "/jobs/" + j.id,
      title: ENTRY[e.kind][vi ? 0 : 1],
      sub: e.note ?? "",
      amount: e.amountVnd,
      entry: e.kind,
      notes: [],
      paid: paidFor("ent", e.id),
    });
  }
  for (const p of payments ?? [])
    if (p.targetType === "ven") {
      const v = (vendors ?? []).find((x) => x.id === p.targetId);
      out.free(v ? who(v.name) : { id: p.targetId!, name: p.party, short: p.party }, "VND", fromPayment(p, users, vi, books));
    }
  return { accounts: out.list(), ready: payments !== null, partial: false, waiting };
}
