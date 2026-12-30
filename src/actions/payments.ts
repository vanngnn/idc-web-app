"use server";

import { revalidatePath } from "next/cache";
import { and, eq, inArray, isNull } from "drizzle-orm";
import { db, t, first } from "@/db";
import { cash, stillFree, tidy, type Cur, type Side } from "@/lib/accounts";
import { loadPayables, loadReceivables, purchaseCost } from "@/lib/accountsServer";
import { audit } from "@/lib/audit";
import { requireUser } from "@/lib/auth";
import { checkBooks, loadBooks, saveDetails, usableAccount } from "@/lib/books";
import { canApproveFinance } from "@/lib/financeServer";
import { todayIso } from "@/lib/format";
import { getT } from "@/lib/i18n-server";
import { loadPayments, paidOn, type Payment } from "@/lib/paymentsServer";
import { Refused, post } from "@/lib/postPayment";
import { loadReports } from "@/lib/reportsMoney";
import { postRefund } from "@/lib/postRefund";
import { discountEntry } from "@/lib/refunds";
import { portfolio } from "@/lib/portfolio";
import { syncSupplierPaid } from "@/lib/supplierPaid";
import { ENTRY } from "@/lib/vendorLedger";
import { checkLedger, loadVendorEntries, numberPayment, storeFiles } from "@/lib/vendorLedgerServer";
import { loadVendors } from "@/lib/vendorServer";

type Result = { ok?: boolean; error?: string; /** the payment that was made */ batch?: string };
const text = (v: unknown, max = 200) => (typeof v === "string" ? v.trim().slice(0, max) : "");

async function run(fn: (u: Awaited<ReturnType<typeof requireUser>>, l: (vi: string, en: string) => string, vi: boolean) => Promise<string | void>): Promise<Result> {
  const u = await requireUser();
  const vi = (await getT()).lang === "vi";
  const l = (a: string, b: string) => (vi ? a : b);
  if (!canApproveFinance(u)) return { error: l("Chỉ kế toán hoặc quản trị viên được ghi nhận", "Only accounting or an admin can record this") };
  // asked before the transaction: a missing table inside one would break it
  if ((await loadPayments()) === null) return { error: l("Chưa bật phần thanh toán trên cơ sở dữ liệu này", "Payments aren't set up in this database yet") };
  await checkLedger();
  await checkBooks();
  let batch: string | void;
  try {
    batch = await db.transaction(() => fn(u, l, vi));
  } catch (e) {
    if (e instanceof Refused) return { error: e.message };
    throw e;
  }
  revalidatePath("/", "layout");
  return { ok: true, batch: batch || undefined };
}

export type PaymentForm = { date: string; method: string; account: string; reference: string; note: string; /** the company's bank account */ accountId?: string };
function details(f: PaymentForm, l: (vi: string, en: string) => string) {
  const date = text(f?.date, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(Date.parse(date))) throw new Refused(l("Nhập ngày thanh toán", "Enter the payment date"));
  if (date > nextDay(todayIso())) throw new Refused(l("Ngày thanh toán ở tương lai. Chỉ ghi nhận tiền đã chuyển.", "The payment date is in the future. Only record money that has moved."));
  return { date, method: f.method === "CASH" ? ("CASH" as const) : ("BANK" as const), account: text(f.account, 80) || null, reference: text(f.reference, 120) || null, note: text(f.note, 500) || null };
}
async function ownAccount(id: unknown, currency: string, l: (vi: string, en: string) => string) {
  const a = await usableAccount(text(id, 60), currency);
  if (a === undefined) throw new Refused(l(`Chọn tài khoản ${currency}`, `Choose a ${currency} account`));
  return a?.id ?? null;
}
/** The server's day can be behind Vietnam's. */
const nextDay = (d: string) => new Date(Date.parse(d) + 86400_000).toISOString().slice(0, 10);

/** One payment from a client or to a supplier, spread over the debts it settles. A vendor's credit is used up with a negative amount. */
export async function savePayment(side: Side, accountId: string, currency: Cur, form: PaymentForm, rows: { key: string; amount: number }[], docs?: FormData): Promise<Result> {
  if (!canApproveFinance(await requireUser())) return { error: "Permission denied" };
  const files = await storeFiles(docs);
  if (typeof files === "string") return { error: files };
  return run(async (u, l, vi) => {
    const d = details(form, l),
      through = d.method === "BANK" ? await ownAccount(form.accountId, currency, l) : null,
      batch = crypto.randomUUID(),
      done = await post(u, l, vi, { side, accountId, currency, d, rows, batch });
    const ref = await numberPayment(batch, d.date, side === "OUT" ? "PAY" : "REM");
    if (through) await saveDetails(batch, { accountId: through });
    if (files.length) {
      if (!ref) throw new Refused(l("Cơ sở dữ liệu chưa có bảng lưu chứng từ. Bỏ tệp đính kèm để lưu.", "The documents table hasn't been added to this database yet. Remove the files to save."));
      await db.insert(t.ledgerFiles).values(files.map((f) => ({ ...f, owner: batch, uploadedById: u.id })));
    }
    await audit(u.id, side === "IN" ? "payment.in" : "payment.out", "Payment", `${ref ? ref + "; " : ""}${done.party}; ${d.date}; ${done.text}`.slice(0, 1000), batch);
    return batch;
  });
}

/** Money a vendor gives back, or that is given back to a client. */
export async function saveRefund(side: Side, x: { accountId: string; currency: Cur; amount: number; source: string }, form: PaymentForm, docs?: FormData): Promise<Result> {
  if (!canApproveFinance(await requireUser())) return { error: "Permission denied" };
  const files = await storeFiles(docs);
  if (typeof files === "string") return { error: files };
  return run(async (u, l, vi) => {
    const d = details(form, l),
      currency: Cur = side === "IN" && x?.currency === "USD" ? "USD" : "VND",
      through = d.method === "BANK" ? await ownAccount(form.accountId, currency, l) : null,
      batch = crypto.randomUUID(),
      done = await postRefund(u, l, vi, { side: side === "IN" ? "IN" : "OUT", accountId: text(x?.accountId, 200), currency, amount: Number(x?.amount), source: text(x?.source, 80), d, batch });
    const ref = await numberPayment(batch, d.date, "HT");
    if (through) await saveDetails(batch, { accountId: through });
    if (files.length) await db.insert(t.ledgerFiles).values(files.map((f) => ({ ...f, owner: batch, uploadedById: u.id })));
    await audit(u.id, "payment.refund", "Payment", [ref, done.party, d.date, done.text].filter(Boolean).join("; "), batch);
    return batch;
  });
}

/** Money that moved for another reason than a client's or supplier's debt; INTERNAL is between two of the company's accounts. */
export async function saveOther(kind: Side | "INTERNAL", currency: Cur, amount: number, what: string, form: PaymentForm & { toAccountId?: string }): Promise<Result> {
  return run(async (u, l) => {
    const cur: Cur = currency === "USD" ? "USD" : "VND",
      inner = kind === "INTERNAL",
      d = details(inner ? { ...form, method: "BANK" } : form, l),
      n = tidy(Number(amount), cur),
      accountId = d.method === "BANK" ? await ownAccount(form.accountId, cur, l) : null,
      toAccountId = inner ? await ownAccount(form.toAccountId, cur, l) : null;
    if (inner && (!accountId || !toAccountId || accountId === toAccountId)) throw new Refused(l("Chọn hai tài khoản khác nhau", "Choose two different accounts"));
    const names = new Map((await loadBooks())?.accounts.map((a) => [a.id, a.name])),
      party = inner ? `${names.get(accountId!)} → ${names.get(toAccountId!)}` : text(what, 200);
    if (!party) throw new Refused(l("Nhập nội dung", "Say what it was for"));
    if (!(n > 0) || n > 1e12) throw new Refused(l("Số tiền không hợp lệ", "Invalid amount"));
    const batch = crypto.randomUUID();
    await db.insert(t.payments).values({ ...d, note: inner ? text(what, 200) || d.note : d.note, batch, direction: kind === "IN" ? "IN" : "OUT", amount: n, currency: cur, party, createdById: u.id });
    await numberPayment(batch, d.date, inner ? "NB" : kind === "IN" ? "THU" : "CHI");
    if (accountId) await saveDetails(batch, { accountId, toAccountId });
    await audit(u.id, kind === "IN" ? "payment.in" : "payment.out", "Payment", `${party}; ${d.date}; ${cash(n, cur)}`, batch);
    return batch;
  });
}

/** Gives money that was paid without a Ref to Refs. It stays the same transaction, on the day it moved. */
export async function allocateAdvance(paymentId: string, rows: { key: string; amount: number }[]): Promise<Result> {
  return run(async (u, l, vi) => {
    const p = await first(db.select().from(t.payments).where(and(eq(t.payments.id, text(paymentId, 60)), inArray(t.payments.targetType, ["cus", "ven"]), isNull(t.payments.deletedAt))));
    if (!p) throw new Refused(l("Khoản chưa phân bổ này không còn nữa. Tải lại trang.", "This unallocated payment no longer exists. Reload the page."));
    const { accounts } = p.targetType === "cus" ? await loadReceivables(u, vi) : await loadPayables(u, vi),
      a = accounts.find((x) => x.id === p.targetId && x.currency === p.currency),
      used = (Array.isArray(rows) ? rows : []).filter((r) => Number(r.amount));
    if (!a || !used.length || used.length > 300 || new Set(used.map((r) => r.key)).size !== used.length) throw new Refused(l("Chọn Ref và nhập số tiền", "Choose a Ref and enter an amount"));
    const own = a.paid.find((x) => x.id === p.id);
    if (!own || tidy(used.reduce((n, r) => n + Number(r.amount), 0), p.currency) > stillFree(a, own)) throw new Refused(l(`Chỉ còn ${cash(own ? stillFree(a, own) : 0, p.currency)} chưa phân bổ`, `Only ${cash(own ? stillFree(a, own) : 0, p.currency)} is left to allocate`));
    let rest = p.amount;
    const done: string[] = [];
    for (const r of used) {
      const c = a.charges.find((x) => x.key === r.key),
        amount = tidy(Number(r.amount), p.currency);
      if (!c || !(amount > 0) || (!c.noTa && amount > c.left)) throw new Refused(l("Số tiền lớn hơn số còn nợ. Tải lại trang.", "The amount is more than what is still owed. Reload the page."));
      rest = tidy(rest - amount, p.currency);
      if (rest < 0) throw new Refused(l(`Chỉ còn ${cash(p.amount, p.currency)} chưa phân bổ`, `Only ${cash(p.amount, p.currency)} is left to allocate`));
      const at = c.key.indexOf(":"),
        [type, id] = [c.key.slice(0, at), c.key.slice(at + 1)];
      await db.insert(t.payments).values({ batch: p.batch, direction: p.direction, date: p.date, amount, currency: p.currency, targetType: type as Payment["targetType"], targetId: id, party: p.party, method: p.method, account: p.account, reference: p.reference, note: p.note, createdById: p.createdById, createdAt: p.createdAt });
      if (type === "exp") await syncSupplierPaid(id);
      done.push(`${c.ref}: ${cash(amount, p.currency)}`);
    }
    // the amount is checked again, so two people can't give the same money away twice
    const saved = await db.update(t.payments).set(rest > 0 ? { amount: rest } : { deletedAt: new Date() }).where(and(eq(t.payments.id, p.id), eq(t.payments.amount, p.amount), isNull(t.payments.deletedAt))).returning({ id: t.payments.id });
    if (!saved.length) throw new Refused(l("Có người vừa phân bổ khoản này. Tải lại trang.", "Someone has just allocated this. Reload the page."));
    await audit(u.id, "payment.allocate", "Payment", `${p.party}; ${done.join("; ")}`.slice(0, 1000), p.batch);
    return p.batch;
  });
}

/**
 * Takes back a whole payment to a vendor or from a client: everything it settled is owed again. Its number isn't used
 * again. A transfer someone reported waits for confirmation again.
 */
export async function removeBatch(batch: string): Promise<Result> {
  await requireUser();
  const reported = await loadReports();
  return run(async (u, l) => {
    const rows = await db.select().from(t.payments).where(and(eq(t.payments.batch, text(batch, 60)), isNull(t.payments.deletedAt)));
    if (!rows.length) throw new Refused(l("Khoản này đã được xóa", "This payment is already gone"));
    await db.update(t.payments).set({ deletedAt: new Date() }).where(and(eq(t.payments.batch, rows[0].batch), isNull(t.payments.deletedAt)));
    for (const p of rows) if (p.targetType === "exp" && p.targetId) await syncSupplierPaid(p.targetId);
    // a refund for a lower price made its own ledger entry
    if (rows.some((p) => p.targetId === discountEntry(p.batch))) await db.update(t.vendorEntries).set({ deletedAt: new Date() }).where(eq(t.vendorEntries.id, discountEntry(rows[0].batch)));
    if (await loadBooks()) await db.delete(t.transactionDetails).where(eq(t.transactionDetails.key, rows[0].batch));
    if (reported?.some((r) => r.batch === rows[0].batch)) await db.update(t.moneyReports).set({ status: "PENDING", batch: null, kind: null, reviewNote: null }).where(eq(t.moneyReports.batch, rows[0].batch));
    await audit(u.id, "payment.delete", "Payment", `${rows[0].party}; ${rows[0].date}; ${cash(rows.filter((p) => p.direction === rows[0].direction).reduce((n, p) => n + p.amount, 0), rows[0].currency)}`, rows[0].batch);
  });
}

/** Balance brought forward, a correction, or money the vendor gives back. */
export async function saveVendorEntry(accountId: string, fd: FormData): Promise<Result> {
  if (!canApproveFinance(await requireUser())) return { error: "Permission denied" };
  const files = await storeFiles(fd);
  if (typeof files === "string") return { error: files };
  return run(async (u, l, vi) => {
    const entries = await loadVendorEntries();
    if (!entries) throw new Refused(l("Cơ sở dữ liệu chưa có bảng sổ công nợ", "The vendor ledger table hasn't been added to this database yet"));
    const type = text(fd.get("type"), 10),
      kind = type === "OPENING" ? "OPENING" : type === "REFUND" ? "REFUND" : "ADJUST",
      date = text(fd.get("date"), 10),
      note = text(fd.get("note"), 500),
      jobId = text(fd.get("jobId"), 60),
      amount = Number(text(fd.get("amount"), 30).replace(/\D/g, ""));
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(Date.parse(date))) throw new Refused(l("Chọn ngày", "Choose the date"));
    if (!(amount > 0) || amount > 1e12) throw new Refused(l("Nhập số tiền", "Enter an amount"));
    if (kind !== "OPENING" && !note) throw new Refused(l("Nhập lý do", "Give the reason"));
    if (jobId && !(await portfolio(u)).some((j) => j.id === jobId)) throw new Refused(l("Ref không hợp lệ", "Invalid Ref"));
    const v = (await loadVendors())?.find((x) => x.id === accountId),
      party = v?.name ?? (await loadPayables(u, vi)).accounts.find((a) => a.id === accountId)?.name;
    if (!party) throw new Refused(l("Không tìm thấy vendor này", "This vendor wasn't found"));
    if (kind === "OPENING" && entries.some((e) => e.kind === "OPENING" && e.vendor === accountId)) throw new Refused(l("Vendor này đã có công nợ từ kỳ trước. Xóa khoản cũ trước khi nhập lại.", "This vendor already has a balance brought forward. Remove it before entering a new one."));
    const less = kind === "REFUND" || type === "LESS",
      [row] = await db.insert(t.vendorEntries).values({ vendor: accountId, party, kind, date, amountVnd: less ? -amount : amount, jobId: jobId || null, note: note || null, createdById: u.id }).returning({ id: t.vendorEntries.id });
    if (files.length) await db.insert(t.ledgerFiles).values(files.map((f) => ({ ...f, owner: "ent:" + row.id, uploadedById: u.id })));
    await audit(u.id, "vendor.entry", "Payment", `${party}; ${ENTRY[kind][0]}; ${date}; ${cash(less ? -amount : amount, "VND")}${note ? "; " + note : ""}`, row.id);
  });
}

export async function removeVendorEntry(id: string): Promise<Result> {
  return run(async (u, l) => {
    const e = (await loadVendorEntries())?.find((x) => x.id === id);
    if (!e) throw new Refused(l("Khoản này đã được xóa", "This is already gone"));
    if ((await paidOn("ent", e.id)).length) throw new Refused(l("Khoản này đã có thanh toán. Xóa thanh toán trước.", "This already has a payment. Remove the payment first."));
    await db.update(t.vendorEntries).set({ deletedAt: new Date() }).where(eq(t.vendorEntries.id, e.id));
    await audit(u.id, "vendor.entry.delete", "Payment", `${e.party}; ${ENTRY[e.kind][0]}; ${e.date}; ${cash(e.amountVnd, "VND")}`, e.id);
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
