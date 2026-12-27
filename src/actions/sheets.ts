"use server";

import crypto from "node:crypto";
import { revalidatePath } from "next/cache";
import { and, eq, inArray } from "drizzle-orm";
import { db, t, first, one } from "@/db";
import type { PaidBy } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { getT } from "@/lib/i18n-server";
import { portfolio } from "@/lib/portfolio";
import { hasAgency } from "@/lib/workspace";
import { storeReceipt } from "@/lib/storage";
import { vnd } from "@/lib/finance";
import { canApproveFinance, nextFinanceRef } from "@/lib/financeServer";
import { loadRates, loadSheets, storeRates } from "@/lib/sheetServer";
import { computeAmounts, fieldsOf, isTemplate, needsRef, rateFor, readSheet, sheetTitle, sheetTotal, TEMPLATE, TEMPLATES, type Template } from "@/lib/expenseTemplates";

export type SheetInput = {
  key: string;
  id?: string;
  jobId: string;
  template: Template;
  date: string;
  fund: string;
  info: Record<string, string>;
  typed: Record<string, string>;
  /** the fixed rates the form showed, by field */
  rates?: Record<string, number>;
  note: string;
  removeFiles: string[];
};
export type SheetsResult = { ok?: boolean; error?: string; key?: string; sent?: boolean; saved?: { id: string; ref: string; code: string; vnd: number }[] };

class Refused extends Error {
  constructor(
    message: string,
    readonly key?: string,
  ) {
    super(message);
  }
}

/** Saves every Ref of a submission as its own expense, all or none. */
export async function saveSheets(_p: SheetsResult | undefined, fd: FormData): Promise<SheetsResult> {
  const u = await requireUser();
  const vi = (await getT()).lang === "vi";
  const l = (a: string, b: string) => (vi ? a : b);
  const submit = fd.get("intent") === "submit";
  const reason = String(fd.get("changeReason") ?? "").trim().slice(0, 500);
  const accountant = canApproveFinance(u);
  try {
    let items: SheetInput[];
    try {
      items = JSON.parse(String(fd.get("items")));
    } catch {
      items = [];
    }
    if (!Array.isArray(items) || !items.length || items.length > 50) throw new Refused(l("Thêm ít nhất một Ref", "Add at least one Ref"));
    const [sheets, rates, jobList] = await Promise.all([loadSheets(), loadRates(), portfolio(u)]);
    if (!sheets) throw new Refused(l("Mục này chưa được cài đặt trong cơ sở dữ liệu", "This isn't set up in the database yet"));
    const jobs = new Map(jobList.map((j) => [j.id, j]));

    const text = (v: unknown, max = 200) => (typeof v === "string" ? v.trim().slice(0, max) : "");
    const prepare = async (x: SheetInput) => {
      const other = isTemplate(x.template) && !needsRef(x.template);
      const job = other ? undefined : jobs.get(x.jobId);
      const no = (m: string) => new Refused(`${job?.code ?? (other ? TEMPLATE[x.template].title : "Ref")}: ${m}`, text(x.key));
      if (!isTemplate(x.template) || (!other && (job?.service ?? "AGY") !== x.template) || (!other && !job)) throw no(l("Ref không hợp lệ", "Invalid Ref"));

      const old = x.id ? await first(db.select().from(t.expenses).where(eq(t.expenses.id, x.id))) : undefined;
      const oldSheet = old && sheets.find((s) => s.expenseId === old.id);
      if (x.id) {
        if (!old || !oldSheet) throw no(l("Chi phí này không còn nữa", "This expense no longer exists"));
        const mine = old.createdById === u.id || old.employeeId === u.id;
        const editable = (mine && (old.status === "DRAFT" || old.status === "RETURNED")) || (accountant && old.status !== "REJECTED" && old.status !== "DRAFT" && !old.reimbursementId);
        if (!editable) throw no(l("Không thể sửa chi phí này", "This expense can't be edited"));
        if (old.status === "APPROVED" && !reason) throw no(l("Nhập lý do khi sửa chi phí đã duyệt", "Give a reason for changing an approved expense"));
      } else if (job?.status === "CANCELLED") throw no(l("Hồ sơ đã hủy", "This job is cancelled"));

      if (!/^\d{4}-\d\d-\d\d$/.test(x.date) || Number.isNaN(Date.parse(x.date))) throw no(l("Chọn ngày chi", "Choose the expense date"));
      const employeeId = old?.employeeId ?? u.id;
      const [paidBy, advanceId = null] = text(x.fund).split(":") as [PaidBy, string?];
      if (!["EMPLOYEE", "COMPANY", "ADVANCE"].includes(paidBy)) throw no(l("Chọn nguồn chi", "Choose the source of funds"));
      if (paidBy === "ADVANCE") {
        const adv = advanceId ? await first(db.select().from(t.advances).where(eq(t.advances.id, advanceId))) : undefined;
        // an expense may keep the advance it already has, even once that is settled
        if (!adv || adv.employeeId !== employeeId || (adv.status !== "ISSUED" && old?.advanceId !== adv.id)) throw no(l("Chọn khoản tạm ứng đã chi", "Choose an issued advance"));
      }

      const saved = oldSheet && oldSheet.template === x.template ? readSheet(oldSheet.data) : undefined;
      // otherwise an amount typed before a rate was set would be read as a quantity
      if (fieldsOf(x.template).some((i) => text(x.typed?.[i.key]) && rateFor(x.template, i.key, rates, saved) !== x.rates?.[i.key]))
        throw no(l("Đơn giá vừa thay đổi. Lưu lại các số đã nhập rồi tải lại trang.", "The fixed rates have just changed. Note what you typed, then reload the page."));
      const data = {
        info: Object.fromEntries(TEMPLATE[x.template].info.map((i) => [i.key, text(x.info?.[i.key])]).filter(([, v]) => v)),
        amounts: computeAmounts(x.template, Object.fromEntries(fieldsOf(x.template).map((i) => [i.key, text(x.typed?.[i.key], 30)])), rates, saved),
      };
      const blank = TEMPLATE[x.template].info.find((i) => i.required && !data.info[i.key]);
      if (blank) throw no(l(`Nhập ${blank.name[0].toLowerCase()}`, `Fill in "${blank.name[1]}"`));
      const total = sheetTotal(data.amounts);
      if (!total) throw no(l("Nhập ít nhất một khoản tiền", "Enter at least one amount"));
      if (total > 1e12) throw no(l("Số tiền quá lớn", "The amount is too large"));

      const files = fd.getAll("file:" + x.key).filter((f): f is File => f instanceof File && f.size > 0);
      for (const f of files) if (f.size > 20 * 1024 * 1024) throw no(l(`Tệp ${f.name} lớn hơn 20 MB`, `${f.name} is larger than 20 MB`));
      const master = !job ? null : job.service === "AGY" || !job.service ? job.id : job.masterId;
      if (job && !master) throw no(l("Hồ sơ này chưa gắn với AGY gốc", "This job isn't linked to a master AGY"));
      return { x, job, master, old, oldSheet, employeeId, paidBy, advanceId: paidBy === "ADVANCE" ? advanceId : null, data, total, files, note: text(x.note, 1000) || null };
    };
    const ready: Awaited<ReturnType<typeof prepare>>[] = [];
    for (const x of items) ready.push(await prepare(x));

    // files are stored before the database changes, so a failed upload leaves no half-saved expense
    const stored = await Promise.all(
      ready.map((r) => Promise.all(r.files.map(async (f) => ({ fileName: f.name, mime: f.type, size: f.size, sha256: (await storeReceipt(Buffer.from(await f.arrayBuffer()), f.name, f.type)).sha256 })))),
    );

    const batch = ready.find((r) => r.oldSheet)?.oldSheet?.batch ?? crypto.randomUUID();
    const saved = await db.transaction(async () => {
      const out: NonNullable<SheetsResult["saved"]> = [];
      for (const [i, r] of ready.entries()) {
        const { old } = r;
        const values = {
          title: sheetTitle(r.x.template, r.data),
          category: "tpl-" + r.x.template,
          expenseDate: r.x.date,
          amount: r.total,
          currency: "VND",
          exchangeRate: 1,
          amountVnd: r.total,
          paidBy: r.paidBy,
          employeeId: r.employeeId,
          advanceId: r.advanceId,
          note: r.note,
          overhead: !r.job,
        };
        const send = submit && (!old || old.status === "DRAFT" || old.status === "RETURNED");
        const status = send ? ("SUBMITTED" as const) : (old?.status ?? ("DRAFT" as const));
        const sending = send ? { submittedAt: new Date(), statusNote: null } : {};
        let id: string, ref: string;
        if (old) {
          ({ id, ref } = old);
          await db.update(t.expenses).set({ ...values, status, ...sending }).where(eq(t.expenses.id, id));
          await db.delete(t.expenseAllocations).where(eq(t.expenseAllocations.expenseId, id));
          const gone = (r.x.removeFiles ?? []).map(String);
          if (gone.length) await db.delete(t.expenseFiles).where(and(eq(t.expenseFiles.expenseId, id), inArray(t.expenseFiles.id, gone)));
          await db.update(t.expenseSheets).set({ jobId: r.job?.id ?? null, template: r.x.template, data: JSON.stringify(r.data) }).where(eq(t.expenseSheets.expenseId, id));
        } else {
          ref = await nextFinanceRef("EXP");
          id = (await one(db.insert(t.expenses).values({ ...values, ref, status, ...sending, billable: false, createdById: u.id }).returning({ id: t.expenses.id }))).id;
          await db.insert(t.expenseSheets).values({ expenseId: id, batch, jobId: r.job?.id ?? null, template: r.x.template, data: JSON.stringify(r.data) });
        }
        // a master AGY without the Agency service carries it as a general cost
        if (r.job && r.master) {
          const serviceJobId = r.job.id === r.master && !hasAgency(r.job) ? null : r.job.id;
          await db.insert(t.expenseAllocations).values({ expenseId: id, masterId: r.master, serviceJobId, amountVnd: r.total });
        }
        for (const f of stored[i]) await db.insert(t.expenseFiles).values({ ...f, expenseId: id, uploadedById: u.id });
        await audit(u.id, old?.status === "APPROVED" ? "expense.adjust" : send ? "expense.submit" : old ? "expense.update" : "expense.create", "Expense", [ref, r.job?.code ?? values.title, vnd(r.total), old?.status === "APPROVED" ? reason : ""].filter(Boolean).join("; "), id);
        out.push({ id, ref, code: r.job?.code ?? values.title, vnd: r.total });
      }
      return out;
    });
    revalidatePath("/", "layout");
    return { ok: true, sent: submit, saved };
  } catch (e) {
    if (e instanceof Refused) return { error: e.message, key: e.key };
    // before migration 0006 every sheet needs a job
    if ([e, (e as { cause?: unknown })?.cause].some((x) => (x as { code?: string })?.code === "23502"))
      return { error: l("Chi phí khác chưa được cài đặt trong cơ sở dữ liệu", "Other costs aren't set up in the database yet") };
    throw e;
  }
}

/** Fixed rates: a field with one asks for a quantity instead of an amount. */
export async function saveRates(_p: { ok?: boolean; error?: string } | undefined, fd: FormData) {
  const u = await requireUser();
  if (!canApproveFinance(u)) return { error: "Permission denied" };
  const rates: Record<string, number> = {};
  for (const tpl of TEMPLATES)
    for (const x of fieldsOf(tpl)) {
      const n = Number(String(fd.get(`${tpl}.${x.key}`) ?? "").replace(/\D/g, "").slice(0, 10));
      if (n) rates[`${tpl}.${x.key}`] = n;
    }
  await storeRates(rates);
  await audit(u.id, "expense.rates", "Preference", Object.entries(rates).map(([k, v]) => `${k} ${v.toLocaleString("vi-VN")}`).join(", ") || "—");
  revalidatePath("/", "layout");
  return { ok: true };
}
