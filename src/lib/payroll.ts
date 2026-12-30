/** Payroll months: names, the usual weeks and dates, and the shape of a row. Shared by pages and forms. */
import { earlier, weekOf, type Week } from "./weekReport";

export const isMonth = (m: unknown): m is string => typeof m === "string" && /^20\d\d-(0[1-9]|1[0-2])$/.test(m);
export const stepMonth = (m: string, by: number) => new Date(Date.UTC(Number(m.slice(0, 4)), Number(m.slice(5)) - 1 + by, 1)).toISOString().slice(0, 7);
export const monthName = (m: string, vi: boolean) => `${vi ? "Tháng" : "Month"} ${m.slice(5)}/${m.slice(0, 4)}`;
/** The usual transfer days: the 15th and the 30th, or the last day of February. */
export const usualDates = (m: string) => [`${m}-15`, `${m}-${String(Math.min(30, new Date(Date.UTC(Number(m.slice(0, 4)), Number(m.slice(5)), 0)).getUTCDate())).padStart(2, "0")}`];
/** The usual weeks: those that ended since the last transfer of the month before. */
export function usualWeeks(m: string): Week[] {
  const [, from] = usualDates(stepMonth(m, -1)),
    [, to] = usualDates(m),
    out: Week[] = [];
  let w = weekOf(to);
  if (w.end > to) w = earlier(w, 1);
  for (; w.end > from; w = earlier(w, 1)) out.unshift(w);
  return out;
}
/** Weeks to choose from: the usual ones, one more on each side, and whatever is chosen already. */
export function weekChoices(m: string, chosen: Week[]): Week[] {
  const usual = usualWeeks(m),
    all = new Map([earlier(usual[0], 1), ...usual, earlier(usual.at(-1)!, -1), ...chosen].map((w) => [w.key, w]));
  return [...all.values()].sort((a, b) => a.key.localeCompare(b.key));
}

export type PayrollReport = { week: Week; cost: number; ctp: number; waiting: number; sections: string[] };
export type PayrollEntry = { id: string; /** a payroll payment, a reimbursement (RMB) or an advance topped up */ kind: "PAYROLL" | "REIMB" | "TOPUP"; date: string; text: string; /** of this month's salary */ salary: number; /** of this month's expenses */ expense: number; amount: number; /** key of its transaction; "" when no money moved */ move: string };
export type PayrollRow = {
  id: string; name: string;
  /** on this month's list */
  listed: boolean;
  salary: number; bonus: number;
  ctp: number; cost: number;
  /** what they are entitled to: salary, bonus, CTP and costs */
  gross: number;
  /** costs already covered by an advance */
  advance: number;
  paid: number;
  /** > 0 still to be paid, < 0 to be settled back */
  left: number;
  /** the two parts a payment can cover */
  salaryLeft: number; expenseLeft: number;
  /** spent above an advance: settled on the advance's own page */
  over: number;
  /** advance money not accounted for yet; not taken off */
  held: number;
  /** sent and not approved yet, so not counted */
  waiting: number;
  reports: PayrollReport[]; history: PayrollEntry[];
};
export const stateOf = (r: Pick<PayrollRow, "left" | "gross" | "paid">) => (r.left > 0 ? "DUE" : r.left < 0 ? "BACK" : r.gross || r.paid ? "PAID" : "NONE");
export const PAYROLL_STATE = {
  DUE: ["Còn phải trả", "Still to pay", "bg-orange-100 text-orange-800 dark:bg-orange-950 dark:text-orange-300"],
  BACK: ["Cần quyết toán lại", "To settle", "bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300"],
  PAID: ["Đã thanh toán đủ", "Fully paid", "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300"],
  NONE: ["Chưa có dữ liệu", "Nothing yet", "bg-slate-200 text-slate-700 dark:bg-slate-700 dark:text-slate-200"],
} as const;
export const totals = (rows: PayrollRow[]) => {
  const sum = (f: (r: PayrollRow) => number) => rows.reduce((n, r) => n + f(r), 0);
  return { salary: sum((r) => r.salary), bonus: sum((r) => r.bonus), pay: sum((r) => r.salary + r.bonus), ctp: sum((r) => r.ctp), cost: sum((r) => r.cost), gross: sum((r) => r.gross), advance: sum((r) => r.advance), paid: sum((r) => r.paid), left: sum((r) => r.left), due: sum((r) => Math.max(0, r.left)), back: sum((r) => Math.max(0, -r.left)) };
};
/** 5.545.060 / -4.960.000 / – */
export const plain = (n: number) => (n ? n.toLocaleString("vi-VN") : "–");
