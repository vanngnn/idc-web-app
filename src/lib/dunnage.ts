/**
 * Dunnage (DN) fulfilment: what was requested (the job's item list) against what was delivered.
 * Deliveries live as JSON inside the job's detail values, next to the item list.
 */
import { itemsOf, type Item } from "./workspace";

export type DeliveryLine = { item: string; name: string; unit: string; qty: number };
export type Delivery = {
  id: string;
  ref: string;
  date: string;
  time: string;
  buoy: string;
  note: string;
  /** supplier running the boat; missing on older deliveries */
  boat?: string;
  /** planned deliveries don't count as delivered */
  status: "planned" | "done";
  lines: DeliveryLine[];
};
export type Material = {
  id: string;
  name: string;
  unit: string;
  supplier: string;
  /** null when no quantity was given */
  requested: number | null;
  delivered: number;
  planned: number;
  missing: number;
  /** delivered without being on the request list (any more) */
  extra: boolean;
};

const round = (n: number) => Math.round(n * 1000) / 1000;

/** "1.500" and "1,500" are thousands; "2,5" and "2.5" are decimals. Null when there is no number. */
export function toQty(v: string | undefined): number | null {
  const m = (v ?? "").trim().match(/^\d[\d.,]*/)?.[0].replace(/[.,]+$/, "");
  if (!m) return null;
  const n = /^[1-9]\d{0,2}([.,]\d{3})+$/.test(m) ? Number(m.replace(/[.,]/g, "")) : Number(m.replace(",", "."));
  return Number.isFinite(n) ? round(n) : null;
}
export const fmtQty = (n: number) => n.toLocaleString("vi-VN", { maximumFractionDigits: 3 });
/** A quantity as typed into a field, so that toQty() reads the same number back. */
export const inputQty = (n: number) => String(n).replace(".", ",").replace(/^([1-9]\d{0,2}),(\d{3})$/, "$1,$20");

export function deliveriesOf(values: Record<string, string>): Delivery[] {
  try {
    const list: unknown = JSON.parse(values.deliveries || "[]");
    return Array.isArray(list) ? list.filter((x) => typeof x?.id === "string" && Array.isArray(x.lines)) : [];
  } catch {
    return [];
  }
}

const when = (d: Delivery) => (d.date || "9999") + (d.time || "99:99") + d.ref;
/** Delivered ones first, by date; then the planned ones. */
export const sortDeliveries = (list: Delivery[]) =>
  [...list].sort((a, b) => Number(a.status === "planned") - Number(b.status === "planned") || when(a).localeCompare(when(b)));

/** Requested, delivered, planned and missing per material. `except` leaves one delivery out. */
export function materialsOf(values: Record<string, string>, except?: string): Material[] {
  const items: Item[] = itemsOf("DN", values);
  const rows: Material[] = items.map((x) => ({
    id: x.id,
    name: x.name,
    unit: x.unit,
    supplier: x.supplier,
    requested: toQty(x.quantity),
    delivered: 0,
    planned: 0,
    missing: 0,
    extra: false,
  }));
  for (const d of deliveriesOf(values)) {
    if (d.id === except) continue;
    for (const line of d.lines) {
      let row = rows.find((x) => x.id === line.item);
      if (!row) {
        row = { id: line.item, name: line.name, unit: line.unit, supplier: "", requested: null, delivered: 0, planned: 0, missing: 0, extra: true };
        rows.push(row);
      }
      if (d.status === "done") row.delivered = round(row.delivered + line.qty);
      else row.planned = round(row.planned + line.qty);
    }
  }
  for (const row of rows) row.missing = Math.max(0, round((row.requested ?? 0) - row.delivered));
  return rows;
}

/** Still missing and not on any planned delivery either. */
export const unplanned = (m: Material) => Math.max(0, round(m.missing - m.planned));

export function fulfilment(rows: Material[]) {
  const asked = rows.filter((x) => !x.extra);
  const full = asked.filter((x) => x.requested !== null && x.missing === 0).length;
  const state = asked.length > 0 && full === asked.length ? "full" : rows.some((x) => x.delivered > 0) ? "partial" : "none";
  return { full, total: asked.length, state } as const;
}
