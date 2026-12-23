"use server";

import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { and, eq, ne } from "drizzle-orm";
import { db, t, first } from "@/db";
import { requireUser } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { str } from "@/lib/format";
import { getT } from "@/lib/i18n-server";
import { validPassword } from "@/lib/password";
import { passwordMatches, renameAuthUser, setAuthPassword, signInClash } from "@/lib/authUsers";

export type Result = { ok?: boolean; error?: string };

export async function updateProfile(
  _p: Result | undefined,
  fd: FormData,
): Promise<Result> {
  const user = await requireUser();
  const { t: tr } = await getT();
  const username = str(fd.get("username"));
  const fullName = str(fd.get("fullName"));
  if (!username || !fullName) return { error: tr("err.required") };
  const clash = (await first(db
      .select({ id: t.users.id })
      .from(t.users)
      .where(and(eq(t.users.username, username), ne(t.users.id, user.id)))));
  if (clash || signInClash(username, await db.select({ id: t.users.id, username: t.users.username }).from(t.users), user.id))
    return { error: tr("err.usernameTaken") };
  if (username !== user.username) {
    const row = await first(db.select({ authId: t.users.authId }).from(t.users).where(eq(t.users.id, user.id)));
    if (row?.authId) await renameAuthUser(row.authId, username);
  }
  await db.update(t.users)
        .set({ username, fullName, email: str(fd.get("email")) })
        .where(eq(t.users.id, user.id));
  (await cookies()).set("alerts_" + user.id, fd.has("alerts") ? "on" : "off", {
    path: "/",
    maxAge: 31536000,
    sameSite: "lax",
  });
  (await audit(
        user.id,
        "user.update",
        "User",
        username === user.username
          ? null
          : `username: ${user.username} -> ${username}`,
        user.id,
      ));
  revalidatePath("/", "layout");
  return { ok: true };
}

export async function changePassword(
  _p: Result | undefined,
  fd: FormData,
): Promise<Result> {
  const user = await requireUser();
  const { t: tr } = await getT();
  const current = String(fd.get("current") ?? "");
  const next = String(fd.get("next") ?? "");
  const next2 = String(fd.get("next2") ?? "");
  const row = (await first(db.select().from(t.users).where(eq(t.users.id, user.id))));
  if (!row?.authId || !(await passwordMatches(row.username, current)))
    return { error: tr("err.pwWrong") };
  if (!validPassword(next)) return { error: tr("err.pwRule") };
  if (next !== next2) return { error: tr("err.pwMismatch") };
  await setAuthPassword(row.authId, next);
  await db.update(t.users)
        .set({ passwordHash: null, mustChangePassword: false })
        .where(eq(t.users.id, user.id));
  (await audit(user.id, "password.change", "User", null, user.id));
  revalidatePath("/", "layout");
  return { ok: true };
}
