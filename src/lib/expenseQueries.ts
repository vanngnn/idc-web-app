import "server-only";
import { desc } from "drizzle-orm";
import { db, t } from "@/db";
import type { CurrentUser } from "./auth";
import { portfolio } from "./portfolio";
import { seesAllFinance } from "./financeServer";
import { inTeam } from "./peopleServer";

export type ExpenseRow = typeof t.expenses.$inferSelect & {
  employee: string | null;
  files: number;
  /** allocation lines with their job references */
  lines: { masterId: string; masterCode: string; serviceJobId: string | null; serviceCode: string | null; amountVnd: number }[];
};

/**
 * Expenses this user may see: accounting sees all; others see the ones they
 * created or claim, plus — for job pages — those charged to jobs they can see.
 */
export async function listExpenses(u: CurrentUser, opts: { mineOnly?: boolean; jobIds?: string[]; /** people this user leads: their sent expenses count too */ team?: Set<string> } = {}): Promise<ExpenseRow[]> {
  const [jobRows, userRows, allocs, files] = await Promise.all([
    portfolio(u),
    db.select({ id: t.users.id, n: t.users.fullName }).from(t.users),
    db.select().from(t.expenseAllocations),
    db.select({ e: t.expenseFiles.expenseId }).from(t.expenseFiles),
  ]);
  const jobs = new Map(jobRows.map((j) => [j.id, j]));
  const users = new Map(userRows.map((x) => [x.id, x.n]));
  const all = seesAllFinance(u) && !opts.mineOnly;
  return (await db
      .select()
      .from(t.expenses)
      .orderBy(desc(t.expenses.expenseDate), desc(t.expenses.ref)))
    .map((e) => ({
      ...e,
      employee: e.employeeId ? (users.get(e.employeeId) ?? null) : null,
      files: files.filter((f) => f.e === e.id).length,
      lines: allocs
        .filter((a) => a.expenseId === e.id)
        .map((a) => ({
          masterId: a.masterId,
          masterCode: jobs.get(a.masterId)?.code ?? "—",
          serviceJobId: a.serviceJobId,
          serviceCode: a.serviceJobId ? (jobs.get(a.serviceJobId)?.code ?? null) : null,
          amountVnd: a.amountVnd,
        })),
    }))
    .filter((e) => {
      const mine = e.createdById === u.id || e.employeeId === u.id;
      if (opts.mineOnly) return mine;
      if (opts.jobIds) {
        const ids = new Set(opts.jobIds);
        const touches = e.lines.some((x) => ids.has(x.masterId) || (x.serviceJobId && ids.has(x.serviceJobId)));
        // drafts stay private to their author
        return touches && (e.status !== "DRAFT" || mine) && (all || mine || e.status !== "DRAFT");
      }
      return all || mine || (!!opts.team && inTeam(opts.team, u, e));
    });
}
