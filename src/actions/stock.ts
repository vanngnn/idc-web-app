"use server";
import { revalidatePath } from "next/cache";
import { and, eq, inArray, isNull } from "drizzle-orm";
import { db, t, first, one } from "@/db";
import { requireUser, type CurrentUser } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { str } from "@/lib/format";
import { getLang } from "@/lib/i18n-server";
import { fmtQty, toQty } from "@/lib/dunnage";
import { storeReceipt } from "@/lib/storage";
import { PREFIX, STARTER, balances, nameKey, namesOf, type StockPlace, type StockType } from "@/lib/stock";
import { findVendor, priceOn } from "@/lib/vendors";
import { purchaseCost } from "@/lib/accountsServer";
import { loadPayments, paidOn } from "@/lib/paymentsServer";
import { canEditStock, loadMaterials, loadStock } from "@/lib/stockServer";

/** Names and units of the materials in use, for the dunnage form. */
export async function catalogueNames() {
  await requireUser();
  return ((await loadMaterials()) ?? []).filter((m) => m.active).map(({ name, unit }) => ({ name, unit }));
}

export type StockResult = { ok?: boolean; error?: string };
type L = (vi: string, en: string) => string;
class Refused extends Error {}

/** Checks permission, runs the change in one transaction; a Refused error undoes it and is shown. */
async function run(work: (u: CurrentUser, l: L) => Promise<void>): Promise<StockResult> {
  const u = await requireUser(),
    vi = (await getLang()) === "vi";
  const l: L = (a, b) => (vi ? a : b);
  if (!canEditStock(u)) return { error: l("Bạn không có quyền sửa kho vật tư", "You can't edit stock") };
  await loadPayments(); // finds out outside the transaction whether the table exists
  try {
    await db.transaction(() => work(u, l));
  } catch (e) {
    if (e instanceof Refused) return { error: e.message };
    throw e;
  }
  revalidatePath("/", "layout");
  return { ok: true };
}
const get = (fd: FormData, k: string, max = 200) => (str(fd.get(k)) ?? "").slice(0, max);
const isDate = (v: string) => /^\d{4}-\d\d-\d\d$/.test(v) && !Number.isNaN(Date.parse(v));
const isPlace = (v: string): v is StockPlace => v === "KHO" || v === "DO";

async function nextMaterialCode() {
  const used = await db.select({ c: t.materials.code }).from(t.materials);
  const n = used.reduce((max, x) => Math.max(max, Number(x.c.match(/^VT(\d+)$/)?.[1]) || 0), 0);
  return "VT" + String(n + 1).padStart(3, "0");
}

export async function saveCatalogueItem(_prev: StockResult | undefined, fd: FormData): Promise<StockResult> {
  return run(async (u, l) => {
    const all = await db.select().from(t.materials),
      id = get(fd, "id"),
      old = all.find((x) => x.id === id);
    if (id && !old) throw new Refused(l("Vật tư này không còn nữa. Tải lại trang.", "This material no longer exists. Reload the page."));
    const name = get(fd, "name"),
      unit = get(fd, "unit", 30),
      category = get(fd, "category", 60);
    if (!name) throw new Refused(l("Nhập tên vật tư", "Enter the material name"));
    if (!category) throw new Refused(l("Chọn nhóm vật tư", "Choose a group"));
    if (!unit) throw new Refused(l("Chọn đơn vị tính", "Choose a unit"));
    const clash = all.find((x) => x.id !== id && namesOf(x).includes(nameKey(name)));
    if (clash) throw new Refused(l(`Tên này đang hoặc đã được dùng cho ${clash.code} · ${clash.name}`, `This name is or was used for ${clash.code} · ${clash.name}`));
    // quantities already recorded are in the old unit
    if (old && nameKey(old.unit) !== nameKey(unit) && (await loadStock())?.entries.some((e) => e.lines.some((x) => x.material === id)))
      throw new Refused(l(`Đã có giao dịch tính theo "${old.unit}" nên không thể đổi đơn vị. Hãy thêm vật tư mới.`, `There are transactions in "${old.unit}", so the unit can't change. Add a new material instead.`));
    const number = (key: string, label: string, whole = false) => {
      const raw = get(fd, key, 30);
      if (!raw) return null;
      const n = whole ? Number(raw.replace(/[.,\s]/g, "")) : toQty(raw);
      if (n === null || !Number.isFinite(n) || n > 1e12) throw new Refused(`${l("Kiểm tra lại", "Check")}: ${label}`);
      return n;
    };
    const values = {
      name,
      unit,
      category,
      buyPrice: number("buyPrice", l("Đơn giá mua", "Buying price"), true),
      sellPrice: number("sellPrice", l("Đơn giá bán", "Selling price"), true),
      minWarehouse: number("minWarehouse", l("Tồn tối thiểu - Kho", "Warehouse minimum")),
      minBoat: number("minBoat", l("Tồn tối thiểu - Đò", "Boat minimum")),
      supplier: get(fd, "supplier") || null,
      spec: get(fd, "spec", 1000) || null,
      active: get(fd, "active") === "1",
    };
    if (old) {
      const renamed = nameKey(old.name) !== nameKey(name);
      const aliases = renamed ? [...new Set([...(old.aliases ?? "").split("\n"), old.name])].filter((x) => x && nameKey(x) !== nameKey(name)).join("\n") : old.aliases;
      await db.update(t.materials).set({ ...values, aliases }).where(eq(t.materials.id, id));
      await audit(u.id, "stock.material.update", "Material", `${old.code} · ${renamed ? old.name + " → " : ""}${name}`, id);
    } else {
      const row = await one(db.insert(t.materials).values({ ...values, code: await nextMaterialCode(), createdById: u.id }).returning());
      await audit(u.id, "stock.material.add", "Material", `${row.code} · ${name}`, row.id);
    }
  });
}

/** Fills an empty catalogue with the usual dunnage materials. */
export async function addStarterMaterials(): Promise<StockResult> {
  return run(async (u, l) => {
    if ((await db.select({ id: t.materials.id }).from(t.materials)).length) throw new Refused(l("Danh mục đã có vật tư", "The catalogue isn't empty"));
    await db.insert(t.materials).values(STARTER.map(([name, unit], i) => ({ code: "VT" + String(i + 1).padStart(3, "0"), name, unit, category: "Dunnage", active: true, createdById: u.id })));
    await audit(u.id, "stock.material.add", "Material", STARTER.map((x) => x[0]).join(", "));
  });
}

/** Next slip number of a type for the year of its date. Deleted slips keep theirs. */
async function nextRef(type: StockType, date: string) {
  const prefix = PREFIX[type] + date.slice(2, 4) + "-";
  const n = (await db.select({ ref: t.stockMoves.ref }).from(t.stockMoves))
    .filter((x) => x.ref.startsWith(prefix))
    .reduce((max, x) => Math.max(max, Number(x.ref.slice(prefix.length)) || 0), 0);
  return prefix + String(n + 1).padStart(3, "0");
}

/** Creates or changes a slip (IN, OUT or MOVE), planned or done, with its attached documents. */
export async function saveSlip(_prev: StockResult | undefined, fd: FormData): Promise<StockResult> {
  return run(async (u, l) => {
    const id = get(fd, "id"),
      old = id ? await first(db.select().from(t.stockMoves).where(eq(t.stockMoves.id, id))) : undefined;
    if (id && (!old || old.deletedAt || old.type === "COUNT")) throw new Refused(l("Phiếu này không còn nữa. Tải lại trang.", "This slip no longer exists. Reload the page."));
    const type = (old?.type ?? get(fd, "type")) as StockType;
    if (!["IN", "OUT", "MOVE"].includes(type)) throw new Refused(l("Chọn loại phiếu", "Choose a slip type"));
    const date = get(fd, "date"),
      from = get(fd, "from"),
      to = get(fd, "to");
    if (!isDate(date)) throw new Refused(l("Chọn ngày", "Choose a date"));
    if (type !== "IN" && !isPlace(from)) throw new Refused(l("Chọn nơi xuất", "Choose where it leaves from"));
    if (type !== "OUT" && !isPlace(to)) throw new Refused(l("Chọn nơi nhập", "Choose where it goes to"));
    if (type === "MOVE" && from === to) throw new Refused(l("Nơi đi và nơi đến phải khác nhau", "Choose two different places"));

    let raw: unknown;
    try {
      raw = JSON.parse(String(fd.get("lines") ?? "[]"));
    } catch {
      raw = [];
    }
    const all = await db.select().from(t.materials);
    const before = old ? await db.select().from(t.stockLines).where(eq(t.stockLines.moveId, old.id)) : [];
    // what this supplier charged for a material on the day; else the reference price
    const vendor = type === "IN" ? findVendor(await db.select().from(t.vendors), get(fd, "party")) : undefined;
    const prices = vendor ? await db.select().from(t.vendorPrices).where(and(eq(t.vendorPrices.vendorId, vendor.id), isNull(t.vendorPrices.deletedAt))) : [];
    const lines: { materialId: string; qty: number; price: number | null }[] = [];
    for (const x of (Array.isArray(raw) ? raw : []).slice(0, 100) as { material?: unknown; qty?: unknown }[]) {
      if (!x?.material && !x?.qty) continue;
      const m = all.find((y) => y.id === x.material);
      if (!m) throw new Refused(l("Chọn vật tư cho từng dòng", "Choose a material on every line"));
      const qty = toQty(String(x.qty ?? ""));
      if (!qty || qty > 1e7) throw new Refused(`${l("Nhập số lượng", "Enter the quantity")}: ${m.name}`);
      if (lines.some((y) => y.materialId === m.id)) throw new Refused(`${l("Vật tư bị nhập hai lần", "Material entered twice")}: ${m.name}`);
      const kept = before.find((y) => y.materialId === m.id);
      lines.push({ materialId: m.id, qty, price: kept && old?.party === (get(fd, "party") || null) && old?.date === date ? kept.price : (priceOn(prices.filter((p) => p.materialId === m.id), date)?.price ?? kept?.price ?? m.buyPrice) });
    }
    if (!lines.length) throw new Refused(l("Thêm ít nhất một vật tư", "Add at least one material"));

    const values = {
      date,
      status: get(fd, "status") === "DONE" ? ("DONE" as const) : ("PLANNED" as const),
      fromPlace: type === "IN" ? null : (from as StockPlace),
      toPlace: type === "OUT" ? null : (to as StockPlace),
      party: get(fd, "party") || null,
      orderNo: get(fd, "orderNo") || null,
      note: get(fd, "note", 1000) || null,
    };
    const paid = old ? (await paidOn("nk", old.id)).reduce((n, p) => n + p.amount, 0) : 0;
    if (paid && (values.status !== "DONE" || values.party !== old!.party)) throw new Refused(l("Phiếu này đã có thanh toán cho nhà cung cấp, nên không đổi được nhà cung cấp hoặc trạng thái.", "This purchase already has a supplier payment, so its supplier and status can't change."));
    const row = old
      ? await one(db.update(t.stockMoves).set(values).where(eq(t.stockMoves.id, old.id)).returning())
      : await one(db.insert(t.stockMoves).values({ ...values, type, ref: await nextRef(type, date), createdById: u.id }).returning());
    if (old) await db.delete(t.stockLines).where(eq(t.stockLines.moveId, old.id));
    await db.insert(t.stockLines).values(lines.map((x) => ({ ...x, moveId: row.id })));
    if (paid && (await purchaseCost(row.id))(row.id).total < paid) throw new Refused(l("Tổng tiền thấp hơn số đã trả nhà cung cấp", "The total is below what was already paid to the supplier"));

    const drop = fd.getAll("dropFile").map(String);
    if (old && drop.length) {
      const mine = (await db.select().from(t.stockFiles).where(eq(t.stockFiles.moveId, old.id))).filter((f) => drop.includes(f.id));
      if (mine.length) await db.delete(t.stockFiles).where(inArray(t.stockFiles.id, mine.map((f) => f.id)));
    }
    for (const file of fd.getAll("files")) {
      if (!(file instanceof File) || !file.size) continue;
      if (file.size > 20 * 1024 * 1024) throw new Refused(`${file.name} > 20 MB`);
      const { sha256 } = await storeReceipt(Buffer.from(await file.arrayBuffer()), file.name, file.type);
      await db.insert(t.stockFiles).values({ moveId: row.id, fileName: file.name, mime: file.type, size: file.size, sha256, uploadedById: u.id });
    }
    const what = lines.map((x) => `${all.find((m) => m.id === x.materialId)?.name} ${fmtQty(x.qty)}`).join(", ");
    await audit(u.id, `stock.${old ? "update" : "add"}`, "Stock", `${row.ref} (${values.status}): ${what}`, row.id);
  });
}

/** Records a stock count: the place is set to what was counted, as of that day. */
export async function saveCount(_prev: StockResult | undefined, fd: FormData): Promise<StockResult> {
  return run(async (u, l) => {
    const place = get(fd, "place"),
      date = get(fd, "date");
    if (!isPlace(place)) throw new Refused(l("Chọn vị trí kiểm kê", "Choose where you counted"));
    if (!isDate(date)) throw new Refused(l("Chọn ngày", "Choose a date"));
    const stock = await loadStock();
    if (!stock) throw new Refused(l("Kho vật tư chưa được cài đặt", "Stock isn't set up yet"));
    const expected = balances(stock, { until: date });
    const lines: { materialId: string; qty: number; counted: number }[] = [];
    for (const m of stock.materials) {
      const raw = get(fd, "qty:" + m.id, 20);
      if (!raw) continue;
      const counted = toQty(raw);
      if (counted === null || counted > 1e7) throw new Refused(`${l("Kiểm tra lại số lượng", "Check the quantity")}: ${m.name}`);
      lines.push({ materialId: m.id, counted, qty: Math.round((counted - expected[m.id][place]) * 1000) / 1000 });
    }
    if (!lines.length) throw new Refused(l("Nhập số thực tế cho ít nhất một vật tư", "Enter a counted quantity for at least one material"));
    const row = await one(
      db.insert(t.stockMoves).values({ ref: await nextRef("COUNT", date), type: "COUNT", date, status: "DONE", toPlace: place, note: get(fd, "note", 1000) || null, createdById: u.id }).returning(),
    );
    await db.insert(t.stockLines).values(lines.map((x) => ({ ...x, moveId: row.id })));
    const off = lines.filter((x) => x.qty).map((x) => `${stock.materials.find((m) => m.id === x.materialId)?.name} ${x.qty > 0 ? "+" : ""}${fmtQty(x.qty)}`);
    await audit(u.id, "stock.count", "Stock", `${row.ref} ${place}: ${off.join(", ") || "="}`, row.id);
  });
}

export async function deleteSlip(_prev: StockResult | undefined, fd: FormData): Promise<StockResult> {
  return run(async (u, l) => {
    const row = await first(db.select().from(t.stockMoves).where(eq(t.stockMoves.id, get(fd, "id"))));
    if (!row || row.deletedAt) throw new Refused(l("Phiếu này không còn nữa. Tải lại trang.", "This slip no longer exists. Reload the page."));
    if ((await paidOn("nk", row.id)).length) throw new Refused(l("Phiếu này đã có thanh toán cho nhà cung cấp. Xóa thanh toán trong Phải trả trước.", "This purchase already has a supplier payment. Remove it under Accounts payable first."));
    await db.update(t.stockMoves).set({ deletedAt: new Date() }).where(eq(t.stockMoves.id, row.id));
    await audit(u.id, "stock.delete", "Stock", row.ref, row.id);
  });
}
