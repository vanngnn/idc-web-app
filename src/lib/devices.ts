import "server-only";
import { and, eq, sql } from "drizzle-orm";
import { db, t } from "@/db";

const missing = (e: unknown) => [e, (e as { cause?: unknown })?.cause].some((x) => (x as { code?: string })?.code === "42P01");
/** Remembered for a moment, so that not every request asks for a table that isn't there yet. */
let missingAt = 0;
async function tolerant<T>(read: () => Promise<T>): Promise<T | null> {
  if (Date.now() - missingAt < 15_000) return null;
  try {
    return await read();
  } catch (e) {
    if (!missing(e)) throw e;
    missingAt = Date.now();
    return null;
  }
}

/** True once this sign-in was ended from another device. Checked on every request, as a session token stays valid for up to an hour. */
export async function isRevoked(sessionId: string) {
  if (!sessionId) return false;
  return !!(await tolerant(() => db.select({ at: t.userDevices.revokedAt }).from(t.userDevices).where(eq(t.userDevices.sessionId, sessionId))))?.[0]?.at;
}

/** Remembers which browser a sign-in was made with. */
export const rememberDevice = (userId: string, sessionId: string, agent: string | null) =>
  tolerant(() => db.insert(t.userDevices).values({ sessionId, userId, agent: agent?.slice(0, 400) ?? null }).onConflictDoNothing());

export type Device = { id: string; agent: string; since: Date | null; seen: Date | null; current: boolean };

/** Where this person is signed in. Null when that can't be read. */
export async function loadDevices(userId: string, authId: string, current: string): Promise<Device[] | null> {
  const own = (await tolerant(() => db.select().from(t.userDevices).where(eq(t.userDevices.userId, userId)))) ?? [];
  const known = new Map(own.map((x) => [x.sessionId, x]));
  try {
    const rows = [...(await db.execute(sql`select id::text as id, created_at, coalesce(refreshed_at at time zone 'utc', updated_at, created_at) as seen from auth.sessions where user_id = ${authId}::uuid and (not_after is null or not_after > now())`))] as { id: string; created_at: string | Date; seen: string | Date }[];
    return rows
      .filter((r) => !known.get(r.id)?.revokedAt)
      .map((r) => ({ id: r.id, agent: known.get(r.id)?.agent ?? "", since: new Date(r.created_at), seen: new Date(r.seen), current: r.id === current }))
      .sort((a, b) => Number(b.current) - Number(a.current) || b.seen.getTime() - a.seen.getTime());
  } catch (e) {
    console.error("sign-ins could not be listed", (e as Error).message);
    return null;
  }
}

/** Ends one sign-in of this person, or all but the current one. Returns how many. */
export async function endSessions(userId: string, authId: string, current: string, only?: string) {
  const list = ((await loadDevices(userId, authId, current)) ?? []).filter((d) => !d.current && (!only || d.id === only));
  for (const d of list) {
    await tolerant(() => db.insert(t.userDevices).values({ sessionId: d.id, userId, agent: d.agent || null, revokedAt: new Date() }).onConflictDoUpdate({ target: t.userDevices.sessionId, set: { revokedAt: new Date() }, setWhere: and(eq(t.userDevices.userId, userId)) }));
    await db.execute(sql`delete from auth.sessions where id = ${d.id}::uuid and user_id = ${authId}::uuid`);
  }
  return list.length;
}
