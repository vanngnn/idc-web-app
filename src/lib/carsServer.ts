import "server-only";
import { eq, inArray } from "drizzle-orm";
import { db, t, first } from "@/db";
import { canByCode, canViewDept, type CurrentUser } from "./auth";
import { TRIP_SERVICES, carLabel, clash, clashText, personalUses, usesOf, type Fleet, type Personal, type Repair } from "./cars";

async function load<T>(key: string): Promise<T[]> {
  const row = await first(db.select().from(t.preferences).where(eq(t.preferences.key, key)));
  try {
    const list: unknown = JSON.parse(row?.value || "[]");
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}
/** Call it inside the transaction that read the list, so nobody else's change is lost. */
async function store(key: string, list: unknown[]) {
  const value = JSON.stringify(list);
  await db.insert(t.preferences).values({ key, value }).onConflictDoUpdate({ target: t.preferences.key, set: { value } });
}
export const loadRepairs = () => load<Repair>("car-maintenance");
export const storeRepairs = (list: Repair[]) => store("car-maintenance", list);
export const loadPersonal = () => load<Personal>("car-personal");
export const storePersonal = (list: Personal[]) => store("car-personal", list);

/** All bookings, including those of jobs this user can't open (without their Ref), so a car is never shown as free when it isn't. */
export async function loadFleetUse(u: CurrentUser): Promise<Fleet> {
  const [jobs, repairs, personal] = await Promise.all([
    db.select({ id: t.jobs.id, code: t.jobs.code, status: t.jobs.status, departmentId: t.jobs.departmentId, instructions: t.jobs.instructions }).from(t.jobs).where(inArray(t.jobs.service, TRIP_SERVICES)),
    loadRepairs(),
    loadPersonal(),
  ]);
  const seen = new Set(jobs.filter((j) => canViewDept(u, j.departmentId)).map((j) => j.id));
  return { uses: [...usesOf(jobs, (id) => seen.has(id)), ...personalUses(personal)], repairs };
}

/** Why the car can't take this trip, or "" when it is free. Call it inside the transaction that saves the trip. */
export async function carBusy(u: CurrentUser, vi: boolean, id: string, f: Record<string, string>) {
  if (!f.vehicle) return "";
  const x = clash(f.vehicle, f, id, await loadFleetUse(u));
  return x ? `${carLabel(f.vehicle)}: ${clashText(x, vi, f.date)}. ${vi ? "Chọn xe hoặc giờ khác." : "Choose another car or time."}` : "";
}

/** People who plan trips may also take a car off the road. */
export const plansCars = (u: CurrentUser) => ["CREW", "DUNNAGE", "SPARE"].some((c) => canByCode(u, c, "FULL"));
/** A personal trip belongs to the person it is for; people who plan trips can change all of them. */
export const ownsTrip = (u: CurrentUser, x: Personal) => x.by === u.id || plansCars(u);
