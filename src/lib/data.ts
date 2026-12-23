import "server-only";
import { asc, eq, inArray } from "drizzle-orm";
import { db, t } from "@/db";
import type { CurrentUser } from "./auth";
import { canViewDept } from "./auth";

export async function getDepartments() {
  return (await db
      .select()
      .from(t.departments)
      .orderBy(asc(t.departments.sortOrder)));
}

export async function getActiveUsers() {
  return (await db
      .select({
        id: t.users.id,
        fullName: t.users.fullName,
        username: t.users.username,
      })
      .from(t.users)
      .where(eq(t.users.active, true))
      .orderBy(asc(t.users.fullName)));
}

export async function getCustomersForSelect() {
  return (await db
      .select({ id: t.customers.id, name: t.customers.shortName })
      .from(t.customers)
      .where(eq(t.customers.hidden, false))
      .orderBy(asc(t.customers.shortName)));
}

type TaskRow = typeof t.tasks.$inferSelect;

/** Admin, department VIEW, assignee, creator, or explicitly granted viewer. */
export async function visibleTasks(
  user: CurrentUser,
  rows: TaskRow[],
  viewers?: (typeof t.taskViewers.$inferSelect)[],
) {
  if (rows.length === 0) return rows;
  const grants = viewers ?? (await db
      .select()
      .from(t.taskViewers)
      .where(
        inArray(
          t.taskViewers.taskId,
          rows.map((r) => r.id),
        ),
      ));
  const granted = new Set(
    grants.filter((g) => g.userId === user.id).map((g) => g.taskId),
  );
  return rows.filter(
    (r) =>
      canViewDept(user, r.departmentId) ||
      r.assigneeId === user.id ||
      r.createdById === user.id ||
      granted.has(r.id),
  );
}
