import Link from "next/link";
import { ArrowRight, Calendar, CalendarCheck, ChevronRight, Clock, Files, FileText, Layers, ListChecks, Package, ReceiptText, Ship, Users } from "lucide-react";
import { db, t } from "@/db";
import { JobStatusBadge } from "@/components/Badges";
import { requireUser, canByCode } from "@/lib/auth";
import { listExpenses } from "@/lib/expenseQueries";
import { canApproveFinance } from "@/lib/financeServer";
import { fmtDate, todayIso } from "@/lib/format";
import { getT } from "@/lib/i18n-server";
import { jobPath } from "@/lib/jobPath";
import { inTeam, teamOf } from "@/lib/peopleServer";
import { portfolio } from "@/lib/portfolio";
import { loadVisibleTasks } from "@/lib/taskQueries";
import { planOf, runs } from "@/lib/today";
import { tripTodo } from "@/lib/tripTodo";
import { active, codes, serviceHref, serviceName, services } from "@/lib/workspace";

const ICONS = { AGY: Ship, CC: Users, DN: Layers, SPP: Package };
const SHOWN = 3;
const DAYS: [string, string][] = [["Chủ Nhật", "Sunday"], ["Thứ Hai", "Monday"], ["Thứ Ba", "Tuesday"], ["Thứ Tư", "Wednesday"], ["Thứ Năm", "Thursday"], ["Thứ Sáu", "Friday"], ["Thứ Bảy", "Saturday"]];
const TONES = {
  orange: "bg-orange-100 text-orange-800 dark:bg-orange-950 dark:text-orange-300",
  blue: "bg-sky-100 text-sky-800 dark:bg-sky-950 dark:text-sky-300",
  red: "bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300",
  none: "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400",
};

export default async function Dashboard() {
  const u = await requireUser(),
    { lang } = await getT(),
    vi = lang === "vi",
    l = (a: string, b: string) => (vi ? a : b),
    today = todayIso();
  const [jobs, visible, people, team, calls] = await Promise.all([
    portfolio(u),
    loadVisibleTasks(u),
    db.select({ id: t.users.id, name: t.users.fullName }).from(t.users),
    teamOf(u),
    canByCode(u, "AGENCY", "VIEW") ? db.select({ ref: t.agencyCalls.ref, pic: t.agencyCalls.pic }).from(t.agencyCalls) : [],
  ]);
  const accountant = canApproveFinance(u),
    approves = accountant || team.size > 0;
  const [trip, expenses] = await Promise.all([tripTodo(u, jobs, today), approves ? listExpenses(u, { team }) : []]);

  const names = new Map(people.map((x) => [x.id, x.name])),
    pics = new Map(calls.map((c) => [c.ref, c.pic]));
  const person = (j: (typeof jobs)[number]) => names.get(j.assigneeId ?? "") ?? (j.service === "AGY" && pics.get(j.code)) ?? "";
  const running = jobs.filter(active),
    cards = codes
      .filter((c) => canByCode(u, services[c], "VIEW"))
      .map((c) => ({ c, rows: running.filter((j) => runs(j, c)).sort((a, b) => b.code.localeCompare(a.code, undefined, { numeric: true })) })),
    tasks = visible.filter((x) => x.status !== "DONE"),
    late = tasks.filter((x) => x.dueDate && x.dueDate < today).length,
    plan = planOf(jobs, today, vi);

  const stats = [
    { name: l("Hồ sơ đang mở", "Open jobs"), n: running.filter((j) => !j.masterId).length, href: "/jobs?status=active", Icon: Ship, tone: "" },
    { name: l("Dịch vụ đang làm", "Services under way"), n: cards.reduce((n, x) => n + x.rows.length, 0), href: "/services", Icon: Layers, tone: "" },
    { name: l("Công việc hôm nay", "Tasks due today"), n: tasks.filter((x) => x.dueDate === today).length, href: "/tasks?state=today", Icon: CalendarCheck, tone: "text-sky-700 dark:text-sky-400" },
    { name: l("Công việc quá hạn", "Overdue tasks"), n: late, href: "/tasks?state=late", Icon: Clock, tone: "text-red-600 dark:text-red-400" },
  ];
  const agency = serviceHref("AGY");
  const todo = [
    ...(canByCode(u, "AGENCY", "VIEW")
      ? [
          { name: l("Hồ sơ chưa lập Trip Account", "Jobs without a Trip Account"), n: trip.none.size, href: agency + "?todo=trip", Icon: FileText, tone: "orange" as const },
          { name: l("Hóa đơn cần kiểm tra", "Invoices to check"), n: [...trip.check.values()].reduce((a, b) => a + b, 0), href: agency + "?todo=invoices", Icon: Files, tone: "orange" as const },
        ]
      : []),
    ...(approves ? [{ name: l("Chi phí nhân viên chờ duyệt", "Employee expenses to approve"), n: expenses.filter((e) => e.status === "SUBMITTED" && (accountant || inTeam(team, u, e))).length, href: "/expense-approvals", Icon: ReceiptText, tone: "blue" as const }] : []),
    { name: l("Công việc quá hạn", "Overdue tasks"), n: late, href: "/tasks?state=late", Icon: ListChecks, tone: "red" as const },
  ];
  const box = "rounded-xl border border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-900";

  return (
    <div className="space-y-6">
      <header className="flex items-start justify-between gap-3">
        <div>
          <h1 className="h1">{l("Tổng quan", "Overview")}</h1>
          <p className="muted mt-1">{l(...DAYS[new Date(today + "T00:00:00").getDay()])}, {fmtDate(today)}</p>
        </div>
        <a className="btn inline-flex items-center gap-2" href="#today"><Calendar size={16} aria-hidden /> {l("Hôm nay", "Today")}</a>
      </header>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {stats.map(({ name, n, href, Icon, tone }) => (
          <Link key={name} href={href} className={`${box} p-4 transition hover:border-sky-400`}>
            <Icon size={22} strokeWidth={1.75} aria-hidden className="text-slate-500 dark:text-slate-400" />
            <div className="mt-2 text-sm text-slate-600 dark:text-slate-300">{name}</div>
            <div className={`mt-1 text-2xl font-semibold tabular-nums ${n ? tone : ""}`}>{n}</div>
          </Link>
        ))}
      </div>

      {cards.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-lg font-semibold">{l("Nghiệp vụ đang thực hiện", "Operations under way")}</h2>
          <div className="grid gap-4 md:grid-cols-2">
            {cards.map(({ c, rows }) => {
              const Icon = ICONS[c];
              return (
                <section key={c} className={`${box} flex flex-col overflow-hidden`}>
                  <header className="flex items-start gap-3 bg-slate-50 px-4 py-3 dark:bg-slate-950">
                    <Icon size={22} strokeWidth={1.75} aria-hidden className="shrink-0" />
                    <div className="flex-1">
                      <h3 className="font-semibold">{serviceName(c, lang)}</h3>
                      <p className="muted">{c}</p>
                    </div>
                    <span className="text-xl font-semibold tabular-nums">{rows.length}</span>
                  </header>
                  {rows.slice(0, SHOWN).map((j) => (
                    <Link key={j.id} href={jobPath(j, jobs, true)} className="flex items-center justify-between gap-3 border-t border-slate-200 px-4 py-3 hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800/60">
                      <span className="min-w-0">
                        <span className="block break-words font-medium">{j.vesselName || j.title}</span>
                        <span className="muted block">{j.code}</span>
                        <JobStatusBadge lang={lang} status={j.status} />
                      </span>
                      <span className="max-w-[45%] text-right text-sm text-slate-600 dark:text-slate-300">{person(j) || "—"}</span>
                    </Link>
                  ))}
                  {rows.length ? (
                    <Link href={serviceHref(c) + "?status=active"} className="link flex items-center justify-between border-t border-slate-200 px-4 py-3 text-sm dark:border-slate-700">
                      {l(`Xem tất cả ${rows.length} dịch vụ`, `See all ${rows.length}`)} <ArrowRight size={16} aria-hidden />
                    </Link>
                  ) : (
                    <p className="muted border-t border-slate-200 px-4 py-6 text-center dark:border-slate-700">{l("Không có dịch vụ đang làm", "Nothing under way")}</p>
                  )}
                </section>
              );
            })}
          </div>
        </section>
      )}

      <section id="today" className="scroll-mt-4 space-y-3">
        <div className="row">
          <h2 className="text-lg font-semibold">{l("Lịch nghiệp vụ hôm nay", "Today's operations")}</h2>
          <Link className="link text-sm" href="/schedule">{l("Xem lịch tháng", "Month view")} →</Link>
        </div>
        {plan.length ? (
          <div className={`${box} overflow-hidden`}>
            <table className="table">
              <thead>
                <tr>
                  <th>{l("Giờ", "Time")}</th>
                  <th>{l("Tàu / Ref", "Vessel / Ref")}</th>
                  <th>{l("Nội dung", "What")}</th>
                  <th className="hidden sm:table-cell">{l("Phụ trách", "In charge")}</th>
                </tr>
              </thead>
              <tbody>
                {plan.map(({ job, time, what }, i) => (
                  <tr key={i}>
                    <td className="whitespace-nowrap tabular-nums">{time || "—"}</td>
                    <td>
                      <Link className="font-medium hover:underline" href={jobPath(job, jobs, true)}>{job.vesselName || job.title}</Link>
                      <div className="muted">{job.code}</div>
                    </td>
                    <td className="break-words">
                      {what}
                      {person(job) && <div className="muted sm:hidden">{person(job)}</div>}
                    </td>
                    <td className="hidden sm:table-cell">{person(job) || "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className={`${box} muted px-4 py-6 text-center`}>{l("Hôm nay chưa có lịch nào.", "Nothing planned today.")}</p>
        )}
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-semibold">{l("Cần xử lý", "To do")}</h2>
        <ul className={`${box} divide-y divide-slate-200 px-4 dark:divide-slate-700`}>
          {todo.map(({ name, n, href, Icon, tone }) => (
            <li key={name}>
              <Link href={href} className="flex items-center gap-3 py-3.5 hover:underline">
                <Icon size={20} strokeWidth={1.75} aria-hidden className="shrink-0 text-slate-500 dark:text-slate-400" />
                <span className="flex-1">{name}</span>
                <span className={`pill tabular-nums ${TONES[n ? tone : "none"]}`}>{n}</span>
                <ChevronRight size={18} aria-hidden className="text-slate-400" />
              </Link>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
