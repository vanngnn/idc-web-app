import "server-only";
import { db, t } from "@/db";
import { loadPayables, loadReceivables } from "./accountsServer";
import type { CurrentUser } from "./auth";
import { loadBooks, type Books } from "./books";
import { listExpenses } from "./expenseQueries";
import { newestFirst, type Move } from "./moveFilter";
import { loadPayments } from "./paymentsServer";
import { shortRefs } from "./vendorLedger";
import { loadSlips } from "./vendorLedgerServer";

type New = Pick<Move, "key" | "date" | "dir" | "type" | "who" | "amount"> & Partial<Move>;
/**
 * Every payment in and out, from wherever it was recorded, one line per transfer. Expenses a colleague paid
 * themselves or from an advance are not listed: the company's money moved with the reimbursement or the advance.
 */
export async function loadMoves(u: CurrentUser, vi: boolean): Promise<{ moves: Move[]; ready: boolean; books: Books | null }> {
  const l = (a: string, b: string) => (vi ? a : b);
  const [owed, owing, expenses, payments, repaid, advances, users, slips, books, jobs] = await Promise.all([loadReceivables(u, vi), loadPayables(u, vi), listExpenses(u), loadPayments(), db.select().from(t.reimbursements), db.select().from(t.advances), db.select({ id: t.users.id, n: t.users.fullName }).from(t.users), loadSlips(), loadBooks(), db.select({ id: t.jobs.id, code: t.jobs.code, service: t.jobs.service }).from(t.jobs)]);
  const person = new Map(users.map((x) => [x.id, x.n])),
    serviceOf = new Map(jobs.map((j) => [j.code, j.service ?? "AGY"])),
    accountName = new Map((books?.accounts ?? []).map((a) => [a.id, a.name]));
  const how = (m: string | null) => (m === "CASH" ? l("Tiền mặt", "Cash") : m ? l("Chuyển khoản", "Bank transfer") : "");
  const uniq = (list: (string | null | undefined)[]) => [...new Set(list.filter((x): x is string => !!x))];
  const out: Move[] = [];
  const add = (m: New) => {
    if (!(m.amount > 0)) return;
    const d = books?.details.get(m.key),
      refs = uniq(m.refs ?? []);
    out.push({
      time: "", at: "", code: "", people: [], method: "", bank: true, detail: "", currency: "VND", bankRef: "", removable: false, ...m,
      refs, ref: shortRefs(refs), services: uniq([...(m.services ?? []), ...refs.map((r) => serviceOf.get(r))]),
      ...(d?.time ? { time: d.time } : {}),
      accountId: d?.accountId ?? "", account: accountName.get(d?.accountId ?? "") ?? "", toAccountId: d?.toAccountId ?? "", matched: !!d?.matchedAt,
    });
  };

  const seen = new Map<string, Move["people"][number]>();
  for (const a of owing.accounts) for (const p of a.paid) if (p.direct) seen.set(p.batch, { id: "v:" + a.id, name: a.short || a.name });
  for (const [list, received] of [[owed, true], [owing, false]] as const)
    for (const a of list.accounts) {
      const batches = Map.groupBy(a.paid, (p) => p.batch || p.id);
      for (const [key, together] of batches) {
        const p = together[0];
        if (p.direct && !received) continue;
        const name = a.short || a.name,
          vendor = p.direct ? seen.get(p.batch) : undefined;
        add({
          key, date: p.date, at: p.at, dir: p.direct ? "direct" : received ? "in" : "out", type: p.direct ? "DIRECT" : received ? "CLIENT" : "VENDOR", currency: a.currency, amount: together.reduce((n, x) => n + x.amount, 0),
          code: (p.batch && slips?.get(p.batch)) || (p.batch ? "" : p.reference), who: p.direct ? `${name} → ${vendor?.name ?? p.account}` : name,
          people: [{ id: (received ? "c:" : "v:") + a.id, name }, ...(vendor ? [vendor] : [])],
          refs: together.map((x) => x.ref), services: together.map((x) => a.charges.find((c) => c.key === x.charge)?.service ?? ""),
          method: p.direct ? "" : p.method, bank: !p.direct && p.how !== "CASH", bankRef: p.reference, removable: !!p.batch, side: received ? "IN" : "OUT",
          detail: [p.what, p.direct ? "" : p.account, p.reference, p.note, together.some((x) => x.free && x.advance === undefined) && l("Chưa phân bổ hết vào Ref", "Not all given to Refs yet"), together.some((x) => x.advance !== undefined) && l("Trả trước", "In advance")].filter(Boolean).join(" · "),
        });
      }
    }
  for (const p of payments ?? []) {
    if (p.targetType) continue;
    const inner = !!books?.details.get(p.batch)?.toAccountId;
    add({ key: p.batch, date: p.date, at: new Date(p.createdAt).toISOString(), dir: inner ? "internal" : p.direction === "IN" ? "in" : "out", type: inner ? "INTERNAL" : p.direction === "IN" ? "OTHER_IN" : "OTHER_OUT", currency: p.currency, amount: p.amount, code: slips?.get(p.batch) ?? "", who: p.party, method: how(p.method), bank: p.method !== "CASH", bankRef: p.reference ?? "", detail: [p.account, p.reference, p.note].filter(Boolean).join(" · "), removable: true });
  }
  for (const e of expenses) if (e.status === "APPROVED" && e.paidBy === "COMPANY") add({ key: e.id, date: e.expenseDate, at: new Date(e.createdAt).toISOString(), dir: "out", type: "COMPANY", code: e.ref, who: e.merchant || e.title, detail: e.merchant ? e.title : "", refs: e.lines.map((x) => x.serviceCode ?? x.masterCode), amount: e.amountVnd, source: "/expenses/" + e.id });
  const byRepaid = Map.groupBy(expenses.filter((e) => e.reimbursementId), (e) => e.reimbursementId!);
  for (const r of repaid) {
    const who = person.get(r.employeeId) ?? "—",
      own = byRepaid.get(r.id) ?? [];
    add({ key: r.id, date: r.paidOn, at: new Date(r.createdAt).toISOString(), dir: "out", type: "REIMB", code: r.ref, who, people: [{ id: "e:" + r.employeeId, name: who }], method: how(r.method), bank: r.method !== "CASH", bankRef: r.reference ?? "", detail: [r.reference, r.note].filter(Boolean).join(" · "), refs: own.flatMap((e) => e.lines.map((x) => x.serviceCode ?? x.masterCode)), amount: r.amountVnd, source: "/reimbursements" });
  }
  const code = new Map(jobs.map((j) => [j.id, j.code]));
  for (const a of advances) {
    const who = person.get(a.employeeId) ?? "—",
      base = { who, people: [{ id: "e:" + a.employeeId, name: who }], source: "/advances/" + a.id, detail: a.purpose, refs: [code.get(a.masterId ?? "") ?? ""], at: new Date(a.createdAt).toISOString() };
    if (a.status === "ISSUED" || a.status === "SETTLED") add({ ...base, key: a.id + "o", date: a.issuedOn ?? "", dir: "out", type: "ADVANCE", code: a.ref, method: how(a.issueMethod), bank: a.issueMethod !== "CASH", bankRef: a.issueReference ?? "", amount: a.amountVnd });
    // the money that comes back has the number of the advance: ADV26-004 → RET26-004
    add({ ...base, key: a.id + "r", date: a.settledOn ?? "", dir: "in", type: "RETURN", code: a.ref.replace(/^ADV/, "RET"), detail: [a.ref, a.purpose].join(" · "), amount: a.refundedVnd });
    add({ ...base, key: a.id + "x", date: a.settledOn ?? "", dir: "out", type: "TOPUP", code: a.ref.replace(/^ADV/, "TOP"), detail: [a.ref, a.purpose].join(" · "), amount: a.extraPaidVnd });
  }
  return { moves: out.sort(newestFirst), ready: payments !== null, books };
}
