import { financeAccess } from "@/lib/portfolio";
import { loadProfit } from "@/lib/register";
import { profitRows } from "@/lib/profitRows";
import { ProfitTable } from "@/components/finance/ProfitTable";
import Link from "next/link";
import { db, t } from "@/db";
import { requireUser, canViewDept } from "@/lib/auth";
import { getT, deptName } from "@/lib/i18n-server";
import { getActiveUsers, getDepartments } from "@/lib/data";
import { loadVisibleTasks } from "@/lib/taskQueries";
import { todayIso } from "@/lib/format";
import { label } from "@/lib/workspace";

export const metadata = { title: "Reports" };

function since(p: string): Date | null {
  const now = new Date();
  if (p === "30") return new Date(now.getTime() - 30 * 86400_000);
  if (p === "month") return new Date(now.getFullYear(), now.getMonth(), 1);
  if (p === "year") return new Date(now.getFullYear(), 0, 1);
  return null;
}

export default async function ReportsPage({
  searchParams,
}: {
  searchParams: Promise<{ p?: string }>;
}) {
  const user = await requireUser();
  const { t: tr, lang } = await getT();
  const p = (await searchParams).p ?? "30";
  const from = since(p);

  const jobs = (await db
      .select()
      .from(t.jobs))
    .filter((j) => canViewDept(user, j.departmentId))
    .filter((j) => !from || j.createdAt >= from);
  const jobIds = new Set(jobs.map((j) => j.id));
  const isOpen = (s: string) => s === "OPEN" || s === "IN_PROGRESS";

  const byDept = (await getDepartments()).map((d) => {
    const js = jobs.filter((j) => j.departmentId === d.id);
    return {
      name: deptName(d, lang),
      total: js.length,
      open: js.filter((j) => isOpen(j.status)).length,
      done: js.filter((j) => j.status === "DONE").length,
    };
  });

  const customers = (await db
      .select({ id: t.customers.id, name: t.customers.shortName })
      .from(t.customers));
  const byCustomer = customers
    .map((c) => {
      const js = jobs.filter((j) => j.customerId === c.id);
      return {
        name: c.name,
        total: js.length,
        open: js.filter((j) => isOpen(j.status)).length,
        done: js.filter((j) => j.status === "DONE").length,
      };
    })
    .filter((r) => r.total > 0)
    .sort((a, b) => b.total - a.total);

  const today = todayIso();
  const tasks = (await loadVisibleTasks(user)).filter((x) =>
    x.jobId ? jobIds.has(x.jobId) : !from,
  );
  const byPerson = (await getActiveUsers())
    .map((u) => {
      const ts = tasks.filter((x) => x.assigneeId === u.id);
      return {
        name: u.fullName,
        total: ts.length,
        open: ts.filter((x) => x.status !== "DONE").length,
        done: ts.filter((x) => x.status === "DONE").length,
        overdue: ts.filter(
          (x) => x.status !== "DONE" && x.dueDate && x.dueDate < today,
        ).length,
      };
    })
    .filter((r) => r.total > 0)
    .sort((a, b) => b.total - a.total);

  const periods = [
    ["30", tr("rep.p30")],
    ["month", tr("rep.pMonth")],
    ["year", tr("rep.pYear")],
    ["all", tr("rep.pAll")],
  ] as const;

  const Table = ({
    rows,
    cols,
  }: {
    rows: Record<string, string | number>[];
    cols: [string, string][];
  }) =>
    rows.length === 0 ? (
      <p className="muted py-4 text-center">{tr("rep.noData")}</p>
    ) : (
      <table className="table">
        <thead>
          <tr>
            {cols.map(([k, l]) => (
              <th key={k} className={k === "name" ? "" : "text-right"}>
                {l}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i}>
              {cols.map(([k]) => (
                <td
                  key={k}
                  className={k === "name" ? "" : "text-right tabular-nums"}
                >
                  {r[k]}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    );

  return (
    <div className="space-y-4">
      <div>
        <h1 className="h1">{tr("nav.reports")}</h1>
        {financeAccess(user) && (
          <section className="card my-3 !p-0">
            <h2 className="section-title px-5 py-3">{label(lang, "profitability")}</h2>
            <ProfitTable {...profitRows(await loadProfit(user, lang === "vi", {}, jobIds), lang)} vi={lang === "vi"} />
          </section>
        )}
        <p className="muted">{tr("rep.subtitle")}</p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-sm font-medium">{tr("rep.period")}</span>
        {periods.map(([k, l]) => (
          <Link
            key={k}
            href={`/reports?p=${k}`}
            className={p === k ? "chip-active" : "chip"}
          >
            {l}
          </Link>
        ))}
      </div>
      <p className="text-lg font-semibold">
        {tr("rep.totalJobs")}: {jobs.length}
      </p>
      <section className="card">
        <h2 className="mb-3 text-lg font-semibold">{tr("rep.byDept")}</h2>
        <Table
          rows={byDept}
          cols={[
            ["name", tr("job.dept")],
            ["total", tr("rep.total")],
            ["open", tr("rep.open")],
            ["done", tr("rep.done")],
          ]}
        />
      </section>
      <div className="grid gap-4 lg:grid-cols-2">
        <section className="card">
          <h2 className="mb-3 text-lg font-semibold">{tr("rep.byCustomer")}</h2>
          <Table
            rows={byCustomer}
            cols={[
              ["name", tr("job.customer")],
              ["total", tr("rep.total")],
              ["open", tr("rep.open")],
              ["done", tr("rep.done")],
            ]}
          />
        </section>
        <section className="card">
          <h2 className="mb-3 text-lg font-semibold">{tr("rep.byPerson")}</h2>
          <Table
            rows={byPerson}
            cols={[
              ["name", tr("usr.fullName")],
              ["total", tr("rep.tasksTotal")],
              ["open", tr("rep.open")],
              ["done", tr("rep.done")],
              ["overdue", tr("rep.overdue")],
            ]}
          />
        </section>
      </div>
    </div>
  );
}
