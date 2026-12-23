import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { getT } from "@/lib/i18n-server";
import { formOptions } from "@/lib/options";
import { loadVisibleTasks, byDue } from "@/lib/taskQueries";
import { todayIso } from "@/lib/format";
import { TaskFormButton } from "@/components/TaskForm";
import { Board } from "./Board";

export const metadata = { title: "Task board" };

type SP = Promise<{ dept?: string; who?: string; hideDone?: string }>;

export default async function BoardPage({
  searchParams,
}: {
  searchParams: SP;
}) {
  const user = await requireUser();
  const { t: tr, lang } = await getT();
  const sp = await searchParams;
  const [opts, visible] = await Promise.all([
    formOptions(user, lang),
    loadVisibleTasks(user),
  ]);

  const tasks = visible
    .filter((x) => !sp.dept || x.departmentId === sp.dept)
    .filter((x) => sp.who !== "me" || x.assigneeId === user.id)
    .filter((x) => sp.hideDone !== "1" || x.status !== "DONE")
    .sort(byDue);

  const href = (
    patch: Partial<Record<"dept" | "who" | "hideDone", string | undefined>>,
  ) => {
    const p = new URLSearchParams();
    const merged = {
      dept: sp.dept,
      who: sp.who,
      hideDone: sp.hideDone,
      ...patch,
    };
    for (const [k, v] of Object.entries(merged)) if (v) p.set(k, v);
    const s = p.toString();
    return s ? `/board?${s}` : "/board";
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="h1">{tr("board.title")}</h1>
          <p className="muted">{tr("board.subtitle")}</p>
        </div>
        <TaskFormButton
          lang={lang}
          options={opts}
          defaults={{
            assigneeId: sp.who === "me" ? user.id : undefined,
            departmentId: sp.dept,
          }}
          label={tr("task.add")}
        />
      </div>
      <div className="flex flex-wrap gap-2">
        <Link
          className={!sp.dept ? "chip-active" : "chip"}
          href={href({ dept: undefined })}
        >
          {tr("board.allDepts")}
        </Link>
        {opts.departments.map((d) => (
          <Link
            key={d.id}
            className={sp.dept === d.id ? "chip-active" : "chip"}
            href={href({ dept: d.id })}
          >
            {d.name}
          </Link>
        ))}
        <span className="mx-1 border-l border-slate-300 dark:border-slate-700" />
        <Link
          className={sp.who === "me" ? "chip-active" : "chip"}
          href={href({ who: sp.who === "me" ? undefined : "me" })}
        >
          {tr("board.mine")}
        </Link>
        <Link
          className={sp.hideDone === "1" ? "chip-active" : "chip"}
          href={href({ hideDone: sp.hideDone === "1" ? undefined : "1" })}
        >
          {tr("board.hideDone")}
        </Link>
      </div>
      <Board
        lang={lang}
        tasks={tasks}
        options={opts}
        today={todayIso()}
        hideDone={sp.hideDone === "1"}
      />
    </div>
  );
}
