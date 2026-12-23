import "server-only";
import { inArray } from "drizzle-orm";
import { db, t } from "@/db";
import { canEditTask, canMoveTask, type CurrentUser } from "./auth";
import { visibleTasks } from "./data";
import type { TaskLite } from "@/components/TaskForm";

/** All tasks the user may see, with their extra viewers attached. */
export async function loadVisibleTasks(user: CurrentUser): Promise<TaskLite[]> {
  const rows = (await visibleTasks(user, (await db.select().from(t.tasks))));
  const viewers = rows.length
    ? (await db
              .select()
              .from(t.taskViewers)
              .where(
                inArray(
                  t.taskViewers.taskId,
                  rows.map((r) => r.id),
                ),
              ))
    : [];
  return rows.map((r) => ({
    id: r.id,
    editable: canEditTask(user, r),
    movable: canMoveTask(user, r),
    title: r.title,
    description: r.description,
    status: r.status,
    jobId: r.jobId,
    departmentId: r.departmentId,
    assigneeId: r.assigneeId,
    dueDate: r.dueDate,
    viewerIds: viewers.filter((v) => v.taskId === r.id).map((v) => v.userId),
  }));
}

export function byDue(a: TaskLite, b: TaskLite) {
  return (
    (a.dueDate ?? "9999").localeCompare(b.dueDate ?? "9999") ||
    a.title.localeCompare(b.title)
  );
}
