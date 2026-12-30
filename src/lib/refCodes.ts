import "server-only";
import { asc, eq, inArray, like } from "drizzle-orm";
import { db, t } from "@/db";
import { getCustomersForSelect } from "./data";
import { suggestRefCode, validRefCode, type RefCustomer } from "./refCode";
import { workingYear } from "./numbering";

/** Kept as preferences "ref:LP" → customer id, so two customers can never share the same letters. */
const KEY = "ref:";

/** Customer id → its letters. */
export async function loadRefCodes(): Promise<Map<string, string>> {
  const rows = await db.select().from(t.preferences).where(like(t.preferences.key, KEY + "%"));
  return new Map(rows.map((r) => [r.value, r.key.slice(KEY.length)]));
}

/** Gives a customer its letters. False when another customer has them. */
export async function storeRefCode(customerId: string, code: string): Promise<boolean> {
  const mine = await loadRefCodes();
  if ([...mine].some(([id, c]) => c === code && id !== customerId)) return false;
  if (mine.get(customerId) === code) return true;
  const old = mine.get(customerId);
  if (old) await db.delete(t.preferences).where(eq(t.preferences.key, KEY + old));
  await db.insert(t.preferences).values({ key: KEY + code, value: customerId });
  return true;
}

const numberIn = (code: string, prefix: string) => (code.startsWith(prefix) && /^\d+$/.test(code.slice(prefix.length)) ? Number(code.slice(prefix.length)) : 0);
const after = (codes: string[], prefix: string) => prefix + String(Math.max(0, ...codes.map((c) => numberIn(c, prefix))) + 1).padStart(3, "0");

/** New jobs carry the year the agency jobs are on, so AGY27-010 and LP27-008 belong to the same year. */
export const refYear = () => workingYear("AGY");

/** Next Ref of a customer: one series for all its services. */
export async function nextRef(code: string) {
  const prefix = `${code}${String(await refYear()).slice(-2)}-`;
  const rows = await db.select({ c: t.jobs.code }).from(t.jobs).where(like(t.jobs.code, prefix + "%"));
  return after(rows.map((r) => r.c), prefix);
}

/** Customers whose letters are already printed on a job; those can't change any more. */
export async function usedRefCodes(): Promise<Set<string>> {
  const rows = await db.select({ c: t.jobs.code }).from(t.jobs).where(inArray(t.jobs.service, ["CC", "DN", "SPP"]));
  return new Set(rows.map((r) => r.c.match(/^([A-Z]+)\d{2}-/)?.[1] ?? ""));
}

/** Every customer's code, no two alike: the one it has, or the one proposed until it is chosen or used. Oldest customers pick first, so adding one doesn't change the others. */
export async function customerCodes(): Promise<Map<string, { code: string; saved: boolean }>> {
  const [customers, saved] = await Promise.all([
    db.select({ id: t.customers.id, name: t.customers.name }).from(t.customers).orderBy(asc(t.customers.createdAt), asc(t.customers.name), asc(t.customers.id)),
    loadRefCodes(),
  ]);
  const used = new Set(saved.values());
  return new Map(
    customers
      .filter((c) => c.id !== "pending-client")
      .map((c) => {
        const own = saved.get(c.id),
          code = own ?? suggestRefCode(c.name, used);
        used.add(code);
        return [c.id, { code, saved: !!own }];
      }),
  );
}

/** Why a customer can't have this code, or null when it can. */
export async function refCodeProblem(code: string, customerId: string | null, vi: boolean): Promise<string | null> {
  const codes = await loadRefCodes(),
    mine = customerId ? codes.get(customerId) : undefined;
  if (code === mine) return null;
  if (!validRefCode(code)) return vi ? "Mã gồm 2–6 chữ cái và không trùng mã của hệ thống (AGY, CC, DN, SPP…)" : "The code needs 2–6 letters and can't be one the system uses (AGY, CC, DN, SPP…)";
  if ([...codes.values()].includes(code)) return vi ? `Mã ${code} đã thuộc về khách hàng khác` : `Code ${code} already belongs to another client`;
  if (mine && (await usedRefCodes()).has(mine)) return vi ? "Đã có hồ sơ dùng mã này nên không đổi được" : "Jobs already use this code, so it can't change";
  return null;
}

/** Every customer with the number its next job gets. */
export async function refCustomers(): Promise<RefCustomer[]> {
  const [customers, known, year, jobs] = await Promise.all([getCustomersForSelect(), customerCodes(), refYear(), db.select({ c: t.jobs.code }).from(t.jobs)]);
  const codes = jobs.map((j) => j.c);
  return customers
    .filter((c) => c.id !== "pending-client")
    .map((c) => {
      const { code, saved } = known.get(c.id) ?? { code: "", saved: false };
      return { id: c.id, name: c.name, code, saved, next: after(codes, `${code}${String(year).slice(-2)}-`) };
    });
}
