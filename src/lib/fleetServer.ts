import "server-only";
import { eq } from "drizzle-orm";
import { db, t, one } from "@/db";
import { audit } from "./audit";
import { canByCode, type CurrentUser } from "./auth";
import { cleanVessel, findVessel } from "./fleet";
import { missingTable } from "./stockServer";

export type Owner = typeof t.shipOwners.$inferSelect;
export type Vessel = typeof t.vessels.$inferSelect;
export type Fleet = { owners: Owner[]; vessels: Vessel[] };

export const canViewFleet = (u: CurrentUser) => canByCode(u, "AGENCY", "VIEW");
export const canEditFleet = (u: CurrentUser) => canByCode(u, "AGENCY", "FULL");

/** Null before the tables exist in this database (so don't call it first inside a transaction). */
export async function loadFleet(): Promise<Fleet | null> {
  try {
    const [owners, vessels] = await Promise.all([db.select().from(t.shipOwners), db.select().from(t.vessels)]);
    return {
      owners: owners.sort((a, b) => a.code.localeCompare(b.code, "vi")),
      vessels: vessels.sort((a, b) => a.name.localeCompare(b.name, "vi", { numeric: true })),
    };
  } catch (e) {
    if (missingTable(e)) return null;
    throw e;
  }
}

/**
 * Puts a vessel named on a job into the list if it is new, and returns its owner. `ownerId` is
 * only used when the vessel has no owner yet.
 */
export async function ensureVessel(name: string, userId: string, ownerId?: string | null): Promise<Owner | undefined> {
  const fleet = await loadFleet();
  if (!fleet || !cleanVessel(name)) return undefined;
  const wanted = fleet.owners.find((o) => o.id === ownerId);
  let v = findVessel(fleet.vessels, name);
  if (!v) {
    v = await one(db.insert(t.vessels).values({ name: cleanVessel(name), ownerId: wanted?.id ?? null, createdById: userId }).returning());
    await audit(userId, "vessel.add", "Vessel", wanted ? `${v.name} → ${wanted.code}` : v.name, v.id);
  } else if (!v.ownerId && wanted) {
    await db.update(t.vessels).set({ ownerId: wanted.id }).where(eq(t.vessels.id, v.id));
    await audit(userId, "vessel.update", "Vessel", `${v.name} → ${wanted.code}`, v.id);
    return wanted;
  }
  return fleet.owners.find((o) => o.id === v.ownerId);
}
