"use server";

import bcrypt from "bcryptjs";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { db, t } from "@/db";
import { audit } from "@/lib/audit";
import {
  SESSION_COOKIE,
  signSession,
  sessionCookieOptions,
} from "@/lib/session";

export async function login(
  _prev: { error?: boolean; username?: string } | undefined,
  formData: FormData,
) {
  const username = String(formData.get("username") ?? "").trim();
  const password = String(formData.get("password") ?? "");
  const user = username
    ? db.select().from(t.users).where(eq(t.users.username, username)).get()
    : undefined;

  if (
    !user ||
    !user.active ||
    !(await bcrypt.compare(password, user.passwordHash))
  ) {
    return { error: true, username };
  }

  db.update(t.users)
    .set({ lastLoginAt: new Date() })
    .where(eq(t.users.id, user.id))
    .run();
  audit(user.id, "login", "User", null, user.id);
  (await cookies()).set(
    SESSION_COOKIE,
    await signSession(user.id),
    sessionCookieOptions,
  );
  redirect(user.mustChangePassword ? "/settings" : "/dashboard");
}

export async function logout() {
  (await cookies()).delete(SESSION_COOKIE);
  redirect("/login");
}
