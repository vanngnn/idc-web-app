import "server-only";
import type { Cur } from "./accounts";
import { moveHref, type Move } from "./moveFilter";
import type { Checked, Slip, Twin } from "./reportStatus";
import type { MoneyReport } from "./reportsMoney";
import { plainText } from "./vendorCosts";
import { loadAllLedgerFiles } from "./vendorLedgerServer";

/** The figures of a report: as accounting corrected them, else as they were sent. */
export function slipOf(r: MoneyReport): Slip {
  const sent: Slip = { amount: r.amount, currency: r.currency, date: r.date, time: r.time ?? "", payer: r.payer ?? "", payerBank: r.payerBank ?? "", payerAccount: r.payerAccount ?? "", payee: r.payee, payeeBank: r.payeeBank ?? "", payeeAccount: r.payeeAccount ?? "", bankRef: r.bankRef ?? "", content: r.content ?? "" };
  return r.checked ? { ...sent, ...(JSON.parse(r.checked) as Partial<Checked>) } : sent;
}
const bits = (a: string, b: string) => {
  let n = 0;
  for (let x = BigInt("0x" + a) ^ BigInt("0x" + b); x; x &= x - 1n) n++;
  return n;
};
type Known = Pick<Slip, "amount" | "date" | "time" | "bankRef" | "content"> & { currency: Cur; names: string[]; hash: string | null; files: Set<string> };

/**
 * What may be the same transfer as this report: something already recorded, or a report sent before it.
 * Only a hint: accounting decides, and nothing is removed.
 */
export async function twinFinder(reports: MoneyReport[], moves: Move[], person: (id: string) => string, vi: boolean) {
  const l = (a: string, b: string) => (vi ? a : b);
  const files = new Map<string, Set<string>>();
  for (const f of await loadAllLedgerFiles()) files.set(f.owner, (files.get(f.owner) ?? new Set()).add(f.sha256));
  const hashOf = new Map(reports.filter((r) => r.batch && r.imageHash && r.status === "CONFIRMED").map((r) => [r.batch!, r.imageHash!]));
  const norm = (s: string) => plainText(s).replace(/[^a-z0-9]/g, "");
  const why = (me: Known, x: Known): string[] => {
    const money = me.amount > 0 && me.amount === x.amount && me.currency === x.currency,
      ref = norm(me.bankRef),
      other = norm(x.bankRef);
    const out: string[] = [];
    if (ref.length > 3 && ref === other && (money || !me.amount || !x.amount)) out.push(l("cùng mã giao dịch ngân hàng", "same bank transaction number"));
    if ([...me.files].some((f) => x.files.has(f))) out.push(l("cùng một tệp", "the same file"));
    // receipts of one bank look alike, so the picture says nothing once the bank number or the date differs
    const differs = (ref && other && ref !== other) || (me.date && x.date && me.date !== x.date);
    if (money && !differs && me.hash && x.hash && bits(me.hash, x.hash) <= 6) out.push(l("ảnh gần giống nhau", "nearly the same picture"));
    // two transfers of one amount on one day are normal when the bank gave them different numbers
    const apart = ref && other && ref !== other && me.time.slice(0, 5) !== x.time.slice(0, 5);
    if (money && me.date && me.date === x.date && !apart) out.push(l("cùng số tiền và ngày", "same amount and date"));
    if (!out.length) return out;
    if (me.time && x.time && me.time.slice(0, 5) === x.time.slice(0, 5)) out.push(l("cùng giờ", "same time"));
    if (me.names.some((a) => a.length > 4 && x.names.some((b) => b.length > 4 && (a.includes(b) || b.includes(a))))) out.push(l("cùng người chuyển hoặc người nhận", "same sender or payee"));
    if (norm(me.content).length > 7 && norm(me.content) === norm(x.content)) out.push(l("cùng nội dung", "same description"));
    return out;
  };
  const known = (s: Slip, r: MoneyReport): Known => ({ ...s, names: [norm(s.payer), norm(s.payee)], hash: r.imageHash, files: files.get("sub:" + r.id) ?? new Set() });
  return (r: MoneyReport, slip = slipOf(r)): Twin[] => {
    const me = known(slip, r),
      out: Twin[] = [];
    for (const m of moves) {
      const reasons = why(me, { amount: m.amount, currency: m.currency, date: m.date, time: m.time, bankRef: m.bankRef, content: m.detail, names: m.people.map((p) => norm(p.name)), hash: hashOf.get(m.key) ?? null, files: files.get(m.key) ?? new Set() });
      if (reasons.length) out.push({ key: m.key, href: moveHref(m), code: m.code || l("Giao dịch", "Transaction"), who: m.who, amount: m.amount, currency: m.currency, date: m.date, time: m.time, bank: m.account, bankRef: m.bankRef, reasons });
    }
    // the first one sent is dealt with first, so only the later one is held up
    for (const o of reports) {
      if (o.id === r.id || !["PENDING", "MORE"].includes(o.status) || +new Date(o.createdAt) > +new Date(r.createdAt) || (+new Date(o.createdAt) === +new Date(r.createdAt) && o.id > r.id)) continue;
      const s = slipOf(o),
        reasons = why(me, known(s, o));
      if (reasons.length) out.push({ key: "sub:" + o.id, href: "/transactions/" + o.id, code: l("Chờ xác nhận", "To confirm"), who: person(o.submittedById), amount: s.amount, currency: s.currency, date: s.date, time: s.time, bank: s.payerBank, bankRef: s.bankRef, reasons });
    }
    return out.sort((a, b) => b.reasons.length - a.reasons.length).slice(0, 5);
  };
}
