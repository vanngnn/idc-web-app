"use server";

import { revalidatePath } from "next/cache";
import { and, eq, isNull } from "drizzle-orm";
import { db, t, first } from "@/db";
import { cash, tidy, type Cur, type Side } from "@/lib/accounts";
import { loadPayables, loadReceivables, purchaseCost } from "@/lib/accountsServer";
import { audit } from "@/lib/audit";
import { requireUser } from "@/lib/auth";
import { canApproveFinance } from "@/lib/financeServer";
import { todayIso } from "@/lib/format";
import { getT } from "@/lib/i18n-server";
import { loadPayments, paidOn, type Payment } from "@/lib/paymentsServer";
import { syncSupplierPaid } from "@/lib/supplierPaid";

type Result = { ok?: boolean; error?: string };
class Refused extends Error {}
const text = (v: unknown, max = 200) => (typeof v === "string" ? v.trim().slice(0, max) : "");

async function run(fn: (u: Awaited<ReturnType<typeof requireUser>>, l: (vi: string, en: string) => string, vi: boolean) => Promise<void>): Promise<Result> {
  const u = await requireUser();
  const vi = (await getT()).lang === "vi";
  const l = (a: string, b: string) => (vi ? a : b);
  if (!canApproveFinance(u)) return { error: l("Chỉ kế toán hoặc quản trị viên được ghi nhận", "Only accounting or an admin can record this") };
  // asked before the transaction: a missing table inside one would break it
  if ((await loadPayments()) === null) return { error: l("Chưa bật phần thanh toán trên cơ sở dữ liệu này", "Payments aren't set up in this database yet") };
  try {
    await db.transaction(() => fn(u, l, vi));
  } catch (e) {
    if (e instanceof Refused) return { error: e.message };
    throw e;
  }
  revalidatePath("/", "layout");
  return { ok: true };
}

export type PaymentForm = { date: string; method: string; account: string; reference: string; note: string };
function details(f: PaymentForm, l: (vi: string, en: string) => string) {
  const date = text(f?.date, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(Date.parse(date))) throw new Refused(l("Nhập ngày thanh toán", "Enter the payment date"));
  if (date > nextDay(todayIso())) throw new Refused(l("Ngày thanh toán ở tương lai. Chỉ ghi nhận tiền đã chuyển.", "The payment date is in the future. Only record money that has moved."));
  return { date, method: f.method === "CASH" ? ("CASH" as const) : ("BANK" as const), account: text(f.account, 80) || null, reference: text(f.reference, 120) || null, note: text(f.note, 500) || null };
}
/** The server's day can be behind Vietnam's. */
const nextDay = (d: string) => new Date(Date.parse(d) + 86400_000).toISOString().slice(0, 10);

/** One payment from a client or to a supplier, spread over the debts it settles. */
export async function savePayment(side: Side, accountId: string, currency: Cur, form: PaymentForm, rows: { key: string; amount: number }[]): Promise<Result> {
  return run(async (u, l, vi) => {
    const d = details(form, l);
    if (!Array.isArray(rows) || rows.length > 300) throw new Refused(l("Dữ liệu không hợp lệ", "Invalid data"));
    const { accounts } = side === "IN" ? await loadReceivables(u, vi) : await loadPayables(u, vi);
    const a = accounts.find((x) => x.id === accountId && x.currency === currency);
    if (!a) throw new Refused(l("Không tìm thấy công nợ này. Tải lại trang.", "This account wasn't found. Reload the page."));
    const used = rows.filter((r) => Number(r.amount));
    if (!used.length) throw new Refused(l("Nhập số tiền", "Enter an amount"));
    if (new Set(used.map((r) => r.key)).size !== used.length) throw new Refused(l("Dữ liệu không hợp lệ", "Invalid data"));
    const batch = crypto.randomUUID();
    const done: string[] = [];
    for (const r of used) {
      const c = a.charges.find((x) => x.key === r.key);
      const amount = tidy(Number(r.amount), currency);
      if (!c) throw new Refused(l("Một khoản nợ không còn nữa. Tải lại trang.", "One of the debts no longer exists. Reload the page."));
      if (!(amount > 0) || amount > 1e12) throw new Refused(l("Số tiền không hợp lệ", "Invalid amount"));
      // without a Trip Account yet, what comes in is an advance and has no limit
      if (!c.noTa && amount > c.left) throw new Refused(l(`${c.ref} chỉ còn ${cash(Math.max(0, c.left), currency)}. Tải lại trang nếu vừa có người ghi nhận.`, `Only ${cash(Math.max(0, c.left), currency, false)} is left on ${c.ref}. Reload the page if someone has just recorded a payment.`));
      const [type, id] = [c.key.slice(0, c.key.indexOf(":")), c.key.slice(c.key.indexOf(":") + 1)];
      await db.insert(t.payments).values({ ...d, batch, direction: side, amount, currency, targetType: type as Payment["targetType"], targetId: id, party: a.name, createdById: u.id });
      if (type === "exp") await syncSupplierPaid(id);
      done.push(`${c.ref} ${c.title}: ${cash(amount, currency)}`);
    }
    await audit(u.id, side === "IN" ? "payment.in" : "payment.out", "Payment", `${a.name}; ${d.date}; ${done.join("; ")}`.slice(0, 1000), batch);
  });
}

/** Money that moved for another reason than a client's or supplier's debt. */
export async function saveOther(side: Side, currency: Cur, amount: number, what: string, form: PaymentForm): Promise<Result> {
  return run(async (u, l) => {
    const d = details(form, l),
      party = text(what, 200),
      n = tidy(Number(amount), currency === "USD" ? "USD" : "VND");
    if (!party) throw new Refused(l("Nhập nội dung", "Say what it was for"));
    if (!(n > 0) || n > 1e12) throw new Refused(l("Số tiền không hợp lệ", "Invalid amount"));
    const batch = crypto.randomUUID();
    await db.insert(t.payments).values({ ...d, batch, direction: side === "IN" ? "IN" : "OUT", amount: n, currency: currency === "USD" ? "USD" : "VND", party, createdById: u.id });
    await audit(u.id, side === "IN" ? "payment.in" : "payment.out", "Payment", `${party}; ${d.date}; ${cash(n, currency)}`, batch);
  });
}

export async function removePayment(id: string): Promise<Result> {
  return run(async (u, l) => {
    const p = await first(db.select().from(t.payments).where(and(eq(t.payments.id, text(id, 60)), isNull(t.payments.deletedAt))));
    if (!p) throw new Refused(l("Khoản này đã được xóa", "This payment is already gone"));
    await db.update(t.payments).set({ deletedAt: new Date() }).where(eq(t.payments.id, p.id));
    if (p.targetType === "exp" && p.targetId) await syncSupplierPaid(p.targetId);
    await audit(u.id, "payment.delete", "Payment", `${p.party}; ${p.date}; ${cash(p.amount, p.currency)}`, p.batch);
  });
}

/** What a purchase really cost: the price of each material and handling. */
export async function saveStockCost(moveId: string, prices: Record<string, number>, extra: number): Promise<Result> {
  return run(async (u, l) => {
    const id = text(moveId, 60);
    const m = await first(db.select().from(t.stockMoves).where(and(eq(t.stockMoves.id, id), isNull(t.stockMoves.deletedAt))));
    if (!m || m.type !== "IN") throw new Refused(l("Phiếu nhập này không còn nữa", "This purchase no longer exists"));
    const before = (await purchaseCost(id))(id);
    const ok = (n: number) => Number.isSafeInteger(n) && n >= 0 && n <= 1e12;
    if (!ok(extra) || !Object.values(prices ?? {}).every(ok)) throw new Refused(l("Số tiền không hợp lệ", "Invalid amount"));
    for (const x of before.lines) if (x.id in prices && prices[x.id] !== x.price) await db.update(t.stockLines).set({ price: prices[x.id] }).where(eq(t.stockLines.id, x.id));
    await db.insert(t.stockCosts).values({ moveId: id, extraVnd: extra, updatedById: u.id }).onConflictDoUpdate({ target: t.stockCosts.moveId, set: { extraVnd: extra, updatedById: u.id } });
    const after = (await purchaseCost(id))(id),
      paid = (await paidOn("nk", id)).reduce((n, p) => n + p.amount, 0);
    if (after.total < paid) throw new Refused(l(`Tổng tiền thấp hơn số đã trả (${cash(paid, "VND")})`, `The total is below what was already paid (${cash(paid, "VND")})`));
    if (after.total !== before.total) await audit(u.id, "stock.cost", "Stock", `${m.ref}: ${cash(before.total, "VND")} -> ${cash(after.total, "VND")}`, id);
  });
}
