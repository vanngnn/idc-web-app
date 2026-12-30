"use server";

import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { eq } from "drizzle-orm";
import { db, t, first } from "@/db";
import { requireUser } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { endSessions } from "@/lib/devices";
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
  const username = str(fd.get("username"))?.slice(0, 60);
  const fullName = str(fd.get("fullName"))?.slice(0, 100);
  if (!username || !fullName) return { error: tr("err.required") };
  if (username !== user.username) {
    const all = await db.select({ id: t.users.id, username: t.users.username }).from(t.users);
    if (all.some((x) => x.id !== user.id && x.username === username) || signInClash(username, all, user.id)) return { error: tr("err.usernameTaken") };
    await renameAuthUser(user.authId, username);
  }
  await db.update(t.users).set({ username, fullName, email: str(fd.get("email"))?.slice(0, 200) ?? null }).where(eq(t.users.id, user.id));
  await audit(user.id, "user.update", "User", username === user.username ? null : `username: ${user.username} -> ${username}`, user.id);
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

/** Whether the deadline count shows in the sidebar, on this browser. */
export async function setAlerts(on: boolean) {
  const user = await requireUser();
  (await cookies()).set("alerts_" + user.id, on ? "on" : "off", { path: "/", maxAge: 31536000, sameSite: "lax" });
}

/** Ends one of this person's other sign-ins, or all of them. */
export async function signOutDevices(id?: string): Promise<Result> {
  const user = await requireUser();
  const { lang } = await getT();
  const n = await endSessions(user.id, user.authId, user.sessionId, id ? String(id) : undefined);
  if (!n) return { error: lang === "vi" ? "Thiết bị này đã đăng xuất. Tải lại trang." : "That device is already signed out. Reload the page." };
  await audit(user.id, "session.end", "User", `${n}`, user.id);
  revalidatePath("/settings");
  return { ok: true };
}
