import "server-only";
import { and, eq, isNull, ne } from "drizzle-orm";
import { db, t } from "@/db";
import { loadPayables, purchaseCost } from "./accountsServer";
import type { CurrentUser } from "./auth";
import { loadDueDates } from "./paymentsServer";
import { missingTable } from "./stockServer";
import { loadVendors } from "./vendorServer";
import { findVendor, vendorLabel } from "./vendors";
import { nameKey } from "./stock";
import { lineTotal, type LineEdit, type LineFigures, type VendorBalance, type VendorCost } from "./vendorCosts";

/** Payment deadline by bill. Null before the table exists in this database. */

/** Quantity, price, handling and VAT by bill. Null before the table exists in this database. */
export async function loadBillDetails() {
  try {
    return new Map((await db.select().from(t.billDetails)).map((x) => [x.bill, x]));
  } catch (e) {
    if (missingTable(e)) return null;
    throw e;
  }
}

/** Splits what was paid over the Refs of one bill, exact to the đồng. */
function share(parts: number[], paid: number) {
  const total = parts.reduce((n, x) => n + x, 0);
  let done = 0,
    seen = 0;
  return parts.map((x) => {
    seen += x;
    const upTo = total ? Math.round((paid * seen) / total) : 0,
      mine = upTo - done;
    done = upTo;
    return mine;
  });
}

const ifMissing = (e: unknown) => {
  if (missingTable(e)) return [];
  throw e;
};
const NO_FIGURES: LineFigures = { qty: null, unit: "", price: null, extra: 0, vat: 0 };

export async function loadVendorCosts(u: CurrentUser, vi: boolean) {
  const l = (a: string, b: string) => (vi ? a : b);
  const [{ accounts, ready, waiting }, vendors, allocs, jobs, dues, bills, records, purchase, details, slips, materials] = await Promise.all([
    loadPayables(u, vi),
    loadVendors(),
    db.select().from(t.expenseAllocations),
    db.select({ id: t.jobs.id, code: t.jobs.code, service: t.jobs.service, vessel: t.jobs.vesselName, title: t.jobs.title }).from(t.jobs),
    loadDueDates(),
    db.select().from(t.expenses).where(and(eq(t.expenses.paidBy, "SUPPLIER"), ne(t.expenses.status, "REJECTED"))),
    db.select({ id: t.records.id, jobId: t.records.jobId }).from(t.records),
    purchaseCost(),
    loadBillDetails(),
    db.select().from(t.stockMoves).where(and(eq(t.stockMoves.type, "IN"), isNull(t.stockMoves.deletedAt))).catch(ifMissing),
    db.select().from(t.materials).catch(ifMissing),
  ]);
  const jobOf = new Map(jobs.map((j) => [j.id, j])),
    codes = new Map((vendors ?? []).map((v) => [v.id, v.code])),
    recordJob = new Map(records.map((r) => [r.id, r.jobId])),
    linesOf = Map.groupBy(allocs, (a) => a.expenseId),
    expenseOf = new Map(bills.map((e) => [e.id, e])),
    slipOf = new Map(slips.map((m) => [m.id, m])),
    materialOf = new Map(materials.map((m) => [m.id, m]));
  const place = (id: string | null | undefined, fallback: "CHUNG" | "NK") => {
    const j = jobOf.get(id ?? "");
    return j ? { jobId: j.id, ref: j.code, vessel: j.vessel || j.title, service: j.service ?? "AGY" } : { jobId: null, ref: fallback === "NK" ? "NVL" : l("Chi phí chung", "Company cost"), vessel: fallback === "NK" ? l("Nhập kho", "Into stock") : "", service: fallback };
  };
  type Base = Omit<VendorCost, "id" | "amount" | "paid" | "left" | "jobId" | "ref" | "vessel" | "service" | "edit" | keyof LineFigures>;
  const rows: VendorCost[] = [];
  const add = (base: Base, expenseId: string, amount: number, paid: number) => {
    const parts = linesOf.get(expenseId) ?? [],
      e = expenseOf.get(expenseId),
      d = details?.get(base.bill);
    // figures that no longer add up (the expense was changed on its own page) are left out
    const own = d && parts.length <= 1 && (lineTotal({ qty: d.qty, price: d.price, extra: d.extraVnd, vat: d.vat }) ?? 0) === amount ? d : undefined;
    const figures: LineFigures = own ? { qty: own.qty, unit: own.unit ?? "", price: own.price, extra: own.extraVnd, vat: own.vat } : NO_FIGURES;
    const p = parts[0];
    const edit: LineEdit | null = own && e && e.status !== "SUBMITTED" ? { target: p ? (p.serviceJobId ? `${p.masterId}:${p.serviceJobId}` : p.masterId) : own.stock ? "NVL" : "CHUNG", vendor: e.merchant ?? "", invoiceNo: e.invoiceNo ?? "", material: own.materialId ?? "", place: "KHO", slip: false, booked: e.status === "APPROVED" } : null;
    if (!parts.length) return rows.push({ ...base, ...figures, edit, ...place(null, d?.stock ? "NK" : "CHUNG"), ...(d?.stock ? { vessel: "" } : {}), id: base.bill, amount, paid, left: amount - paid });
    const got = share(parts.map((p) => p.amountVnd), paid);
    parts.forEach((p, i) => rows.push({ ...base, ...figures, edit, ...place(p.serviceJobId ?? p.masterId, "CHUNG"), id: base.bill + ":" + p.id, amount: p.amountVnd, paid: got[i], left: p.amountVnd - got[i] }));
  };
  for (const a of accounts)
    for (const c of a.charges) {
      if (c.entry) continue; // in the vendor's ledger, not a cost
      const [type, id] = [c.key.slice(0, c.key.indexOf(":")), c.key.slice(c.key.indexOf(":") + 1)];
      const base: Base = {
        bill: c.key,
        href: "/payable/bill/" + encodeURIComponent(c.key),
        date: c.date,
        vendorId: a.id,
        vendor: a.short || a.name,
        vendorCode: codes.get(a.id) ?? "",
        what: c.sub || c.title,
        doc: c.sub ? c.title : "",
        state: c.left > 0 ? (c.paid > 0 ? "PARTIAL" : "UNPAID") : c.unpriced ? "UNPAID" : "PAID",
        due: dues?.get(c.key) ?? "",
        notes: c.notes,
      };
      if (type === "exp") add(base, id, c.amount, c.paid);
      else if (type === "nk") {
        // one line per material; handling goes with the first
        const { lines, extra } = purchase(id),
          slip = slipOf.get(id),
          d = details?.get(c.key),
          one = lines.length === 1 ? lines[0] : undefined,
          own = d && one && one.price !== null && lineTotal({ qty: one.qty, price: one.price, extra: d.extraVnd, vat: d.vat }) === c.amount ? d : undefined;
        const amounts = lines.map((x, i) => Math.round(x.qty * (x.price ?? 0)) + (i ? 0 : extra)),
          got = share(amounts, c.paid);
        lines.forEach((x, i) => {
          const m = materialOf.get(x.materialId),
            left = amounts[i] - got[i];
          rows.push({
            ...base,
            ...place(null, "NK"),
            id: c.key + ":" + x.id,
            what: (one && slip?.note) || `${l("Nhập", "Received")} ${m?.name ?? "?"}`,
            state: x.price === null ? "INCOMPLETE" : left > 0 ? (got[i] > 0 ? "PARTIAL" : "UNPAID") : "PAID",
            qty: x.qty,
            unit: m?.unit ?? "",
            price: x.price,
            extra: own ? own.extraVnd : i ? 0 : extra,
            vat: own?.vat ?? 0,
            amount: amounts[i],
            paid: got[i],
            left,
            edit: own && slip ? { target: "NVL", vendor: slip.party ?? "", invoiceNo: slip.orderNo ?? "", material: x.materialId, place: slip.toPlace === "DO" ? "DO" : "KHO", slip: true, booked: true } : null,
          });
        });
      } else rows.push({ ...base, ...NO_FIGURES, edit: null, ...place(recordJob.get(id), "CHUNG"), id: c.key, amount: c.amount, paid: c.paid, left: c.left });
    }
  for (const e of bills) {
    // sent for approval, or a line of the table that still lacks its quantity or price
    const draft = e.status === "DRAFT";
    if (e.status !== "SUBMITTED" && !(draft && details?.has("exp:" + e.id))) continue;
    const v = findVendor(vendors ?? [], e.merchant);
    add({ bill: "exp:" + e.id, href: "/expenses/" + e.id, date: e.expenseDate, vendorId: v?.id ?? "ten:" + nameKey(e.merchant ?? ""), vendor: v ? vendorLabel(v) : e.merchant || l("Chưa ghi nhà cung cấp", "No supplier given"), vendorCode: v?.code ?? "", what: e.title, doc: e.invoiceNo ? `${l("HĐ", "Inv.")} ${e.invoiceNo}` : e.ref, state: draft ? "INCOMPLETE" : "PENDING", due: dues?.get("exp:" + e.id) ?? "", notes: [] }, e.id, draft ? 0 : e.amountVnd, 0);
  }
  rows.sort((a, b) => b.date.localeCompare(a.date) || a.vendor.localeCompare(b.vendor, "vi") || a.ref.localeCompare(b.ref));
  const balances: VendorBalance[] = accounts.map((a) => ({ id: a.id, name: a.name, code: codes.get(a.id) ?? "", href: "/payable/" + encodeURIComponent(a.id), total: a.total, paid: a.got, left: a.left, settled: a.left <= 0 && !a.charges.some((c) => c.unpriced) }));
  return { rows, balances, ready, waiting: [...waiting.values()].reduce((n, x) => n + x, 0) };
}

export { loadDueDates };
