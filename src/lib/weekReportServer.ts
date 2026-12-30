import "server-only";
import { cache } from "react";
import { db, t } from "@/db";
import type { CurrentUser } from "./auth";
import { dayOf } from "./dates";
import { TEMPLATE, isTemplate, readSheet } from "./expenseTemplates";
import { seesAllFinance } from "./financeServer";
import { todayIso } from "./format";
import { leftOn, loadPayrollBooks, paidParts } from "./payrollBooks";
import { teamOf } from "./peopleServer";
import { loadSheets } from "./sheetServer";
import { missingTable } from "./stockServer";
import { SECTIONS, cellsOf, fieldOfCategory, summary, weekFrom, weekOf, type ReportLine, type Section, type Week } from "./weekReport";

/** Expense → week it was handed in for. Null before the table exists in this database. */
export async function loadReportWeeks(): Promise<Map<string, string> | null> {
  try {
    return new Map((await db.select().from(t.expenseReports)).map((r) => [r.expenseId, r.week]));
  } catch (e) {
    if (missingTable(e)) return null;
    throw e;
  }
}

type Expense = typeof t.expenses.$inferSelect;
/** Supplier bills are not part of anybody's report. */
const reported = (e: Expense) => !!e.employeeId && e.paidBy !== "SUPPLIER";
/** The week an expense was handed in for; sent on its own, the week it was sent. */
export const reportWeek = (e: Pick<Expense, "id" | "submittedAt" | "expenseDate">, weeks: Map<string, string> | null) => weeks?.get(e.id) ?? weekOf(e.submittedAt ? dayOf(e.submittedAt) : e.expenseDate).key;

export const thisWeek = () => weekOf(todayIso());
/** Week asked for in the address; never a later one than this week. */
export function pickWeek(key: string | undefined): Week {
  const now = thisWeek(),
    w = weekFrom(key);
  return w && w.end <= now.end ? w : now;
}

/** Everything the report pages need, read once per request. */
const loadAll = cache(async () => {
  const [expenses, allocs, sheets, weeks, jobs, files, users, repaid] = await Promise.all([
    db.select().from(t.expenses),
    db.select().from(t.expenseAllocations),
    loadSheets(),
    loadReportWeeks(),
    db.select({ id: t.jobs.id, code: t.jobs.code, service: t.jobs.service, vessel: t.jobs.vesselName, title: t.jobs.title }).from(t.jobs),
    db.select({ e: t.expenseFiles.expenseId }).from(t.expenseFiles),
    db.select({ id: t.users.id, name: t.users.fullName, active: t.users.active }).from(t.users),
    paidParts(),
  ]);
  const linesOf = Map.groupBy(allocs, (a) => a.expenseId),
    count = Map.groupBy(files, (f) => f.e);
  return { expenses: expenses.filter(reported), linesOf, count, sheets: new Map((sheets ?? []).map((s) => [s.expenseId, s])), weeks, jobs: new Map(jobs.map((j) => [j.id, j])), users, repaid };
});
type All = Awaited<ReturnType<typeof loadAll>>;

function linesFor(e: Expense, d: All, week: Week): ReportLine[] {
  const saved = d.sheets.get(e.id),
    tpl = saved && isTemplate(saved.template) ? saved.template : null,
    sheet = tpl ? readSheet(saved!.data) : null;
  const allocs = d.linesOf.get(e.id) ?? [];
  const parts = allocs.length ? allocs.map((a) => ({ key: a.id, job: d.jobs.get(a.serviceJobId ?? a.masterId), amount: a.amountVnd })) : [{ key: e.id, job: undefined, amount: e.amountVnd }];
  // what was repaid in part is spread over the lines from the top
  let rest = e.reimbursementId ? e.amountVnd : (d.repaid.get(e.id) ?? 0);
  return parts.map(({ key, job, amount }) => {
    const repaid = Math.min(rest, amount);
    rest -= repaid;
    const service = tpl && parts.length === 1 ? tpl : job ? (job.service ?? "AGY") : "OTHER",
      section: Section = SECTIONS.find((s) => s === service) ?? "OTHER";
    const field = fieldOfCategory(section, e.category);
    const amounts = sheet && parts.length === 1 ? Object.fromEntries(Object.entries(sheet.amounts).map(([k, v]) => [k, v.vnd])) : field ? { [field]: amount } : {};
    const facts = sheet && tpl ? TEMPLATE[tpl].info.filter((i) => !i.account && !["procedure", "boatRef", "position"].includes(i.key) && sheet.info[i.key]).map((i) => `${i.name[0]} ${sheet.info[i.key]}`) : [];
    return {
      key, expenseId: e.id, expenseRef: e.ref, date: e.expenseDate, late: e.expenseDate < week.start, section,
      jobId: job?.id ?? null, job: job?.code ?? "", vessel: job ? job.vessel || job.title : "",
      title: e.title, procedure: sheet ? (sheet.info.procedure ?? "") : section === "OTHER" ? e.title : "",
      // an expense entered without a service form has its description as title
      notes: [...(sheet ? facts : section === "OTHER" ? [] : [e.title]), e.merchant, e.note].filter(Boolean).join(" · "), accountNote: sheet?.info.accountNote ?? "",
      boatRef: sheet?.info.boatRef ?? "", position: sheet?.info.position ?? "",
      cells: cellsOf(section, amount, amounts), amount,
      status: e.status, statusNote: e.statusNote, owed: e.paidBy === "EMPLOYEE", paidBy: e.paidBy, reimbursed: !!e.reimbursementId, repaid, files: d.count.get(e.id)?.length ?? 0,
    };
  });
}

/** One person's report. `mine` adds what they still have to send; nobody else sees that. */
export async function personReport(personId: string, week: Week, mine: boolean): Promise<ReportLine[]> {
  const d = await loadAll();
  return d.expenses
    .filter((e) => e.employeeId === personId)
    .filter((e) => {
      const open = e.status === "DRAFT" || e.status === "RETURNED";
      if (mine && open) return e.expenseDate <= week.end;
      return e.status !== "DRAFT" && reportWeek(e, d.weeks) === week.key;
    })
    .flatMap((e) => linesFor(e, d, week));
}

/** Everyone's report for a week, people with nothing handed in last. */
export async function weekOverview(week: Week) {
  const d = await loadAll();
  const people = d.users
    .map((x) => ({ id: x.id, name: x.name, active: x.active, lines: d.expenses.filter((e) => e.employeeId === x.id && e.status !== "DRAFT" && reportWeek(e, d.weeks) === week.key).flatMap((e) => linesFor(e, d, week)) }))
    .filter((x) => x.active || x.lines.length)
    .sort((a, b) => Number(!a.lines.length) - Number(!b.lines.length) || b.lines.reduce((n, x) => n + x.amount, 0) - a.lines.reduce((n, x) => n + x.amount, 0) || a.name.localeCompare(b.name, "vi"));
  return people;
}

/** What each person is still waiting for, over all weeks: only money they spent themselves. */
export async function staffBalances() {
  const [d, direct, payroll] = await Promise.all([loadAll(), db.select({ amount: t.reimbursements.amountVnd, on: t.reimbursements.paidOn }).from(t.reimbursements), loadPayrollBooks()]);
  const paid = [...direct, ...(payroll?.payments ?? []).map((p) => ({ amount: p.expenseVnd, on: p.paidOn }))];
  const month = todayIso().slice(0, 7);
  const rows = d.users
    .map((x) => {
      const mine = d.expenses.filter((e) => e.employeeId === x.id && e.paidBy === "EMPLOYEE"),
        waiting = mine.filter((e) => e.status === "SUBMITTED"),
        due = mine.filter((e) => e.status === "APPROVED" && !e.reimbursementId),
        total = (list: Expense[]) => list.reduce((n, e) => n + e.amountVnd, 0);
      // opens the oldest report that still needs something done
      const week = (due.length ? due : waiting).map((e) => reportWeek(e, d.weeks)).sort()[0] ?? thisWeek().key;
      return { id: x.id, name: x.name, active: x.active, waiting: total(waiting), due: due.reduce((n, e) => n + leftOn(e, d.repaid), 0), week };
    })
    .filter((x) => x.active || x.waiting || x.due)
    .sort((a, b) => b.due - a.due || b.waiting - a.waiting || a.name.localeCompare(b.name, "vi"));
  return { rows, paidThisMonth: paid.filter((p) => p.on.startsWith(month)).reduce((n, p) => n + p.amount, 0) };
}

/** Approved and not paid back yet, by week, newest first. */
export async function owedWeeks(personId?: string) {
  const d = await loadAll(),
    map = new Map<string, number>();
  for (const e of d.expenses)
    if (e.paidBy === "EMPLOYEE" && e.status === "APPROVED" && !e.reimbursementId && (!personId || e.employeeId === personId)) {
      const k = reportWeek(e, d.weeks);
      map.set(k, (map.get(k) ?? 0) + leftOn(e, d.repaid));
    }
  return [...map].flatMap(([key, amount]) => { const week = weekFrom(key); return week ? [{ week, amount }] : []; }).sort((a, b) => b.week.key.localeCompare(a.week.key));
}

/** What everyone handed in for some weeks, for payroll: supplier bills and what the company paid itself are left out. */
export async function handedIn() {
  const d = await loadAll();
  return {
    users: d.users, repaid: d.repaid,
    expenses: d.expenses
      .filter((e) => (e.status === "APPROVED" || e.status === "SUBMITTED") && (e.paidBy === "EMPLOYEE" || e.paidBy === "ADVANCE"))
      .flatMap((e) => {
        const week = weekFrom(reportWeek(e, d.weeks));
        if (!week) return [];
        const lines = linesFor(e, d, week);
        return [{ e, week, ctp: summary(lines).ctp, sections: lines.map((x) => x.section) }];
      }),
  };
}

/** Reports with lines waiting for a decision by this user. */
export async function waitingReports(ids: Set<string>) {
  const d = await loadAll(),
    names = new Map(d.users.map((x) => [x.id, x.name])),
    map = new Map<string, { who: string; name: string; week: Week; n: number; total: number }>();
  for (const e of d.expenses) {
    if (!ids.has(e.id)) continue;
    const week = weekFrom(reportWeek(e, d.weeks));
    if (!week) continue;
    const k = e.employeeId + week.key,
      r = map.get(k) ?? { who: e.employeeId!, name: names.get(e.employeeId!) ?? "—", week, n: 0, total: 0 };
    r.n++;
    r.total += e.amountVnd;
    map.set(k, r);
  }
  return [...map.values()].sort((a, b) => a.week.key.localeCompare(b.week.key) || a.name.localeCompare(b.name, "vi"));
}

/** Advances that were overspent, by employee: the company still owes the difference. */
export async function advanceShortfall() {
  const [advances, expenses] = await Promise.all([db.select().from(t.advances), db.select().from(t.expenses)]);
  const by = new Map<string, number>();
  for (const a of advances) {
    if (a.status !== "ISSUED") continue;
    const over = expenses.filter((e) => e.advanceId === a.id && e.status === "APPROVED").reduce((m, e) => m + e.amountVnd, 0) + a.refundedVnd - a.amountVnd - a.extraPaidVnd;
    if (over > 0) by.set(a.employeeId, (by.get(a.employeeId) ?? 0) + over);
  }
  return by;
}

/** Accounting sees every report, a lead those of the department, everyone their own. */
export async function canSeeReport(u: CurrentUser, personId: string) {
  return personId === u.id || seesAllFinance(u) || (await teamOf(u)).has(personId);
}
