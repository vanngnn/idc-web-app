import "server-only";
import { db, t } from "@/db";
import { cash, tidy, type Cur, type Side } from "./accounts";
import { loadPayables, loadReceivables } from "./accountsServer";
import type { CurrentUser } from "./auth";
import { loadBooks } from "./books";
import type { Payment } from "./paymentsServer";
import { Refused, type PayDetails } from "./postPayment";
import { DISCOUNT, REFUND_ADVANCE, REFUND_FREE, creditsOf, discountEntry } from "./refunds";
import { syncSupplierPaid } from "./supplierPaid";
import { loadVendorEntries } from "./vendorLedgerServer";

/**
 * Money going the other way: kept as a negative payment on the same account, so every balance follows by itself.
 * `side` is the account: IN a client who gets money back, OUT a vendor who gives it back. Call inside a transaction.
 */
export async function postRefund(u: CurrentUser, l: (vi: string, en: string) => string, vi: boolean, x: { side: Side; accountId: string; currency: Cur; amount: number; source: string; d: PayDetails; batch: string }) {
  const { side, currency, source, d, batch } = x,
    { accounts } = side === "IN" ? await loadReceivables(u, vi) : await loadPayables(u, vi),
    a = accounts.find((y) => y.id === x.accountId && y.currency === currency),
    credit = a && creditsOf(a, side, vi).find((c) => c.key === source),
    amount = tidy(Number(x.amount), currency);
  if (!a || !credit) throw new Refused(l("Không còn khoản nào để hoàn. Tải lại trang.", "There is nothing left to refund. Reload the page."));
  if (!(amount > 0)) throw new Refused(l("Nhập số tiền", "Enter an amount"));
  if (amount > credit.max) throw new Refused(l(`Chỉ hoàn được tối đa ${cash(credit.max, currency)} từ khoản này`, `At most ${cash(credit.max, currency)} can be refunded from this`));
  let targetType: Payment["targetType"] = side === "IN" ? "cus" : "ven",
    targetId = a.id;
  if (source === DISCOUNT) {
    if (!(await loadVendorEntries())) throw new Refused(l("Cơ sở dữ liệu chưa có bảng sổ công nợ", "The vendor ledger table hasn't been added to this database yet"));
    [targetType, targetId] = ["ent", discountEntry(batch)];
    await db.insert(t.vendorEntries).values({ id: targetId, vendor: a.id, party: a.name, kind: "REFUND", date: d.date, amountVnd: -amount, note: d.note || l("Vendor giảm giá và hoàn tiền", "Price lowered and refunded"), createdById: u.id });
  } else if (source !== REFUND_FREE && source !== REFUND_ADVANCE) {
    const at = source.indexOf(":");
    [targetType, targetId] = [source.slice(0, at) as Payment["targetType"], source.slice(at + 1)];
  }
  const [row] = await db.insert(t.payments).values({ ...d, batch, direction: side, amount: -amount, currency, targetType, targetId, party: a.name, createdById: u.id }).returning({ id: t.payments.id });
  if (source === REFUND_ADVANCE && (await loadBooks())) await db.insert(t.paymentAdvances).values({ paymentId: row.id, jobId: null });
  if (targetType === "exp") await syncSupplierPaid(targetId);
  return { party: a.name, text: `${credit.ref}: ${cash(-amount, currency)}` };
}
