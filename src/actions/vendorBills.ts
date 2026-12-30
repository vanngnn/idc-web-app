"use server";

import { revalidatePath } from "next/cache";
import { and, eq, isNull } from "drizzle-orm";
import { db, t, first, one } from "@/db";
import { audit } from "@/lib/audit";
import { requireUser } from "@/lib/auth";
import { purchaseCost } from "@/lib/accountsServer";
import { toQty } from "@/lib/dunnage";
import { vnd } from "@/lib/finance";
import { canApproveFinance, nextFinanceRef, parseTargets } from "@/lib/financeServer";
import { fmtDate, str } from "@/lib/format";
import { getLang } from "@/lib/i18n-server";
import { loadPayments, paidOn } from "@/lib/paymentsServer";
import { fmtQty } from "@/lib/dunnage";
import { storeReceipt } from "@/lib/storage";
import { nextStockRef } from "@/lib/stockServer";
import { lineTotal } from "@/lib/vendorCosts";
import { storeFiles } from "@/lib/vendorLedgerServer";
import { loadBillDetails, loadDueDates } from "@/lib/vendorCostsServer";
import { loadVendors } from "@/lib/vendorServer";
import { findVendor, vendorLabel } from "@/lib/vendors";
import { saveExpense } from "./finance";

export type BillResult = { ok?: boolean; error?: string; /** expenses that look like the same bill */ alike?: { id: string; ref: string }[] };
const isDate = (v: string) => /^\d{4}-\d\d-\d\d$/.test(v) && !Number.isNaN(Date.parse(v));
const whole = (v: unknown) => Number(String(v ?? "").replace(/\D/g, "").slice(0, 13)) || 0;
/** The kind of cost follows from what the vendor does. */
const CATEGORY: Record<string, string> = { "Khách sạn": "accommodation", "Vận chuyển": "shipping", "Vé máy bay": "flights", "Vật tư Dunnage": "materials", "Phụ tùng & thiết bị": "spareparts" };

const setDue = (bill: string, dueDate: string, by: string) => db.insert(t.billDueDates).values({ bill, dueDate, updatedById: by }).onConflictDoUpdate({ target: t.billDueDates.bill, set: { dueDate, updatedById: by } });

type Details = Omit<typeof t.billDetails.$inferInsert, "bill" | "createdAt">;
const setDetails = (bill: string, d: Details) => db.insert(t.billDetails).values({ bill, ...d }).onConflictDoUpdate({ target: t.billDetails.bill, set: d });

/** "Thêm chi phí Vendor": a bill for one Ref, for the company, or for goods taken into stock. */
export async function saveVendorBill(_p: BillResult | undefined, fd: FormData): Promise<BillResult> {
  const u = await requireUser(),
    vi = (await getLang()) === "vi",
    l = (a: string, b: string) => (vi ? a : b),
    get = (k: string, max = 200) => (str(fd.get(k)) ?? "").slice(0, max);
  if (!canApproveFinance(u)) return { error: l("Chỉ kế toán hoặc quản trị viên được nhập", "Only accounting or an admin can add this") };
  const kind = get("kind"),
    typed = get("vendor"),
    date = get("date"),
    due = get("due"),
    invoice = get("invoiceNo");
  if (!typed) return { error: l("Chọn nhà cung cấp", "Choose a vendor") };
  if (!isDate(date)) return { error: l("Chọn ngày phát sinh", "Choose the date") };
  if (due && (!isDate(due) || due < date)) return { error: l("Hạn thanh toán phải từ ngày phát sinh trở đi", "The due date can't be before the date of the cost") };
  if (due && (await loadDueDates()) === null) return { error: l("Cơ sở dữ liệu chưa có bảng hạn thanh toán. Bỏ trống ô này để lưu.", "The due date table hasn't been added to this database yet. Leave the field empty to save.") };
  const v = findVendor((await loadVendors()) ?? [], typed),
    vendor = v ? vendorLabel(v) : typed;

  if (kind !== "stock") {
    const target = get("target");
    if (kind === "ref" && !target) return { error: l("Chọn Ref", "Choose a Ref") };
    const what = get("what", 500);
    if (!what) return { error: l("Nhập nội dung", "Say what it was for") };
    const byQty = get("mode") === "qty",
      qty = toQty(get("qty", 30)),
      price = whole(fd.get("price")),
      amount = byQty ? Math.round((qty ?? 0) * price) : whole(fd.get("amount"));
    if (!(amount > 0) || amount > 1e12) return { error: byQty ? l("Nhập số lượng và đơn giá", "Enter the quantity and unit price") : l("Nhập số tiền phải trả", "Enter the amount to pay") };
    const x = new FormData();
    const set: Record<string, string> = { intent: "submit", title: what, category: CATEGORY[v?.category ?? ""] ?? "supplier", expenseDate: date, amount: String(amount), currency: "VND", paidBy: "SUPPLIER", merchant: vendor, invoiceNo: invoice, overhead: kind === "ref" ? "0" : "1" };
    if (byQty) set.note = `${fmtQty(qty!)}${get("unit", 30) ? " " + get("unit", 30) : ""} × ${vnd(price)}`;
    for (const [k, y] of Object.entries(set)) x.set(k, y);
    if (kind === "ref") x.append("targets", target);
    for (const f of fd.getAll("files")) x.append("files", f);
    const r = await saveExpense(undefined, x);
    if (!r.ok || !r.id) return { error: r.error ?? l("Không lưu được", "Couldn't save") };
    if (due) await setDue("exp:" + r.id, due, u.id);
    if (byQty && (await loadBillDetails())) await setDetails("exp:" + r.id, { qty, unit: get("unit", 30) || null, price, extraVnd: 0, vat: 0, stock: false, materialId: null });
    return { ok: true, alike: (r.duplicates ?? []).map(({ id, ref }) => ({ id, ref })) };
  }

  // goods into the warehouse or boat: one stock slip, which is the bill as well
  if ((await loadPayments()) === null) return { error: l("Cơ sở dữ liệu chưa có bảng thanh toán", "The payments table hasn't been added to this database") };
  const to = get("place") === "DO" ? ("DO" as const) : ("KHO" as const),
    extra = whole(fd.get("extra"));
  let raw: unknown = [];
  try {
    raw = JSON.parse(String(fd.get("lines") ?? "[]"));
  } catch {
    // refused below as empty
  }
  const all = await db.select().from(t.materials),
    lines: { materialId: string; qty: number; price: number }[] = [];
  for (const x of (Array.isArray(raw) ? raw : []).slice(0, 100) as { material?: unknown; qty?: unknown; price?: unknown }[]) {
    if (!x?.material && !x?.qty && !x?.price) continue;
    const m = all.find((y) => y.id === x.material);
    if (!m) return { error: l("Chọn vật tư cho từng dòng", "Choose a material on every line") };
    const qty = toQty(String(x.qty ?? "")),
      price = whole(x.price);
    if (!qty || qty > 1e7) return { error: `${l("Nhập số lượng", "Enter the quantity")}: ${m.name}` };
    if (!price) return { error: `${l("Nhập đơn giá", "Enter the unit price")}: ${m.name}` };
    if (lines.some((y) => y.materialId === m.id)) return { error: `${l("Vật tư bị nhập hai lần", "Material entered twice")}: ${m.name}` };
    lines.push({ materialId: m.id, qty, price });
  }
  if (!lines.length) return { error: l("Thêm ít nhất một vật tư", "Add at least one material") };
  const files: { fileName: string; mime: string; size: number; sha256: string }[] = [];
  for (const f of fd.getAll("files")) {
    if (!(f instanceof File) || !f.size) continue;
    if (f.size > 20 * 1024 * 1024) return { error: `${f.name} > 20 MB` };
    files.push({ fileName: f.name, mime: f.type, size: f.size, sha256: (await storeReceipt(Buffer.from(await f.arrayBuffer()), f.name, f.type)).sha256 });
  }
  const details = lines.length === 1 && !!(await loadBillDetails());
  await db.transaction(async () => {
    const row = await one(db.insert(t.stockMoves).values({ type: "IN", ref: await nextStockRef("IN", date), date, status: "DONE", toPlace: to, party: vendor, orderNo: invoice || null, note: get("what", 1000) || null, createdById: u.id }).returning());
    await db.insert(t.stockLines).values(lines.map((x) => ({ ...x, moveId: row.id })));
    if (extra) await db.insert(t.stockCosts).values({ moveId: row.id, extraVnd: extra, updatedById: u.id });
    for (const f of files) await db.insert(t.stockFiles).values({ ...f, moveId: row.id, uploadedById: u.id });
    if (due) await setDue("nk:" + row.id, due, u.id);
    if (details) await setDetails("nk:" + row.id, { qty: lines[0].qty, unit: null, price: lines[0].price, extraVnd: extra, vat: 0, stock: true, materialId: lines[0].materialId });
    await audit(u.id, "stock.add", "Stock", `${row.ref} (DONE): ${lines.map((x) => `${all.find((m) => m.id === x.materialId)?.name} ${fmtQty(x.qty)}`).join(", ")}; ${vnd((await purchaseCost(row.id))(row.id).total)}`, row.id);
  });
  revalidatePath("/", "layout");
  return { ok: true };
}

/**
 * One line of the Chi phí Vendor table. A line without quantity or price is kept as a draft ("Chưa đủ") and
 * counts nowhere; once complete it is an approved expense, or a stock slip when a material was chosen.
 */
export async function saveCostLine(fd: FormData): Promise<BillResult> {
  const u = await requireUser(),
    vi = (await getLang()) === "vi",
    l = (a: string, b: string) => (vi ? a : b),
    get = (k: string, max = 200) => (str(fd.get(k)) ?? "").slice(0, max);
  if (!canApproveFinance(u)) return { error: l("Chỉ kế toán hoặc quản trị viên được nhập", "Only accounting or an admin can add this") };
  if ((await loadBillDetails()) === null) return { error: l("Cơ sở dữ liệu chưa có bảng này", "This table hasn't been added to the database yet") };
  const gone = { error: l("Dòng này đã thay đổi. Tải lại trang.", "This line has changed. Reload the page.") };

  const bill = get("bill"),
    typed = get("vendor"),
    date = get("date"),
    due = get("due"),
    target = get("target"),
    invoice = get("invoiceNo"),
    place = get("place") === "DO" ? ("DO" as const) : ("KHO" as const);
  if (!isDate(date)) return { error: l("Chọn ngày", "Choose the date") };
  if (!target) return { error: l("Chọn Ref", "Choose a Ref") };
  if (!typed) return { error: l("Chọn vendor", "Choose a vendor") };
  if (due && (!isDate(due) || due < date)) return { error: l("Hạn thanh toán phải từ ngày phát sinh trở đi", "The due date can't be before the date of the cost") };
  const all = (await loadVendors()) ?? [],
    v = findVendor(all, typed),
    vendor = v ? vendorLabel(v) : typed;
  // the saved name may be the full one, a short one or a code
  const moved = (before: string | null) => (v ? findVendor(all, before)?.id !== v.id : vendor !== before);
  const stock = target === "NVL",
    material = stock && get("material") ? await first(db.select().from(t.materials).where(eq(t.materials.id, get("material")))) : undefined;
  if (stock && get("material") && !material) return { error: l("Vật tư này không còn trong danh mục", "This material is no longer in the catalogue") };

  const qtyText = get("qty", 30),
    qty = toQty(qtyText),
    price = whole(fd.get("price")) || null,
    extra = whole(fd.get("extra")),
    vat = Number(get("vat", 10).replace(",", ".") || 0),
    unit = (material?.unit ?? get("unit", 30)) || null;
  if ((qtyText && (qty === null || qty < 0)) || (qty ?? 0) > 1e7) return { error: l("Số lượng không hợp lệ", "Invalid quantity") };
  if (!(vat >= 0 && vat <= 100)) return { error: l("VAT phải từ 0 đến 100%", "VAT must be between 0 and 100%") };
  const figures = { qty: qty || null, price, extra, vat },
    amount = lineTotal(figures);
  if (amount !== null && amount > 1e12) return { error: l("Số tiền quá lớn", "The amount is too large") };
  const what = get("what", 500) || (material ? `${l("Nhập", "Received")} ${qty ? fmtQty(qty) + " " + unit + " " : ""}${material.name}` : "");
  if (!what) return { error: l("Nhập nội dung", "Say what it was for") };
  const details: Details = { qty: figures.qty, unit, price, extraVnd: extra, vat, stock, materialId: material?.id ?? null };
  const setDate = async (key: string) => {
    if (due) await setDue(key, due, u.id);
    else if (bill) await db.delete(t.billDueDates).where(eq(t.billDueDates.bill, key));
  };
  const [type, id] = [bill.slice(0, bill.indexOf(":")), bill.slice(bill.indexOf(":") + 1)];
  const goods = Math.round((qty ?? 0) * (price ?? 0));

  // a line that came in on a stock slip stays on it
  if (type === "nk") {
    const m = await first(db.select().from(t.stockMoves).where(and(eq(t.stockMoves.id, id), isNull(t.stockMoves.deletedAt)))),
      lines = m ? await db.select().from(t.stockLines).where(eq(t.stockLines.moveId, id)) : [];
    if (!m || m.type !== "IN" || lines.length !== 1) return gone;
    if (amount === null) return { error: l("Phiếu đã nhập kho cần đủ số lượng và đơn giá", "Goods already received need a quantity and price") };
    const paid = (await paidOn("nk", id)).reduce((n, p) => n + p.amount, 0);
    if (paid && moved(m.party)) return { error: l("Khoản này đã có thanh toán nên không đổi vendor được", "This already has a payment, so its vendor can't change") };
    if (amount < paid) return { error: l(`Tổng tiền thấp hơn số đã trả (${vnd(paid)})`, `The total is below what was already paid (${vnd(paid)})`) };
    const files = await storeFiles(fd);
    if (typeof files === "string") return { error: files };
    await db.transaction(async () => {
      await db.update(t.stockMoves).set({ date, party: vendor, orderNo: invoice || null, note: what, toPlace: place }).where(eq(t.stockMoves.id, id));
      await db.update(t.stockLines).set({ qty: qty!, price }).where(eq(t.stockLines.id, lines[0].id));
      await db.insert(t.stockCosts).values({ moveId: id, extraVnd: amount - goods, updatedById: u.id }).onConflictDoUpdate({ target: t.stockCosts.moveId, set: { extraVnd: amount - goods, updatedById: u.id } });
      if (files.length) await db.insert(t.stockFiles).values(files.map((f) => ({ ...f, moveId: id, uploadedById: u.id })));
      await setDetails(bill, { ...details, stock: true, materialId: lines[0].materialId, unit: null });
      await setDate(bill);
      await audit(u.id, "stock.update", "Stock", `${m.ref}: ${fmtQty(qty!)} × ${vnd(price!)} = ${vnd(amount)}`, id);
    });
    revalidatePath("/", "layout");
    return { ok: true };
  }

  const old = type === "exp" ? await first(db.select().from(t.expenses).where(eq(t.expenses.id, id))) : undefined;
  if (bill && (!old || old.paidBy !== "SUPPLIER" || !["DRAFT", "APPROVED"].includes(old.status))) return gone;
  const booked = old?.status === "APPROVED";
  if (booked && material) return { error: l("Dòng này đã ghi công nợ. Xóa rồi nhập lại để cộng vào tồn kho.", "This line already counts. Delete it and add it again to put it into stock.") };
  if (booked && amount === null) return { error: l("Dòng đã ghi công nợ cần đủ số lượng và đơn giá", "A line that already counts needs a quantity and price") };
  if (booked && moved(old!.merchant) && (await paidOn("exp", id)).length) return { error: l("Khoản này đã có thanh toán nên không đổi vendor được", "This already has a payment, so its vendor can't change") };
  const overhead = stock || target === "CHUNG",
    category = stock ? "materials" : (CATEGORY[v?.category ?? ""] ?? "supplier");

  if (amount === null) {
    const targets = overhead ? [] : await parseTargets([target], u);
    if (typeof targets === "string") return { error: l("Ref không hợp lệ", "Invalid Ref") };
    const files = await storeFiles(fd);
    if (typeof files === "string") return { error: files };
    const values = { title: what, category, expenseDate: date, amount: 0, currency: "VND" as const, exchangeRate: 1, amountVnd: 0, merchant: vendor, invoiceNo: invoice || null, paidBy: "SUPPLIER" as const, overhead, billable: false };
    await db.transaction(async () => {
      const key = old?.id ?? (await one(db.insert(t.expenses).values({ ...values, ref: await nextFinanceRef("EXP"), status: "DRAFT", createdById: u.id }).returning({ id: t.expenses.id }))).id;
      if (old) {
        await db.update(t.expenses).set(values).where(eq(t.expenses.id, key));
        await db.delete(t.expenseAllocations).where(eq(t.expenseAllocations.expenseId, key));
      }
      if (targets.length) await db.insert(t.expenseAllocations).values(targets.map((x) => ({ expenseId: key, masterId: x.masterId, serviceJobId: x.serviceJobId, amountVnd: 0 })));
      if (files.length) await db.insert(t.expenseFiles).values(files.map((f) => ({ ...f, expenseId: key, uploadedById: u.id })));
      await setDetails("exp:" + key, details);
      await setDate("exp:" + key);
      await audit(u.id, old ? "expense.update" : "expense.create", "Expense", `${what}; ${l("chưa đủ", "incomplete")}`, key);
    });
    revalidatePath("/", "layout");
    return { ok: true };
  }

  if (material) {
    if ((await loadPayments()) === null) return { error: l("Cơ sở dữ liệu chưa có bảng thanh toán", "The payments table hasn't been added to this database") };
    const files = await storeFiles(fd);
    if (typeof files === "string") return { error: files };
    const kept = old ? await db.select().from(t.expenseFiles).where(eq(t.expenseFiles.expenseId, old.id)) : [];
    await db.transaction(async () => {
      const row = await one(db.insert(t.stockMoves).values({ type: "IN", ref: await nextStockRef("IN", date), date, status: "DONE", toPlace: place, party: vendor, orderNo: invoice || null, note: what, createdById: u.id }).returning());
      await db.insert(t.stockLines).values({ moveId: row.id, materialId: material.id, qty: qty!, price });
      if (amount !== goods) await db.insert(t.stockCosts).values({ moveId: row.id, extraVnd: amount - goods, updatedById: u.id });
      const all = [...kept.map(({ fileName, mime, size, sha256 }) => ({ fileName, mime, size, sha256 })), ...files];
      if (all.length) await db.insert(t.stockFiles).values(all.map((f) => ({ ...f, moveId: row.id, uploadedById: u.id })));
      if (old) await dropLine("exp:" + old.id);
      await setDetails("nk:" + row.id, { ...details, unit: null });
      if (due) await setDue("nk:" + row.id, due, u.id);
      await audit(u.id, "stock.add", "Stock", `${row.ref} (DONE): ${material.name} ${fmtQty(qty!)}; ${vnd(amount)}`, row.id);
    });
    revalidatePath("/", "layout");
    return { ok: true };
  }

  const x = new FormData();
  const note = `${fmtQty(qty!)}${unit ? " " + unit : ""} × ${vnd(price!)}${extra ? ` + ${l("bốc xếp, xe", "handling")} ${vnd(extra)}` : ""}${vat ? ` · VAT ${String(vat).replace(".", ",")}%` : ""}`;
  const set: Record<string, string> = { intent: "submit", title: what, category, expenseDate: date, amount: String(amount), currency: "VND", paidBy: "SUPPLIER", merchant: vendor, invoiceNo: invoice, overhead: overhead ? "1" : "0", note };
  if (old) set.id = old.id;
  if (booked) set.changeReason = l("Sửa trong bảng Chi phí Vendor", "Changed in the vendor cost table");
  for (const [k, y] of Object.entries(set)) x.set(k, y);
  if (!overhead) x.append("targets", target);
  for (const f of fd.getAll("files")) x.append("files", f);
  const r = await saveExpense(undefined, x);
  if (!r.ok || !r.id) return { error: r.error ?? l("Không lưu được", "Couldn't save") };
  await setDetails("exp:" + r.id, details);
  await setDate("exp:" + r.id);
  revalidatePath("/", "layout");
  return { ok: true, alike: (r.duplicates ?? []).map(({ id, ref }) => ({ id, ref })) };
}

/** Removes a draft line with what hangs on it. */
async function dropLine(bill: string) {
  await db.delete(t.expenses).where(and(eq(t.expenses.id, bill.slice(4)), eq(t.expenses.status, "DRAFT")));
  await db.delete(t.billDetails).where(eq(t.billDetails.bill, bill));
  await db.delete(t.billDueDates).where(eq(t.billDueDates.bill, bill));
}

/** Takes a line entered by mistake out of the table. One that already counted is kept as refused, so the trail stays. */
export async function removeCostLine(bill: string): Promise<BillResult> {
  const u = await requireUser(),
    vi = (await getLang()) === "vi",
    l = (a: string, b: string) => (vi ? a : b);
  if (!canApproveFinance(u)) return { error: l("Không có quyền", "Permission denied") };
  const gone = { error: l("Dòng này đã thay đổi. Tải lại trang.", "This line has changed. Reload the page.") };
  const [type, id] = String(bill).split(":");
  if ((type !== "exp" && type !== "nk") || !(await loadBillDetails())?.has(bill)) return gone;
  if ((await paidOn(type, id)).length) return { error: l("Khoản này đã có thanh toán. Xóa thanh toán trước.", "This already has a payment. Remove the payment first.") };
  if (type === "nk") {
    const m = await first(db.select().from(t.stockMoves).where(and(eq(t.stockMoves.id, id), isNull(t.stockMoves.deletedAt))));
    if (!m) return gone;
    await db.update(t.stockMoves).set({ deletedAt: new Date() }).where(eq(t.stockMoves.id, id));
    await audit(u.id, "stock.delete", "Stock", m.ref, id);
  } else {
    const e = await first(db.select().from(t.expenses).where(eq(t.expenses.id, id)));
    if (!e || !["DRAFT", "APPROVED"].includes(e.status)) return gone;
    if (e.supplierPaidAt) return { error: l("Khoản này đã ghi là đã trả", "This is already marked as paid") };
    const why = l("Đã xóa khỏi bảng Chi phí Vendor", "Deleted from the vendor cost table");
    if (e.status === "DRAFT") await db.transaction(() => dropLine(bill));
    else await db.update(t.expenses).set({ status: "REJECTED", statusNote: why }).where(eq(t.expenses.id, id));
    await audit(u.id, "expense.delete", "Expense", [e.ref, e.title, vnd(e.amountVnd)].join("; "), id);
  }
  revalidatePath("/", "layout");
  return { ok: true };
}

/** Changes or clears the payment deadline of a bill. */
export async function saveDueDate(bill: string, date: string): Promise<BillResult> {
  const u = await requireUser(),
    vi = (await getLang()) === "vi",
    l = (a: string, b: string) => (vi ? a : b);
  if (!canApproveFinance(u)) return { error: l("Không có quyền", "Permission denied") };
  const [type, id] = String(bill).split(":");
  const found = type === "exp" ? await first(db.select({ id: t.expenses.id }).from(t.expenses).where(eq(t.expenses.id, id ?? ""))) : type === "nk" ? await first(db.select({ id: t.stockMoves.id }).from(t.stockMoves).where(eq(t.stockMoves.id, id ?? ""))) : type === "rec" ? await first(db.select({ id: t.records.id }).from(t.records).where(eq(t.records.id, id ?? ""))) : type === "call" ? await first(db.select({ id: t.agencyCalls.id }).from(t.agencyCalls).where(eq(t.agencyCalls.id, id ?? ""))) : undefined;
  if (!found || (date && !isDate(date))) return { error: l("Dữ liệu không hợp lệ", "Invalid data") };
  if ((await loadDueDates()) === null) return { error: l("Cơ sở dữ liệu chưa có bảng hạn thanh toán", "The due date table hasn't been added to this database yet") };
  if (date) await setDue(bill, date, u.id);
  else await db.delete(t.billDueDates).where(eq(t.billDueDates.bill, bill));
  await audit(u.id, "bill.due", "Payment", `${bill}: ${date ? fmtDate(date) : "—"}`, id);
  revalidatePath("/", "layout");
  return { ok: true };
}
