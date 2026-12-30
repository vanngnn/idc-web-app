/** What clients owe and what suppliers are owed. Shared by server and client. */
import { vnd } from "./finance";

export type Cur = "USD" | "VND";
export type Side = "IN" | "OUT";
/** Key of what is paid without saying for which Ref. */
export const FREE = "free";
/** Key of money paid before anything is owed: "adv", or "adv:" and the job it is meant for. */
export const ADVANCE = "adv";

/** One line of an invoice or a Trip Account, in its currency. */
export type InvoiceLine = { text: string; amount: number };

/** One debt: a Trip Account or invoice of a client, an invoice or stock purchase of a supplier. */
export type Charge = {
  /** "call:…", "inv:…", "exp:…", "nk:…", "rec:…" or "ent:…" */
  key: string;
  date: string;
  /** job the debt belongs to, or where the goods went */
  ref: string;
  href?: string;
  title: string;
  sub: string;
  amount: number;
  paid: number;
  left: number;
  /** money came in before the Trip Account was made */
  noTa?: boolean;
  /** not a bill: the balance brought forward, a correction or money given back by a vendor */
  entry?: "OPENING" | "ADJUST" | "REFUND";
  /** a purchase whose materials have no price yet */
  unpriced?: boolean;
  /** what a client's debt belongs to */
  service?: string;
  vessel?: string;
  due?: string;
  jobHref?: string;
  lines?: InvoiceLine[];
  pdf?: { href: string; name: string };
  notes: string[];
};
export type Paid = {
  id: string;
  /** payments made together; empty when entered elsewhere */
  batch: string;
  /** money not given to any Ref yet; `charge` is empty then */
  free?: boolean;
  /** free money paid before anything was owed: the Ref it is meant for, "" when none */
  advance?: string;
  how?: "BANK" | "CASH" | "DIRECT";
  /** a client paid the vendor straight away: no company money moved */
  direct?: boolean;
  /** when it was recorded, ISO */
  at: string;
  charge: string;
  date: string;
  ref: string;
  amount: number;
  /** what kind of payment, when it was entered elsewhere */
  what: string;
  method: string;
  account: string;
  reference: string;
  note: string;
  by: string;
  /** entered on these pages, so it can be removed here */
  removable: boolean;
};
export type Account = { id: string; name: string; short: string; currency: Cur; /** its page in the partner directory */ profile?: string; charges: Charge[]; paid: Paid[]; total: number; got: number; left: number; open: number; /** paid and not given to a Ref yet, advances included */ free?: number; /** the part of `free` paid before anything was owed */ prepaid?: number };

/** What of an unallocated payment can still go to a Ref: money given back since is no longer there. */
export const stillFree = (a: Account, p: Paid) => (p.free ? Math.max(0, Math.min(p.amount, tidy(p.advance !== undefined ? (a.prepaid ?? 0) : (a.free ?? 0) - (a.prepaid ?? 0), a.currency))) : 0);

export const tidy = (n: number, c: Cur) => (c === "USD" ? Math.round(n * 100) / 100 : Math.round(n));
/** $1,234.50 or 1.234.567 ₫ */
export function cash(n: number, c: string, _vi = true) {
  if (c !== "USD") return vnd(n);
  const x = tidy(n, "USD") || 0;
  return (x < 0 ? "−" : "") + "$" + Math.abs(x).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}
/** Totals of several currencies are shown next to each other, never added up. */
export function perCurrency<T extends { currency: string }>(rows: T[], f: (x: T) => number, vi: boolean) {
  const sums = new Map<string, number>([["VND", 0]]);
  for (const x of rows) sums.set(x.currency, (sums.get(x.currency) ?? 0) + f(x));
  const shown = [...sums].filter(([, n]) => Math.abs(n) > 0.004);
  return (shown.length ? shown : [["VND", 0] as const]).map(([c, n]) => cash(n, c, vi).replace(/ /g, "\u00a0")).join(" · ");
}

export const accountHref = (a: Pick<Account, "id" | "currency">, more: Record<string, string> = {}) => `/receivable/${encodeURIComponent(a.id)}?${new URLSearchParams({ cur: a.currency, ...more })}`;
export const refHref = (ref: string, currency: string) => `/receivable/ref/${encodeURIComponent(ref)}?cur=${currency}`;
export const payHref = (a: Pick<Account, "id" | "currency">, more: Record<string, string> = {}) => `/receivable/pay?${new URLSearchParams({ customer: a.id, cur: a.currency, ...more })}`;

export type RefState = "UNPAID" | "PART" | "PAID" | "OVERDUE" | "ADVANCE";
export const REF_STATE: Record<RefState, [vi: string, en: string, tone: string]> = {
  UNPAID: ["Chưa thu", "Unpaid", "bg-orange-100 text-orange-800 dark:bg-orange-950 dark:text-orange-300"],
  PART: ["Thu một phần", "Part paid", "bg-sky-100 text-sky-800 dark:bg-sky-950 dark:text-sky-300"],
  PAID: ["Đã thu đủ", "Paid", "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300"],
  OVERDUE: ["Quá hạn", "Overdue", "bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300"],
  ADVANCE: ["Tạm ứng, chưa có TA", "Advance, no TA yet", "bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300"],
};
/** All a client owes on one Ref in one currency. */
export type RefDebt = { id: string; ref: string; vessel: string; service: string; agency: boolean; accountId: string; client: string; clientName: string; currency: Cur; date: string; due: string; doc: string; total: number; paid: number; left: number; state: RefState; charges: Charge[] };
export function refDebts(a: Account, today: string): RefDebt[] {
  const by = new Map<string, Charge[]>();
  for (const c of a.charges) by.set(c.ref, [...(by.get(c.ref) ?? []), c]);
  return [...by].flatMap(([ref, charges]) => {
    const sum = (k: "amount" | "paid") => tidy(charges.reduce((n, c) => n + c[k], 0), a.currency);
    const total = sum("amount"),
      paid = sum("paid"),
      left = tidy(total - paid, a.currency),
      service = charges[0].service ?? "";
    if (!total && !paid) return [];
    const due = charges.filter((c) => c.left > 0 && c.due).map((c) => c.due!).sort()[0] ?? "";
    const state: RefState = !total ? "ADVANCE" : left <= 0 ? "PAID" : due && due < today ? "OVERDUE" : paid > 0 ? "PART" : "UNPAID";
    return [{ id: [a.id, a.currency, ref].join("|"), ref, vessel: charges[0].vessel ?? "", service, agency: service === "AGY", accountId: a.id, client: a.short || a.name, clientName: a.name, currency: a.currency, date: charges.map((c) => c.date).sort().at(-1)!, due, doc: [...new Set(charges.map((c) => (c.key.startsWith("call:") ? "Trip Account" : "Invoice")))].join(" + "), total, paid, left, state, charges }];
  }).sort((x, y) => y.date.localeCompare(x.date) || y.ref.localeCompare(x.ref));
}

/** A debt someone can choose to settle. */
export type Debt = { key: string; date: string; ref: string; sub: string; service: string; left: number; /** no Trip Account yet: takes any amount, as an advance */ noTa?: boolean };
/** What is still owed on an account, oldest first. */
export const debtsOf = (a: Pick<Account, "charges">): Debt[] =>
  a.charges
    .filter((c) => c.left > 0 || c.noTa)
    .map((c) => ({ key: c.key, date: c.date, ref: c.ref || c.title, sub: c.key.startsWith("call:") || c.key.startsWith("inv:") ? [c.vessel, c.title].filter(Boolean).join(" · ") : [c.ref && c.title, c.sub].filter(Boolean).join(" · "), service: c.service ?? "", left: c.left, noTa: c.noTa }))
    .sort((x, y) => Number(!!x.noTa) - Number(!!y.noTa) || x.date.localeCompare(y.date) || x.ref.localeCompare(y.ref));
