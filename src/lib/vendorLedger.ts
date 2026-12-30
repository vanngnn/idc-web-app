/** Sổ công nợ of a vendor: bills and payments by date, one line per payment. Shared by server and client. */
import { tidy, type Account, type Charge, type Paid } from "./accounts";

export const ENTRY: Record<NonNullable<Charge["entry"]>, [string, string]> = {
  OPENING: ["Công nợ từ kỳ trước", "Balance brought forward"],
  ADJUST: ["Điều chỉnh công nợ", "Correction"],
  REFUND: ["Vendor hoàn tiền", "Refund from the vendor"],
};
export type LedgerRow = {
  key: string;
  date: string;
  type: "EXPENSE" | "PAYMENT" | NonNullable<Charge["entry"]>;
  /** the bill, or null for a payment */
  charge: Charge | null;
  /** the bills a payment settled */
  parts: Paid[];
  batch: string;
  /** adds to the debt; a payment takes away */
  amount: number;
  balance: number;
};
/** Every movement in order. On one day bills come before payments, and payments in the order they were recorded. */
export function vendorLedger(a: Account): LedgerRow[] {
  const rows: Omit<LedgerRow, "balance">[] = a.charges.filter((c) => c.amount).map((c) => ({ key: c.key, date: c.date, type: c.entry ?? "EXPENSE", charge: c, parts: [], batch: "", amount: c.amount }));
  const batches = new Map<string, Paid[]>();
  for (const p of a.paid) batches.set(p.batch || p.id, [...(batches.get(p.batch || p.id) ?? []), p]);
  for (const [key, parts] of batches) rows.push({ key: "p" + key, date: parts[0].date, type: "PAYMENT", charge: null, parts, batch: parts[0].batch, amount: -parts.reduce((n, p) => n + p.amount, 0) });
  const rank = (r: (typeof rows)[number]) => (r.type === "OPENING" ? 0 : r.charge ? 1 : 2);
  rows.sort((x, y) => x.date.localeCompare(y.date) || rank(x) - rank(y) || (x.parts[0]?.at ?? "").localeCompare(y.parts[0]?.at ?? ""));
  let balance = 0;
  return rows.map((r) => ({ ...r, balance: (balance = tidy(balance + r.amount, a.currency)) }));
}
/** Số dư đầu kỳ + phát sinh ± điều chỉnh − thanh toán = số dư cuối kỳ. A balance brought forward within the period is part of its opening. */
export function ledgerPeriod(all: LedgerRow[], from: string, to: string) {
  const inside = all.filter((r) => (!from || r.date >= from) && (!to || r.date <= to));
  const opening = all.filter((r) => from && r.date < from).reduce((n, r) => n + r.amount, 0) + inside.filter((r) => r.type === "OPENING").reduce((n, r) => n + r.amount, 0);
  const list = inside.filter((r) => r.type !== "OPENING"),
    sum = (...types: LedgerRow["type"][]) => list.filter((r) => types.includes(r.type)).reduce((n, r) => n + r.amount, 0);
  let balance = opening;
  const rows = list.map((r) => ({ ...r, balance: (balance += r.amount) }));
  return { opening, rows, charged: sum("EXPENSE"), adjusted: sum("ADJUST", "REFUND"), paid: -sum("PAYMENT"), closing: balance };
}
/** One payment: the debt before and after it, and each bill it settled. */
export function paymentDetail(a: Account, batch: string, vi = true) {
  const all = vendorLedger(a),
    at = all.findIndex((r) => r.batch === batch && batch);
  if (at < 0) return null;
  const row = all[at],
    earlier = all.slice(0, at).flatMap((r) => r.parts);
  const parts = row.parts.map((p) => {
    if (p.free) return { charge: { key: "free" + p.id, date: "", ref: "", title: p.advance !== undefined ? (vi ? "Trả trước" : "Paid in advance") + (p.advance && ` · ${p.advance}`) : vi ? "Chưa phân bổ vào Ref" : "Not given to a Ref yet", sub: "", amount: 0, paid: 0, left: 0, notes: [] } as Charge, before: p.amount, paid: p.amount, left: 0 };
    const charge = a.charges.find((c) => c.key === p.charge)!,
      before = charge.amount - earlier.filter((x) => x.charge === p.charge).reduce((n, x) => n + x.amount, 0);
    return { charge, before, paid: p.amount, left: before - p.amount };
  }).sort((x, y) => x.charge.date.localeCompare(y.charge.date) || x.charge.ref.localeCompare(y.charge.ref));
  const jobs = new Map<string, { ref: string; before: number; paid: number; left: number }>();
  for (const p of parts) {
    const ref = p.charge.ref || p.charge.title,
      j = jobs.get(ref) ?? { ref, before: 0, paid: 0, left: 0 };
    jobs.set(ref, { ref, before: j.before + p.before, paid: j.paid + p.paid, left: j.left + p.left });
  }
  return { first: row.parts[0], total: -row.amount, before: row.balance - row.amount, after: row.balance, parts, jobs: [...jobs.values()] };
}
/** "LP26-151, LP26-154 +2" */
export function shortRefs(refs: string[], max = 2) {
  const list = [...new Set(refs.filter(Boolean))];
  return list.slice(0, max).join(", ") + (list.length > max ? ` +${list.length - max}` : "");
}
