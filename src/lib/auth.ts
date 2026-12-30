import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { db, t, first } from "@/db";
import type { AccessLevel, Role } from "@/db/schema";
import { isRevoked } from "./devices";
import { supabaseServer } from "./supabase/server";

export type CurrentUser = {
  id: string;
  /** Supabase Auth user */
  authId: string;
  /** this sign-in; empty when the token doesn't say */
  sessionId: string;
  username: string;
  fullName: string;
  email: string | null;
  role: Role;
  mustChangePassword: boolean;
  /** access level keyed by department id */
  access: Record<string, AccessLevel>;
  /** access level keyed by department code (AGENCY, CREW, ...) */
  accessByCode: Record<string, AccessLevel>;
};

const RANK: Record<AccessLevel, number> = { NONE: 0, VIEW: 1, FULL: 2 };

export const getCurrentUser = cache(async (): Promise<CurrentUser | null> => {
  // Supabase Auth session → the matching IDC user (users.auth_id)
  const supabase = await supabaseServer();
  const { data } = await supabase.auth.getClaims();
  const authId = data?.claims?.sub;
  if (!authId) return null;
  const sessionId = String(data?.claims?.session_id ?? "");
  // One round trip instead of three: every page waits for this.
  const [user, depts, rows, ended] = await Promise.all([
    first(db.select().from(t.users).where(eq(t.users.authId, authId))),
    db.select().from(t.departments),
    db
      .select({ departmentId: t.departmentAccess.departmentId, level: t.departmentAccess.level })
      .from(t.departmentAccess)
      .innerJoin(t.users, eq(t.users.id, t.departmentAccess.userId))
      .where(eq(t.users.authId, authId)),
    isRevoked(sessionId),
  ]);
  if (!user || !user.active || ended) return null;

  const access: Record<string, AccessLevel> = {};
  const accessByCode: Record<string, AccessLevel> = {};
  for (const d of depts) {
    const level: AccessLevel =
      user.role === "ADMIN"
        ? "FULL"
        : (rows.find((r) => r.departmentId === d.id)?.level ?? "NONE");
    access[d.id] = level;
    accessByCode[d.code] = level;
  }
  return {
    id: user.id,
    authId,
    sessionId,
    username: user.username,
    fullName: user.fullName,
    email: user.email,
    role: user.role,
    mustChangePassword: user.mustChangePassword,
    access,
    accessByCode,
  };
});

export async function requireUser(): Promise<CurrentUser> {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  return user;
}

export async function requireAdmin(): Promise<CurrentUser> {
  const user = await requireUser();
  if (user.role !== "ADMIN") redirect("/dashboard");
  return user;
}

export function isAdmin(user: CurrentUser) {
  return user.role === "ADMIN";
}

/** level for a department id (null/undefined department = only admins have FULL, others VIEW) */
export function levelFor(
  user: CurrentUser,
  departmentId: string | null | undefined,
): AccessLevel {
  if (user.role === "ADMIN") return "FULL";
  if (!departmentId) return "VIEW";
  return user.access[departmentId] ?? "NONE";
}

export function hasLevel(level: AccessLevel, min: AccessLevel) {
  return RANK[level] >= RANK[min];
}

export function canViewDept(
  user: CurrentUser,
  departmentId: string | null | undefined,
) {
  return hasLevel(levelFor(user, departmentId), "VIEW");
}

export function canEditDept(
  user: CurrentUser,
  departmentId: string | null | undefined,
) {
  return hasLevel(levelFor(user, departmentId), "FULL");
}

export function canByCode(user: CurrentUser, code: string, min: AccessLevel) {
  if (user.role === "ADMIN") return true;
  return hasLevel(user.accessByCode[code] ?? "NONE", min);
}

/** FULL on the job's department; jobs/tasks without a department need FULL somewhere (or admin). */
export function canEditJobDept(
  user: CurrentUser,
  departmentId: string | null | undefined,
) {
  if (departmentId) return canEditDept(user, departmentId);
  return (
    user.role === "ADMIN" ||
    Object.values(user.access).some((l) => hasLevel(l, "FULL"))
  );
}

/** OTHER SERVICES is shared by the non-agency departments. */
const OTHER_SERVICE_DEPTS = [
  "CREW",
  "DUNNAGE",
  "SPARE",
  "ACCOUNTING",
  "ADMIN",
  "AGENCY",
];
export function canViewOtherServices(user: CurrentUser) {
  return OTHER_SERVICE_DEPTS.some((c) => canByCode(user, c, "VIEW"));
}
export function canEditOtherServices(user: CurrentUser) {
  return (
    ["AGENCY", "CREW", "DUNNAGE", "SPARE"].some((c) =>
      canByCode(user, c, "FULL"),
    ) || user.role === "ADMIN"
  );
}

/** Throw inside server actions when permission is missing. */
export function assert(
  condition: unknown,
  message = "Không có quyền / Permission denied",
): asserts condition {
  if (!condition) throw new Error(message);
}

export function canEditTask(
  user: CurrentUser,
  task: typeof t.tasks.$inferSelect,
) {
  return (
    canEditJobDept(user, task.departmentId) || task.createdById === user.id
  );
}

export function canMoveTask(
  user: CurrentUser,
  task: typeof t.tasks.$inferSelect,
) {
  return canEditTask(user, task) || task.assigneeId === user.id;
}
