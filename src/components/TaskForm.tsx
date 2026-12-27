"use client";

import { ActionForm } from "@/components/ActionForm";
import { useActionState, useEffect, useState, useTransition } from "react";
import { translator, type Lang } from "@/lib/i18n";
import { deleteTask, saveTask, setTaskStatus } from "@/actions/tasks";
import { Field, Modal } from "./Modal";
import type { Option } from "./JobForm";

export type TaskLite = {
  editable: boolean;
  movable: boolean;
  id: string;
  title: string;
  description: string | null;
  status: import("@/db/schema").TaskStatus;
  jobId: string | null;
  departmentId: string | null;
  assigneeId: string | null;
  dueDate: string | null;
  viewerIds: string[];
};

export type TaskFormOptions = {
  jobs: (Option & { cancelled: boolean; departmentId: string | null })[];
  departments: (Option & { editable: boolean })[];
  users: Option[];
};

export function TaskForm({
  lang,
  task,
  options,
  defaults,
  onClose,
}: {
  lang: Lang;
  task: TaskLite | null;
  options: TaskFormOptions;
  defaults?: {
    assigneeId?: string;
    jobId?: string;
    departmentId?: string | null;
    status?: string;
  };
  onClose: () => void;
}) {
  const t = translator(lang);
  const [state, action, pending] = useActionState(saveTask, undefined);
  const [deleting, startDelete] = useTransition();
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    if (state?.ok) onClose();
  }, [state, onClose]);

  const [dept, setDept] = useState(
    task?.departmentId ?? defaults?.departmentId ?? "",
  );
  if (task && !task.editable)
    return (
      <Modal title={task.title} onClose={onClose}>
        <p className="whitespace-pre-wrap break-words">
          {task.description || "—"}
        </p>
        <div className="mt-4">
          <TaskStatusControl task={task} lang={lang} />
        </div>
      </Modal>
    );

  return (
    <Modal
      title={task ? t("task.editTitle") : t("task.newTitle")}
      onClose={onClose}
      wide
    >
      <ActionForm action={action} className="grid gap-3 md:grid-cols-2">
        <input type="hidden" name="id" value={task?.id ?? ""} />
        <Field label={t("task.name")} className="md:col-span-2">
          <input
            name="title"
            defaultValue={task?.title ?? ""}
            className="input"
            required
            autoFocus
          />
        </Field>
        <Field label={t("task.job")}>
          <select
            name="jobId"
            onChange={(e) => {
              const next = options.jobs.find(
                (j) => j.id === e.target.value,
              )?.departmentId;
              if (
                next &&
                options.departments.some((d) => d.id === next && d.editable)
              )
                setDept(next);
            }}
            defaultValue={task?.jobId ?? defaults?.jobId ?? ""}
            className="input"
          >
            <option value="">{t("task.noJob")}</option>
            {task?.jobId && !options.jobs.some((j) => j.id === task.jobId) && (
              <option value={task.jobId}>{t("c.noPermission")}</option>
            )}
            {options.jobs
              .filter(
                (j) =>
                  !j.cancelled || j.id === (task?.jobId ?? defaults?.jobId),
              )
              .map((j) => (
                <option key={j.id} value={j.id}>
                  {j.name}
                </option>
              ))}
          </select>
        </Field>
        <Field label={t("job.dept")}>
          <select
            name="departmentId"
            value={dept}
            onChange={(e) => setDept(e.target.value)}
            className="input"
          >
            <option value="">—</option>
            {options.departments
              .filter((d) => d.editable || d.id === task?.departmentId)
              .map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
          </select>
        </Field>
        <Field label={t("job.status")}>
          <select
            name="status"
            defaultValue={task?.status ?? defaults?.status ?? "TODO"}
            className="input"
          >
            {(["TODO", "IN_PROGRESS", "REVIEW", "DONE"] as const).map((s) => (
              <option key={s} value={s}>
                {t(`ts.${s}`)}
              </option>
            ))}
          </select>
        </Field>
        <Field label={t("task.due")}>
          <input
            name="dueDate"
            type="date"
            defaultValue={task?.dueDate ?? ""}
            className="input"
          />
        </Field>
        <Field label={t("job.assignee")}>
          <select
            name="assigneeId"
            defaultValue={task?.assigneeId ?? defaults?.assigneeId ?? ""}
            className="input"
          >
            <option value="">{t("c.unassigned")}</option>
            {options.users.map((u) => (
              <option key={u.id} value={u.id}>
                {u.name}
              </option>
            ))}
          </select>
        </Field>
        {!task && (
          <Field
            label={lang === "vi" ? "Lặp lại theo hạn" : "Repeat by due date"}
          >
            <select name="repeat" className="input">
              <option value="">—</option>
              <option value="1">
                {lang === "vi" ? "Hàng ngày × 7" : "Daily × 7"}
              </option>
              <option value="7">
                {lang === "vi" ? "Hàng tuần × 4" : "Weekly × 4"}
              </option>
            </select>
          </Field>
        )}
        <Field label={t("task.viewers")} help={t("task.viewersHelp")}>
          <select
            name="viewers"
            multiple
            defaultValue={task?.viewerIds ?? []}
            className="input h-24"
          >
            {options.users.map((u) => (
              <option key={u.id} value={u.id}>
                {u.name}
              </option>
            ))}
          </select>
        </Field>
        <Field label={t("task.desc")} className="md:col-span-2">
          <textarea
            name="description"
            defaultValue={task?.description ?? ""}
            className="input"
            rows={3}
          />
        </Field>
        {(state?.error || err) && (
          <p className="error md:col-span-2">{state?.error ?? err}</p>
        )}
        <div className="flex justify-between md:col-span-2">
          {task ? (
            <button
              type="button"
              className="btn-danger"
              disabled={deleting}
              onClick={() =>
                confirm(t("c.confirmDelete")) &&
                startDelete(async () => {
                  const r = await deleteTask(task.id);
                  if (r.error) setErr(r.error);
                  else onClose();
                })
              }
            >
              {t("task.delete")}
            </button>
          ) : (
            <span />
          )}
          <button className="btn-primary" disabled={pending}>
            {task ? t("c.save") : t("c.create")}
          </button>
        </div>
      </ActionForm>
    </Modal>
  );
}

export function TaskFormButton(props: {
  lang: Lang;
  options: TaskFormOptions;
  defaults?: {
    assigneeId?: string;
    jobId?: string;
    departmentId?: string | null;
    status?: string;
  };
  label: string;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  if (
    !props.options.departments.some(
      (d) =>
        d.editable &&
        (!props.defaults?.departmentId || d.id === props.defaults.departmentId),
    )
  )
    return null;
  return (
    <>
      <button
        className={props.className ?? "btn-primary"}
        onClick={() => setOpen(true)}
      >
        {props.label}
      </button>
      {open && (
        <TaskForm
          lang={props.lang}
          task={null}
          options={props.options}
          defaults={props.defaults}
          onClose={() => setOpen(false)}
        />
      )}
    </>
  );
}

export function TaskStatusControl({
  task,
  lang,
  tone,
}: {
  task: TaskLite;
  lang: Lang;
  /** colours of a status pill, to look like one */
  tone?: string;
}) {
  const t = translator(lang);
  const [pending, start] = useTransition();
  const [error, setError] = useState("");
  if (!task.movable) return <span>{t(`ts.${task.status}`)}</span>;
  return (
    <div onClick={(e) => e.stopPropagation()}>
      <select
        className={tone ? `cursor-pointer rounded-full border-0 px-2 max-sm:w-24 py-1 text-xs font-medium [&>option]:bg-white [&>option]:text-slate-900 dark:[&>option]:bg-slate-900 dark:[&>option]:text-white ${tone}` : "input min-w-32 py-1 text-xs"}
        disabled={pending}
        aria-label={`${t("job.status")} · ${task.title}`}
        value={task.status}
        onChange={(e) => {
          const status = e.target.value as import("@/db/schema").TaskStatus;
          setError("");
          start(async () => {
            try {
              const result = await setTaskStatus(task.id, status);
              if (result.error) setError(result.error);
            } catch {
              setError(t("task.failed"));
            }
          });
        }}
      >
        {(["TODO", "IN_PROGRESS", "REVIEW", "DONE"] as const).map((s) => (
          <option key={s} value={s}>
            {t(`ts.${s}`)}
          </option>
        ))}
      </select>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
    </div>
  );
}
