"use server";

import { revalidatePath } from "next/cache";
import { db, t, one } from "@/db";
import { cash, tidy, type Cur, type InvoiceLine } from "@/lib/accounts";
import { audit } from "@/lib/audit";
import { canByCode, requireUser } from "@/lib/auth";
import { getLang } from "@/lib/i18n-server";
import { loadInvoiceDetails } from "@/lib/paymentsServer";
import { financeAccess, portfolio } from "@/lib/portfolio";

export type InvoiceForm = { jobId: string; number: string; currency: Cur; rate: number; issuedOn: string; due: string; note: string; lines: InvoiceLine[] };
const isDate = (v: string) => /^\d{4}-\d\d-\d\d$/.test(v) && !Number.isNaN(Date.parse(v));
const text = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");

/** A client's invoice with its lines, in đồng or dollars. It waits for approval like any other. */
export async function saveInvoice(f: InvoiceForm): Promise<{ ok?: boolean; error?: string }> {
  const u = await requireUser(),
    vi = (await getLang()) === "vi",
    l = (a: string, b: string) => (vi ? a : b);
  if (!financeAccess(u) || !canByCode(u, "ACCOUNTING", "FULL")) return { error: l("Không có quyền", "Permission denied") };
  if ((await loadInvoiceDetails()) === null) return { error: l("Cơ sở dữ liệu chưa có bảng chi tiết hóa đơn", "The invoice details table hasn't been added to this database yet") };
  const job = (await portfolio(u)).find((j) => j.id === f?.jobId);
  if (!job) return { error: l("Chọn Ref", "Choose a Ref") };
  if (job.customerId === "pending-client") return { error: l("Hồ sơ này chưa có khách hàng", "This job has no client yet") };
  const currency: Cur = f.currency === "USD" ? "USD" : "VND",
    rate = currency === "USD" ? Number(f.rate) : null,
    lines = (Array.isArray(f.lines) ? f.lines : []).slice(0, 100).map((x) => ({ text: text(x?.text, 200), amount: tidy(Number(x?.amount) || 0, currency) })).filter((x) => x.text || x.amount),
    amount = tidy(lines.reduce((n, x) => n + x.amount, 0), currency),
    total = Math.round(amount * (rate ?? 1));
  if (!isDate(f.issuedOn)) return { error: l("Nhập ngày phát hành", "Enter the issue date") };
  if (f.due && (!isDate(f.due) || f.due < f.issuedOn)) return { error: l("Hạn thanh toán phải từ ngày phát hành trở đi", "The due date can't be before the issue date") };
  if (rate !== null && !(rate >= 1000 && rate <= 100_000)) return { error: l("Nhập tỷ giá VND/USD", "Enter the VND/USD rate") };
  if (!lines.length || lines.some((x) => !x.text || !x.amount)) return { error: l("Mỗi dòng cần nội dung và số tiền", "Every line needs a description and an amount") };
  if (!(amount > 0) || !Number.isSafeInteger(total) || total > 1e12) return { error: l("Tổng tiền không hợp lệ", "Invalid total") };
  const error = await db.transaction(async () => {
    const used = new Set((await db.select({ kind: t.records.kind, state: t.records.state, title: t.records.title }).from(t.records)).filter((x) => x.kind === "invoice" && x.state !== "rejected").map((x) => x.title.toUpperCase()));
    let title = text(f.number, 60);
    if (title && used.has(title.toUpperCase())) return l("Số hóa đơn này đã có", "This invoice number is already used");
    // without a number it takes the Ref; the next ones get -2, -3…
    for (let n = 1; !title; n++) if (!used.has((job.code + (n > 1 ? `-${n}` : "")).toUpperCase())) title = job.code + (n > 1 ? `-${n}` : "");
    const row = await one(db.insert(t.records).values({ kind: "invoice", title, jobId: job.id, customerId: job.customerId, service: job.service, amount: total, note: text(f.note, 500) || null, date: f.due || null, state: "draft", actorId: u.id }).returning({ id: t.records.id }));
    await db.insert(t.invoiceDetails).values({ invoice: row.id, currency, amount, rate, issuedOn: f.issuedOn, lines: JSON.stringify(lines) });
    await audit(u.id, "invoice.create", "Record", `${title}: ${cash(amount, currency)}`, row.id);
    return "";
  });
  if (error) return { error };
  revalidatePath("/", "layout");
  return { ok: true };
}
