import "server-only";
import { eq, isNull } from "drizzle-orm";
import { db, t } from "@/db";
import { canByCode, type CurrentUser } from "./auth";
import { deliveriesOf } from "./dunnage";
import { PREFIX, balances, findMaterial, sameUnit, type Stock, type StockEntry, type StockType } from "./stock";
import { detailValues } from "./workspace";

export const canViewStock = (u: CurrentUser) => canByCode(u, "DUNNAGE", "VIEW") || canByCode(u, "ACCOUNTING", "VIEW");
export const canEditStock = (u: CurrentUser) => canByCode(u, "DUNNAGE", "FULL");

/** Postgres "undefined_table": the stock migration hasn't been applied to this database yet. */
export const missingTable = (e: unknown) => [e, (e as { cause?: unknown })?.cause].some((x) => (x as { code?: string })?.code === "42P01");

export async function loadMaterials() {
  try {
    return (await db.select().from(t.materials)).sort((a, b) => a.code.localeCompare(b.code, undefined, { numeric: true }));
  } catch (e) {
    if (missingTable(e)) return null;
    throw e;
  }
}

/** Catalogue and every stock entry, including deliveries on dunnage jobs. Null before the tables exist. */
export async function loadStock(): Promise<Stock | null> {
  const materials = await loadMaterials();
  if (!materials) return null;
  const [moves, lines, files, jobs] = await Promise.all([
    db.select().from(t.stockMoves).where(isNull(t.stockMoves.deletedAt)),
    db.select().from(t.stockLines),
    db.select({ id: t.stockFiles.id, moveId: t.stockFiles.moveId, name: t.stockFiles.fileName }).from(t.stockFiles),
    db.select().from(t.jobs).where(eq(t.jobs.service, "DN")),
  ]);
  const none = { time: "", jobId: "", jobCode: "", vessel: "", buoy: "" };
  const byId = new Map(materials.map((m) => [m.id, m]));
  const group = <T extends { moveId: string }>(rows: T[]) => {
    const map = new Map<string, T[]>();
    for (const r of rows) map.set(r.moveId, [...(map.get(r.moveId) ?? []), r]);
    return map;
  };
  const lineMap = group(lines),
    fileMap = group(files);
  const entries: StockEntry[] = moves.map((m) => ({
    ...none,
    id: m.id,
    ref: m.ref,
    type: m.type,
    date: m.date,
    done: m.status === "DONE",
    from: m.fromPlace,
    to: m.toPlace,
    party: m.party ?? "",
    orderNo: m.orderNo ?? "",
    note: m.note ?? "",
    lines: (lineMap.get(m.id) ?? []).map((x) => ({ material: x.materialId, name: byId.get(x.materialId)?.name ?? "?", unit: byId.get(x.materialId)?.unit ?? "", qty: x.qty, counted: x.counted })),
    files: (fileMap.get(m.id) ?? []).map(({ id, name }) => ({ id, name })),
  }));
  for (const j of jobs)
    for (const d of deliveriesOf(detailValues(j.instructions))) {
      // what a cancelled job had planned won't happen; what it already delivered did leave the boat
      if (d.status !== "done" && j.status === "CANCELLED") continue;
      entries.push({
        id: d.id,
        ref: d.ref,
        type: "SHIP",
        date: d.date,
        time: d.time,
        done: d.status === "done",
        from: "DO",
        to: null,
        party: "",
        orderNo: "",
        note: d.note,
        lines: d.lines.map((x) => {
          const m = findMaterial(materials, x.name);
          if (m && !sameUnit(x.unit, m.unit)) return { material: null, name: `${x.name} (${x.unit})`, unit: x.unit, qty: x.qty, counted: null };
          return { material: m?.id ?? null, name: m?.name ?? x.name, unit: m?.unit ?? x.unit, qty: x.qty, counted: null };
        }),
        files: [],
        jobId: j.id,
        jobCode: j.code,
        vessel: j.vesselName || j.title,
        buoy: d.buoy,
      });
    }
  return { materials, entries };
}

/** Active materials with what is on the boat now, for the dunnage job page. */
export async function boatStock() {
  const stock = await loadStock();
  if (!stock) return [];
  const now = balances(stock);
  return stock.materials.filter((m) => m.active).map((m) => ({ name: m.name, aliases: m.aliases, unit: m.unit, boat: now[m.id].DO }));
}

/** Next slip number of a type for the year of its date. Deleted slips keep theirs. */
export async function nextStockRef(type: StockType, date: string) {
  const prefix = PREFIX[type] + date.slice(2, 4) + "-";
  const n = (await db.select({ ref: t.stockMoves.ref }).from(t.stockMoves))
    .filter((x) => x.ref.startsWith(prefix))
    .reduce((max, x) => Math.max(max, Number(x.ref.slice(prefix.length)) || 0), 0);
  return prefix + String(n + 1).padStart(3, "0");
}
