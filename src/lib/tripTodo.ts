import "server-only";
import { db, t } from "@/db";
import type { CurrentUser } from "./auth";
import type { Job } from "./portfolio";
import { missingTable } from "./stockServer";
import { emptyTrip, invoiceKey, lineIssues, type TripData } from "./trip";
import { hasTrip } from "./tripServer";

/**
 * Trip Account work left on the AGY jobs this user can open:
 * `none`: the vessel has sailed (or the job is closed) and nothing has been prepared yet;
 * `check`: invoices still to be looked at, per job, while its Trip Account is a draft.
 */
export async function tripTodo(u: CurrentUser, jobs: Job[], today: string) {
  const none = new Set<string>(),
    check = new Map<string, number>();
  const mine = jobs.filter((j) => hasTrip(u, j) && j.status !== "CANCELLED");
  if (!mine.length) return { none, check };
  const [calls, trips] = await Promise.all([
    db.select({ ref: t.agencyCalls.ref, departure: t.agencyCalls.departureDate, total: t.agencyCalls.tripAccount }).from(t.agencyCalls),
    db
      .select({ jobId: t.tripAccounts.jobId, status: t.tripAccounts.status, data: t.tripAccounts.data })
      .from(t.tripAccounts)
      .catch((e) => {
        if (missingTable(e)) return [];
        throw e;
      }),
  ]);
  const call = new Map(calls.map((c) => [c.ref, c])),
    code = new Map(jobs.map((j) => [j.id, j.code]));
  const data = new Map(trips.map((r) => [r.jobId, { status: r.status, d: { ...emptyTrip(""), ...(JSON.parse(r.data) as TripData) } }]));
  // the same invoice used on two jobs is something to check on both
  const users = new Map<string, Set<string>>();
  for (const [id, { d }] of data)
    for (const x of d.lines) {
      const key = x.section !== "SKIP" && invoiceKey(x);
      if (key) users.set(key, (users.get(key) ?? new Set()).add(id));
    }
  for (const j of mine) {
    const own = data.get(j.id),
      c = call.get(j.code),
      left = c?.departure ?? j.etd;
    if (!own?.d.lines.length) {
      if (c?.total == null && (j.status === "DONE" || (left && left < today))) none.add(j.id);
      continue;
    }
    if (own.status !== "DRAFT") continue;
    const elsewhere: Record<string, string> = {};
    for (const x of own.d.lines) {
      const other = [...(users.get(invoiceKey(x)) ?? [])].find((id) => id !== j.id);
      if (other) elsewhere[invoiceKey(x)] = code.get(other) ?? "?";
    }
    const n = own.d.lines.filter((x) => lineIssues(x, own.d, elsewhere).some((i) => i.block || !x.checked)).length;
    if (n) check.set(j.id, n);
  }
  return { none, check };
}
