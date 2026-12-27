"use client";

import { useState } from "react";
import Link from "next/link";
import { translator, type Lang } from "@/lib/i18n";
import { fmtDate } from "@/lib/format";
import {
  TaskStatusControl,
  TaskForm,
  type TaskLite,
  type TaskFormOptions,
} from "./TaskForm";
import { TASK, TaskStatusBadge } from "./Badges";

export function TaskList({
  lang,
  tasks,
  options,
  today,
  showJob = true,
  brief,
  emptyText,
}: {
  lang: Lang;
  tasks: TaskLite[];
  options: TaskFormOptions;
  today: string;
  showJob?: boolean;
  /** inside one job: only the task, who, when and status */
  brief?: boolean;
  emptyText?: string;
}) {
  const t = translator(lang);
  const [editing, setEditing] = useState<TaskLite | null>(null);
  const name = (list: { id: string; name: string }[], id: string | null) =>
    id ? list.find((x) => x.id === id)?.name : undefined;

  if (tasks.length === 0)
    return (
      <p className="muted py-6 text-center">{emptyText ?? t("c.empty")}</p>
    );

  return (
    <>
      <div className="overflow-x-auto">
        <table className={`table ${brief ? "max-sm:[&_td]:!px-1.5 max-sm:[&_th]:!px-1.5 max-sm:[&_th]:!whitespace-normal" : ""}`}>
          <thead>
            <tr>
              <th>{brief ? (lang === "vi" ? "Công việc" : "Task") : t("task.name")}</th>
              {showJob && !brief && <th>{t("task.job")}</th>}
              {!brief && <th>{t("job.dept")}</th>}
              <th>{brief && lang === "vi" ? "Phụ trách" : t("job.assignee")}</th>
              <th>{brief && lang === "vi" ? "Hạn" : t("task.due")}</th>
              <th>{t("job.status")}</th>
            </tr>
          </thead>
          <tbody>
            {tasks.map((x) => {
              const overdue =
                x.dueDate && x.dueDate < today && x.status !== "DONE";
              return (
                <tr key={x.id}>
                  <td>
                    <button
                      className="link text-left font-medium"
                      onClick={() => setEditing(x)}
                    >
                      {x.title}
                    </button>
                  </td>
                  {showJob && !brief && (
                    <td>
                      {x.jobId && name(options.jobs, x.jobId) ? (
                        <Link className="link" href={`/jobs/${x.jobId}`}>
                          {name(options.jobs, x.jobId) ?? "↗"}
                        </Link>
                      ) : (
                        "—"
                      )}
                    </td>
                  )}
                  {!brief && <td>{name(options.departments, x.departmentId) ?? "—"}</td>}
                  <td>
                    {(brief ? name(options.users, x.assigneeId)?.replace(/ \([^()]*\)$/, "") : name(options.users, x.assigneeId)) ?? t("c.unassigned")}
                  </td>
                  <td
                    className={`whitespace-nowrap ${overdue ? "font-semibold text-red-600 dark:text-red-400" : ""}`}
                  >
                    {fmtDate(x.dueDate)} {overdue && `· ${t("task.overdue")}`}
                  </td>
                  <td>
                    {x.movable ? (
                      <TaskStatusControl task={x} lang={lang} tone={brief ? TASK[x.status] : undefined} />
                    ) : (
                      <TaskStatusBadge status={x.status} lang={lang} />
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {editing && (
        <TaskForm
          lang={lang}
          task={editing}
          options={options}
          onClose={() => setEditing(null)}
        />
      )}
    </>
  );
}
