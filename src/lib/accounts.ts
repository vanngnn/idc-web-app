/** What clients owe and what suppliers are owed. Shared by server and client. */
import { vnd } from "./finance";

export type Cur = "USD" | "VND";
export type Side = "IN" | "OUT";

/** One debt: a Trip Account or invoice of a client, an invoice or stock purchase of a supplier. */
export type Charge = {
  /** "call:…", "inv:…", "exp:…", "nk:…" or "rec:…" */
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
  /** a purchase whose materials have no price yet */
  unpriced?: boolean;
  notes: string[];
};
export type Paid = {
  id: string;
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
export type Account = { id: string; name: string; short: string; currency: Cur; /** its page in the partner directory */ profile?: string; charges: Charge[]; paid: Paid[]; total: number; got: number; left: number; open: number };

export const tidy = (n: number, c: Cur) => (c === "USD" ? Math.round(n * 100) / 100 : Math.round(n));
export const cash = (n: number, c: string, vi = true) => (c === "USD" ? `${n.toLocaleString(vi ? "vi-VN" : "en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} USD` : vnd(n));
/** Totals of several currencies are shown next to each other, never added up. */
export function perCurrency<T extends { currency: string }>(rows: T[], f: (x: T) => number, vi: boolean) {
  const sums = new Map<string, number>([["VND", 0]]);
  for (const x of rows) sums.set(x.currency, (sums.get(x.currency) ?? 0) + f(x));
  const shown = [...sums].filter(([, n]) => Math.abs(n) > 0.004);
  return (shown.length ? shown : [["VND", 0] as const]).map(([c, n]) => cash(n, c, vi).replace(/ /g, "\u00a0")).join(" · ");
}

export type Movement = { key: string; date: string; ref: string; text: string; charge: number; paid: number; balance: number };
/** Debts and payments in order of date with the running balance. Undated ones come first. */
export function movements(a: Account): Movement[] {
  const rows = [
    ...a.charges.filter((c) => c.amount).map((c) => ({ key: c.key, date: c.date, ref: c.ref, text: [c.title, c.sub].filter(Boolean).join(" · "), charge: c.amount, paid: 0 })),
    ...a.paid.map((p) => ({ key: "p" + p.id, date: p.date, ref: p.ref, text: [p.what, p.account || p.method, p.reference, p.note].filter(Boolean).join(" · "), charge: 0, paid: p.amount })),
  ].sort((x, y) => x.date.localeCompare(y.date) || y.charge - x.charge);
  let balance = 0;
  return rows.map((r) => ({ ...r, balance: (balance = tidy(balance + r.charge - r.paid, a.currency)) }));
}
/** Statement of a period: what was owed before it, what happened, what is owed after it. */
export function statement(a: Account, from: string, to: string) {
  const all = movements(a);
  const before = all.filter((m) => m.date < from),
    rows = all.filter((m) => m.date >= from && m.date <= to);
  const opening = before.at(-1)?.balance ?? 0;
  return { opening, rows, charged: tidy(rows.reduce((n, m) => n + m.charge, 0), a.currency), paid: tidy(rows.reduce((n, m) => n + m.paid, 0), a.currency), closing: rows.at(-1)?.balance ?? opening };
}
export const accountHref = (side: Side, a: Pick<Account, "id" | "currency">, more: Record<string, string> = {}) =>
  `/${side === "IN" ? "receivable" : "payable"}/${encodeURIComponent(a.id)}?${new URLSearchParams({ cur: a.currency, ...more })}`;
