import "server-only";
import { like } from "drizzle-orm";
import { db, t } from "@/db";
import type { Service } from "./workspace";

/** Every reference already used for a service (jobs, OTHER SERVICES trips, AGY ledger). */
async function refsOf(service: Service) {
  const p = service + "%";
  return [
    ...(await db.select({ ref: t.jobs.code }).from(t.jobs).where(like(t.jobs.code, p))),
    ...(await db.select({ ref: t.customerTrips.ref }).from(t.customerTrips).where(like(t.customerTrips.ref, p))),
    ...(await db.select({ ref: t.agencyCalls.ref }).from(t.agencyCalls).where(like(t.agencyCalls.ref, p))),
  ].map((r) => r.ref);
}

/** 2027 for "AGY27-009". */
export function yearOfCode(code: string | null | undefined) {
  const m = code?.match(/^[A-Z]+(\d{2})-\d+$/);
  return m ? 2000 + Number(m[1]) : undefined;
}

/**
 * The year new references continue from: the latest year already used for this
 * service (so after AGY27-009 comes AGY27-010), or the calendar year once it is later.
 */
export async function workingYear(service: Service) {
  const latest = (await refsOf(service)).reduce((y, ref) => {
    const m = ref.match(new RegExp(`^${service}(\\d{2})-\\d+$`));
    return m ? Math.max(y, 2000 + Number(m[1])) : y;
  }, 0);
  return Math.max(new Date().getFullYear(), latest);
}

/** Next reference after the highest one used for that service and year, e.g. AGY27-010. */
export async function nextJobCode(service: Service, year?: number) {
  year ??= await workingYear(service);
  const prefix = service + String(year).slice(-2) + "-";
  const n = (await refsOf(service))
    .filter((ref) => ref.startsWith(prefix))
    .reduce((max, ref) => Math.max(max, Number(ref.slice(prefix.length)) || 0), 0);
  return prefix + String(n + 1).padStart(3, "0");
}

export const nextAgyRef = async (year: number) => (await nextJobCode("AGY", year));
