"use client";

import { useState, useTransition } from "react";
import { translator, type Lang } from "@/lib/i18n";
import { fmtDate } from "@/lib/format";
import { setTaskStatus } from "@/actions/tasks";
import {
  TaskStatusControl,
  TaskForm,
  type TaskLite,
  type TaskFormOptions,
} from "@/components/TaskForm";
import type { TaskStatus } from "@/db/schema";

const COLUMNS: TaskStatus[] = ["TODO", "IN_PROGRESS", "REVIEW", "DONE"];

export function Board({
  lang,
  tasks: initial,
  options,
  today,
  hideDone,
}: {
  lang: Lang;
  tasks: TaskLite[];
  options: TaskFormOptions;
  today: string;
  hideDone: boolean;
}) {
  const t = translator(lang);
  const [query, setQuery] = useState("");
  const [dragId, setDragId] = useState<string | null>(null);
  const [over, setOver] = useState<TaskStatus | null>(null);
  const [editing, setEditing] = useState<TaskLite | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const name = (list: { id: string; name: string }[], id: string | null) =>
    id ? list.find((x) => x.id === id)?.name : undefined;

  const tasks = initial.filter((x) =>
    [
      x.title,
      x.description,
      name(options.jobs, x.jobId),
      name(options.users, x.assigneeId),
    ]
      .join(" ")
      .toLowerCase()
      .includes(query.trim().toLowerCase()),
  );

  const move = (id: string, status: TaskStatus) => {
    if (
      pending ||
      !tasks.some((x) => x.id === id && x.movable && x.status !== status)
    )
      return;
    setError(null);
    start(async () => {
      try {
        const result = await setTaskStatus(id, status);
        if (result.error) setError(result.error);
      } catch {
        setError(t("task.failed"));
      }
    });
  };

  const cols = hideDone ? COLUMNS.filter((c) => c !== "DONE") : COLUMNS;

  return (
    <>
      <input
        type="search"
        className="input max-w-md"
        aria-label={t("c.search")}
        placeholder={t("task.find")}
        value={query}
        onChange={(e) => setQuery(e.target.value)}
      />
      {error && <p className="error">{error}</p>}
      <div
        className={`grid gap-4 md:grid-cols-2 ${hideDone ? "xl:grid-cols-3" : "xl:grid-cols-4"}`}
      >
        {cols.map((col) => {
          const items = tasks.filter((x) => x.status === col);
          return (
            <section
              key={col}
              onDragOver={(e) => {
                e.preventDefault();
                setOver(col);
              }}
              onDragLeave={() => setOver(null)}
              onDrop={(e) => {
                e.preventDefault();
                setOver(null);
                const id = dragId;
                if (id) move(id, col);
                setDragId(null);
              }}
              className={`min-h-[200px] rounded-2xl border-2 p-3 transition-colors ${
                over === col
                  ? "border-sky-400 bg-sky-50 dark:bg-sky-950/40"
                  : "border-transparent bg-slate-100 dark:bg-slate-900"
              }`}
            >
              <h2 className="mb-3 flex items-center justify-between px-1 text-sm font-semibold">
                <span className="flex items-center gap-2">
                  <span
                    className={`h-2 w-2 rounded-full ${{ TODO: "bg-slate-400", IN_PROGRESS: "bg-sky-500", REVIEW: "bg-amber-500", DONE: "bg-emerald-500" }[col]}`}
                  />
                  {t(`ts.${col}`)}
                </span>
                <span className="pill bg-white dark:bg-slate-800">
                  {items.length}
                </span>
              </h2>
              <div className="space-y-2">
                {items.length === 0 && (
                  <p className="px-1 text-sm text-slate-400">{t("c.empty")}</p>
                )}
                {items.map((x) => {
                  const overdue =
                    x.dueDate && x.dueDate < today && x.status !== "DONE";
                  return (
                    <article
                      key={x.id}
                      draggable={x.movable && !pending}
                      onDragStart={(e) => {
                        e.dataTransfer.setData("text/plain", x.id);
                        e.dataTransfer.effectAllowed = "move";
                        setDragId(x.id);
                      }}
                      onDragEnd={() => {
                        setDragId(null);
                        setOver(null);
                      }}
                      onClick={() => setEditing(x)}
                      className={`${x.movable ? "cursor-grab" : "cursor-pointer"} rounded-xl border border-slate-200 bg-white p-3 text-sm shadow-sm hover:border-sky-300 active:cursor-grabbing dark:border-slate-700 dark:bg-slate-800 ${
                        dragId === x.id ? "opacity-50" : ""
                      }`}
                    >
                      <button className="break-words text-left font-semibold hover:underline">
                        {x.title}
                      </button>
                      {x.jobId && (
                        <div className="mt-1 truncate text-xs text-slate-500">
                          {name(options.jobs, x.jobId)}
                        </div>
                      )}
                      <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
                        {x.departmentId && (
                          <span>
                            {name(options.departments, x.departmentId)}
                          </span>
                        )}
                        <span>
                          👤{" "}
                          {name(options.users, x.assigneeId)?.split(" (")[0] ??
                            t("c.unassigned")}
                        </span>
                        {x.dueDate && (
                          <span
                            className={
                              overdue
                                ? "font-semibold text-red-600 dark:text-red-400"
                                : ""
                            }
                          >
                            📅 {fmtDate(x.dueDate)}
                          </span>
                        )}
                      </div>
                      {x.movable && (
                        <div className="mt-3">
                          <TaskStatusControl task={x} lang={lang} />
                        </div>
                      )}
                    </article>
                  );
                })}
              </div>
            </section>
          );
        })}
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
