"use server";

import { revalidatePath } from "next/cache";
import { and, eq, ne } from "drizzle-orm";
import { db, t, first, one } from "@/db";
import type { AccessLevel, Role } from "@/db/schema";
import { requireAdmin } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { str } from "@/lib/format";
import { getT } from "@/lib/i18n-server";
import { validPassword } from "@/lib/password";
import { getDepartments } from "@/lib/data";
import { defaultAccess, POSITIONS, type Position } from "@/lib/people";
import { loadPosts } from "@/lib/peopleServer";
import { createAuthUser, renameAuthUser, setAuthActive, setAuthPassword, signInClash } from "@/lib/authUsers";

export type Result = { ok?: boolean; error?: string };
const LEVELS: AccessLevel[] = ["NONE", "VIEW", "FULL"];

export async function saveUser(
  _p: Result | undefined,
  fd: FormData,
): Promise<Result> {
  const admin = await requireAdmin();
  const { t: tr, lang } = await getT();
  const id = str(fd.get("id"));
  const username = str(fd.get("username"));
  const fullName = str(fd.get("fullName"));
  if (!username || !fullName) return { error: tr("err.required") };
  const clash = (await first(db
      .select({ id: t.users.id })
      .from(t.users)
      .where(
        id
          ? and(eq(t.users.username, username), ne(t.users.id, id))
          : eq(t.users.username, username),
      )));
  if (clash || signInClash(username, await db.select({ id: t.users.id, username: t.users.username }).from(t.users), id || undefined))
    return { error: tr("err.usernameTaken") };

  const role: Role = ["ADMIN", "MANAGER", "ACCOUNTANT"].includes(
    String(fd.get("role")),
  )
    ? (fd.get("role") as Role)
    : "MEMBER";
  if (id === admin.id && role !== "ADMIN")
    return {
      error:
        "Không thể tự bỏ quyền quản trị / You can't remove your own admin role",
    };

  const depts = (await getDepartments());
  // checked before the transaction: a missing table would abort it
  const ready = !!(await loadPosts());
  const deptId = ready ? (str(fd.get("deptId")) ?? "") : "";
  const dept = depts.find((d) => d.id === deptId);
  if (deptId && !dept) return { error: "Department not found" };
  if (ready && !id && !dept) return { error: lang === "vi" ? "Chọn phòng ban chính" : "Choose a main department" };
  const position: Position = dept && POSITIONS.includes(fd.get("position") as Position) ? (fd.get("position") as Position) : "STAFF";
  const usual = defaultAccess(role, deptId, depts);
  const custom = fd.get("custom") === "on";
  const access = depts.map((d) => {
    const v = custom ? (fd.get(`access_${d.id}`) as AccessLevel) : usual[d.id];
    return {
      departmentId: d.id,
      code: d.code,
      // administrators open everything without stored levels
      level: role !== "ADMIN" && LEVELS.includes(v) ? v : ("NONE" as const),
    };
  });
  const accessText = access
    .filter((a) => a.level !== "NONE")
    .map((a) => `${a.code}=${a.level}`)
    .join(", ");
  const detail = `${username} (${role})${dept ? ` ${dept.code} ${position}` : ""}${accessText ? ` access: ${accessText}` : ""}`;

  // the sign-in account lives outside this database, so it is dealt with first
  let authId: string | null = null;
  if (id) {
    const before = await first(db.select().from(t.users).where(eq(t.users.id, id)));
    if (!before) return { error: "Not found" };
    if (before.authId && before.username !== username) await renameAuthUser(before.authId, username);
  } else {
    const password = String(fd.get("password") ?? "");
    if (!validPassword(password)) return { error: tr("err.pwRule") };
    authId = await createAuthUser(username, password);
  }

  await db.transaction(async () => {
    const values = { username, fullName, email: str(fd.get("email")), role };
    let userId = id;
    if (userId) await db.update(t.users).set(values).where(eq(t.users.id, userId));
    else userId = (await one(db.insert(t.users).values({ ...values, authId, mustChangePassword: fd.get("mustChange") === "on" }).returning({ id: t.users.id }))).id;

    await db.delete(t.departmentAccess).where(eq(t.departmentAccess.userId, userId));
    const rows = access.filter((a) => a.level !== "NONE").map((a) => ({ userId, departmentId: a.departmentId, level: a.level }));
    if (rows.length) await db.insert(t.departmentAccess).values(rows);
    if (ready) {
      await db.delete(t.userDepartments).where(eq(t.userDepartments.userId, userId));
      if (dept) await db.insert(t.userDepartments).values({ userId, departmentId: dept.id, position });
    }
    await audit(admin.id, id ? "user.update" : "user.create", "User", detail, userId);
  });
  revalidatePath("/admin/users");
  return { ok: true };
}

export async function resetPassword(
  _p: Result | undefined,
  fd: FormData,
): Promise<Result> {
  const admin = await requireAdmin();
  const { t: tr } = await getT();
  const id = String(fd.get("id"));
  const password = String(fd.get("password") ?? "");
  if (!validPassword(password)) return { error: tr("err.pwRule") };
  const u = (await first(db.select().from(t.users).where(eq(t.users.id, id))));
  if (!u) return { error: "Not found" };
  if (!u.authId) return { error: "Tài khoản chưa có đăng nhập Supabase / No Supabase sign-in for this user" };
  await setAuthPassword(u.authId, password);
  await db.update(t.users)
        .set({
          passwordHash: null,
          mustChangePassword: fd.get("mustChange") === "on",
        })
        .where(eq(t.users.id, id));
  (await audit(admin.id, "user.password_reset", "User", u.username, id));
  revalidatePath("/admin/users");
  return { ok: true };
}

export async function setActive(id: string, active: boolean): Promise<Result> {
  const admin = await requireAdmin();
  const { lang } = await getT();
  if (id === admin.id) return { error: lang === "vi" ? "Không thể tự khóa tài khoản của mình" : "You can't lock your own account" };
  const u = await first(db.select().from(t.users).where(eq(t.users.id, id)));
  if (!u) return { error: "Not found" };
  if (u.active === active) return { ok: true };
  if (u.authId) await setAuthActive(u.authId, active);
  await db.update(t.users).set({ active }).where(eq(t.users.id, id));
  await audit(admin.id, active ? "user.activate" : "user.deactivate", "User", u.username, id);
  revalidatePath("/admin/users");
  return { ok: true };
}
