import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { getT } from "@/lib/i18n-server";
import { formOptions } from "@/lib/options";
import { loadVisibleTasks, byDue } from "@/lib/taskQueries";
import { TaskFormButton } from "@/components/TaskForm";
import { todayIso, addDaysIso } from "@/lib/format";
import { TaskList } from "@/components/TaskList";

export const metadata = { title: "My tasks" };

export default async function MyTasksPage({
  searchParams,
}: {
  searchParams: Promise<{ done?: string; due?: string }>;
}) {
  const user = await requireUser();
  const { t: tr, lang } = await getT();
  const sp = await searchParams;
  const today = todayIso();
  const soon = addDaysIso(today, 3);
  const filter = ["overdue", "today", "soon"].includes(sp.due ?? "")
    ? sp.due
    : sp.done === "1"
      ? "done"
      : "open";
  const [opts, visible] = await Promise.all([
    formOptions(user, lang),
    loadVisibleTasks(user),
  ]);
  const mine = visible
    .filter((x) => x.assigneeId === user.id)
    .sort(byDue);

  const open = mine.filter((x) => x.status !== "DONE");
  const views = [
    { key: "open", label: tr("dash.myOpen"), rows: open, href: "/my-tasks" },
    {
      key: "overdue",
      label: tr("task.overdue"),
      rows: open.filter((x) => x.dueDate && x.dueDate < today),
      href: "?due=overdue",
    },
    {
      key: "today",
      label: tr("task.today"),
      rows: open.filter((x) => x.dueDate === today),
      href: "?due=today",
    },
    {
      key: "soon",
      label: tr("dash.dueSoon"),
      rows: open.filter(
        (x) => x.dueDate && x.dueDate >= today && x.dueDate <= soon,
      ),
      href: "?due=soon",
    },
    { key: "done", label: tr("my.showDone"), rows: mine, href: "?done=1" },
  ];
  const tasks = views.find((v) => v.key === filter)!.rows;
  return (
    <div className="space-y-4">
      <div>
        <h1 className="h1">{tr("my.title")}</h1>
        <p className="muted">{tr("my.subtitle")}</p>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          {views.map((v) => (
            <Link
              key={v.key}
              className={filter === v.key ? "chip-active" : "chip"}
              href={
                filter === "done" && v.key === "done" ? "/my-tasks" : v.href
              }
            >
              {v.label} · {v.rows.length}
            </Link>
          ))}
        </div>
        <TaskFormButton
          lang={lang}
          options={opts}
          defaults={{ assigneeId: user.id }}
          label={tr("task.add")}
        />
      </div>
      <div className="card">
        <TaskList
          lang={lang}
          tasks={tasks}
          options={opts}
          today={today}
          emptyText={filter === "open" ? tr("my.empty") : tr("c.empty")}
        />
      </div>
    </div>
  );
}
