/** Stock arithmetic shared by the Kho & Vật tư pages (server and client). */
import type { StockPlace, StockType } from "@/db/schema";

export type { StockPlace, StockType };
export type StockMaterial = {
  id: string;
  code: string;
  name: string;
  aliases: string | null;
  category: string;
  unit: string;
  buyPrice: number | null;
  sellPrice: number | null;
  minWarehouse: number | null;
  minBoat: number | null;
  supplier: string | null;
  spec: string | null;
  active: boolean;
};
export type StockEntry = {
  id: string;
  ref: string;
  /** SHIP = a delivery recorded on a dunnage job */
  type: StockType | "SHIP";
  date: string;
  time: string;
  done: boolean;
  from: StockPlace | null;
  to: StockPlace | null;
  party: string;
  orderNo: string;
  note: string;
  /** material null: delivered under a name that isn't in the catalogue */
  lines: { material: string | null; name: string; unit: string; qty: number; counted: number | null }[];
  files: { id: string; name: string }[];
  /** SHIP only */
  jobId: string;
  jobCode: string;
  vessel: string;
  buoy: string;
};
export type Stock = { materials: StockMaterial[]; entries: StockEntry[] };
export type Balance = Record<StockPlace, number>;

export const GROUPS: [value: string, vi: string, en: string][] = [
  ["Dunnage", "Dunnage", "Dunnage"],
  ["Spare part", "Phụ tùng", "Spare part"],
  ["Khác", "Khác", "Other"],
];
/** The usual dunnage materials, offered once while the catalogue is empty. */
export const STARTER: [name: string, unit: string][] = [
  ["Cót lớn", "cái"],
  ["Cót nhỏ", "cái"],
  ["Giấy", "cuộn"],
  ["Bạt", "tấm"],
  ["Băng keo", "cuộn"],
  ["BK giấy", "cuộn"],
];
export const PREFIX: Record<StockType, string> = { IN: "NK", OUT: "XK", MOVE: "CK", COUNT: "KK" };

const round = (n: number) => Math.round(n * 1000) / 1000;
export const nameKey = (s: string) => s.normalize("NFC").trim().replace(/\s+/g, " ").toLowerCase();
export const namesOf = (m: Pick<StockMaterial, "name" | "aliases">) => [m.name, ...(m.aliases ?? "").split("\n")].map(nameKey).filter(Boolean);
export function findMaterial<T extends Pick<StockMaterial, "name" | "aliases">>(list: T[], name: string) {
  const k = nameKey(name);
  return list.find((m) => nameKey(m.name) === k) ?? list.find((m) => namesOf(m).includes(k));
}

/** A quantity in another unit can't be taken off this material's stock; a blank unit is assumed to be the same. */
export const sameUnit = (a: string, b: string) => !a || nameKey(a) === nameKey(b);

/** What one line of an entry does to each place. */
export function effect(e: Pick<StockEntry, "from" | "to">, qty: number): Balance {
  return { KHO: (e.to === "KHO" ? qty : 0) - (e.from === "KHO" ? qty : 0), DO: (e.to === "DO" ? qty : 0) - (e.from === "DO" ? qty : 0) };
}

/** Stock per material from finished entries, optionally only up to a day or without one entry. */
export function balances(stock: Stock, opts: { until?: string; except?: string } = {}): Record<string, Balance> {
  const out: Record<string, Balance> = Object.fromEntries(stock.materials.map((m) => [m.id, { KHO: 0, DO: 0 }]));
  for (const e of stock.entries) {
    if (!e.done || e.id === opts.except || (opts.until && e.date > opts.until)) continue;
    for (const x of e.lines) {
      const b = x.material && out[x.material];
      if (!b) continue;
      const d = effect(e, x.qty);
      b.KHO = round(b.KHO + d.KHO);
      b.DO = round(b.DO + d.DO);
    }
  }
  return out;
}

/** Expected boat stock once everything planned up to a day has happened. */
export function forecast(stock: Stock, to: string) {
  const now = balances(stock);
  const rows = stock.materials.map((m) => ({ m, now: now[m.id].DO, in: 0, moved: 0, out: 0, left: now[m.id].DO }));
  for (const e of stock.entries) {
    if (e.done || !e.date || e.date > to) continue;
    for (const x of e.lines) {
      const r = rows.find((y) => y.m.id === x.material);
      if (!r) continue;
      const d = effect(e, x.qty).DO;
      if (e.type === "IN") r.in = round(r.in + d);
      else if (e.type === "MOVE") r.moved = round(r.moved + d);
      else r.out = round(r.out - d);
      r.left = round(r.left + d);
    }
  }
  return rows.filter((r) => r.m.active || r.now || r.in || r.moved || r.out);
}

/** Names on deliveries that match nothing in the catalogue, so their stock can't be tracked. */
export const unknownNames = (stock: Stock) => [...new Set(stock.entries.flatMap((e) => e.lines.filter((x) => !x.material).map((x) => x.name)))];

export const byDate = (a: StockEntry, b: StockEntry) => (a.date || "9999").localeCompare(b.date || "9999") || a.time.localeCompare(b.time) || a.ref.localeCompare(b.ref);
export const placeName = (p: StockPlace | null, vi: boolean) => (p === "KHO" ? (vi ? "Kho" : "Warehouse") : p === "DO" ? (vi ? "Đò" : "Boat") : "—");
export const placeText = (e: Pick<StockEntry, "from" | "to">, vi: boolean) => (e.from && e.to ? `${placeName(e.from, vi)} → ${placeName(e.to, vi)}` : placeName(e.from ?? e.to, vi));
/** "Nhập kho", "Chuyển kho xuống đò", "Cấp STAR 55"… */
export function entryTitle(e: StockEntry, vi: boolean) {
  const boat = (e.from ?? e.to) === "DO";
  if (e.type === "SHIP") return `${vi ? "Cấp" : "Supplied"} ${e.vessel}`;
  if (e.type === "COUNT") return vi ? "Kiểm kê" : "Stock count";
  if (e.type === "MOVE") return e.from === "KHO" ? (vi ? "Chuyển kho xuống đò" : "Warehouse to boat") : vi ? "Chuyển đò về kho" : "Boat to warehouse";
  if (e.type === "IN") return boat ? (vi ? "Nhập vào đò" : "Received on boat") : vi ? "Nhập kho" : "Received in warehouse";
  return boat ? (vi ? "Xuất từ đò" : "Issued from boat") : vi ? "Xuất kho" : "Issued from warehouse";
}
