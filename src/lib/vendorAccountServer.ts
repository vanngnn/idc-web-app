import "server-only";
import { db, t } from "@/db";
import type { Account } from "./accounts";
import { loadPayables } from "./accountsServer";
import type { CurrentUser } from "./auth";
import { dayOf } from "./dates";
import { vendorLabel } from "./vendors";
import { loadVendors } from "./vendorServer";
import { monthsBack } from "./vendorCosts";

/** A vendor and its account; the account is empty while nothing is recorded, null when there is no such vendor. */
export async function vendorAccount(u: CurrentUser, vi: boolean, id: string) {
  const [{ accounts, ready, waiting }, vendors] = await Promise.all([loadPayables(u, vi), loadVendors()]);
  const v = vendors?.find((x) => x.id === id),
    found = accounts.find((x) => x.id === id);
  if (!v && !found) return null;
  const a: Account = found ?? { id, name: v!.name, short: vendorLabel(v!), currency: "VND", charges: [], paid: [], total: 0, got: 0, left: 0, open: 0 };
  return { a, ready, waiting: waiting.get(id) ?? 0, name: a.name, label: a.short || a.name, code: v?.code ?? "", profile: v && "/vendors/" + v.id, href: "/payable/" + encodeURIComponent(id) };
}

/** When each bill was recorded and by whom, by its key. */
export async function recordedBy(keys: string[]) {
  const [users, exp, nk, rec] = await Promise.all([
    db.select({ id: t.users.id, n: t.users.fullName }).from(t.users),
    db.select({ id: t.expenses.id, at: t.expenses.createdAt, by: t.expenses.createdById }).from(t.expenses),
    db.select({ id: t.stockMoves.id, at: t.stockMoves.createdAt, by: t.stockMoves.createdById }).from(t.stockMoves),
    db.select({ id: t.records.id, at: t.records.createdAt, by: t.records.actorId }).from(t.records),
  ]);
  const ent = keys.some((k) => k.startsWith("ent:")) ? await db.select({ id: t.vendorEntries.id, at: t.vendorEntries.createdAt, by: t.vendorEntries.createdById }).from(t.vendorEntries) : [];
  const name = new Map(users.map((x) => [x.id, x.n])),
    out = new Map<string, { at: string; by: string }>();
  for (const [type, rows] of [["exp", exp], ["nk", nk], ["rec", rec], ["ent", ent]] as const) for (const r of rows) out.set(`${type}:${r.id}`, { at: dayOf(r.at), by: name.get(r.by ?? "") ?? "" });
  return out;
}

/** The ledger's period in the address, as days. Without one: this month and the one before. */
export function ledgerRange(sp: { from?: string; to?: string }, today: string) {
  const ok = (v?: string) => /^20\d\d-(0[1-9]|1[0-2])$/.test(v ?? "");
  const all = sp.from === "all",
    from = all ? "" : ok(sp.from) ? sp.from! : monthsBack(today, 1),
    to = all ? "" : ok(sp.to) ? sp.to! : today.slice(0, 7);
  return { from, to: to && to < from ? from : to };
}
