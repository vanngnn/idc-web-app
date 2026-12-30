import "server-only";
import { and, eq, isNull } from "drizzle-orm";
import { db, t, first } from "@/db";
import { canByCode, canEditJobDept, type CurrentUser } from "./auth";
import { canApproveFinance } from "./financeServer";
import { portfolio, type Job } from "./portfolio";
import { missingTable } from "./stockServer";
import { detailValues, hasAgency } from "./workspace";
import { todayIso } from "./format";
import { BUCKETS, TRIP_DOCS_FOLDER, jobFileKey, readStored } from "./storage";
import { balanceBefore } from "./accountsServer";
import { withBalance, attachedPages, cents, lineIssues, nameVi, usd, DEFAULT_RULES, EMPTY_BANK, emptyTrip, invoiceKey, type TripBank, type TripData, type TripJob, type TripRule, type TripStatus } from "./trip";

const RULES = "tripRules",
  RATES = "tripRates",
  BANK = "tripBank";

async function readPref<T>(key: string, fallback: T): Promise<T> {
  const row = await first(db.select().from(t.preferences).where(eq(t.preferences.key, key)));
  try {
    return row ? (JSON.parse(row.value) as T) : fallback;
  } catch {
    return fallback;
  }
}
async function storePref(key: string, v: unknown) {
  const value = JSON.stringify(v);
  await db.insert(t.preferences).values({ key, value }).onConflictDoUpdate({ target: t.preferences.key, set: { value } });
}
export const loadRules = () => readPref<TripRule[]>(RULES, DEFAULT_RULES);
export const loadTripRates = () => readPref<Record<string, number>>(RATES, {});
export const loadBank = async (): Promise<TripBank> => ({ ...EMPTY_BANK, ...(await readPref<Partial<TripBank>>(BANK, {})) });
export const storeRules = (r: TripRule[]) => storePref(RULES, r);
export const storeTripRates = (r: Record<string, number>) => storePref(RATES, r);
export const storeBank = (b: TripBank) => storePref(BANK, b);

export const hasTrip = (u: CurrentUser, j: Job) => j.service === "AGY" && !j.masterId && hasAgency(j) && canByCode(u, "AGENCY", "VIEW");

/**
 * Everything a Trip Account needs. Null when this user may not see it, "missing" before the table exists.
 * `crew`: opened for the invoices of a crew change on this voyage. Whoever may work on that crew change gets this
 * far without access to the Agency, so callers must show or change nothing but those invoices.
 */
export async function openTrip(u: CurrentUser, jobId: string, crew = false) {
  const [jobs, call, customers] = await Promise.all([crew ? db.select().from(t.jobs) : portfolio(u), db.select().from(t.agencyCalls), db.select().from(t.customers)]);
  const j = jobs.find((x) => x.id === jobId);
  if (!j || !(crew ? hasAgency(j) : hasTrip(u, j))) return null;
  let rows;
  try {
    rows = await db.select().from(t.tripAccounts);
  } catch (e) {
    if (missingTable(e)) return "missing" as const;
    throw e;
  }
  const row = rows.find((r) => r.jobId === jobId);
  const ledger = call.find((c) => c.ref === j.code);
  const customer = customers.find((c) => c.id === j.customerId && c.id !== "pending-client");
  const job: TripJob = {
    ref: j.code,
    vessel: j.vesselName ?? j.title,
    customer: customer?.name ?? "",
    address: customer?.address ?? "",
    port: j.port ?? ledger?.port ?? "",
    arrival: ledger?.arrivalDate ?? j.eta ?? "",
    sailing: ledger?.departureDate ?? j.etd ?? "",
  };
  let data = emptyTrip(todayIso());
  if (row) data = { ...data, ...(JSON.parse(row.data) as TripData) };
  else {
    data.cargo = [ledger?.quantity, ledger?.cargo].filter(Boolean).join(" ");
    // an advance already in the AGY list is the first remittance
    if (ledger) data.currency = data.agencyCurrency = data.outstandingCurrency = ledger.currency;
    if (ledger?.advanceAmount) data.remittances = [{ id: "advance", date: ledger.advanceDate ?? "", amount: ledger.advanceAmount, note: "", currency: ledger.currency }];
    // read with every department's jobs, as the balance has to be complete; not for a crew change, whose staff may not see it
    if (!crew && customer) data = withBalance(data, { currency: data.currency, ...(await balanceBefore(u, customer.id, j.code, data.currency)) });
  }
  // written once on the AGY job, used here until someone changes it
  data.voyageNo ||= detailValues(j.instructions).voyage ?? "";
  const code = new Map(jobs.map((x) => [x.id, x.code]));
  const elsewhere: Record<string, string> = {};
  for (const r of rows)
    if (r.jobId !== jobId)
      for (const x of (JSON.parse(r.data) as TripData).lines) {
        const key = x.section !== "SKIP" && invoiceKey(x);
        if (key) elsewhere[key] = code.get(r.jobId) ?? "hồ sơ khác";
      }
  return { j, row, ledger, job, data, elsewhere, status: (row?.status ?? "DRAFT") as TripStatus, rev: row?.rev ?? 0, // accounting reviews what was read, so it can correct it too
    canEdit: crew || canEditJobDept(u, j.departmentId) || canApproveFinance(u), canApprove: canApproveFinance(u) };
}

type Opened = Exclude<Awaited<ReturnType<typeof openTrip>>, null | "missing">;
/** The uploaded PDFs by id. Null when one can't be read. */
export async function tripFiles(o: Opened): Promise<Map<string, Uint8Array> | null> {
  const used = new Set(attachedPages(o.data).map((x) => x.fileId));
  const rows = (await db.select().from(t.jobFiles).where(and(eq(t.jobFiles.jobId, o.j.id), eq(t.jobFiles.folder, TRIP_DOCS_FOLDER), isNull(t.jobFiles.deletedAt)))).filter((f) => used.has(f.id));
  const got = await Promise.all(rows.map(async (f) => [f.id, await readStored(BUCKETS.jobFiles, jobFileKey(o.j.code, TRIP_DOCS_FOLDER, f.storedName))] as const));
  return got.length === used.size && got.every(([, b]) => b) ? new Map(got.map(([id, b]) => [id, b!])) : null;
}

/** One invoice of a crew change as it stands in the Trip Account. */
export type CrewInvoice = { vi: string; en: string; voucher: string; amount: string; issues: [vi: string, en: string][] }[];
/** What was read from the invoices of a voyage's crew changes, by the crew change's own file. Nothing else of the Trip Account leaves this function. */
export async function crewInvoices(u: CurrentUser, voyageId: string): Promise<Record<string, CrewInvoice>> {
  const o = await openTrip(u, voyageId, true);
  if (!o || o === "missing") return {};
  return Object.fromEntries(
    o.data.files.flatMap((f) =>
      f.src
        ? [[f.src, o.data.lines.filter((x) => x.fileId === f.id && x.section !== "SKIP").map((x) => ({
            vi: nameVi(x) || x.description,
            en: x.description,
            voucher: x.voucher,
            amount: x.amount === null ? "" : x.currency === "VND" ? `${x.amount.toLocaleString("vi-VN")} ₫` : `USD ${usd(cents(x.amount))}`,
            issues: lineIssues(x, o.data, o.elsewhere).filter((i) => i.block || !x.checked).map((i) => i.text),
          }))]]
        : [],
    ),
  );
}
