"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { db, t, first } from "@/db";
import { audit } from "@/lib/audit";
import { authEmail } from "@/lib/authUsers";
import { rememberDevice } from "@/lib/devices";
import { supabaseServer } from "@/lib/supabase/server";

export async function login(
  _prev: { error?: boolean; username?: string } | undefined,
  formData: FormData,
) {
  const username = String(formData.get("username") ?? "").trim();
  const password = String(formData.get("password") ?? "");
  const user = username
    ? (await first(db.select().from(t.users).where(eq(t.users.username, username))))
    : undefined;
  if (!user || !user.active || !user.authId || !password) return { error: true, username };

  // Supabase Auth checks the password and sets the session cookies.
  const supabase = await supabaseServer();
  const { data, error } = await supabase.auth.signInWithPassword({
    email: authEmail(user.username),
    password,
  });
  if (error || data.user?.id !== user.authId) {
    if (data.session) await supabase.auth.signOut();
    return { error: true, username };
  }

  await db.update(t.users).set({ lastLoginAt: new Date() }).where(eq(t.users.id, user.id));
  const { data: token } = await supabase.auth.getClaims(data.session?.access_token);
  if (token?.claims.session_id) await rememberDevice(user.id, token.claims.session_id, (await headers()).get("user-agent"));
  await audit(user.id, "login", "User", null, user.id);
  redirect(user.mustChangePassword ? "/settings" : "/dashboard");
}

export async function logout() {
  const supabase = await supabaseServer();
  await supabase.auth.signOut();
  redirect("/login");
}
