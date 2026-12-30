/** Weekly expense reports (Schedule Report): weeks and columns. Shared by pages, forms and the Excel file. */
import { TEMPLATE, type Field } from "./expenseTemplates";

const DAY = 86400000;
const iso = (n: number) => new Date(n).toISOString().slice(0, 10);

/** Report weeks run Friday to Thursday; the Thursday gives the week its number (18/12–24/12/2026 is week 52). */
export type Week = { key: string; no: number; year: number; start: string; end: string };
export function weekOf(day: string): Week {
  const d = Date.parse(day + "T00:00:00Z"),
    end = d + ((4 - new Date(d).getUTCDay() + 7) % 7) * DAY,
    year = new Date(end).getUTCFullYear(),
    no = Math.floor((end - Date.UTC(year, 0, 1)) / DAY / 7) + 1;
  return { key: `${year}-W${String(no).padStart(2, "0")}`, no, year, start: iso(end - 6 * DAY), end: iso(end) };
}
/** The week called "2026-W52", or null. */
export function weekFrom(key: string | null | undefined): Week | null {
  const m = key?.match(/^(20\d\d)-W(\d\d)$/);
  if (!m) return null;
  // week 1 is the one with the year's first Thursday
  const w = weekOf(iso(Date.parse(weekOf(m[1] + "-01-01").end + "T00:00:00Z") + (Number(m[2]) - 1) * 7 * DAY));
  return w.key === key ? w : null;
}
export const earlier = (w: Week, weeks: number) => weekOf(iso(Date.parse(w.end + "T00:00:00Z") - weeks * 7 * DAY));
const dm = (d: string) => d.slice(8, 10) + "/" + d.slice(5, 7);
export const weekName = (w: Week, vi: boolean) => `${vi ? "Tuần" : "Week"} ${w.no} (${dm(w.start)} – ${dm(w.end)})`;
export const weekFull = (w: Week, vi: boolean) => `${vi ? "Tuần" : "Week"} ${w.no} · ${dm(w.start)}–${dm(w.end)}/${w.end.slice(0, 4)}`;

export const SECTIONS = ["AGY", "CC", "DN", "SPP", "OTHER"] as const;
export type Section = (typeof SECTIONS)[number];
/** Section headings, named like the tabs of the entry form. */
export const SECTION_NAME: Record<Section, [string, string]> = { AGY: ["AGENCY", "AGENCY"], CC: ["CREW CHANGE", "CREW CHANGE"], DN: ["DUNNAGE", "DUNNAGE"], SPP: ["SPARE PARTS", "SPARE PARTS"], OTHER: ["CHI PHÍ KHÁC", "OTHER COSTS"] };
/** Amount columns under their headings: exactly the fields of the entry form, so both use the same words. */
export const GROUPS: Record<Section, { name: [string, string]; fields: Field[] }[]> = {
  AGY: TEMPLATE.AGY.groups,
  CC: TEMPLATE.CC.groups,
  DN: TEMPLATE.DN.groups,
  SPP: TEMPLATE.SPP.groups,
  OTHER: [{ name: ["Chi phí", "Costs"], fields: [{ key: "ctp", name: ["CTP", "Travel allowance (CTP)"] }, { key: "extra", name: ["Số tiền", "Amount"] }] }],
};
export const columnsOf = (s: Section) => GROUPS[s].flatMap((g) => g.fields);
/** Where an expense entered by category, not per service, goes. */
const BY_CATEGORY: Partial<Record<Section, Record<string, string>>> = {
  AGY: { port: "site", terminal: "site", customs: "site", immigration: "site", visa: "site" },
  CC: { accommodation: "hotel", taxi: "transfer", vehicle: "transfer", fuel: "transfer", parking: "transfer", immigration: "stampOut" },
  SPP: { shipping: "transport", taxi: "transport", vehicle: "transport", fuel: "transport", customs: "hqTk", port: "portFee", terminal: "portFee" },
};
export const fieldOfCategory = (s: Section, category: string) => (category === "allowance" ? "ctp" : BY_CATEGORY[s]?.[category]);

/** Amounts per column, always adding up to the total: what fits nowhere goes in the last one. */
export function cellsOf(s: Section, total: number, amounts: Record<string, number>): number[] {
  const cells = columnsOf(s).map((c) => amounts[c.key] ?? 0);
  cells[cells.length - 1] += total - cells.reduce((n, x) => n + x, 0);
  return cells;
}

export type ReportLine = {
  key: string;
  expenseId: string;
  expenseRef: string;
  date: string;
  /** spent before the week began */
  late: boolean;
  section: Section;
  jobId: string | null;
  job: string;
  vessel: string;
  /** name of the expense, for dialogs */
  title: string;
  procedure: string;
  notes: string;
  accountNote: string;
  boatRef: string;
  position: string;
  cells: number[];
  amount: number;
  status: string;
  statusNote: string | null;
  /** paid out of the employee's own pocket, so owed back */
  owed: boolean;
  paidBy: string;
  reimbursed: boolean;
  /** repaid so far, also in part */
  repaid: number;
  files: number;
};
export const isUnsent = (x: ReportLine) => x.status === "DRAFT" || x.status === "RETURNED";

export type ReportState = "NONE" | "UNSENT" | "SUBMITTED" | "RETURNED" | "APPROVED" | "PAID" | "REJECTED";
export const REPORT_STATE: Record<ReportState, [string, string, string]> = {
  NONE: ["Chưa nộp", "Not submitted", "bg-slate-200 text-slate-700 dark:bg-slate-700 dark:text-slate-200"],
  UNSENT: ["Chưa gửi", "Not sent", "bg-slate-200 text-slate-700 dark:bg-slate-700 dark:text-slate-200"],
  SUBMITTED: ["Chờ duyệt", "Pending approval", "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300"],
  RETURNED: ["Trả lại", "Returned", "bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300"],
  APPROVED: ["Đã duyệt", "Approved", "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300"],
  PAID: ["Đã hoàn ứng", "Reimbursed", "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300"],
  REJECTED: ["Từ chối", "Rejected", "bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300"],
};

/** Figures of a report. `mine`: the employee's own view, where what is still to be sent counts too. */
export function summary(lines: ReportLine[], mine = false) {
  const counted = lines.filter((x) => x.status === "SUBMITTED" || x.status === "APPROVED" || (mine && isUnsent(x))),
    sum = (f: (x: ReportLine) => boolean) => counted.filter(f).reduce((n, x) => n + x.amount, 0);
  const approved = sum((x) => x.owed && x.status === "APPROVED"),
    paid = counted.reduce((n, x) => n + (x.owed ? x.repaid : 0), 0);
  const has = (s: string) => lines.some((x) => x.status === s);
  const state: ReportState = !lines.length ? "NONE" : mine && lines.some(isUnsent) ? "UNSENT" : has("SUBMITTED") ? "SUBMITTED" : has("RETURNED") ? "RETURNED" : !has("APPROVED") ? "REJECTED" : paid > 0 && paid === approved ? "PAID" : "APPROVED";
  const ctp = counted.reduce((n, x) => n + columnsOf(x.section).reduce((m, c, i) => m + (c.key === "ctp" ? x.cells[i] : 0), 0), 0);
  const total = sum(() => true);
  return { counted, total, ctp, cost: total - ctp, approved, paid, left: approved - paid, notOwed: sum((x) => !x.owed), state };
}

/** What each job cost, largest first. */
export function byRef(lines: ReportLine[]) {
  const map = new Map<string, { key: string; jobId: string | null; ref: string; vessel: string; n: number; total: number }>();
  for (const x of lines) {
    const k = x.jobId ?? "",
      r = map.get(k) ?? { key: k || "none", jobId: x.jobId, ref: x.job, vessel: x.vessel, n: 0, total: 0 };
    r.n++;
    r.total += x.amount;
    map.set(k, r);
  }
  return [...map.values()].sort((a, b) => b.total - a.total || a.ref.localeCompare(b.ref));
}
export const sortLines = (lines: ReportLine[], sort: string) =>
  [...lines].sort((a, b) => (sort === "ref" ? a.job.localeCompare(b.job, undefined, { numeric: true }) : 0) || a.date.localeCompare(b.date) || a.expenseRef.localeCompare(b.expenseRef));
