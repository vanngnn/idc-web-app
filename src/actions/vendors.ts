"use server";
import { revalidatePath } from "next/cache";
import { and, eq } from "drizzle-orm";
import { db, t, first, one } from "@/db";
import { requireUser, type CurrentUser } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { str } from "@/lib/format";
import { getLang } from "@/lib/i18n-server";
import { nameKey } from "@/lib/stock";
import { storeReceipt } from "@/lib/storage";
import { contactsOf, vendorLabel, vendorNamesOf, VENDOR_GROUPS } from "@/lib/vendors";
import { canEditBank, canEditVendors, loadVendors, type Vendor } from "@/lib/vendorServer";
import { readXlsx } from "@/lib/xlsx";

export type VendorResult = { ok?: boolean; error?: string; id?: string };
type L = (vi: string, en: string) => string;
class Refused extends Error {}

async function run(work: (u: CurrentUser, l: L) => Promise<string | void>): Promise<VendorResult> {
  const u = await requireUser(),
    vi = (await getLang()) === "vi";
  const l: L = (a, b) => (vi ? a : b);
  if (!canEditVendors(u)) return { error: l("Bạn không có quyền sửa nhà cung cấp", "You can't edit suppliers") };
  let id: string | void;
  try {
    id = await db.transaction(() => work(u, l));
  } catch (e) {
    if (e instanceof Refused) return { error: e.message };
    throw e;
  }
  revalidatePath("/", "layout");
  return { ok: true, id: id || undefined };
}
const get = (fd: FormData, k: string, max = 200) => (str(fd.get(k)) ?? "").slice(0, max);
const taxKey = (s: string) => s.replace(/[\s.]/g, "");
const isEmail = (s: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s);

/** Supplier names for the pickers in other modules. */
export async function vendorNames(): Promise<{ list: { name: string; hint: string; names: string[] }[]; canAdd: boolean }> {
  const u = await requireUser();
  const all = await loadVendors();
  return {
    list: (all ?? []).filter((v) => v.active).map((v) => ({ name: vendorLabel(v), hint: [v.code, v.category].filter(Boolean).join(" · "), names: vendorNamesOf(v) })),
    canAdd: !!all && canEditVendors(u),
  };
}

const nextCode = (used: Iterable<string>) => {
  let n = 0;
  for (const c of used) n = Math.max(n, Number(c.match(/^NCC(\d+)$/)?.[1]) || 0);
  return "NCC" + String(n + 1).padStart(3, "0");
};
/** Another supplier already known by one of these names. */
const clashOf = (all: Pick<Vendor, "id" | "code" | "name" | "shortName" | "aliases">[], names: string[], except = "") => {
  const keys = names.map(nameKey).filter(Boolean);
  return all.find((v) => v.id !== except && vendorNamesOf(v).some((n) => keys.includes(n)));
};

/** how changed fields are named in the history */
const FIELD_NAMES: Record<string, string> = {
  name: "tên",
  shortName: "tên viết tắt",
  category: "nhóm",
  taxCode: "mã số thuế",
  address: "địa chỉ",
  pic: "PIC",
  phone: "SĐT",
  email: "email",
  paymentTerms: "điều khoản thanh toán",
  bankName: "ngân hàng",
  bankAccount: "số tài khoản",
  bankHolder: "chủ tài khoản",
  note: "ghi chú",
  active: "trạng thái",
};

export async function saveVendor(_prev: VendorResult | undefined, fd: FormData): Promise<VendorResult> {
  return run(async (u, l) => {
    const all = await db.select().from(t.vendors),
      id = get(fd, "id"),
      old = all.find((x) => x.id === id);
    if (id && !old) throw new Refused(l("Nhà cung cấp này không còn nữa. Tải lại trang.", "This supplier no longer exists. Reload the page."));
    const opt = (k: string, max?: number) => get(fd, k, max) || null;
    const name = get(fd, "name"),
      shortName = opt("shortName"),
      taxCode = opt("taxCode", 30),
      email = opt("email");
    if (!name) throw new Refused(l("Nhập tên nhà cung cấp", "Enter the supplier's name"));
    const clash = clashOf(all, [name, shortName ?? ""], id);
    if (clash) throw new Refused(l(`Tên này đang hoặc đã được dùng cho ${clash.code} · ${clash.name}`, `This name is or was used for ${clash.code} · ${clash.name}`));
    const sameTax = taxCode && all.find((x) => x.id !== id && x.taxCode && taxKey(x.taxCode) === taxKey(taxCode));
    if (sameTax) throw new Refused(l(`Mã số thuế này đã có ở ${sameTax.code} · ${sameTax.name}`, `${sameTax.code} · ${sameTax.name} already has this tax code`));
    if (email && !isEmail(email)) throw new Refused(l("Kiểm tra lại email", "Check the email address"));
    const values = { name, shortName, taxCode, email, category: opt("category", 60), address: opt("address", 500), pic: opt("pic"), phone: opt("phone", 60), note: opt("note", 1000) };
    if (!old) {
      const row = await one(db.insert(t.vendors).values({ ...values, code: nextCode(all.map((x) => x.code)), active: true, createdById: u.id }).returning());
      await audit(u.id, "vendor.add", "Vendor", `${row.code} · ${name}`, row.id);
      return row.id;
    }
    const now = new Set([name, shortName ?? ""].map(nameKey));
    const aliases = [...new Set([...(old.aliases ?? "").split("\n"), old.name, old.shortName ?? ""])].filter((x) => x && !now.has(nameKey(x))).join("\n") || null;
    const bank = canEditBank(u) ? { bankName: opt("bankName"), bankAccount: opt("bankAccount", 60), bankHolder: opt("bankHolder") } : {};
    const next = { ...values, ...bank, aliases, paymentTerms: opt("paymentTerms", 500), active: get(fd, "active") === "1" };
    const changed = (Object.keys(next) as (keyof typeof next)[]).filter((k) => k !== "aliases" && (next[k] ?? "") !== (old[k] ?? ""));
    await db.update(t.vendors).set(next).where(eq(t.vendors.id, id));
    // which fields changed, without copying account numbers into the log
    if (changed.length) await audit(u.id, "vendor.update", "Vendor", `${old.code} · ${changed.includes("name") ? old.name + " → " : ""}${name}: ${changed.map((k) => FIELD_NAMES[k] ?? k).join(", ")}`, id);
    return id;
  });
}

/** Adds a supplier by name only, from a picker in another module. */
export async function quickAddVendor(name: string): Promise<VendorResult> {
  const fd = new FormData();
  fd.set("name", String(name));
  return saveVendor(undefined, fd);
}

const vendorOf = async (fd: FormData, l: L) => {
  const v = await first(db.select().from(t.vendors).where(eq(t.vendors.id, get(fd, "vendorId"))));
  if (!v) throw new Refused(l("Nhà cung cấp này không còn nữa. Tải lại trang.", "This supplier no longer exists. Reload the page."));
  return v;
};

export async function saveContact(_prev: VendorResult | undefined, fd: FormData): Promise<VendorResult> {
  return run(async (u, l) => {
    const v = await vendorOf(fd, l),
      list = contactsOf(v.contacts),
      id = get(fd, "id"),
      old = list.find((x) => x.id === id);
    if (id && !old) throw new Refused(l("Người liên hệ này không còn nữa. Tải lại trang.", "This contact no longer exists. Reload the page."));
    const remove = get(fd, "remove") === "1";
    const c = { id: old?.id ?? crypto.randomUUID(), name: get(fd, "name"), role: get(fd, "role"), phone: get(fd, "phone", 60), email: get(fd, "email") };
    if (!remove && !c.name) throw new Refused(l("Nhập tên người liên hệ", "Enter the contact's name"));
    if (!remove && c.email && !isEmail(c.email)) throw new Refused(l("Kiểm tra lại email", "Check the email address"));
    const next = remove ? list.filter((x) => x.id !== id) : old ? list.map((x) => (x.id === id ? c : x)) : [...list, c];
    await db.update(t.vendors).set({ contacts: JSON.stringify(next) }).where(eq(t.vendors.id, v.id));
    await audit(u.id, `vendor.contact.${remove ? "delete" : old ? "update" : "add"}`, "Vendor", `${v.code} · ${remove ? old?.name : c.name}`, v.id);
  });
}

/** Adds a price from a date (earlier ones stay), or takes back one entered by mistake. */
export async function savePrice(_prev: VendorResult | undefined, fd: FormData): Promise<VendorResult> {
  return run(async (u, l) => {
    const v = await vendorOf(fd, l),
      remove = get(fd, "remove");
    if (remove) {
      const row = await first(db.select().from(t.vendorPrices).where(and(eq(t.vendorPrices.id, remove), eq(t.vendorPrices.vendorId, v.id))));
      if (!row || row.deletedAt) throw new Refused(l("Giá này không còn nữa. Tải lại trang.", "This price no longer exists. Reload the page."));
      await db.update(t.vendorPrices).set({ deletedAt: new Date() }).where(eq(t.vendorPrices.id, remove));
      await audit(u.id, "vendor.price.delete", "Vendor", `${v.code} · ${row.item} ${row.price.toLocaleString("vi-VN")} (${row.validFrom})`, v.id);
      return;
    }
    const materialId = get(fd, "materialId"),
      m = materialId ? await first(db.select().from(t.materials).where(eq(t.materials.id, materialId))) : undefined;
    const item = m?.name ?? get(fd, "item"),
      price = Number(get(fd, "price", 30).replace(/\D/g, "")),
      validFrom = get(fd, "validFrom");
    if (!item || (materialId && !m)) throw new Refused(l("Chọn vật tư hoặc nhập tên dịch vụ", "Choose a material or enter a service"));
    if (!(price > 0) || price > 1e12) throw new Refused(l("Nhập đơn giá", "Enter the price"));
    if (!/^\d{4}-\d\d-\d\d$/.test(validFrom) || Number.isNaN(Date.parse(validFrom))) throw new Refused(l("Chọn ngày áp dụng", "Choose the date it applies from"));
    await db.insert(t.vendorPrices).values({ vendorId: v.id, materialId: m?.id ?? null, item, unit: m?.unit ?? (get(fd, "unit", 30) || null), price, validFrom, note: get(fd, "note", 500) || null, createdById: u.id });
    await audit(u.id, "vendor.price.add", "Vendor", `${v.code} · ${item} ${price.toLocaleString("vi-VN")} (${validFrom})`, v.id);
  });
}

export async function saveVendorFiles(_prev: VendorResult | undefined, fd: FormData): Promise<VendorResult> {
  return run(async (u, l) => {
    const v = await vendorOf(fd, l),
      remove = get(fd, "remove");
    if (remove) {
      const f = await first(db.select().from(t.vendorFiles).where(and(eq(t.vendorFiles.id, remove), eq(t.vendorFiles.vendorId, v.id))));
      if (!f || f.deletedAt) throw new Refused(l("Tệp này không còn nữa. Tải lại trang.", "This file no longer exists. Reload the page."));
      await db.update(t.vendorFiles).set({ deletedAt: new Date() }).where(eq(t.vendorFiles.id, remove));
      await audit(u.id, "vendor.file.delete", "Vendor", `${v.code} · ${f.fileName}`, v.id);
      return;
    }
    const files = fd.getAll("files").filter((x): x is File => x instanceof File && x.size > 0);
    if (!files.length) throw new Refused(l("Chọn tệp", "Choose a file"));
    for (const file of files) {
      if (file.size > 20 * 1024 * 1024) throw new Refused(`${file.name} > 20 MB`);
      const { sha256 } = await storeReceipt(Buffer.from(await file.arrayBuffer()), file.name, file.type);
      await db.insert(t.vendorFiles).values({ vendorId: v.id, fileName: file.name, mime: file.type, size: file.size, sha256, uploadedById: u.id });
      await audit(u.id, "vendor.file.add", "Vendor", `${v.code} · ${file.name}`, v.id);
    }
  });
}

// ───────── Excel import ─────────

export type ImportRow = { row: number; code: string; name: string; group: string; state: "new" | "exists" | "error"; why: string };
export type ImportResult = { error?: string; rows?: ImportRow[]; added?: number };

const plain = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/gi, "d").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
const HEADERS: Record<string, string[]> = {
  code: ["ma", "ma ncc", "ma nha cung cap", "code", "supplier code"],
  name: ["ten nha cung cap", "ten ncc", "nha cung cap", "ncc", "ten", "ten day du", "ten cong ty", "name", "supplier", "supplier name"],
  shortName: ["ten viet tat", "ten giao dich", "ten thuong dung", "short name"],
  category: ["nhom", "nhom ncc", "nhom nha cung cap", "loai", "group"],
  taxCode: ["ma so thue", "mst", "tax code"],
  pic: ["pic", "nguoi lien he", "nguoi phu trach", "contact"],
  phone: ["sdt", "so dien thoai", "dien thoai", "phone"],
  email: ["email", "e mail"],
  address: ["dia chi", "address"],
  paymentTerms: ["dieu khoan thanh toan", "payment terms"],
  note: ["ghi chu", "note", "notes"],
  active: ["trang thai", "status"],
};

/** Reads an Excel list of suppliers. Shows what would happen first; adds them with confirm=1. */
export async function importVendors(_prev: ImportResult | undefined, fd: FormData): Promise<ImportResult> {
  const vi = (await getLang()) === "vi";
  const file = fd.get("file");
  let out: ImportResult = {};
  const result = await run(async (u, l) => {
    if (!(file instanceof File) || !file.size) throw new Refused(l("Chọn tệp Excel", "Choose an Excel file"));
    if (file.size > 10 * 1024 * 1024) throw new Refused(l("Tệp lớn hơn 10 MB", "The file is larger than 10 MB"));
    let sheet: string[][];
    try {
      sheet = readXlsx(Buffer.from(await file.arrayBuffer()));
    } catch {
      throw new Refused(l("Không đọc được tệp. Hãy lưu dạng .xlsx rồi thử lại.", "Can't read this file. Save it as .xlsx and try again."));
    }
    const col: Record<string, number> = {};
    const headRow = sheet.slice(0, 20).findIndex((r) => r.some((c) => HEADERS.name.includes(plain(c))));
    if (headRow < 0) throw new Refused(l('Không tìm thấy cột "Tên nhà cung cấp"', 'No "Supplier name" column found'));
    // earlier spellings in each list win, so "Tên nhà cung cấp" beats a plain "Tên"
    for (const [key, names] of Object.entries(HEADERS)) {
      const found = names.map((n) => sheet[headRow].findIndex((c) => plain(c) === n)).find((i) => i >= 0);
      if (found !== undefined) col[key] = found;
    }
    const all: Pick<Vendor, "id" | "code" | "name" | "shortName" | "aliases" | "taxCode">[] = await db.select().from(t.vendors);
    const codes = new Set(all.map((x) => x.code));
    // codes in the file are kept, so automatic ones must start after them
    const reserved = new Set(codes);
    const cell = (r: string[], k: string, max = 200) => (col[k] === undefined ? "" : (r[col[k]] ?? "").slice(0, max));
    const body = sheet.slice(headRow + 1).map((r, i) => ({ r, row: headRow + 2 + i })).filter((x) => x.r.some(Boolean));
    if (body.length > 2000) throw new Refused(l("Tối đa 2.000 dòng mỗi lần", "At most 2,000 rows at a time"));
    for (const x of body) reserved.add(cell(x.r, "code", 30).toUpperCase());
    const rows: ImportRow[] = [],
      add: (typeof t.vendors.$inferInsert)[] = [];
    // Excel drops the leading zero of numbers
    const zero = (s: string, digits: number) => (new RegExp(`^[1-9]\\d{${digits - 2}}$`).test(s) ? "0" + s : s);
    for (const { r, row } of body) {
      const name = cell(r, "name"),
        group = cell(r, "category", 60);
      let code = cell(r, "code", 30).toUpperCase();
      const put = (state: ImportRow["state"], why = "") => rows.push({ row, code, name, group, state, why });
      if (!name) {
        put("error", l("Thiếu tên", "No name"));
        continue;
      }
      if (code && !/^[A-Z0-9][A-Z0-9._/-]*$/.test(code)) {
        put("error", l("Mã không hợp lệ", "Invalid code"));
        continue;
      }
      const shortName = cell(r, "shortName") || null,
        taxCode = zero(cell(r, "taxCode", 30), 10) || null;
      const same = clashOf(all, [name, shortName ?? ""]) ?? (taxCode ? all.find((x) => x.taxCode && taxKey(x.taxCode) === taxKey(taxCode)) : undefined);
      if (same) {
        put("exists", `${same.code} · ${same.name}`);
        continue;
      }
      if (code && codes.has(code)) {
        put("error", l("Mã đã dùng cho nhà cung cấp khác", "Code already used for another supplier"));
        continue;
      }
      if (!code) code = nextCode(reserved);
      codes.add(code);
      reserved.add(code);
      const known = VENDOR_GROUPS.find((g) => plain(g[0]) === plain(group) || plain(g[1]) === plain(group));
      const category = !group || plain(group) === "chua phan loai" ? null : (known?.[0] ?? group);
      all.push({ id: "row" + row, code, name, shortName, aliases: null, taxCode });
      add.push({
        code,
        name,
        shortName,
        category,
        taxCode,
        pic: cell(r, "pic") || null,
        phone: zero(cell(r, "phone", 60), 10) || null,
        email: cell(r, "email") || null,
        address: cell(r, "address", 500) || null,
        paymentTerms: cell(r, "paymentTerms", 500) || null,
        note: cell(r, "note", 1000) || null,
        active: !/ngung|inactive/.test(plain(cell(r, "active"))),
        createdById: u.id,
      });
      put("new");
    }
    out = { rows };
    if (get(fd, "confirm") !== "1") return;
    if (!add.length) throw new Refused(l("Không có nhà cung cấp mới để thêm", "No new suppliers to add"));
    for (let i = 0; i < add.length; i += 200) await db.insert(t.vendors).values(add.slice(i, i + 200));
    await audit(u.id, "vendor.import", "Vendor", `${file.name}: ${add.length}`);
    out = { added: add.length };
  });
  return result.error ? { error: result.error } : out;
}
