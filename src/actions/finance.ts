"use server";

import { leftOn, paidParts } from "@/lib/payrollBooks";
import { revalidatePath } from "next/cache";
import { and, eq, inArray, isNull } from "drizzle-orm";
import { storeJobFile, storeReceipt } from "@/lib/storage";
import { db, t, first, one } from "@/db";
import type { PaidBy } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { str, todayIso } from "@/lib/format";
import { getT } from "@/lib/i18n-server";
import { CATEGORY_GROUPS, equalSplit, vnd } from "@/lib/finance";
import { OWN_FOLDER, jobFolders } from "@/lib/jobFolders";
import { INVOICE_FOLDER, PRIVATE_FOLDERS } from "@/lib/crew";
import { portfolio } from "@/lib/portfolio";
import { loadPayments, paidOn } from "@/lib/paymentsServer";
import { syncSupplierPaid } from "@/lib/supplierPaid";
import { checkLedger, numberPayment } from "@/lib/vendorLedgerServer";
import { inTeam, teamOf } from "@/lib/peopleServer";
import { canEditJobDept } from "@/lib/auth";
import {
  advanceBalance,
  canApproveFinance,
  findDuplicates,
  nextFinanceRef,
  parseTargets,
  type DupFlag,
} from "@/lib/financeServer";

export type SaveResult = { ok?: boolean; error?: string; id?: string; ref?: string; duplicates?: DupFlag[] };

const CATEGORIES = new Set(CATEGORY_GROUPS.flatMap((g) => g.items.map((i) => i[0])));
const PAID: PaidBy[] = ["COMPANY", "EMPLOYEE", "SUPPLIER", "ADVANCE"];

function refresh() {
  revalidatePath("/", "layout");
}

/**
 * Create or update an expense (one receipt), its equal-split allocations and its files.
 * intent=draft keeps it as a draft, intent=submit sends it to accounting.
 */
export async function saveExpense(_p: SaveResult | undefined, fd: FormData): Promise<SaveResult> {
  const u = await requireUser();
  const { lang } = await getT();
  const vi = lang === "vi";
  const l = (a: string, b: string) => (vi ? a : b);
  const f = (k: string) => str(fd.get(k));
  const accountant = canApproveFinance(u);

  const id = f("id");
  const old = id ? (await first(db.select().from(t.expenses).where(eq(t.expenses.id, id)))) : undefined;
  if (id && !old) return { error: "Not found" };
  if (old) {
    const mine = old.createdById === u.id || old.employeeId === u.id;
    const editable =
      (mine && (old.status === "DRAFT" || old.status === "RETURNED")) ||
      (accountant && old.status !== "REJECTED" && !old.reimbursementId && !(await paidParts()).has(old.id));
    if (!editable) return { error: l("Không thể sửa chi phí này", "This expense can't be edited") };
    if (old.status === "APPROVED" && !f("changeReason"))
      return { error: l("Nhập lý do khi sửa chi phí đã duyệt", "Give a reason for changing an approved expense") };
  }

  const title = f("title"),
    category = f("category"),
    expenseDate = f("expenseDate");
  const amount = Number(String(fd.get("amount") ?? "").replace(/[^\d.]/g, ""));
  const currency = f("currency") === "USD" ? "USD" : "VND";
  const rate = currency === "VND" ? 1 : Number(f("exchangeRate"));
  const paidBy = f("paidBy") as PaidBy;
  if (!title || !category || !CATEGORIES.has(category) || !expenseDate || !(amount > 0) || !PAID.includes(paidBy))
    return { error: l("Vui lòng điền đủ các ô bắt buộc", "Please fill in the required fields") };
  if (currency !== "VND" && !(rate > 0)) return { error: l("Nhập tỷ giá quy đổi sang VND", "Enter the exchange rate to VND") };
  const amountVnd = Math.round(amount * rate);

  // who paid / who is owed — employees can only claim for themselves
  let employeeId = f("employeeId");
  if (paidBy === "EMPLOYEE" || paidBy === "ADVANCE") {
    if (!employeeId) employeeId = u.id;
    if (employeeId !== u.id && !accountant) return { error: l("Chỉ kế toán được nhập thay nhân viên khác", "Only accounting can enter expenses for someone else") };
  } else employeeId = employeeId || null;

  // money already paid to the supplier belongs to this expense
  const paid = old ? (await paidOn("exp", old.id)).reduce((n, p) => n + p.amount, 0) : 0;
  if (paid && (paidBy !== "SUPPLIER" || amountVnd < paid))
    return { error: l(`Đã ghi nhận trả nhà cung cấp ${vnd(paid)}. Xóa khoản thanh toán đó trong Phải trả trước khi sửa.`, `${vnd(paid)} was already paid to the supplier. Remove that payment under Accounts payable first.`) };

  let advanceId: string | null = null;
  if (paidBy === "ADVANCE") {
    advanceId = f("advanceId");
    const adv = advanceId ? (await first(db.select().from(t.advances).where(eq(t.advances.id, advanceId)))) : undefined;
    if (!adv || adv.status !== "ISSUED" || adv.employeeId !== employeeId)
      return { error: l("Chọn khoản tạm ứng đã chi cho nhân viên này", "Choose an issued advance for this employee") };
  }

  const overhead = fd.get("overhead") === "1";
  const targets = overhead ? [] : (await parseTargets(fd.getAll("targets").map(String), u));
  if (typeof targets === "string") return { error: l("Hồ sơ / dịch vụ không hợp lệ", "Invalid job or service") };
  if (!overhead && targets.length === 0) return { error: l("Chọn ít nhất một hồ sơ hoặc dịch vụ", "Choose at least one job or service") };

  // receipt files
  const uploads = fd.getAll("files").filter((x): x is File => x instanceof File && x.size > 0);
  const stored: { name: string; mime: string; size: number; sha256: string }[] = [];
  for (const file of uploads) {
    if (file.size > 20 * 1024 * 1024) return { error: l(`Tệp ${file.name} lớn hơn 20 MB`, `${file.name} is larger than 20 MB`) };
    const buf = Buffer.from(await file.arrayBuffer());
    const { sha256 } = await storeReceipt(buf, file.name, file.type);
    stored.push({ name: file.name, mime: file.type, size: file.size, sha256 });
  }
  const removeFiles = fd.getAll("removeFile").map(String);

  const submit = f("intent") === "submit";
  // what a vendor bills is owed as soon as it is handed in: only its payment is confirmed
  const direct = paidBy === "SUPPLIER",
    sent = direct ? ("APPROVED" as const) : ("SUBMITTED" as const),
    done = direct ? { approvedById: u.id, approvedAt: new Date() } : {};
  const values = {
    title,
    category,
    expenseDate,
    amount,
    currency,
    exchangeRate: rate,
    amountVnd,
    merchant: f("merchant"),
    invoiceNo: f("invoiceNo"),
    paidBy,
    employeeId,
    advanceId,
    overhead,
    billable: !overhead && fd.get("billable") === "1",
    note: f("note"),
  };

  const result = await db.transaction(async () => {
      let expenseId: string, ref: string;
      if (old) {
        const status =
          old.status === "APPROVED" ? "APPROVED" : submit ? sent : old.status === "SUBMITTED" ? "SUBMITTED" : old.status;
        await db.update(t.expenses)
                  .set({ ...values, status, ...(submit && old.status !== "APPROVED" ? { submittedAt: new Date(), statusNote: null, ...done } : {}) })
                  .where(eq(t.expenses.id, old.id));
        expenseId = old.id;
        ref = old.ref;
        await db.delete(t.expenseAllocations).where(eq(t.expenseAllocations.expenseId, old.id));
        if (removeFiles.length)
          await db.delete(t.expenseFiles)
                      .where(and(eq(t.expenseFiles.expenseId, old.id), inArray(t.expenseFiles.id, removeFiles)));
      } else {
        ref = (await nextFinanceRef("EXP"));
        expenseId = (await one(db
                .insert(t.expenses)
                .values({
                  ...values,
                  ref,
                  status: submit ? sent : "DRAFT",
                  ...(submit ? done : {}),
                  submittedAt: submit ? new Date() : null,
                  createdById: u.id,
                })
                .returning({ id: t.expenses.id }))).id;
      }
      // equal split, exact to the đồng
      const parts = equalSplit(amountVnd, targets.length);
      for (const [i, tg] of targets.entries())
        await db.insert(t.expenseAllocations).values({ expenseId, masterId: tg.masterId, serviceJobId: tg.serviceJobId, amountVnd: parts[i] });
      for (const s of stored)
        await db.insert(t.expenseFiles)
                  .values({ expenseId, fileName: s.name, mime: s.mime, size: s.size, sha256: s.sha256, uploadedById: u.id });
      if (paid) await syncSupplierPaid(expenseId);
      return { expenseId, ref };
    });

  (await audit(
        u.id,
        old ? (old.status === "APPROVED" ? "expense.adjust" : submit ? "expense.submit" : "expense.update") : submit ? "expense.submit" : "expense.create",
        "Expense",
        [result.ref, vnd(amountVnd), targets.length > 1 ? `${targets.length} jobs` : null, f("changeReason")].filter(Boolean).join("; "),
        result.expenseId,
      ));

  const hashes = (await db
      .select({ h: t.expenseFiles.sha256 })
      .from(t.expenseFiles)
      .where(eq(t.expenseFiles.expenseId, result.expenseId)))
    .map((x) => x.h);
  const duplicates = (await findDuplicates({ id: result.expenseId, amountVnd, expenseDate, merchant: values.merchant, invoiceNo: values.invoiceNo, employeeId, hashes }));
  if (duplicates.length) (await audit(u.id, "expense.duplicate_flag", "Expense", `${result.ref} ~ ${duplicates.map((d) => d.ref).join(", ")}`, result.expenseId));

  refresh();
  return { ok: true, id: result.expenseId, ref: result.ref, duplicates };
}

/** Decision on a submitted expense, by accounting or by the lead / deputy of the person's department. */
export async function decideExpense(id: string, decision: "approve" | "reject" | "return", note?: string) {
  const u = await requireUser();
  const e = (await first(db.select().from(t.expenses).where(eq(t.expenses.id, id))));
  if (!canApproveFinance(u) && !(e && inTeam(await teamOf(u), u, e))) return { error: "Permission denied" };
  if (!e || e.status !== "SUBMITTED") return { error: "Not pending" };
  if (decision !== "approve" && !note?.trim()) return { error: "Reason required" };
  // several people can approve, so only the first decision counts
  const done = await db.update(t.expenses)
        .set(
          decision === "approve"
            ? { status: "APPROVED", approvedById: u.id, approvedAt: new Date(), statusNote: null }
            : { status: decision === "reject" ? "REJECTED" : "RETURNED", statusNote: note!.trim() },
        )
        .where(and(eq(t.expenses.id, id), eq(t.expenses.status, "SUBMITTED")))
        .returning({ id: t.expenses.id });
  if (!done.length) return { error: "Not pending" };
  (await audit(u.id, "expense." + decision, "Expense", [e.ref, note].filter(Boolean).join("; "), id));
  refresh();
  return { ok: true };
}

export async function deleteDraftExpense(id: string) {
  const u = await requireUser();
  const e = (await first(db.select().from(t.expenses).where(eq(t.expenses.id, id))));
  if (!e || e.status !== "DRAFT" || e.createdById !== u.id) return { error: "Not allowed" };
  await db.delete(t.expenses).where(eq(t.expenses.id, id));
  (await audit(u.id, "expense.delete", "Expense", e.ref, id));
  refresh();
  return { ok: true };
}

export async function markSupplierPaid(id: string) {
  const u = await requireUser();
  if (!canApproveFinance(u)) return { error: "Permission denied" };
  const e = (await first(db.select().from(t.expenses).where(eq(t.expenses.id, id))));
  if (!e || e.status !== "APPROVED" || e.paidBy !== "SUPPLIER" || e.supplierPaidAt) return { error: "Not allowed" };
  const known = await loadPayments();
  if (known === null) await db.update(t.expenses).set({ supplierPaidAt: new Date() }).where(eq(t.expenses.id, id));
  else {
    await checkLedger();
    await db.transaction(async () => {
      const left = e.amountVnd - (await paidOn("exp", id)).reduce((n, p) => n + p.amount, 0);
      const batch = crypto.randomUUID();
      if (left > 0) await db.insert(t.payments).values({ batch, direction: "OUT", date: todayIso(), amount: left, currency: "VND", targetType: "exp", targetId: id, party: e.merchant ?? e.title, method: "BANK", createdById: u.id });
      if (left > 0) await numberPayment(batch, todayIso());
      await syncSupplierPaid(id);
    });
  }
  (await audit(u.id, "expense.supplier_paid", "Expense", e.ref, id));
  refresh();
  return { ok: true };
}

/**
 * Pay several employees' approved, unreimbursed expenses — one reimbursement (one transfer)
 * per employee, all sharing a batch reference. Paying does not create another expense.
 */
export async function payReimbursements(_p: { ok?: boolean; error?: string; message?: string } | undefined, fd: FormData) {
  const u = await requireUser();
  const { lang } = await getT();
  const vi = lang === "vi";
  if (!canApproveFinance(u)) return { error: "Permission denied" };
  const employees = fd.getAll("employee").map(String).filter(Boolean);
  const paidOn = str(fd.get("paidOn")) ?? todayIso();
  const method = fd.get("method") === "CASH" ? "CASH" : "BANK";
  const reference = str(fd.get("reference"));
  if (!employees.length) return { error: vi ? "Chọn ít nhất một nhân viên" : "Select at least one employee" };

  const batch = employees.length > 1 ? `B${Date.now().toString(36).toUpperCase()}` : null;
  const parts = await paidParts();
  let total = 0,
    count = 0;
  await db.transaction(async () => {
        for (const emp of employees) {
          const due = (await db
                  .select()
                  .from(t.expenses)
                  .where(and(eq(t.expenses.employeeId, emp), eq(t.expenses.paidBy, "EMPLOYEE"), eq(t.expenses.status, "APPROVED"), isNull(t.expenses.reimbursementId))));
          if (!due.length) continue;
          const amount = due.reduce((s, x) => s + leftOn(x, parts), 0);
          const ref = (await nextFinanceRef("RMB"));
          const r = (await one(db
                  .insert(t.reimbursements)
                  .values({ ref, batch, employeeId: emp, amountVnd: amount, paidOn, method, reference, createdById: u.id })
                  .returning({ id: t.reimbursements.id })));
          await db.update(t.expenses).set({ reimbursementId: r.id }).where(inArray(t.expenses.id, due.map((x) => x.id)));
          (await audit(u.id, "reimbursement.pay", "Reimbursement", `${ref}; ${vnd(amount)}; ${due.map((x) => x.ref).join(", ")}`, r.id));
          total += amount;
          count++;
        }
      });
  refresh();
  return {
    ok: true,
    message: vi ? `Đã ghi nhận ${count} khoản hoàn ứng, tổng ${vnd(total)}` : `Recorded ${count} reimbursements, ${vnd(total)} in total`,
  };
}

// ───────── cash advances ─────────

export async function requestAdvance(_p: { ok?: boolean; error?: string } | undefined, fd: FormData) {
  const u = await requireUser();
  const { lang } = await getT();
  const vi = lang === "vi";
  const amount = Math.round(Number(String(fd.get("amount") ?? "").replace(/[^\d]/g, "")));
  const purpose = str(fd.get("purpose"));
  if (!(amount > 0) || !purpose) return { error: vi ? "Nhập số tiền và mục đích" : "Enter the amount and purpose" };
  let employeeId = str(fd.get("employeeId")) ?? u.id;
  if (employeeId !== u.id && !canApproveFinance(u)) employeeId = u.id;
  const masterId = str(fd.get("masterId"));
  if (masterId && !(await portfolio(u)).some((j) => j.id === masterId && !j.masterId))
    return { error: "AGY" };
  const ref = (await nextFinanceRef("ADV"));
  const row = (await one(db
      .insert(t.advances)
      .values({ ref, employeeId, masterId, purpose, amountVnd: amount, deadline: str(fd.get("deadline")), createdById: u.id })
      .returning({ id: t.advances.id })));
  (await audit(u.id, "advance.request", "Advance", `${ref}; ${vnd(amount)}`, row.id));
  refresh();
  return { ok: true };
}

export async function decideAdvance(id: string, decision: "approve" | "reject" | "cancel", note?: string) {
  const u = await requireUser();
  const a = (await first(db.select().from(t.advances).where(eq(t.advances.id, id))));
  if (!a) return { error: "Not found" };
  if (decision === "cancel") {
    if (a.createdById !== u.id && !canApproveFinance(u)) return { error: "Permission denied" };
    if (a.status !== "SUBMITTED" && a.status !== "APPROVED") return { error: "Not allowed" };
    await db.update(t.advances).set({ status: "CANCELLED" }).where(eq(t.advances.id, id));
  } else {
    if (!canApproveFinance(u) || a.status !== "SUBMITTED") return { error: "Not allowed" };
    if (decision === "reject" && !note?.trim()) return { error: "Reason required" };
    await db.update(t.advances)
            .set(decision === "approve" ? { status: "APPROVED", approvedById: u.id } : { status: "REJECTED", statusNote: note!.trim() })
            .where(eq(t.advances.id, id));
  }
  (await audit(u.id, "advance." + decision, "Advance", [a.ref, note].filter(Boolean).join("; "), id));
  refresh();
  return { ok: true };
}

export async function issueAdvance(_p: { ok?: boolean; error?: string } | undefined, fd: FormData) {
  const u = await requireUser();
  const id = String(fd.get("id"));
  const a = (await first(db.select().from(t.advances).where(eq(t.advances.id, id))));
  if (!canApproveFinance(u) || !a || a.status !== "APPROVED") return { error: "Not allowed" };
  await db.update(t.advances)
        .set({
          status: "ISSUED",
          issuedOn: str(fd.get("issuedOn")) ?? todayIso(),
          issueMethod: fd.get("method") === "CASH" ? "CASH" : "BANK",
          issueReference: str(fd.get("reference")),
        })
        .where(eq(t.advances.id, id));
  (await audit(u.id, "advance.issue", "Advance", `${a.ref}; ${vnd(a.amountVnd)}`, id));
  refresh();
  return { ok: true };
}

/** Close an advance: record the money returned by the employee or paid extra by the company. */
export async function settleAdvance(_p: { ok?: boolean; error?: string } | undefined, fd: FormData) {
  const u = await requireUser();
  const { lang } = await getT();
  const vi = lang === "vi";
  const id = String(fd.get("id"));
  const a = (await first(db.select().from(t.advances).where(eq(t.advances.id, id))));
  if (!canApproveFinance(u) || !a || a.status !== "ISSUED") return { error: "Not allowed" };
  const b = (await advanceBalance(a));
  if (b.pending > 0)
    return { error: vi ? "Còn chi phí chờ duyệt trên khoản tạm ứng này" : "Expenses against this advance are still pending approval" };
  // balance > 0: employee returns it; < 0: company pays the shortfall
  const refunded = b.balance > 0 ? b.balance : 0;
  const extra = b.balance < 0 ? -b.balance : 0;
  await db.update(t.advances)
        .set({
          status: "SETTLED",
          refundedVnd: a.refundedVnd + refunded,
          extraPaidVnd: a.extraPaidVnd + extra,
          settledOn: str(fd.get("settledOn")) ?? todayIso(),
          statusNote: str(fd.get("note")),
        })
        .where(eq(t.advances.id, id));
  (await audit(u.id, "advance.settle", "Advance", `${a.ref}; ${refunded ? "refund " + vnd(refunded) : extra ? "extra " + vnd(extra) : "balanced"}`, id));
  refresh();
  return { ok: true };
}

// ───────── job documents ─────────

export async function uploadJobFiles(_p: { ok?: boolean; error?: string } | undefined, fd: FormData) {
  const u = await requireUser();
  const jobId = String(fd.get("jobId"));
  const folder = String(fd.get("folder"));
  const job = (await portfolio(u)).find((j) => j.id === jobId);
  if (!job) return { error: "Not found" };
  const place = (await jobFolders(job)).find((x) => x[0] === folder);
  if (!place) return { error: "Folder" };
  if (job.service === "CC" && PRIVATE_FOLDERS.includes(folder) && !canEditJobDept(u, job.departmentId)) return { error: "Permission denied" };
  const files = fd.getAll("files").filter((x): x is File => x instanceof File && x.size > 0);
  if (!files.length) return { error: "No files" };
  for (const file of files) {
    if (file.size > 50 * 1024 * 1024) return { error: `${file.name} > 50 MB` };
    const stored = await storeJobFile(job.code, folder, Buffer.from(await file.arrayBuffer()), file.name, file.type);
    const row = (await one(db
          .insert(t.jobFiles)
          .values({ jobId, folder, fileName: file.name, storedName: stored, mime: file.type, size: file.size, uploadedById: u.id })
          .returning({ id: t.jobFiles.id })));
    (await audit(u.id, "document.upload", "Job", `${job.code} / ${folder.startsWith(OWN_FOLDER) ? place[1] : folder} / ${file.name}`, row.id));
  }
  revalidatePath(`/jobs/${jobId}`);
  return { ok: true };
}

export async function deleteJobFile(id: string) {
  const u = await requireUser();
  const f = (await first(db.select().from(t.jobFiles).where(eq(t.jobFiles.id, id))));
  // Trip Account files and crew change invoices are managed on their own tabs
  if (!f || f.deletedAt || f.folder.startsWith("trip-") || f.folder === INVOICE_FOLDER) return { error: "Not found" };
  const job = (await portfolio(u)).find((j) => j.id === f.jobId);
  if (!job || (f.uploadedById !== u.id && !canEditJobDept(u, job.departmentId))) return { error: "Permission denied" };
  await db.update(t.jobFiles).set({ deletedAt: new Date(), deletedById: u.id }).where(eq(t.jobFiles.id, id));
  (await audit(u.id, "document.delete", "Job", `${job.code} / ${f.folder} / ${f.fileName}`, id));
  revalidatePath(`/jobs/${f.jobId}`);
  return { ok: true };
}
