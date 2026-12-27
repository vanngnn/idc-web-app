import "server-only";
import { cache } from "react";
import { db, t } from "@/db";
import type { CurrentUser } from "./auth";
import { missingTable } from "./stockServer";

/** Everyone's main department. Null before the table exists in this database. */
export const loadPosts = cache(async () => {
  try {
    return await db.select().from(t.userDepartments);
  } catch (e) {
    if (missingTable(e)) return null;
    throw e;
  }
});

/** Ids of the people whose expenses this user approves as team lead or deputy (never their own). */
export async function teamOf(u: CurrentUser): Promise<Set<string>> {
  const posts = (await loadPosts()) ?? [];
  const mine = posts.find((p) => p.userId === u.id);
  if (!mine || mine.position === "STAFF") return new Set();
  return new Set(posts.filter((p) => p.departmentId === mine.departmentId && p.userId !== u.id).map((p) => p.userId));
}

/** A sent expense of somebody in the team, which the lead neither entered nor claims. */
export const inTeam = (team: Set<string>, u: CurrentUser, e: { employeeId: string | null; createdById: string | null; status: string }) =>
  e.status !== "DRAFT" && e.createdById !== u.id && e.employeeId !== u.id && team.has(e.employeeId ?? e.createdById ?? "");
