"use server";
import { revalidatePath } from "next/cache";
import { eq } from "drizzle-orm";
import { db, t, one } from "@/db";
import { requireUser, type CurrentUser } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { cleanVessel, findVessel, type FleetOptions } from "@/lib/fleet";
import { canEditFleet, canViewFleet, loadFleet, type Fleet, type Owner, type Vessel } from "@/lib/fleetServer";
import { str } from "@/lib/format";
import { getLang } from "@/lib/i18n-server";
import { nameKey } from "@/lib/stock";
import { readXlsx } from "@/lib/xlsx";
import type { ImportResult, ImportRow } from "@/components/ImportForm";

export type FleetResult = { ok?: boolean; error?: string; id?: string };
type L = (vi: string, en: string) => string;
class Refused extends Error {}

async function run(work: (u: CurrentUser, l: L, fleet: Fleet) => Promise<string | void>): Promise<FleetResult> {
  const u = await requireUser(),
    vi = (await getLang()) === "vi";
  const l: L = (a, b) => (vi ? a : b);
  if (!canEditFleet(u)) return { error: l("Bạn không có quyền sửa tàu và chủ tàu", "You can't edit vessels and owners") };
  let id: string | void;
  try {
    id = await db.transaction(async () => {
      const fleet = await loadFleet();
      if (!fleet) throw new Refused(l("Danh mục tàu chưa được cài đặt", "The vessel list isn't set up yet"));
      return work(u, l, fleet);
    });
  } catch (e) {
    if (e instanceof Refused) return { error: e.message };
    throw e;
  }
  revalidatePath("/", "layout");
  return { ok: true, id: id || undefined };
}
const get = (fd: FormData, k: string, max = 200) => (str(fd.get(k)) ?? "").normalize("NFC").slice(0, max);
const taxKey = (s: string | null) => (s ?? "").replace(/[\s.]/g, "");
const isEmail = (s: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s);
const imoOf = (s: string) => s.replace(/^\s*imo/i, "").replace(/[\s.:-]/g, "");

/** Vessels and owners for the pickers in other forms; null when there is no list to pick from. */
export async function fleetOptions(): Promise<FleetOptions | null> {
  const u = await requireUser();
  const fleet = canViewFleet(u) ? await loadFleet() : null;
  return (
    fleet && {
      vessels: fleet.vessels.map(({ id, name, aliases, ownerId }) => ({ id, name, aliases, ownerId })),
      owners: fleet.owners.map(({ id, code, name }) => ({ id, code, name })),
    }
  );
}

const OWNER_FIELDS = { code: "mã", name: "tên", taxCode: "mã số thuế", address: "địa chỉ", pic: "PIC", phone: "SĐT", email: "email" };
const VESSEL_FIELDS = { name: "tên", imo: "IMO", flag: "cờ tàu", ownerId: "chủ tàu", note: "ghi chú" };
const changes = <T extends Record<string, string>>(names: T, old: { [K in keyof T]: string | null }, next: { [K in keyof T]: string | null }) =>
  Object.keys(names)
    .filter((k) => (old[k] ?? "") !== (next[k] ?? ""))
    .map((k) => names[k]);

const gone = (l: L) => new Refused(l("Mục này không còn nữa. Tải lại trang.", "This no longer exists. Reload the page."));

/** Gives a vessel to an owner, creating it when the name is new. */
async function give(u: CurrentUser, l: L, fleet: Fleet, name: string, owner: Owner) {
  const v = findVessel(fleet.vessels, name);
  if (v?.ownerId === owner.id) return;
  if (v?.ownerId) {
    const other = fleet.owners.find((o) => o.id === v.ownerId);
    throw new Refused(l(`${v.name} đang thuộc chủ tàu ${other?.code}`, `${v.name} already belongs to ${other?.code}`));
  }
  if (v) {
    await db.update(t.vessels).set({ ownerId: owner.id }).where(eq(t.vessels.id, v.id));
    v.ownerId = owner.id;
    await audit(u.id, "vessel.update", "Vessel", `${v.name} → ${owner.code}`, v.id);
  } else {
    const row = await one(db.insert(t.vessels).values({ name: cleanVessel(name), ownerId: owner.id, createdById: u.id }).returning());
    fleet.vessels.push(row);
    await audit(u.id, "vessel.add", "Vessel", `${row.name} → ${owner.code}`, row.id);
  }
}
/** Names from a repeated field, at most 200 characters each. */
const namesIn = (fd: FormData) => fd.getAll("vessels").map((x) => cleanVessel(String(x)).slice(0, 200)).filter(Boolean);

export async function saveOwner(_prev: FleetResult | undefined, fd: FormData): Promise<FleetResult> {
  return run(async (u, l, fleet) => {
    const id = get(fd, "id"),
      old = fleet.owners.find((o) => o.id === id);
    if (id && !old) throw gone(l);
    if (old && get(fd, "remove") === "1") {
      if (fleet.vessels.some((v) => v.ownerId === id)) throw new Refused(l("Chủ tàu này còn tàu. Chuyển các tàu sang chủ khác trước.", "This owner still has vessels. Move them to another owner first."));
      await db.delete(t.shipOwners).where(eq(t.shipOwners.id, id));
      await audit(u.id, "owner.delete", "ShipOwner", `${old.code} · ${old.name}`, id);
      return;
    }
    const opt = (k: string, max?: number) => get(fd, k, max) || null;
    const name = get(fd, "name"),
      code = get(fd, "code", 60) || name;
    if (!name) throw new Refused(l("Nhập tên chủ tàu", "Enter the owner's name"));
    const values = { code, name, taxCode: opt("taxCode", 30), address: opt("address", 500), pic: opt("pic"), phone: opt("phone", 60), email: opt("email") };
    const others = fleet.owners.filter((o) => o.id !== id);
    const clash =
      others.find((o) => nameKey(o.code) === nameKey(code)) ?? others.find((o) => nameKey(o.name) === nameKey(name)) ?? (values.taxCode ? others.find((o) => taxKey(o.taxCode) === taxKey(values.taxCode)) : undefined);
    if (clash) throw new Refused(l(`Mã, tên hoặc mã số thuế này đã có ở chủ tàu ${clash.code} · ${clash.name}`, `${clash.code} · ${clash.name} already has this code, name or tax code`));
    if (values.email && !isEmail(values.email)) throw new Refused(l("Kiểm tra lại email", "Check the email address"));
    if (old) {
      const changed = changes(OWNER_FIELDS, old, values);
      await db.update(t.shipOwners).set(values).where(eq(t.shipOwners.id, id));
      if (changed.length) await audit(u.id, "owner.update", "ShipOwner", `${old.code === code ? code : `${old.code} → ${code}`}: ${changed.join(", ")}`, id);
      return id;
    }
    const row = await one(db.insert(t.shipOwners).values({ ...values, createdById: u.id }).returning());
    await audit(u.id, "owner.add", "ShipOwner", `${code} · ${name}`, row.id);
    fleet.owners.push(row);
    for (const v of namesIn(fd)) await give(u, l, fleet, v, row);
    return row.id;
  });
}

/** "Chọn tàu có sẵn" on an owner's page. */
export async function assignVessels(_prev: FleetResult | undefined, fd: FormData): Promise<FleetResult> {
  return run(async (u, l, fleet) => {
    const owner = fleet.owners.find((o) => o.id === get(fd, "ownerId"));
    if (!owner) throw gone(l);
    const list = namesIn(fd);
    if (!list.length) throw new Refused(l("Chọn ít nhất một tàu", "Choose at least one vessel"));
    for (const name of list) {
      if (!findVessel(fleet.vessels, name)) throw gone(l);
      await give(u, l, fleet, name, owner);
    }
  });
}

export async function saveVessel(_prev: FleetResult | undefined, fd: FormData): Promise<FleetResult> {
  return run(async (u, l, fleet) => {
    const id = get(fd, "id"),
      old = fleet.vessels.find((v) => v.id === id);
    if (id && !old) throw gone(l);
    if (old && get(fd, "remove") === "1") {
      const used = (await db.select({ name: t.jobs.vesselName, code: t.jobs.code }).from(t.jobs)).concat(await db.select({ name: t.agencyCalls.vesselName, code: t.agencyCalls.ref }).from(t.agencyCalls)).find((x) => findVessel(fleet.vessels, x.name)?.id === id);
      if (used) throw new Refused(l(`Tàu này đã có hồ sơ (${used.code}) nên không xóa được`, `This vessel has jobs (${used.code}), so it can't be deleted`));
      await db.delete(t.vessels).where(eq(t.vessels.id, id));
      await audit(u.id, "vessel.delete", "Vessel", old.name, id);
      return;
    }
    const name = cleanVessel(get(fd, "name")),
      imo = imoOf(get(fd, "imo", 30)) || null,
      ownerId = get(fd, "ownerId") || null;
    if (!name) throw new Refused(l("Nhập tên tàu", "Enter the vessel's name"));
    const others = fleet.vessels.filter((v) => v.id !== id);
    const same = others.find((v) => nameKey(v.name) === nameKey(name));
    if (same) {
      const o = fleet.owners.find((x) => x.id === same.ownerId);
      throw new Refused(l(`${same.name} đã có trong danh mục${o ? `, thuộc chủ tàu ${o.code}` : ", chưa có chủ tàu"}`, `${same.name} is already in the list${o ? `, owned by ${o.code}` : ", without an owner"}`));
    }
    if (imo && !/^\d{7}$/.test(imo)) throw new Refused(l("Số IMO gồm 7 chữ số", "An IMO number has 7 digits"));
    const sameImo = imo && others.find((v) => v.imo === imo);
    if (sameImo) throw new Refused(l(`Số IMO này đã có ở tàu ${sameImo.name}`, `${sameImo.name} already has this IMO number`));
    if (ownerId && !fleet.owners.some((o) => o.id === ownerId)) throw gone(l);
    const values = { name, imo, flag: get(fd, "flag", 60) || null, ownerId, note: get(fd, "note", 1000) || null };
    const code = (x: string | null) => fleet.owners.find((o) => o.id === x)?.code ?? "—";
    if (old) {
      const aliases = [...new Set([...(old.aliases ?? "").split("\n"), old.name])].filter((x) => x && nameKey(x) !== nameKey(name)).join("\n") || null;
      const changed = changes(VESSEL_FIELDS, old, values);
      await db.update(t.vessels).set({ ...values, aliases }).where(eq(t.vessels.id, id));
      if (changed.length) await audit(u.id, "vessel.update", "Vessel", `${old.name === name ? name : `${old.name} → ${name}`}: ${changed.join(", ")}${old.ownerId !== ownerId ? ` (${code(old.ownerId)} → ${code(ownerId)})` : ""}`, id);
      return id;
    }
    const row = await one(db.insert(t.vessels).values({ ...values, createdById: u.id }).returning());
    await audit(u.id, "vessel.add", "Vessel", ownerId ? `${name} → ${code(ownerId)}` : name, row.id);
    return row.id;
  });
}

// ───────── Excel import ─────────

const plain = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/gi, "d").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
type Cols = Record<string, string[]>;
const OWNER_COLS: Cols = {
  name: ["ten chu tau", "chu tau", "ten cong ty", "ten day du", "ten", "name", "owner", "owner name", "ship owner"],
  code: ["ma chu tau", "ma", "ten viet tat", "ma ten viet tat", "code", "owner code"],
  taxCode: ["ma so thue", "mst", "tax code"],
  address: ["dia chi", "address"],
  pic: ["pic", "nguoi lien he", "contact"],
  phone: ["sdt", "so dien thoai", "dien thoai", "phone"],
  email: ["email", "e mail"],
  vessels: ["danh sach tau", "cac tau", "doi tau", "ten tau", "tau", "vessels", "vessel"],
};
const VESSEL_COLS: Cols = {
  name: ["ten tau", "tau", "vessel", "vessel name", "name"],
  imo: ["imo", "so imo", "imo no", "imo number"],
  flag: ["co tau", "co", "quoc tich", "flag"],
  ownerCode: ["ma chu tau", "owner code"],
  owner: ["ten chu tau", "chu tau", "owner", "owner name"],
  note: ["ghi chu", "note", "notes"],
};

/**
 * Reads an Excel list of owners or vessels. Shows what would happen first; saves with confirm=1.
 * Blank details of known owners and vessels are filled in; nothing already entered is changed.
 */
export async function importFleet(_prev: ImportResult | undefined, fd: FormData): Promise<ImportResult> {
  const vi = (await getLang()) === "vi",
    owners = fd.get("kind") === "owners",
    file = fd.get("file");
  let out: ImportResult = {};
  const result = await run(async (u, l, fleet) => {
    if (!(file instanceof File) || !file.size) throw new Refused(l("Chọn tệp Excel", "Choose an Excel file"));
    if (file.size > 10 * 1024 * 1024) throw new Refused(l("Tệp lớn hơn 10 MB", "The file is larger than 10 MB"));
    let sheet: string[][];
    try {
      sheet = readXlsx(Buffer.from(await file.arrayBuffer()));
    } catch {
      throw new Refused(l("Không đọc được tệp. Hãy lưu dạng .xlsx rồi thử lại.", "Can't read this file. Save it as .xlsx and try again."));
    }
    const cols = owners ? OWNER_COLS : VESSEL_COLS;
    // a title such as "CHỦ TÀU" above the table has no other column next to it
    const matches = (r: string[]) => Object.values(cols).filter((names) => r.some((c) => names.includes(plain(c)))).length;
    const heads = sheet.slice(0, 20).map((r, i) => ({ i, n: r.some((c) => cols.name.includes(plain(c))) ? matches(r) : 0 }));
    const headRow = heads.reduce((a, b) => (b.n > a.n ? b : a), { i: -1, n: 0 }).i;
    if (headRow < 0) throw new Refused(owners ? l('Không tìm thấy cột "Tên chủ tàu"', 'No "Owner name" column found') : l('Không tìm thấy cột "Tên tàu"', 'No "Vessel name" column found'));
    const col: Record<string, number> = {};
    for (const [key, names] of Object.entries(cols)) {
      const found = names.map((n) => sheet[headRow].findIndex((c) => plain(c) === n)).find((i) => i >= 0);
      if (found !== undefined) col[key] = found;
    }
    const cell = (r: string[], k: string, max = 200) => (col[k] === undefined ? "" : (r[col[k]] ?? "").normalize("NFC").trim().slice(0, max).replace(/^[-–—]$/, ""));
    const body = sheet.slice(headRow + 1).map((r, i) => ({ r, row: headRow + 2 + i })).filter((x) => x.r.some(Boolean));
    if (body.length > 2000) throw new Refused(l("Tối đa 2.000 dòng mỗi lần", "At most 2,000 rows at a time"));
    // Excel drops the leading zero of numbers
    const zero = (s: string) => (/^[1-9]\d{8}$/.test(s) ? "0" + s : s);

    const newOwners = new Set<string>(),
      newVessels = new Set<string>(),
      touched = new Set<string>();
    const ownerBy = (text: string) => (text ? (fleet.owners.find((o) => nameKey(o.code) === nameKey(text)) ?? fleet.owners.find((o) => nameKey(o.name) === nameKey(text))) : undefined);
    const addOwner = (code: string, name: string): Owner => {
      const o: Owner = { id: crypto.randomUUID(), code: code || name, name, taxCode: null, address: null, pic: null, phone: null, email: null, createdById: u.id, createdAt: new Date() };
      fleet.owners.push(o);
      newOwners.add(o.id);
      return o;
    };
    const addVessel = (name: string): Vessel => {
      const v: Vessel = { id: crypto.randomUUID(), name: cleanVessel(name), aliases: null, imo: null, flag: null, ownerId: null, note: null, createdById: u.id, createdAt: new Date() };
      fleet.vessels.push(v);
      newVessels.add(v.id);
      return v;
    };
    /** fills blank details only, and says whether anything was filled */
    const fill = <T extends { id: string }>(x: T, values: Partial<T>) => {
      let any = false;
      for (const k of Object.keys(values) as (keyof T)[])
        if (values[k] && !x[k]) {
          x[k] = values[k]!;
          any = true;
        }
      if (any) touched.add(x.id);
      return any;
    };

    const rows: ImportRow[] = [];
    for (const { r, row } of body) {
      const name = cell(r, "name");
      const why: string[] = [];
      const put = (state: ImportRow["state"], cells: string[]) => rows.push({ row, state, cells, why: why.join("; ") });
      if (owners) {
        const code = cell(r, "code", 60);
        const list = [...new Set((col.vessels === undefined ? "" : (r[col.vessels] ?? "")).split(/[,;\n]/).map((x) => cleanVessel(x).slice(0, 200)).filter((x) => x && !/^[-–—]$/.test(x)))];
        const cells = [code || name, name, list.join(", ")];
        if (!name && !code) {
          why.push(l("Thiếu tên", "No name"));
          put("error", cells);
          continue;
        }
        const taxCode = zero(cell(r, "taxCode", 30));
        let o = ownerBy(code) ?? ownerBy(name) ?? (taxCode ? fleet.owners.find((x) => taxKey(x.taxCode) === taxKey(taxCode)) : undefined);
        const fresh = !o;
        o ??= addOwner(code, name || code);
        const taxUsed = taxCode && fleet.owners.find((x) => x.id !== o.id && taxKey(x.taxCode) === taxKey(taxCode));
        if (taxUsed) why.push(l(`Bỏ qua MST, đã có ở ${taxUsed.code}`, `Tax code skipped, ${taxUsed.code} has it`));
        let changed = fill(o, { taxCode: taxUsed ? "" : taxCode, address: cell(r, "address", 500), pic: cell(r, "pic"), phone: zero(cell(r, "phone", 60)), email: cell(r, "email") });
        for (const n of list) {
          const v = findVessel(fleet.vessels, n) ?? addVessel(n);
          if (v.ownerId === o.id) continue;
          if (v.ownerId) why.push(l(`${v.name} đang thuộc ${fleet.owners.find((x) => x.id === v.ownerId)?.code}, giữ nguyên`, `${v.name} belongs to ${fleet.owners.find((x) => x.id === v.ownerId)?.code}, left as is`));
          else changed = fill(v, { ownerId: o.id }) || changed;
        }
        put(fresh ? "new" : changed ? "update" : "exists", [o.code, o.name, cells[2]]);
      } else {
        const ownerCode = cell(r, "ownerCode", 60),
          ownerName = cell(r, "owner");
        const cells = [cleanVessel(name), cell(r, "imo", 30), ownerCode || ownerName];
        if (!cleanVessel(name)) {
          why.push(l("Thiếu tên tàu", "No vessel name"));
          put("error", cells);
          continue;
        }
        const known = findVessel(fleet.vessels, name),
          v = known ?? addVessel(name);
        let imo = imoOf(cell(r, "imo", 30));
        if (imo && !/^\d{7}$/.test(imo)) {
          why.push(l("Bỏ qua IMO, phải có 7 chữ số", "IMO skipped, it must have 7 digits"));
          imo = "";
        }
        const imoUsed = imo && fleet.vessels.find((x) => x.id !== v.id && x.imo === imo);
        if (imoUsed) {
          why.push(l(`Bỏ qua IMO, đã có ở ${imoUsed.name}`, `IMO skipped, ${imoUsed.name} has it`));
          imo = "";
        }
        let changed = fill(v, { imo, flag: cell(r, "flag", 60), note: cell(r, "note", 1000) });
        if (ownerCode || ownerName) {
          let o = ownerBy(ownerCode) ?? ownerBy(ownerName);
          if (!o && !v.ownerId) {
            o = addOwner(ownerCode, ownerName || ownerCode);
            why.push(l(`Thêm chủ tàu ${o.code}`, `Adds owner ${o.code}`));
          }
          if (v.ownerId && v.ownerId !== o?.id) why.push(l(`Đang thuộc ${fleet.owners.find((x) => x.id === v.ownerId)?.code}, giữ nguyên`, `Belongs to ${fleet.owners.find((x) => x.id === v.ownerId)?.code}, left as is`));
          else if (o) changed = fill(v, { ownerId: o.id }) || changed;
        }
        put(known ? (changed ? "update" : "exists") : "new", cells);
      }
    }
    out = { rows };
    if (get(fd, "confirm") !== "1") return;
    const done = rows.filter((x) => x.state === "new" || x.state === "update").length;
    if (!done) throw new Refused(l("Không có gì mới để thêm", "Nothing new to add"));
    const addO = fleet.owners.filter((o) => newOwners.has(o.id)),
      addV = fleet.vessels.filter((v) => newVessels.has(v.id));
    for (let i = 0; i < addO.length; i += 200) await db.insert(t.shipOwners).values(addO.slice(i, i + 200));
    for (let i = 0; i < addV.length; i += 200) await db.insert(t.vessels).values(addV.slice(i, i + 200));
    for (const { id, ...x } of fleet.owners) if (touched.has(id) && !newOwners.has(id)) await db.update(t.shipOwners).set({ taxCode: x.taxCode, address: x.address, pic: x.pic, phone: x.phone, email: x.email }).where(eq(t.shipOwners.id, id));
    for (const { id, ...x } of fleet.vessels) if (touched.has(id) && !newVessels.has(id)) await db.update(t.vessels).set({ imo: x.imo, flag: x.flag, note: x.note, ownerId: x.ownerId }).where(eq(t.vessels.id, id));
    await audit(u.id, owners ? "owner.import" : "vessel.import", owners ? "ShipOwner" : "Vessel", `${file.name}: ${done} (+${addO.length} chủ tàu, +${addV.length} tàu)`);
    out = { added: done };
  });
  return result.error ? { error: result.error } : out;
}
