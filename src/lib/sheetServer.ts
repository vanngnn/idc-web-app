import "server-only";
import { eq, inArray } from "drizzle-orm";
import { db, t, first } from "@/db";
import type { CurrentUser } from "./auth";
import { portfolio } from "./portfolio";
import { missingTable } from "./stockServer";
import { advanceBalance } from "./financeServer";
import { isTemplate, jobInfo, readSheet, templateFor, type Rates, type SheetData, type Template } from "./expenseTemplates";

export type SheetRow = typeof t.expenseSheets.$inferSelect;
const RATES = "expenseRates";

/** Null before the table exists in this database. */
export async function loadSheets(): Promise<SheetRow[] | null> {
  try {
    return await db.select().from(t.expenseSheets);
  } catch (e) {
    if (missingTable(e)) return null;
    throw e;
  }
}
export const sheetJobs = async () => new Map((await loadSheets())?.map((s) => [s.expenseId, s.jobId]));

export async function loadRates(): Promise<Rates> {
  const row = await first(db.select().from(t.preferences).where(eq(t.preferences.key, RATES)));
  try {
    return Object.fromEntries(Object.entries(JSON.parse(row?.value ?? "{}")).filter(([, v]) => typeof v === "number" && v > 0)) as Rates;
  } catch {
    return {};
  }
}
export async function storeRates(rates: Rates) {
  const value = JSON.stringify(rates);
  await db.insert(t.preferences).values({ key: RATES, value }).onConflictDoUpdate({ target: t.preferences.key, set: { value } });
}

export type RefOption = { id: string; code: string; vessel: string; service: string; template: Template; info: Partial<Record<Template, Record<string, string>>> };
export type SheetFormData = { refs: RefOption[]; rates: Rates; advances: { id: string; ref: string; purpose: string; balance: number }[] };

/** Refs, rates and advances offered to `employeeId`, limited to jobs this user may see. */
export async function sheetFormData(u: CurrentUser, employeeId: string, keepJobs: string[] = []): Promise<SheetFormData> {
  const [jobs, rates, advances] = await Promise.all([portfolio(u), loadRates(), db.select().from(t.advances).where(eq(t.advances.status, "ISSUED"))]);
  return {
    rates,
    refs: jobs
      .filter((j) => j.status !== "CANCELLED" || keepJobs.includes(j.id))
      .map((j) => ({ id: j.id, code: j.code, vessel: j.vesselName || j.title, service: j.service ?? "AGY", template: templateFor(j), info: jobInfo(j) })),
    advances: await Promise.all(
      advances.filter((a) => a.employeeId === employeeId).map(async (a) => ({ id: a.id, ref: a.ref, purpose: a.purpose, balance: (await advanceBalance(a)).balance })),
    ),
  };
}

export type SheetEdit = {
  id: string;
  ref: string;
  status: string;
  statusNote: string | null;
  jobId: string;
  template: Template;
  date: string;
  fund: string;
  note: string;
  data: SheetData;
  files: { id: string; name: string }[];
};

/** The expense to edit, with the other drafts saved together with it when it is still a draft. */
export async function sheetsForEdit(id: string) {
  const sheets = (await loadSheets()) ?? [];
  const own = sheets.find((s) => s.expenseId === id);
  if (!own) return null;
  const ids = sheets.filter((s) => s.batch === own.batch).map((s) => s.expenseId);
  const [expenses, files] = await Promise.all([db.select().from(t.expenses).where(inArray(t.expenses.id, ids)), db.select().from(t.expenseFiles).where(inArray(t.expenseFiles.expenseId, ids))]);
  const main = expenses.find((e) => e.id === id)!;
  const list = main.status === "DRAFT" ? expenses.filter((e) => e.status === "DRAFT" && e.createdById === main.createdById) : [main];
  list.sort((a, b) => a.ref.localeCompare(b.ref));
  return {
    main,
    items: list.flatMap((e): SheetEdit[] => {
      const s = sheets.find((x) => x.expenseId === e.id)!;
      if (!isTemplate(s.template)) return [];
      return [
        {
          id: e.id,
          ref: e.ref,
          status: e.status,
          statusNote: e.statusNote,
          jobId: s.jobId ?? "",
          template: s.template,
          date: e.expenseDate,
          fund: e.paidBy === "ADVANCE" ? "ADVANCE:" + e.advanceId : e.paidBy,
          note: e.note ?? "",
          data: readSheet(s.data),
          files: files.filter((f) => f.expenseId === e.id).map((f) => ({ id: f.id, name: f.fileName })),
        },
      ];
    }),
  };
}
