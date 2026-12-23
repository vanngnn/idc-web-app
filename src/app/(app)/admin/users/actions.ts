"use server";

import bcrypt from "bcryptjs";
import { revalidatePath } from "next/cache";
import { and, eq, ne } from "drizzle-orm";
import { db, t } from "@/db";
import type { AccessLevel, Role } from "@/db/schema";
import { requireAdmin } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { str } from "@/lib/format";
import { getT } from "@/lib/i18n-server";
import { validPassword } from "@/lib/password";
import { getDepartments } from "@/lib/data";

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
  const clash = db
    .select({ id: t.users.id })
    .from(t.users)
    .where(
      id
        ? and(eq(t.users.username, username), ne(t.users.id, id))
        : eq(t.users.username, username),
    )
    .get();
  if (clash) return { error: tr("err.usernameTaken") };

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

  const depts = getDepartments();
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
    db.update(t.users)
      .set({ username, fullName, email: str(fd.get("email")), role })
      .where(eq(t.users.id, id))
      .run();
    audit(
      admin.id,
      "user.update",
      "User",
      `${username} (${role})${accessText ? ` access: ${accessText}` : ""}`,
      id,
    );
  } else {
    const password = String(fd.get("password") ?? "");
    if (!validPassword(password)) return { error: tr("err.pwRule") };
    userId = db
      .insert(t.users)
      .values({
        username,
        fullName,
        email: str(fd.get("email")),
        role,
        passwordHash: await bcrypt.hash(password, 10),
        mustChangePassword: fd.get("mustChange") === "on",
      })
      .returning({ id: t.users.id })
      .get().id;
    audit(
      admin.id,
      "user.create",
      "User",
      `${username} (${role})${accessText ? ` access: ${accessText}` : ""}`,
      userId,
    );
  }

  db.delete(t.departmentAccess)
    .where(eq(t.departmentAccess.userId, userId!))
    .run();
  for (const a of access) {
    if (a.level !== "NONE")
      db.insert(t.departmentAccess)
        .values({
          userId: userId!,
          departmentId: a.departmentId,
          level: a.level,
        })
        .run();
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
  const u = db.select().from(t.users).where(eq(t.users.id, id)).get();
  if (!u) return { error: "Not found" };
  db.update(t.users)
    .set({
      passwordHash: await bcrypt.hash(password, 10),
      mustChangePassword: fd.get("mustChange") === "on",
    })
    .where(eq(t.users.id, id))
    .run();
  audit(admin.id, "user.password_reset", "User", u.username, id);
  revalidatePath("/admin/users");
  return { ok: true };
}

export async function toggleActive(id: string) {
  const admin = await requireAdmin();
  if (id === admin.id) return;
  const u = db.select().from(t.users).where(eq(t.users.id, id)).get();
  if (!u) return;
  db.update(t.users).set({ active: !u.active }).where(eq(t.users.id, id)).run();
  audit(
    admin.id,
    u.active ? "user.deactivate" : "user.activate",
    "User",
    u.username,
    id,
  );
  revalidatePath("/admin/users");
}
