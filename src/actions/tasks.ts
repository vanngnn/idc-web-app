"use server";

import { revalidatePath } from "next/cache";
import { eq } from "drizzle-orm";
import { db, t, first, one } from "@/db";
import type { TaskStatus } from "@/db/schema";
import {
  requireUser,
  canEditTask,
  canMoveTask,
  canEditJobDept,
  canViewDept,
} from "@/lib/auth";
import { audit, diff } from "@/lib/audit";
import { str, addDaysIso } from "@/lib/format";
import { getT } from "@/lib/i18n-server";

export type ActionResult = { ok?: boolean; error?: string };

const STATUSES: TaskStatus[] = ["TODO", "IN_PROGRESS", "REVIEW", "DONE"];

function revalidate(jobId?: string | null) {
  revalidatePath("/reports");
  revalidatePath("/tasks");
  revalidatePath("/allocation");
  revalidatePath("/dashboard");
  if (jobId) revalidatePath(`/jobs/${jobId}`);
}

export async function saveTask(
  _prev: ActionResult | undefined,
  fd: FormData,
): Promise<ActionResult> {
  const user = await requireUser();
  const { t: tr } = await getT();
  const id = str(fd.get("id"));
  const title = str(fd.get("title"));
  if (!title) return { error: tr("err.required") };

  const jobId = str(fd.get("jobId"));
  const job = jobId
    ? (await first(db.select().from(t.jobs).where(eq(t.jobs.id, jobId))))
    : undefined;
  const departmentId = str(fd.get("departmentId")) ?? job?.departmentId ?? null;
  const status = STATUSES.includes(fd.get("status") as TaskStatus)
    ? (fd.get("status") as TaskStatus)
    : "TODO";
  const values = {
    title,
    jobId: job?.id ?? null,
    departmentId,
    description: str(fd.get("description")),
    status,
    assigneeId: str(fd.get("assigneeId")),
    dueDate: str(fd.get("dueDate")),
  };
  const viewers = fd.getAll("viewers").map(String).filter(Boolean);

  const original = id
    ? (await first(db.select().from(t.tasks).where(eq(t.tasks.id, id))))
    : undefined;
  if (
    (!original || original.departmentId !== departmentId) &&
    !canEditJobDept(user, departmentId)
  )
    return { error: tr("c.noPermission") };
  if (
    jobId &&
    (!job ||
      (original?.jobId !== jobId && !canViewDept(user, job.departmentId)))
  )
    return { error: tr("c.noPermission") };

  const step = Number(fd.get("repeat"));
  if (!id && step && !values.dueDate) return { error: tr("task.due") };
  let taskId: string;
  if (id) {
    const before = original;
    if (!before) return { error: "Not found" };
    if (!canEditTask(user, before)) return { error: tr("c.noPermission") };
    await db.update(t.tasks).set(values).where(eq(t.tasks.id, id));
    const d = diff(before, values, [
      "title",
      "status",
      "departmentId",
      "assigneeId",
      "dueDate",
      "jobId",
    ]);
    (await audit(
            user.id,
            before.status !== status ? "task.status" : "task.update",
            "Task",
            [title, d].filter(Boolean).join("; "),
            id,
          ));
    taskId = id;
  } else {
    taskId = (await one(db
          .insert(t.tasks)
          .values({ ...values, createdById: user.id })
          .returning({ id: t.tasks.id }))).id;
    (await audit(user.id, "task.create", "Task", title, taskId));
  }

  await db.delete(t.taskViewers).where(eq(t.taskViewers.taskId, taskId));
  for (const v of new Set(viewers))
    await db.insert(t.taskViewers).values({ taskId, userId: v });

  if (!id && values.dueDate && (step === 1 || step === 7)) {
    for (let i = 1; i < (step === 1 ? 7 : 4); i++) {
      const repeat = (await one(db
              .insert(t.tasks)
              .values({
                ...values,
                createdById: user.id,
                dueDate: addDaysIso(values.dueDate, i * step),
              })
              .returning()));
      for (const userId of new Set(viewers))
        await db.insert(t.taskViewers).values({ taskId: repeat.id, userId });
      (await audit(user.id, "task.create", "Task", title, repeat.id));
    }
  }
  if (original?.jobId && original.jobId !== values.jobId)
    revalidatePath(`/jobs/${original.jobId}`);
  revalidate(values.jobId);
  return { ok: true };
}

export async function setTaskStatus(
  id: string,
  status: TaskStatus,
): Promise<ActionResult> {
  const user = await requireUser();
  if (!STATUSES.includes(status)) return { error: "Bad status" };
  const task = (await first(db.select().from(t.tasks).where(eq(t.tasks.id, id))));
  if (!task) return { error: "Not found" };
  if (!canMoveTask(user, task))
    return { error: "Không có quyền / Permission denied" };
  if (task.status === status) return { ok: true };
  await db.update(t.tasks).set({ status }).where(eq(t.tasks.id, id));
  (await audit(
        user.id,
        "task.status",
        "Task",
        `${task.title}: ${task.status} -> ${status}`,
        id,
      ));
  revalidate(task.jobId);
  return { ok: true };
}

export async function deleteTask(id: string): Promise<ActionResult> {
  const user = await requireUser();
  const task = (await first(db.select().from(t.tasks).where(eq(t.tasks.id, id))));
  if (!task) return { ok: true };
  if (!canEditTask(user, task))
    return { error: "Không có quyền / Permission denied" };
  await db.delete(t.tasks).where(eq(t.tasks.id, id));
  (await audit(user.id, "task.delete", "Task", task.title, id));
  revalidate(task.jobId);
  return { ok: true };
}
