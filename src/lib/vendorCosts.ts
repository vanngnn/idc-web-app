/** Vendor bills line by line, one line per Ref (Phải trả → Vendor). Shared by server and client. */

export type BillState = "UNPAID" | "PARTIAL" | "PAID" | "PENDING" | "INCOMPLETE";
export const BILL_STATE: Record<BillState, [string, string, string]> = {
  UNPAID: ["Chưa trả", "Unpaid", "bg-orange-100 text-orange-800 dark:bg-orange-950 dark:text-orange-300"],
  PARTIAL: ["Trả một phần", "Partly paid", "bg-sky-100 text-sky-800 dark:bg-sky-950 dark:text-sky-300"],
  PAID: ["Đã trả", "Paid", "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300"],
  PENDING: ["Chờ duyệt", "Pending approval", "bg-slate-200 text-slate-700 dark:bg-slate-700 dark:text-slate-200"],
  INCOMPLETE: ["Chưa đủ", "Incomplete", "bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300"],
};
/** The figures of one line, as in the spreadsheet. */
export type LineFigures = { qty: number | null; unit: string; price: number | null; /** handling and transport */ extra: number; /** percent on top of goods and handling */ vat: number };
/** Null until quantity and price are both known. */
export const lineTotal = (x: Omit<LineFigures, "unit">) => (x.qty === null || x.price === null ? null : Math.round((Math.round(x.qty * x.price) + x.extra) * (1 + x.vat / 100)));
/** What the line form needs to change a saved line. */
export type LineEdit = { target: string; vendor: string; invoiceNo: string; material: string; place: "KHO" | "DO"; /** came in on a stock slip, so material and Ref are fixed */ slip: boolean; /** its cost already counts, so it can't go back to incomplete */ booked: boolean };
/** AGY, CC, DN, SPP; "NK" went into stock, "CHUNG" is a company cost. */
export type VendorCost = LineFigures & {
  id: string;
  /** null when it can only be changed on its own page */
  edit: LineEdit | null;
  /** the bill it belongs to: "exp:…", "nk:…" or "rec:…" */
  bill: string;
  href: string;
  date: string;
  jobId: string | null;
  ref: string;
  vessel: string;
  service: string;
  vendorId: string;
  vendor: string;
  vendorCode: string;
  what: string;
  /** invoice number or the like */
  doc: string;
  amount: number;
  paid: number;
  left: number;
  state: BillState;
  due: string;
  notes: string[];
};
export type CostFilter = { /** days, YYYY-MM-DD; empty = no limit */ from: string; to: string; q: string; vendor: string; service: string; state: string };

/** Search text without accents, so "ha noi" finds "Hà Nội". */
export const plainText = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/gi, "d").toLowerCase();
export function filterVendorCosts(rows: VendorCost[], f: CostFilter) {
  const words = plainText(f.q).split(/\s+/).filter(Boolean);
  return rows.filter((r) => {
    if ((f.from && r.date < f.from) || (f.to && r.date > f.to)) return false;
    if ((f.vendor && r.vendorId !== f.vendor) || (f.service && r.service !== f.service) || (f.state && r.state !== f.state)) return false;
    const text = words.length ? plainText([r.ref, r.vessel, r.vendor, r.vendorCode, r.what, r.doc].join(" ")) : "";
    return words.every((w) => text.includes(w));
  });
}
const iso = (y: number, m: number, d: number) => new Date(Date.UTC(y, m, d)).toISOString().slice(0, 10);
export const monthEnd = (day: string) => iso(Number(day.slice(0, 4)), Number(day.slice(5, 7)), 0);
/** Monday and Sunday of the week. */
export function weekDays(day: string) {
  const [y, m, d] = day.split("-").map(Number),
    monday = d - ((new Date(Date.UTC(y, m - 1, d)).getUTCDay() + 6) % 7);
  return [iso(y, m - 1, monday), iso(y, m - 1, monday + 6)];
}
/** A day, or a whole month from an older link. */
const day = (v: string | undefined, end = false) => {
  if (/^20\d\d-(0[1-9]|1[0-2])$/.test(v ?? "")) return end ? monthEnd(v + "-01") : v + "-01";
  return /^20\d\d-\d\d-\d\d$/.test(v ?? "") && !Number.isNaN(Date.parse(v!)) ? v! : "";
};
const back = (today: string, n: number) => new Date(Date.UTC(Number(today.slice(0, 4)), Number(today.slice(5, 7)) - 1 - n, 1)).toISOString().slice(0, 7);
export const monthsBack = (today: string, n: number) => back(today, n);
/** The filter in the address. Without a period it is this month and the one before; "all" lifts the limit. */
export function readFilter(p: Record<string, string | undefined>, today: string): CostFilter {
  const all = p.from === "all",
    set = day(p.from) || day(p.to);
  return { from: all ? "" : set ? day(p.from) : back(today, 1) + "-01", to: all ? "" : set ? day(p.to, true) : monthEnd(today), q: (p.q ?? "").slice(0, 100), vendor: p.vendor ?? "", service: p.service ?? "", state: p.state ?? "" };
}
export function writeFilter(f: CostFilter) {
  const p = new URLSearchParams();
  if (!f.from && !f.to) p.set("from", "all");
  for (const [k, v] of Object.entries(f)) if (v) p.set(k, v);
  return p.toString();
}
/** What counts: a bill still to be approved or completed isn't owed yet. */
export const costTotals = (rows: VendorCost[]) => rows.filter((r) => r.state !== "PENDING").reduce((s, r) => ({ amount: s.amount + r.amount, left: s.left + r.left }), { amount: 0, left: 0 });

export type VendorBalance = { id: string; name: string; code: string; href: string; total: number; paid: number; left: number; /** nothing left to pay */ settled: boolean };
