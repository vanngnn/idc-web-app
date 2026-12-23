import "server-only";
import { asc, eq, inArray } from "drizzle-orm";
import { db, t } from "@/db";
import type { CurrentUser } from "./auth";
import { canViewDept } from "./auth";

export function getDepartments() {
  return db
    .select()
    .from(t.departments)
    .orderBy(asc(t.departments.sortOrder))
    .all();
}

export function getActiveUsers() {
  return db
    .select({
      id: t.users.id,
      fullName: t.users.fullName,
      username: t.users.username,
    })
    .from(t.users)
    .where(eq(t.users.active, true))
    .orderBy(asc(t.users.fullName))
    .all();
}

export function getCustomersForSelect() {
  return db
    .select({ id: t.customers.id, name: t.customers.shortName })
    .from(t.customers)
    .where(eq(t.customers.hidden, false))
    .orderBy(asc(t.customers.shortName))
    .all();
}

type TaskRow = typeof t.tasks.$inferSelect;

/** Admin, department VIEW, assignee, creator, or explicitly granted viewer. */
export function visibleTasks(user: CurrentUser, rows: TaskRow[]) {
  if (rows.length === 0) return rows;
  const grants = db
    .select()
    .from(t.taskViewers)
    .where(
      inArray(
        t.taskViewers.taskId,
        rows.map((r) => r.id),
      ),
    )
    .all();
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
