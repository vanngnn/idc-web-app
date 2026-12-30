"use server";

import { revalidatePath } from "next/cache";
import { and, eq, inArray, isNull } from "drizzle-orm";
import { db, t, one, first } from "@/db";
import { cash, tidy, type Cur } from "@/lib/accounts";
import { audit } from "@/lib/audit";
import { requireUser, type CurrentUser } from "@/lib/auth";
import { checkBooks, loadBooks, saveDetails, usableAccount } from "@/lib/books";
import { advanceBalance, canApproveFinance, nextFinanceRef } from "@/lib/financeServer";
import { todayIso } from "@/lib/format";
import { getLang } from "@/lib/i18n-server";
import { loadMoves } from "@/lib/moves";
import { checkPayroll, leftOn, paidParts } from "@/lib/payrollBooks";
import { postPayroll } from "@/lib/payrollServer";
import { loadPayments } from "@/lib/paymentsServer";
import { Refused, post, type Part } from "@/lib/postPayment";
import { postRefund } from "@/lib/postRefund";
import { reportRefs } from "@/lib/reportRefs";
import type { Slip } from "@/lib/reportStatus";
import { loadReports, type MoneyReport } from "@/lib/reportsMoney";
import { twinFinder } from "@/lib/twins";
import { checkLedger, loadLedgerFiles, numberPayment, storeFiles } from "@/lib/vendorLedgerServer";

type Result = { ok?: boolean; error?: string; id?: string };
type L = (a: string, b: string) => string;
const text = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const last4 = (v: unknown) => text(v, 40).replace(/\D/g, "").slice(-4);
/** The server's day can be behind Vietnam's. */
const tomorrow = () => new Date(Date.parse(todayIso()) + 86400_000).toISOString().slice(0, 10);

/** The figures as typed; a string says what is wrong. Only accounting must know the amount and the date. */
function readForm(x: Partial<Record<keyof Slip, unknown>>, l: L, strict: boolean): Slip | string {
  const currency: Cur = x.currency === "USD" ? "USD" : "VND",
    amount = tidy(Number(x.amount) || 0, currency),
    date = text(x.date, 10),
    time = text(x.time, 8);
  if (amount < 0 || amount > 1e12 || (strict && !amount)) return l("Nhập số tiền", "Enter the amount");
  if ((strict || date) && (!/^\d{4}-\d\d-\d\d$/.test(date) || Number.isNaN(Date.parse(date)))) return l("Nhập ngày giao dịch", "Enter the date");
  if (date > tomorrow()) return l("Ngày giao dịch ở tương lai", "The date is in the future");
  return {
    amount, currency, date, time: /^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/.test(time) ? time : "",
    payer: text(x.payer, 200), payerBank: text(x.payerBank, 80), payerAccount: last4(x.payerAccount),
    payee: text(x.payee, 200), payeeBank: text(x.payeeBank, 80), payeeAccount: last4(x.payeeAccount),
    bankRef: text(x.bankRef, 80), content: text(x.content, 300),
  };
}
const nullable = (s: Slip) => ({ amount: s.amount, currency: s.currency, date: s.date, time: s.time || null, payer: s.payer || null, payerBank: s.payerBank || null, payerAccount: s.payerAccount || null, payee: s.payee, payeeBank: s.payeeBank || null, payeeAccount: s.payeeAccount || null, bankRef: s.bankRef || null, content: s.content || null });

/**
 * Someone hands in the receipt of a transfer, or sends one again after accounting asked for more. Who sent it and when
 * is recorded here. It changes no balance: only accounting's confirmation does.
 */
export async function submitReport(id: string, fd: FormData): Promise<Result> {
  const u = await requireUser(),
    vi = (await getLang()) === "vi",
    l: L = (a, b) => (vi ? a : b);
  const known = await loadReports();
  if (!known) return { error: l("Cơ sở dữ liệu chưa được cập nhật cho phần gửi chứng từ", "The database hasn't been updated for sending receipts yet") };
  const old = id ? known.find((r) => r.id === id) : undefined;
  if (id && (!old || old.submittedById !== u.id || !["PENDING", "MORE"].includes(old.status))) return { error: l("Chứng từ này không sửa được nữa", "This can no longer be changed") };
  const slip = readForm(Object.fromEntries(fd), l, false);
  if (typeof slip === "string") return { error: slip };
  if (fd.get("agreed") !== "1") return { error: l("Xác nhận thông tin khớp với chứng từ trước khi gửi", "Confirm that the details match the receipt before sending") };
  const sent = fd.getAll("files").filter((f): f is File => f instanceof File && f.size > 0);
  await checkLedger();
  const before = old ? await loadLedgerFiles("sub:" + old.id) : [];
  if (!before.length && !sent.length) return { error: l("Thêm ảnh hoặc PDF của giao dịch", "Add a picture or PDF of the transfer") };
  if (before.length + sent.length > 10 || sent.some((f) => !/\.(pdf|jpe?g|png)$/i.test(f.name))) return { error: l("Chỉ nhận PDF, JPG hoặc PNG, tối đa 10 tệp", "Only PDF, JPG or PNG, up to 10 files") };
  const mine = new Set((await reportRefs(u)).map((r) => r.code)),
    kept = new Set((old?.refText ?? "").split(", ")),
    refs = [...new Set(fd.getAll("ref").map((x) => text(x, 60)))].filter((c) => mine.has(c) || (c && kept.has(c))).slice(0, 50);
  const files = await storeFiles(fd);
  if (typeof files === "string") return { error: files };
  const hash = text(fd.get("hash"), 16);
  const values = { ...nullable(slip), refText: refs.join(", ") || null, note: text(fd.get("note"), 1000) || null, imageHash: /^[0-9a-f]{16}$/.test(hash) ? hash : (old?.imageHash ?? null) };
  const saved = await db.transaction(async () => {
    const row = old
      ? (await db.update(t.moneyReports).set({ ...values, status: "PENDING", reviewNote: null, checked: null, notDuplicate: false }).where(and(eq(t.moneyReports.id, old.id), inArray(t.moneyReports.status, ["PENDING", "MORE"]))).returning({ id: t.moneyReports.id }))[0]
      : // which way the money went is for accounting to say
        await one(db.insert(t.moneyReports).values({ ...values, direction: "OUT", source: "UNKNOWN", submittedById: u.id }).returning({ id: t.moneyReports.id }));
    if (!row) return null;
    if (files.length) await db.insert(t.ledgerFiles).values(files.map((f) => ({ ...f, owner: "sub:" + row.id, uploadedById: u.id })));
    await audit(u.id, old ? "money.resend" : "money.report", "Payment", [slip.payee, slip.date, slip.amount && cash(slip.amount, slip.currency)].filter(Boolean).join("; "), row.id);
    return row.id;
  });
  if (!saved) return { error: l("Kế toán vừa xử lý chứng từ này. Tải lại trang.", "Accounting has just dealt with this. Reload the page.") };
  revalidatePath("/", "layout");
  return { ok: true, id: saved };
}

type Ready = { u: CurrentUser; l: L; vi: boolean; r: MoneyReport; reports: MoneyReport[] };
/** Accounting's decisions. What must be asked before the transaction is done in `first`: a missing table inside one would break it. */
async function review(id: string, fn: (x: Ready) => Promise<void>, before?: (x: Ready) => Promise<string | void>): Promise<Result> {
  const u = await requireUser(),
    vi = (await getLang()) === "vi",
    l: L = (a, b) => (vi ? a : b);
  if (!canApproveFinance(u)) return { error: l("Chỉ kế toán hoặc quản trị viên được xác nhận", "Only accounting or an admin can confirm this") };
  const reports = (await loadReports()) ?? [],
    r = reports.find((x) => x.id === id);
  if (!r) return { error: l("Không tìm thấy chứng từ", "Receipt not found") };
  if ((await loadPayments()) === null) return { error: l("Chưa bật phần thanh toán trên cơ sở dữ liệu này", "Payments aren't set up in this database yet") };
  await checkLedger();
  await checkBooks();
  await checkPayroll();
  const x = { u, l, vi, r, reports };
  const no = await before?.(x);
  if (no) {
    revalidatePath("/transactions", "layout");
    return { error: no };
  }
  try {
    await db.transaction(() => fn(x));
  } catch (e) {
    if (e instanceof Refused) return { error: e.message };
    throw e;
  }
  revalidatePath("/", "layout");
  return { ok: true };
}
/** Only the first decision counts, so two people can't both record it. */
async function decide(id: string, l: L, set: Partial<typeof t.moneyReports.$inferInsert>) {
  const done = await db.update(t.moneyReports).set({ ...set, reviewedAt: new Date() }).where(and(eq(t.moneyReports.id, id), eq(t.moneyReports.status, "PENDING"))).returning({ id: t.moneyReports.id });
  if (!done.length) throw new Refused(l("Chứng từ này đã được xử lý hoặc đang chờ bổ sung. Tải lại trang.", "This was already dealt with or is waiting for more details. Reload the page."));
}
const twinsFor = async ({ u, vi, reports }: Ready) => {
  const users = new Map((await db.select({ id: t.users.id, n: t.users.fullName }).from(t.users)).map((x) => [x.id, x.n]));
  return twinFinder(reports, (await loadMoves(u, vi)).moves, (id) => users.get(id) ?? "—", vi);
};
/** Copies the receipts to where the transaction keeps its documents, leaving out what is there already. */
async function copyFiles(from: string, to: string) {
  const there = new Set((await loadLedgerFiles(to)).map((f) => f.sha256)),
    files = (await loadLedgerFiles(from)).filter((f) => !there.has(f.sha256));
  if (files.length) await db.insert(t.ledgerFiles).values(files.map((f) => ({ owner: to, fileName: f.fileName, mime: f.mime, size: f.size, sha256: f.sha256, uploadedById: f.uploadedById })));
}

export async function returnReport(id: string, status: "MORE" | "REJECTED", why: string): Promise<Result> {
  return review(id, async ({ u, l, r }) => {
    const reason = text(why, 500);
    if (!reason) throw new Refused(status === "MORE" ? l("Ghi rõ cần bổ sung gì", "Say what is missing") : l("Ghi lý do từ chối", "Give the reason"));
    await decide(id, l, { status: status === "MORE" ? "MORE" : "REJECTED", reviewNote: reason, reviewedById: u.id });
    await audit(u.id, status === "MORE" ? "money.more" : "money.reject", "Payment", [r.payee, r.amount && cash(r.amount, r.currency), reason].filter(Boolean).join("; "), id);
  });
}

/** Accounting looked: it only resembles another transaction. */
export async function keepReport(id: string): Promise<Result> {
  return review(id, async ({ u, r }) => {
    await db.update(t.moneyReports).set({ notDuplicate: true }).where(eq(t.moneyReports.id, id));
    await audit(u.id, "money.not_duplicate", "Payment", [r.payee, r.date].filter(Boolean).join("; "), id);
  });
}

/** The same transfer again: its receipt goes with the transaction that is already there, and no balance changes. */
export async function attachReport(id: string, key: string): Promise<Result> {
  return review(
    id,
    async ({ u, l, r }) => {
      await decide(id, l, { status: "DUPLICATE", batch: key, reviewedById: u.id });
      await copyFiles("sub:" + id, key);
      await audit(u.id, "money.attach", "Payment", [r.payee, r.date, r.amount && cash(r.amount, r.currency)].filter(Boolean).join("; "), key);
    },
    async (x) => ((await twinsFor(x))(x.r).some((y) => y.key === key) ? undefined : x.l("Giao dịch này không còn nữa. Tải lại trang.", "That transaction is no longer there. Reload the page.")),
  );
}

export type Kind = NonNullable<MoneyReport["kind"]>;
export type Decision = {
  kind: Kind;
  slip: Slip;
  accountId: string;
  toAccountId: string;
  vendorId: string;
  vendorRows: Part[];
  clientId: string;
  clientRows: Part[];
  employeeId: string;
  /** expenses repaid */
  expenseIds: string[];
  /** the advance paid out, returned, or overspent; "" makes a new one */
  advanceId: string;
  /** what a refund comes out of */
  refund: { accountId: string; source: string };
  /** payroll: the month, how much of the transfer repays expenses, and the balance the form showed */
  month: string;
  expensePart: number;
  left: number;
  purpose: string;
  note: string;
};
const IN_ONLY: Kind[] = ["CLIENT", "SETTLE", "OTHER_IN", "VENDOR_BACK"];

export async function confirmReport(id: string, x: Decision): Promise<Result> {
  const kinds: Kind[] = ["VENDOR", "CLIENT", "STAFF", "SALARY", "ADVANCE", "SETTLE", "DIRECT", "INTERNAL", "OTHER_IN", "OTHER_OUT", "VENDOR_BACK", "CLIENT_BACK"];
  let slip: Slip;
  return review(
    id,
    async ({ u, l, vi }) => {
      const { kind } = x,
        cur = slip.currency,
        incoming = IN_ONLY.includes(kind);
      if (cur !== "VND" && !["CLIENT", "CLIENT_BACK", "OTHER_IN", "OTHER_OUT", "INTERNAL"].includes(kind)) throw new Refused(l("Công nợ vendor và nhân viên chỉ tính bằng VND", "Vendors and employees are owed in VND only"));
      const note = text(x.note, 500) || null,
        batch = crypto.randomUUID();
      // paid straight to the vendor: no account of the company is involved
      const account = kind === "DIRECT" ? null : await usableAccount(text(x.accountId, 60), cur),
        to = kind === "INTERNAL" ? await usableAccount(text(x.toAccountId, 60), cur) : null;
      if (account === undefined || to === undefined) throw new Refused(l(`Chọn tài khoản ${cur}`, `Choose a ${cur} account`));
      const sums = (rows: Part[]) => {
        if (!Array.isArray(rows) || tidy(rows.reduce((n, p) => n + Number(p.amount), 0), cur) !== slip.amount) throw new Refused(l(`Số tiền phân bổ phải bằng ${cash(slip.amount, cur)}`, `The allocated amount must be ${cash(slip.amount, cur)}`));
        return rows;
      };
      const d = { date: slip.date, method: "BANK" as const, account: account ? null : (incoming ? slip.payeeBank : slip.payerBank) || null, reference: slip.bankRef || null, note: note ?? (slip.content || null) };
      await decide(id, l, { status: "CONFIRMED", kind, checked: JSON.stringify(slip), direction: incoming ? "IN" : "OUT", reviewNote: note, reviewedById: u.id });
      let key = batch;
      const employee = async () => {
        const e = await first(db.select({ id: t.users.id }).from(t.users).where(eq(t.users.id, text(x.employeeId, 60))));
        if (!e) throw new Refused(l("Chọn nhân viên", "Choose the employee"));
        return e.id;
      };
      if (kind === "VENDOR") {
        await post(u, l, vi, { side: "OUT", accountId: x.vendorId, currency: "VND", d, rows: sums(x.vendorRows), batch });
        await numberPayment(batch, slip.date);
      } else if (kind === "CLIENT") {
        await post(u, l, vi, { side: "IN", accountId: x.clientId, currency: cur, d, rows: sums(x.clientRows), batch });
        await numberPayment(batch, slip.date, "REM");
      } else if (kind === "DIRECT") {
        const client = await first(db.select({ n: t.customers.shortName, name: t.customers.name }).from(t.customers).where(eq(t.customers.id, x.clientId))),
          vendor = await first(db.select({ n: t.vendors.shortName, name: t.vendors.name }).from(t.vendors).where(eq(t.vendors.id, x.vendorId)));
        const paid = await post(u, l, vi, { side: "OUT", accountId: x.vendorId, currency: "VND", d: { ...d, method: "DIRECT", account: client?.n || client?.name || null }, rows: sums(x.vendorRows), batch });
        await post(u, l, vi, { side: "IN", accountId: x.clientId, currency: "VND", d: { ...d, method: "DIRECT", account: vendor?.n || vendor?.name || paid.party }, rows: sums(x.clientRows), batch });
        await numberPayment(batch, slip.date, "DIR");
      } else if (kind === "VENDOR_BACK" || kind === "CLIENT_BACK") {
        await postRefund(u, l, vi, { side: kind === "CLIENT_BACK" ? "IN" : "OUT", accountId: text(x.refund?.accountId, 200), currency: cur, amount: slip.amount, source: text(x.refund?.source, 80), d, batch });
        await numberPayment(batch, slip.date, "HT");
      } else if (kind === "STAFF") {
        const employeeId = await employee(),
          over = text(x.advanceId, 60);
        if (over) {
          // what an employee spent above an advance is paid back once, and closes the advance
          if (x.expenseIds?.length) throw new Refused(l("Ghi khoản chi vượt tạm ứng riêng với các chi phí khác", "Record money spent above an advance apart from other expenses"));
          const a = await first(db.select().from(t.advances).where(and(eq(t.advances.id, over), eq(t.advances.employeeId, employeeId), eq(t.advances.status, "ISSUED")))),
            b = a && (await advanceBalance(a));
          if (!a || !b || b.balance >= 0) throw new Refused(l("Khoản tạm ứng này không còn chi vượt. Tải lại trang.", "This advance is no longer overspent. Reload the page."));
          if (b.pending) throw new Refused(l("Còn chi phí chờ duyệt trên khoản tạm ứng này", "Expenses against this advance are still pending approval"));
          if (-b.balance !== slip.amount) throw new Refused(l(`Số tiền phải bằng ${cash(-b.balance, "VND")}`, `The amount must be ${cash(-b.balance, "VND")}`));
          await db.update(t.advances).set({ status: "SETTLED", extraPaidVnd: a.extraPaidVnd + slip.amount, settledOn: slip.date, statusNote: note }).where(eq(t.advances.id, a.id));
          key = a.id + "x";
        } else {
          const ids = [...new Set(Array.isArray(x.expenseIds) ? x.expenseIds.map(String) : [])].slice(0, 300);
          const due = ids.length ? await db.select().from(t.expenses).where(and(inArray(t.expenses.id, ids), eq(t.expenses.employeeId, employeeId), eq(t.expenses.paidBy, "EMPLOYEE"), eq(t.expenses.status, "APPROVED"), isNull(t.expenses.reimbursementId))) : [];
          if (!due.length || due.length !== ids.length) throw new Refused(l("Chọn các chi phí được hoàn. Tải lại trang nếu danh sách đã đổi.", "Choose the expenses it repays. Reload the page if the list has changed."));
          const parts = await paidParts();
          if (due.reduce((n, e) => n + leftOn(e, parts), 0) !== slip.amount) throw new Refused(l(`Tổng chi phí đã chọn phải bằng ${cash(slip.amount, "VND")}`, `The chosen expenses must add up to ${cash(slip.amount, "VND")}`));
          const row = await one(db.insert(t.reimbursements).values({ ref: await nextFinanceRef("RMB"), employeeId, amountVnd: slip.amount, paidOn: slip.date, method: "BANK", reference: slip.bankRef || null, note, createdById: u.id }).returning({ id: t.reimbursements.id }));
          await db.update(t.expenses).set({ reimbursementId: row.id }).where(inArray(t.expenses.id, ids));
          key = row.id;
        }
      } else if (kind === "SALARY") {
        const expense = Number(x.expensePart);
        if (!(expense >= 0 && expense <= slip.amount)) throw new Refused(l("Kiểm tra lại phần phân bổ", "Check how it is split"));
        key = await postPayroll(u, l, vi, { month: text(x.month, 7), employeeId: await employee(), salary: slip.amount - expense, expense, left: Number(x.left), date: slip.date, method: "BANK", reference: slip.bankRef, note: note || slip.content, accountId: account?.id ?? "" });
      } else if (kind === "ADVANCE") {
        const employeeId = await employee(),
          issue = { status: "ISSUED" as const, issuedOn: slip.date, issueMethod: "BANK", issueReference: slip.bankRef || null };
        if (x.advanceId) {
          const done = await db.update(t.advances).set(issue).where(and(eq(t.advances.id, text(x.advanceId, 60)), eq(t.advances.employeeId, employeeId), eq(t.advances.status, "APPROVED"), eq(t.advances.amountVnd, slip.amount))).returning({ id: t.advances.id });
          if (!done.length) throw new Refused(l("Số tiền phải bằng khoản tạm ứng đã duyệt. Tải lại trang nếu vừa có người chi khoản này.", "The amount must match the approved advance. Reload the page if someone has just paid it."));
          key = done[0].id + "o";
        } else {
          const purpose = text(x.purpose, 200);
          if (!purpose) throw new Refused(l("Nhập mục đích tạm ứng", "Say what the advance is for"));
          const row = await one(db.insert(t.advances).values({ ref: await nextFinanceRef("ADV"), employeeId, purpose, amountVnd: slip.amount, ...issue, approvedById: u.id, createdById: u.id }).returning({ id: t.advances.id }));
          key = row.id + "o";
        }
      } else if (kind === "SETTLE") {
        const a = await first(db.select().from(t.advances).where(and(eq(t.advances.id, text(x.advanceId, 60)), eq(t.advances.status, "ISSUED")))),
          b = a && (await advanceBalance(a));
        if (!a || !b) throw new Refused(l("Chọn khoản tạm ứng được hoàn trả", "Choose the advance the money comes back from"));
        if (b.pending) throw new Refused(l("Còn chi phí chờ duyệt trên khoản tạm ứng này", "Expenses against this advance are still pending approval"));
        if (b.balance !== slip.amount) throw new Refused(l(`Nhân viên phải hoàn trả ${cash(Math.max(0, b.balance), "VND")}. Số tiền giao dịch phải bằng số này.`, `${cash(Math.max(0, b.balance), "VND")} has to be returned. The transaction must be for that amount.`));
        await db.update(t.advances).set({ status: "SETTLED", refundedVnd: a.refundedVnd + slip.amount, settledOn: slip.date, statusNote: note }).where(eq(t.advances.id, a.id));
        key = a.id + "r";
      } else if (kind === "INTERNAL") {
        if (!account || !to || account.id === to.id) throw new Refused(l("Chọn tài khoản chuyển và tài khoản nhận khác nhau", "Choose two different accounts"));
        await db.insert(t.payments).values({ ...d, batch, direction: "OUT", amount: slip.amount, currency: cur, party: `${account.name} → ${to.name}`, createdById: u.id });
        await numberPayment(batch, slip.date, "NB");
      } else {
        const party = text(x.purpose, 200) || (incoming ? slip.payer : slip.payee);
        if (!party) throw new Refused(l("Nhập đối tượng hoặc nội dung", "Say who it was with or what for"));
        await db.insert(t.payments).values({ ...d, batch, direction: incoming ? "IN" : "OUT", amount: slip.amount, currency: cur, party, createdById: u.id });
        await numberPayment(batch, slip.date, incoming ? "THU" : "CHI");
      }
      if (await loadBooks()) await saveDetails(key, { accountId: account?.id ?? null, toAccountId: to?.id ?? null, time: slip.time || null });
      await db.update(t.moneyReports).set({ batch: key }).where(eq(t.moneyReports.id, id));
      await copyFiles("sub:" + id, key);
      await audit(u.id, "money.confirm", "Payment", `${kind}; ${incoming ? slip.payer : slip.payee}; ${slip.date}${kind === "SALARY" ? "" : "; " + cash(slip.amount, cur)}`, key);
    },
    async (ready) => {
      const { l, r } = ready;
      if (!kinds.includes(x?.kind)) return l("Chọn loại giao dịch", "Choose what it was");
      const read = readForm(x.slip ?? {}, l, true);
      if (typeof read === "string") return read;
      slip = read;
      if (r.status !== "PENDING" || r.notDuplicate) return;
      if (!(await twinsFor(ready))(r, slip).length) return;
      // the corrected figures are kept, so the page shows what they match
      await db.update(t.moneyReports).set({ checked: JSON.stringify(slip) }).where(and(eq(t.moneyReports.id, id), eq(t.moneyReports.status, "PENDING")));
      return l("Giao dịch này có thể đã được ghi nhận. Xem phần cảnh báo trùng ở đầu trang rồi chọn “Không trùng” hoặc “Gắn vào giao dịch đã có”.", "This may already be recorded. See the warning at the top of the page and choose “Not a duplicate” or “Add to the existing transaction”.");
    },
  );
}
