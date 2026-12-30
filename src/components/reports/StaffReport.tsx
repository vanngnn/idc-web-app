import { UnderlineTabs } from "../payable/VendorTabs";
import Link from "next/link";
import { ChevronRight, Download, Paperclip } from "lucide-react";
import type { CurrentUser } from "@/lib/auth";
import { EXPENSE_STATUS, paidByShort, vnd } from "@/lib/finance";
import { canApproveFinance } from "@/lib/financeServer";
import type { Lang } from "@/lib/i18n";
import { teamOf } from "@/lib/peopleServer";
import { GROUPS, REPORT_STATE, SECTIONS, SECTION_NAME, byRef, columnsOf, earlier, isUnsent, sortLines, summary, weekFull, weekName, type ReportLine, type ReportState, type Section, type Week } from "@/lib/weekReport";
import { loadReportWeeks, owedWeeks, personReport, thisWeek } from "@/lib/weekReportServer";
import { ApproveReport, LineDecision, PayReport, PickParam, PrintReport, SubmitReport } from "./ReportUI";

export const plain = (n: number) => (n ? n.toLocaleString("vi-VN") : "—");
const num = "whitespace-nowrap text-right tabular-nums";
/** Money in a sheet cell; nothing spent stays blank. */
const amount = (n: number) => (n ? n.toLocaleString("vi-VN") : "");
/** Looks like the accountants' spreadsheet: every cell ruled, grouped headings. */
const SHEET =
  "w-full border-collapse text-[13px] print:text-[9px] [&_td]:border [&_td]:border-slate-200 [&_td]:px-2 [&_td]:py-1.5 [&_th]:border [&_th]:border-slate-200 [&_th]:bg-slate-100 [&_th]:px-2 [&_th]:py-1.5 [&_th]:text-center [&_th]:font-semibold [&_tfoot_td]:bg-slate-100 [&_tfoot_td]:font-semibold dark:[&_td]:border-slate-700 dark:[&_th]:border-slate-700 dark:[&_th]:bg-slate-800 dark:[&_tfoot_td]:bg-slate-800";
const dm = (d: string) => d.slice(8, 10) + "/" + d.slice(5, 7);

export const StatePill = ({ state, vi }: { state: ReportState; vi: boolean }) => <span className={`pill whitespace-nowrap ${REPORT_STATE[state][2]}`}>{REPORT_STATE[state][vi ? 0 : 1]}</span>;
/** This week and the half year before it, plus the one being looked at. */
export function weekOptions(at: Week, vi: boolean) {
  const now = thisWeek(),
    list = Array.from({ length: 27 }, (_, i) => earlier(now, i));
  if (!list.some((w) => w.key === at.key)) list.push(at);
  return list.map((w) => ({ id: w.key, name: weekFull(w, vi) }));
}
/** First choice of the employee picker: back to the list of everyone. */
export const everyone = (vi: boolean) => ({ id: "", name: vi ? "Tất cả nhân viên" : "All employees" });

export function PayableTabs({ vi, at, week }: { vi: boolean; at: "balances" | "weeks"; week?: string }) {
  const tabs = [["balances", "/payable/staff", vi ? "Tổng hợp" : "Overview"], ["weeks", "/payable/staff/report" + (week ? "?week=" + week : ""), vi ? "Báo cáo tuần" : "Weekly reports"]] as const;
  return <UnderlineTabs at={at} items={tabs.map(([k, href, name]) => [k, name, href])} />;
}

/** Schedule Report: one employee's week, by service, with a summary by Ref. */
export async function StaffReport({ u, lang, mode, person, people, week, sort, crumbs }: { u: CurrentUser; lang: Lang; /** own report, a lead's approval, or accounting */ mode: "mine" | "approve" | "pay"; person: { id: string; name: string }; people: { id: string; name: string }[]; week: Week; sort: string; crumbs: [name: string, href: string][] }) {
  const vi = lang === "vi",
    l = (a: string, b: string) => (vi ? a : b),
    mine = mode === "mine";
  const [all, others, weeks, team] = await Promise.all([personReport(person.id, week, mine), mode === "pay" ? owedWeeks(person.id) : [], loadReportWeeks(), teamOf(u)]);
  const lines = sortLines(all, sort),
    s = summary(lines, mine),
    refs = byRef(s.counted),
    accountant = canApproveFinance(u);
  const decide = !mine && (accountant || (team.has(person.id) && person.id !== u.id));
  const ids = (list: ReportLine[]) => [...new Set(list.map((x) => x.expenseId))],
    sum = (list: ReportLine[]) => list.reduce((n, x) => n + x.amount, 0);
  const waiting = lines.filter((x) => x.status === "SUBMITTED"),
    toSend = mine ? lines.filter(isUnsent) : [];
  const params: Record<string, string> = { ...(mine ? {} : { who: person.id }), week: week.key, ...(sort === "ref" ? { sort } : {}) };
  const href = (patch: Record<string, string>) => "?" + new URLSearchParams({ ...params, ...patch });
  const older = others.filter((x) => x.week.key !== week.key);
  const canSendHere = !!weeks || week.key === thisWeek().key;
  return (
    <section className="card space-y-5 print:border-0 print:p-0 print:shadow-none">
      <style>{"@page { size: A4 landscape; margin: 10mm }"}</style>
      <div>
        <nav className="muted print:hidden" aria-label="Breadcrumb">
          {crumbs.map(([name, to]) => <span key={to}><Link className="link" href={to}>{name}</Link> / </span>)}
          {mine ? l("Báo cáo tuần", "Weekly report") : person.name}
        </nav>
        <h1 className="h1 mt-1">SCHEDULE REPORT</h1>
      </div>
      {mode === "pay" && <PayableTabs vi={vi} at="weeks" week={week.key} />}
      <div className="flex flex-wrap items-center gap-2">
        {mine ? <span className="font-medium">{person.name}</span> : <PickParam name="who" icon="person" label={l("Nhân viên", "Employee")} value={person.id} options={[everyone(vi), ...people]} params={params} />}
        <PickParam name="week" icon="week" label={l("Tuần", "Week")} value={week.key} options={weekOptions(week, vi)} params={params} />
        <StatePill state={s.state} vi={vi} />
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        {([[l("Công tác phí (CTP)", "Travel allowance (CTP)"), s.ctp], [l("Chi phí (không gồm CTP)", "Costs (without CTP)"), s.cost], [l("Tổng báo cáo", "Report total"), s.total]] as const).map(([k, v], i) => (
          <div key={k} className={`rounded-xl border p-4 ${i === 2 ? "border-sky-200 bg-sky-50 text-[#10263e]" : "border-slate-200 dark:border-slate-700"}`}>
            <div className={`text-sm ${i === 2 ? "text-slate-600" : "text-slate-500 dark:text-slate-400"}`}>{k}</div>
            <div className="mt-1 text-xl font-bold tabular-nums">{vnd(v)}</div>
          </div>
        ))}
      </div>
      {s.notOwed > 0 && <p className="muted">{l(`Gồm ${vnd(s.notOwed)} chi từ tạm ứng hoặc công ty đã trả, không phải hoàn ứng.`, `Includes ${vnd(s.notOwed)} paid from an advance or by the company, which is not reimbursed.`)}</p>}
      {older.length > 0 && (
        <p className="notice print:hidden">
          {l("Tuần khác còn phải trả: ", "Still owed for other weeks: ")}
          {older.map((x, i) => <span key={x.week.key}>{i > 0 && ", "}<Link className="underline" href={href({ week: x.week.key })}>{weekName(x.week, vi)}</Link> {vnd(x.amount)}</span>)}
        </p>
      )}
      <div className="flex flex-wrap items-start gap-2 print:hidden">
        <PrintReport vi={vi} />
        {lines.length > 0 && <a className="btn" href={`/api/staff-report?${new URLSearchParams({ who: person.id, week: week.key, sort, ...(mine ? { mine: "1" } : {}) })}`}><Download size={15} aria-hidden /> {l("Xuất Excel", "Export Excel")}</a>}
        {decide && waiting.length > 0 && <ApproveReport vi={vi} ids={ids(waiting)} total={sum(waiting)} />}
        {mode === "pay" && accountant && s.left > 0 && <PayReport key={person.id + week.key} vi={vi} who={person.id} name={person.name} week={week.key} weekName={weekName(week, vi)} total={s.left} />}
        {mine && <Link className="btn" href="/my-expenses/new">+ {l("Thêm chi phí", "Add expenses")}</Link>}
        {toSend.length > 0 && canSendHere && <SubmitReport vi={vi} week={week.key} weekName={weekName(week, vi)} ids={ids(toSend)} total={sum(toSend)} />}
      </div>
      {toSend.length > 0 && !canSendHere && <p className="notice">{l("Chỉ gửi được vào tuần này cho đến khi thêm bảng báo cáo tuần vào cơ sở dữ liệu.", "Only this week can be sent until the weekly report table is added to the database.")}</p>}
      <div className="row text-sm print:hidden">
        <span className="muted">{l("Sắp xếp theo", "Sort by")}</span>
        <span className="flex gap-1">
          {([["date", l("Ngày chi", "Date")], ["ref", "Ref"]] as const).map(([k, name]) => <Link key={k} scroll={false} href={href({ sort: k })} aria-current={(sort === "ref" ? "ref" : "date") === k ? "true" : undefined} className={`rounded-full px-4 py-1.5 ${(sort === "ref" ? "ref" : "date") === k ? "bg-slate-200 font-medium dark:bg-slate-700" : "text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"}`}>{name}</Link>)}
        </span>
      </div>
      <div className="space-y-3">
        {SECTIONS.map((k, at) => {
          const own = lines.filter((x) => x.section === k),
            counted = s.counted.filter((x) => x.section === k),
            cols = columnsOf(k),
            groups = GROUPS[k],
            withRef = k !== "OTHER" || own.some((x) => x.jobId),
            withProcedure = k === "AGY" || k === "OTHER",
            texts = 2 + (withRef ? 2 : 0) + (k === "DN" ? 2 : 0) + (withProcedure ? 1 : 0);
          return (
            <details key={k + week.key + person.id + (own.length ? 1 : 0)} open={own.length > 0} className={`group/part ${own.length ? "" : "print:hidden"}`}>
              <summary className="flex cursor-pointer list-none items-center gap-2 rounded-lg bg-[#10263e] px-3 py-2.5 font-semibold text-white dark:bg-black print:border print:border-slate-400 print:!bg-transparent print:!text-black [&::-webkit-details-marker]:hidden">
                <ChevronRight size={16} aria-hidden className="transition-transform group-open/part:rotate-90" />
                {at + 1}. {SECTION_NAME[k][vi ? 0 : 1]}
                <span className="ml-auto tabular-nums">{vnd(sum(counted))}</span>
              </summary>
              {!own.length ? <p className="muted px-3 py-4">{l("Không có chi phí trong tuần này", "No expenses this week")}</p> : (
                <div className="mt-1 overflow-x-auto print:overflow-visible">
                  <table className={SHEET}>
                    <thead>
                      <tr>
                        <th rowSpan={2}>{l("Ngày chi", "Date")}</th>
                        {withRef && <><th rowSpan={2}>Ref</th><th rowSpan={2}>{l("Tàu", "Vessel")}</th></>}
                        {k === "DN" && <><th rowSpan={2}>{l("Ref đò", "Boat ref")}</th><th rowSpan={2}>{l("Vị trí tàu", "Position")}</th></>}
                        {withProcedure && <th rowSpan={2}>{k === "AGY" ? l("Thủ tục", "Procedure") : l("Nội dung chi", "What for")}</th>}
                        <th rowSpan={2}>{l("Diễn giải", "Description")}</th>
                        {groups.map((g) => (g.fields.length > 1 ? <th key={g.name[1]} colSpan={g.fields.length}>{g.name[vi ? 0 : 1]}</th> : <th key={g.name[1]} rowSpan={2}>{g.fields[0].name[vi ? 0 : 1]}</th>))}
                        <th rowSpan={2}>{l("Ghi chú (Account)", "Note (Account)")}</th>
                        <th rowSpan={2}>{l("Cộng", "Total")}</th>
                        <th rowSpan={2}>{l("Trạng thái", "Status")}</th>
                      </tr>
                      <tr>{groups.filter((g) => g.fields.length > 1).flatMap((g) => g.fields).map((c) => <th key={c.key}>{c.name[vi ? 0 : 1]}</th>)}</tr>
                    </thead>
                    <tbody>
                      {own.map((x) => (
                        <tr key={x.key} className={counted.includes(x) ? "" : "text-slate-400 dark:text-slate-500"}>
                          <td className="whitespace-nowrap tabular-nums">{dm(x.date)}{x.late && <div className="text-xs text-orange-600 dark:text-orange-400">{l("Kỳ trước", "Earlier")}</div>}</td>
                          {withRef && <><td className="whitespace-nowrap">{x.jobId && <Link className="link" href={"/jobs/" + x.jobId}>{x.job}</Link>}</td><td className="min-w-[5rem]">{x.vessel}</td></>}
                          {k === "DN" && <><td>{x.boatRef}</td><td>{x.position}</td></>}
                          {withProcedure && <td className="min-w-[6.5rem] break-words">{x.procedure}</td>}
                          <td className="min-w-[6.5rem] break-words">{x.notes}</td>
                          {x.cells.map((n, i) => <td key={i} className={num}>{amount(n)}</td>)}
                          <td className="min-w-[6.5rem] break-words">{x.accountNote}</td>
                          <td className={`${num} font-semibold`}>{amount(x.amount)}</td>
                          <td className="text-xs">
                            <div className="flex flex-wrap items-center gap-1">
                              <span className={`pill whitespace-nowrap ${x.reimbursed ? REPORT_STATE.PAID[2] : EXPENSE_STATUS[x.status][2]}`}>{x.reimbursed ? REPORT_STATE.PAID[vi ? 0 : 1] : EXPENSE_STATUS[x.status][vi ? 0 : 1]}</span>
                              {!x.owed && <span className="pill whitespace-nowrap bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300">{l("Nguồn: ", "From: ")}{paidByShort(x.paidBy, vi)}</span>}
                            </div>
                            <div className="mt-1 flex flex-wrap items-center gap-x-2 print:hidden">
                              <Link className="link whitespace-nowrap" href={"/expenses/" + x.expenseId}>{l("Chi tiết", "Details")}</Link>
                              {x.files > 0 ? <span className="flex items-center gap-0.5 whitespace-nowrap text-slate-500"><Paperclip size={11} aria-hidden />{x.files} {l("biên lai", x.files === 1 ? "receipt" : "receipts")}</span> : <span className="whitespace-nowrap text-amber-600">{l("Thiếu biên lai", "No receipt")}</span>}
                            </div>
                            {x.statusNote && (x.status === "RETURNED" || x.status === "REJECTED") && <div className="mt-1 text-orange-700 dark:text-orange-400">{x.statusNote}</div>}
                            {decide && x.status === "SUBMITTED" && <LineDecision vi={vi} id={x.expenseId} what={`${x.expenseRef} · ${x.title}`} />}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                    <tfoot>
                      <tr>
                        <td colSpan={texts}>{l("Tổng", "Total")}</td>
                        {cols.map((c, i) => <td key={c.key} className={num}>{amount(counted.reduce((n, x) => n + x.cells[i], 0))}</td>)}
                        <td />
                        <td className={num}>{amount(sum(counted))}</td>
                        <td />
                      </tr>
                    </tfoot>
                  </table>
                </div>
              )}
            </details>
          );
        })}
      </div>
      <div className="row border-t border-slate-200 pt-4 dark:border-slate-700">
        <span className="font-semibold uppercase">{l("Tổng cộng tuần", "Week total")}</span>
        <span className="text-xl font-bold tabular-nums">{vnd(s.total)}</span>
      </div>
      {refs.length > 0 && (
        <section className="space-y-3 rounded-xl border border-slate-200 p-4 dark:border-slate-700 print:break-inside-avoid">
          <div>
            <h2 className="section-title">{l("Tổng hợp chi phí theo Ref", "Costs by Ref")}</h2>
            <p className="muted">{person.name} · {l("Tuần", "Week")} {week.no}</p>
          </div>
          <div className="overflow-x-auto">
            <table className="table">
              <thead><tr><th>Ref</th><th>{l("Tàu", "Vessel")}</th><th className="!text-right">{l("Khoản chi", "Expenses")}</th><th className="!text-right">{l("Tổng chi phí", "Total cost")}</th></tr></thead>
              <tbody>
                {refs.map((r) => <tr key={r.key}><td className="font-medium">{r.jobId ? <Link className="link" href={"/jobs/" + r.jobId}>{r.ref}</Link> : l("Không theo Ref", "No Ref")}</td><td>{r.vessel || "—"}</td><td className={num}>{r.n}</td><td className={num}>{plain(r.total)}</td></tr>)}
                <tr className="font-semibold"><td colSpan={2}>{l("Tổng", "Total")}</td><td className={num}>{s.counted.length}</td><td className={num}>{plain(s.total)}</td></tr>
              </tbody>
            </table>
          </div>
          <ul className="space-y-2">
            {refs.map((r) => {
              const share = s.total ? (100 * r.total) / s.total : 0;
              return (
                <li key={r.key} className="text-sm">
                  <div className="flex justify-between text-slate-600 dark:text-slate-300"><span>{r.ref || l("Không theo Ref", "No Ref")}</span><span className="tabular-nums">{share.toLocaleString(vi ? "vi-VN" : "en-GB", { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%</span></div>
                  <div aria-hidden className="mt-1 h-2 rounded-full bg-slate-100 dark:bg-slate-800"><div className="h-2 rounded-full bg-teal-600" style={{ width: `${share}%` }} /></div>
                </li>
              );
            })}
          </ul>
        </section>
      )}
    </section>
  );
}
