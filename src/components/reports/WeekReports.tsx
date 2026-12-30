import Link from "next/link";
import { ChevronLeft, ChevronRight, Download } from "lucide-react";
import { REPORT_STATE, earlier, summary, type ReportLine, type ReportState, type Week } from "@/lib/weekReport";
import { thisWeek } from "@/lib/weekReportServer";
import { PickParam } from "./ReportUI";
import { StatePill, everyone, plain, weekOptions } from "./StaffReport";

const ALWAYS: ReportState[] = ["APPROVED", "SUBMITTED", "RETURNED", "NONE"];
const ORDER: ReportState[] = ["APPROVED", "PAID", "SUBMITTED", "RETURNED", "REJECTED", "NONE"];

/** Everybody's report for one week; a name opens that person's Schedule Report at the same address. */
export function WeekReports({ vi, people, week, state, excel }: { vi: boolean; people: { id: string; name: string; lines: ReportLine[] }[]; week: Week; state: string; excel?: boolean }) {
  const l = (a: string, b: string) => (vi ? a : b);
  const rows = people.map((p) => {
      const s = summary(p.lines);
      // a report sent back as a whole still shows what was handed in
      const sentBack = s.total ? 0 : p.lines.filter((x) => x.status === "RETURNED").reduce((n, x) => n + x.amount, 0);
      return { id: p.id, name: p.name, state: s.state, total: s.total || sentBack };
    }),
    at = ORDER.find((k) => k === state),
    shown = rows.filter((r) => !at || r.state === at);
  const href = (patch: Record<string, string>) => "?" + new URLSearchParams({ week: week.key, ...(at ? { state: at } : {}), ...patch });
  const next = earlier(week, -1),
    hasNext = next.end <= thisWeek().end;
  const step = "grid h-10 w-10 shrink-0 place-items-center rounded-lg border border-slate-200 dark:border-slate-700";
  const chip = (on: boolean) => `pill whitespace-nowrap ${on ? "ring-2 ring-slate-500 dark:ring-slate-300" : "hover:opacity-80"}`;
  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex max-w-full items-center gap-2">
        <Link className={`${step} hover:bg-slate-100 dark:hover:bg-slate-800`} href={href({ week: earlier(week, 1).key })} aria-label={l("Tuần trước", "Previous week")}><ChevronLeft size={17} /></Link>
        <PickParam name="week" icon="week" label={l("Tuần", "Week")} value={week.key} options={weekOptions(week, vi)} params={at ? { state: at } : {}} />
        {hasNext ? <Link className={`${step} hover:bg-slate-100 dark:hover:bg-slate-800`} href={href({ week: next.key })} aria-label={l("Tuần sau", "Next week")}><ChevronRight size={17} /></Link> : <span className={`${step} text-slate-300 dark:text-slate-600`} aria-hidden><ChevronRight size={17} /></span>}
        </div>
        <PickParam name="who" icon="person" label={l("Nhân viên", "Employee")} value="" options={[everyone(vi), ...people.map((p) => ({ id: p.id, name: p.name }))]} params={{ week: week.key }} />
        {excel && <a className="btn sm:ml-auto" href={`/api/staff-report?week=${week.key}`}><Download size={15} aria-hidden /> {l("Xuất Excel", "Export Excel")}</a>}
      </div>
      <div className="flex flex-wrap gap-2" role="group" aria-label={l("Lọc theo trạng thái", "Filter by status")}>
        <Link scroll={false} href={"?week=" + week.key} aria-current={at ? undefined : "true"} className={`${chip(!at)} bg-slate-200 text-slate-700 dark:bg-slate-700 dark:text-slate-200`}>{l("Tất cả", "All")} {rows.length}</Link>
        {ORDER.map((k) => {
          const n = rows.filter((r) => r.state === k).length;
          return (n > 0 || ALWAYS.includes(k)) && <Link key={k} scroll={false} href={href({ state: k })} aria-current={at === k ? "true" : undefined} className={`${chip(at === k)} ${REPORT_STATE[k][2]}`}>{REPORT_STATE[k][vi ? 0 : 1]} {n}</Link>;
        })}
      </div>
      <div className="overflow-x-auto">
        <table className="table">
          <thead><tr><th>{l("Nhân viên", "Employee")}</th><th className="!text-right">{l("Tổng báo cáo", "Report total")}</th><th>{l("Trạng thái", "Status")}</th></tr></thead>
          <tbody>
            {shown.map((r) => (
              <tr key={r.id}>
                <td><Link className="font-medium hover:underline" href={`?${new URLSearchParams({ who: r.id, week: week.key })}`}>{r.name}</Link></td>
                <td className="whitespace-nowrap text-right tabular-nums">{plain(r.total)}</td>
                <td><StatePill state={r.state} vi={vi} /></td>
              </tr>
            ))}
            {!shown.length && <tr><td colSpan={3} className="muted !py-6 text-center">{l("Không có báo cáo nào", "No reports")}</td></tr>}
          </tbody>
        </table>
      </div>
    </>
  );
}
