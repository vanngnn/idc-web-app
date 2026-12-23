// Server and scripts only.
import { createClient } from "@supabase/supabase-js";
import { eq } from "drizzle-orm";
import { db, t, first } from "../db";
import { supabaseAdmin } from "./supabase/admin";

/**
 * People sign in with their IDC username, but Supabase Auth identifies accounts by
 * e-mail. Each username therefore maps to a private sign-in address that is never
 * used for mail, e.g. "dunnage" → "dunnage@idc.internal". (Real e-mail addresses
 * stay in users.email and may be shared by several accounts, which Supabase forbids.)
 */
export function authEmail(username: string) {
  const domain = process.env.AUTH_EMAIL_DOMAIN || "idc.internal";
  const local =
    username
      .trim()
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/đ/g, "d")
      .replace(/[^a-z0-9._-]/g, "-")
      .replace(/^[.-]+|[.-]+$/g, "") || "user";
  return `${local}@${domain}`;
}

/** True if another user's username maps to the same sign-in address (e.g. "Van" vs "van"). */
export function signInClash(username: string, others: { id: string; username: string }[], selfId?: string) {
  const mine = authEmail(username);
  return others.some((o) => o.id !== selfId && authEmail(o.username) === mine);
}

function fail(what: string, message?: string): never {
  throw new Error(`${what}: ${message ?? "unknown error"}`);
}

async function findAuthUserByEmail(email: string) {
  const admin = supabaseAdmin().auth.admin;
  for (let page = 1; page <= 50; page++) {
    const { data, error } = await admin.listUsers({ page, perPage: 1000 });
    if (error) fail("Could not look up sign-in accounts", error.message);
    const hit = data.users.find((u) => u.email?.toLowerCase() === email);
    if (hit || data.users.length < 1000) return hit ?? null;
  }
  return null;
}

/**
 * Creates the Supabase Auth account for a user and returns its id. Pass either a new
 * password or an existing bcrypt hash (used when copying the old accounts over, so
 * nobody has to choose a new one). A leftover sign-in with the same address that no
 * IDC user is linked to (e.g. from an interrupted copy) is reused instead.
 */
export async function createAuthUser(username: string, secret: string | { bcryptHash: string }) {
  const email = authEmail(username);
  const credentials = typeof secret === "string" ? { password: secret } : { password_hash: secret.bcryptHash };
  const admin = supabaseAdmin().auth.admin;
  const { data, error } = await admin.createUser({
    email,
    ...credentials,
    email_confirm: true,
    user_metadata: { username },
  });
  if (data?.user && !error) return data.user.id;
  if (!/already|exists|registered/i.test(error?.message ?? "")) fail("Could not create the sign-in account", error?.message);

  const existing = await findAuthUserByEmail(email);
  if (!existing) fail("Could not create the sign-in account", error?.message);
  const owner = await first(db.select({ username: t.users.username }).from(t.users).where(eq(t.users.authId, existing.id)));
  if (owner) fail("Could not create the sign-in account", `${email} already belongs to user "${owner.username}"`);
  const upd = await admin.updateUserById(existing.id, { ...credentials, user_metadata: { username }, ban_duration: "none" });
  if (upd.error) fail("Could not update the sign-in account", upd.error.message);
  return existing.id;
}

export async function setAuthPassword(authId: string, password: string) {
  const { error } = await supabaseAdmin().auth.admin.updateUserById(authId, { password });
  if (error) fail("Could not change the password", error.message);
}

/** Keeps the sign-in address in step when an admin renames a user. */
export async function renameAuthUser(authId: string, username: string) {
  const { error } = await supabaseAdmin().auth.admin.updateUserById(authId, {
    email: authEmail(username),
    email_confirm: true,
    user_metadata: { username },
  });
  if (error) fail("Could not rename the sign-in account", error.message);
}

/** Deactivated users are blocked by Supabase Auth too, not only by the app. */
export async function setAuthActive(authId: string, active: boolean) {
  const { error } = await supabaseAdmin().auth.admin.updateUserById(authId, {
    ban_duration: active ? "none" : "876000h",
  });
  if (error) fail("Could not update the sign-in account", error.message);
}

/** Checks a password without touching the current session (used for "change password"). */
export async function passwordMatches(username: string, password: string) {
  const sb = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const { data, error } = await sb.auth.signInWithPassword({ email: authEmail(username), password });
  if (error || !data.session) return false;
  await sb.auth.signOut({ scope: "local" });
  return true;
}
