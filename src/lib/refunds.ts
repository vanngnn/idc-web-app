/** Money given back: by a vendor to the company, or by the company to a client. Shared by server and forms. */
import { tidy, type Account, type Cur } from "./accounts";

/** The vendor lowers a price that was already paid: the refund also takes the amount off what was charged. */
export const DISCOUNT = "discount";
export const REFUND_FREE = "free";
export const REFUND_ADVANCE = "adv";
export type Credit = { key: string; /** Ref or what it is */ ref: string; sub: string; max: number };
export type RefundParty = { id: string; name: string; currency: Cur; credits: Credit[] };

/** What the other side holds of ours, or we of theirs, and so can be given back. */
export function creditsOf(a: Account, side: "IN" | "OUT", vi: boolean): Credit[] {
  const l = (x: string, y: string) => (vi ? x : y),
    prepaid = a.prepaid ?? 0,
    loose = tidy((a.free ?? 0) - prepaid, a.currency);
  return [
    ...a.charges.filter((c) => c.left < 0).map((c) => ({ key: c.key, ref: c.ref || c.title, sub: [c.vessel, c.title].filter(Boolean).join(" · "), max: -c.left })),
    ...(prepaid > 0 ? [{ key: REFUND_ADVANCE, ref: l("Tiền trả trước", "Paid in advance"), sub: "", max: prepaid }] : []),
    ...(loose > 0 ? [{ key: REFUND_FREE, ref: l("Tiền chưa phân bổ vào Ref", "Not given to a Ref"), sub: "", max: loose }] : []),
    ...(side === "OUT" && a.got > 0 ? [{ key: DISCOUNT, ref: l("Vendor giảm giá khoản đã trả", "Price lowered after payment"), sub: "", max: a.got }] : []),
  ];
}
export const refundParties = (accounts: Account[], side: "IN" | "OUT", vi: boolean): RefundParty[] =>
  accounts.map((a) => ({ id: a.id, name: a.name, currency: a.currency, credits: creditsOf(a, side, vi) })).filter((a) => a.credits.length).sort((a, b) => a.name.localeCompare(b.name, "vi"));
/** The ledger entry made together with a discount refund. */
export const discountEntry = (batch: string) => "rf-" + batch;
