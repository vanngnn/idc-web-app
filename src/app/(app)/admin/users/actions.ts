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
import { createAuthUser, renameAuthUser, setAuthActive, setAuthPassword, signInClash } from "@/lib/authUsers";

export type Result = { ok?: boolean; error?: string };
const LEVELS: AccessLevel[] = ["NONE", "VIEW", "FULL"];

export async function saveUser(
  _p: Result | undefined,
  fd: FormData,
): Promise<Result> {
  const admin = await requireAdmin();
  const { t: tr } = await getT();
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
  const access = depts.map((d) => {
    const v = fd.get(`access_${d.id}`) as AccessLevel;
    return {
      departmentId: d.id,
      code: d.code,
      level: LEVELS.includes(v) ? v : "NONE",
    };
  });
  const accessText = access
    .filter((a) => a.level !== "NONE")
    .map((a) => `${a.code}=${a.level}`)
    .join(", ");

  let userId = id;
  if (id) {
    const before = await first(db.select().from(t.users).where(eq(t.users.id, id)));
    if (before?.authId && before.username !== username) await renameAuthUser(before.authId, username);
    await db.update(t.users)
            .set({ username, fullName, email: str(fd.get("email")), role })
            .where(eq(t.users.id, id));
    (await audit(
            admin.id,
            "user.update",
            "User",
            `${username} (${role})${accessText ? ` access: ${accessText}` : ""}`,
            id,
          ));
  } else {
    const password = String(fd.get("password") ?? "");
    if (!validPassword(password)) return { error: tr("err.pwRule") };
    const authId = await createAuthUser(username, password);
    userId = (await one(db
          .insert(t.users)
          .values({
            username,
            fullName,
            email: str(fd.get("email")),
            role,
            authId,
            mustChangePassword: fd.get("mustChange") === "on",
          })
          .returning({ id: t.users.id }))).id;
    (await audit(
            admin.id,
            "user.create",
            "User",
            `${username} (${role})${accessText ? ` access: ${accessText}` : ""}`,
            userId,
          ));
  }

  await db.delete(t.departmentAccess)
        .where(eq(t.departmentAccess.userId, userId!));
  for (const a of access) {
    if (a.level !== "NONE")
      await db.insert(t.departmentAccess)
                .values({
                  userId: userId!,
                  departmentId: a.departmentId,
                  level: a.level,
                });
  }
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

export async function toggleActive(id: string) {
  const admin = await requireAdmin();
  if (id === admin.id) return;
  const u = (await first(db.select().from(t.users).where(eq(t.users.id, id))));
  if (!u) return;
  if (u.authId) await setAuthActive(u.authId, !u.active);
  await db.update(t.users).set({ active: !u.active }).where(eq(t.users.id, id));
  (await audit(
        admin.id,
        u.active ? "user.deactivate" : "user.activate",
        "User",
        u.username,
        id,
      ));
  revalidatePath("/admin/users");
}
