import Link from "next/link";
import { Calendar, Columns3, List } from "lucide-react";
import { requireUser } from "@/lib/auth";
import { getT } from "@/lib/i18n-server";
import { formOptions } from "@/lib/options";
import { byDue, loadVisibleTasks } from "@/lib/taskQueries";
import { todayIso } from "@/lib/format";
import { Month } from "@/components/Month";
import { TaskBoard } from "@/components/TaskBoard";
import { TaskFormButton } from "@/components/TaskForm";
import { TaskList } from "@/components/TaskList";

export const metadata = { title: "Công việc" };

const VIEWS = [
  ["list", "Danh sách", "List", List],
  ["board", "Bảng", "Board", Columns3],
  ["calendar", "Lịch", "Calendar", Calendar],
] as const;

/** Every task on one page: whose tasks (mine or everyone's) and how they are shown (list, board or calendar) are chosen apart. */
export default async function TasksPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams,
    u = await requireUser(),
    { lang, t: tr } = await getT(),
    l = (vi: string, en: string) => (lang === "vi" ? vi : en),
    today = todayIso();
  const [opts, visible] = await Promise.all([formOptions(u, lang), loadVisibleTasks(u)]);
  // links from other pages ("overdue", one task, one person) mean everybody's
  const all = sp.who ? sp.who === "all" : !!(sp.id || sp.owner || sp.state),
    view = VIEWS.find(([k]) => k === sp.view)?.[0] ?? "list",
    state = sp.state ?? (sp.id ? "any" : "open"),
    q = sp.q?.trim().toLowerCase() ?? "";
  const open = visible.filter((x) => x.status !== "DONE"),
    mine = open.filter((x) => x.assigneeId === u.id);
  const name = (list: { id: string; name: string }[], id: string | null) => list.find((x) => x.id === id)?.name ?? "";
  const tasks = visible
    .filter(
      (x) =>
        (all || x.assigneeId === u.id) &&
        (!sp.id || x.id === sp.id) &&
        (!all || !sp.owner || (sp.owner === "none" ? !x.assigneeId : x.assigneeId === sp.owner)) &&
        (!sp.dept || x.departmentId === sp.dept) &&
        (!q || [x.title, x.description, name(opts.users, x.assigneeId), name(opts.jobs, x.jobId)].join(" ").toLowerCase().includes(q)) &&
        // the board has a column for each status, and the calendar shows everything of the month
        (view !== "list" ||
          state === "any" ||
          x.status === state ||
          (x.status !== "DONE" && (state === "open" || (state === "late" && !!x.dueDate && x.dueDate < today) || (state === "today" && x.dueDate === today)))),
    )
    .sort(byDue);
  const keep = { who: all ? "all" : "mine", view, q: sp.q, dept: sp.dept, owner: all ? sp.owner : undefined, state: sp.state };
  const href = (patch: Record<string, string | undefined>) => "?" + new URLSearchParams(Object.entries({ ...keep, ...patch }).filter((x): x is [string, string] => !!x[1]));
  const month = /^20\d\d-(0[1-9]|1[012])$/.test(sp.month ?? "") ? sp.month! : today.slice(0, 7);
  const filtered = !!(sp.q || sp.dept || sp.id || (all && sp.owner) || (view === "list" && state !== "open"));

  return (
    <div className="stack">
      <div className="row">
        <h1 className="h1">{l("Công việc", "Tasks")}</h1>
        <TaskFormButton lang={lang} options={opts} defaults={{ assigneeId: all ? undefined : u.id, departmentId: sp.dept }} label={l("+ Tạo công việc", "+ New task")} />
      </div>
      <div className="flex flex-wrap items-end justify-between gap-3 border-b border-slate-200 dark:border-slate-800">
        <nav className="flex gap-6" aria-label={l("Công việc của ai", "Whose tasks")}>
          {([["mine", l("Của tôi", "Mine"), mine.length], ["all", l("Tất cả", "All"), open.length]] as const).map(([k, text, n]) => {
            const on = all === (k === "all");
            return <Link key={k} href={href({ who: k, owner: undefined })} aria-current={on ? "page" : undefined} className={`-mb-px border-b-2 pb-2 ${on ? "border-sky-600 font-semibold text-sky-700 dark:border-sky-400 dark:text-sky-400" : "border-transparent text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white"}`}>{text} ({n})</Link>;
          })}
        </nav>
        <nav className="mb-2 flex gap-1 rounded-lg bg-slate-100 p-1 text-sm dark:bg-slate-800" aria-label={l("Cách xem", "View")}>
          {VIEWS.map(([k, vi, en, Icon]) => (
            <Link key={k} href={href({ view: k })} aria-current={view === k ? "true" : undefined} className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 ${view === k ? "bg-white font-medium shadow-sm dark:bg-slate-600" : "text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white"}`}>
              <Icon size={15} aria-hidden /> {l(vi, en)}
            </Link>
          ))}
        </nav>
      </div>
      <form key={JSON.stringify(keep)} className="flex flex-wrap gap-2">
        <input type="hidden" name="who" value={keep.who} />
        <input type="hidden" name="view" value={view} />
        {view === "calendar" && <input type="hidden" name="month" value={month} />}
        <input type="search" className="input max-w-xs" name="q" placeholder={l("Tìm công việc, hồ sơ…", "Find a task or job…")} aria-label={tr("c.search")} defaultValue={sp.q} />
        {view === "list" && (
          <select className="input w-auto" name="state" aria-label={tr("job.status")} defaultValue={state}>
            <option value="open">{l("Chưa xong", "Not done")}</option>
            <option value="today">{l("Hạn hôm nay", "Due today")}</option>
            <option value="late">{tr("task.overdue")}</option>
            {(["TODO", "IN_PROGRESS", "REVIEW", "DONE"] as const).map((s) => <option key={s} value={s}>{tr(`ts.${s}`)}</option>)}
            <option value="any">{l("Mọi trạng thái", "Any status")}</option>
          </select>
        )}
        {all && (
          <select className="input w-auto" name="owner" aria-label={tr("job.assignee")} defaultValue={sp.owner ?? ""}>
            <option value="">{l("Mọi nhân viên", "Anyone")}</option>
            <option value="none">{tr("c.unassigned")}</option>
            {opts.users.map((x) => <option key={x.id} value={x.id}>{x.name.replace(/ \([^()]*\)$/, "")}</option>)}
          </select>
        )}
        <select className="input w-auto" name="dept" aria-label={tr("job.dept")} defaultValue={sp.dept ?? ""}>
          <option value="">{l("Mọi phòng ban", "Any department")}</option>
          {opts.departments.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
        </select>
        <button className="btn">{tr("c.filter")}</button>
        {filtered && <Link className="btn" href={"?" + new URLSearchParams({ who: keep.who, view })}>{l("Xóa lọc", "Clear")}</Link>}
      </form>
      {view === "board" ? (
        <TaskBoard lang={lang} tasks={tasks} options={opts} today={today} />
      ) : view === "calendar" ? (
        <Month month={month} vi={lang === "vi"} keep={href({})} items={tasks.map((x) => ({ title: x.title, date: x.dueDate, href: "/tasks?id=" + x.id }))} />
      ) : (
        <section className="card">
          <TaskList lang={lang} tasks={tasks} today={today} options={opts} emptyText={filtered ? undefined : all ? l("Không có công việc nào chưa xong.", "No open tasks.") : l("Bạn không có công việc nào chưa xong.", "You have no open tasks.")} />
        </section>
      )}
    </div>
  );
}
