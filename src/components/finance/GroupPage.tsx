import Link from "next/link";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { loadPayables, loadReceivables } from "@/lib/accountsServer";
import { accountChoices } from "@/lib/books";
import { canApproveFinance, seesAllFinance } from "@/lib/financeServer";
import { todayIso } from "@/lib/format";
import { getLang } from "@/lib/i18n-server";
import { MOVE_GROUP, groupHref, inGroup, type MoveGroup } from "@/lib/moveGroups";
import { loadMoves } from "@/lib/moves";
import { inPeriod, periodQuery, readPeriod } from "@/lib/period";
import { refundParties } from "@/lib/refunds";
import { GroupList } from "./GroupList";
import { NotReady } from "./kit";
import { PeriodMenu } from "./PeriodMenu";
import { RefundButton } from "./RefundDialog";

export type GroupSearch = Promise<{ cur?: string; p?: string; d?: string; from?: string; to?: string }>;

/** Giao dịch with employees, vendors or clients: a view of the ledger, nothing is kept apart. */
export async function GroupPage({ group, searchParams }: { group: MoveGroup; searchParams: GroupSearch }) {
  const u = await requireUser();
  if (!seesAllFinance(u)) redirect("/transactions");
  const vi = (await getLang()) === "vi",
    l = (a: string, b: string) => (vi ? a : b),
    sp = await searchParams,
    today = todayIso(),
    period = readPeriod(sp, today),
    query = periodQuery(period),
    G = MOVE_GROUP[group],
    cur = group === "clients" && sp.cur === "USD" ? "USD" : "VND",
    can = canApproveFinance(u);
  const [data, accounts, owed] = await Promise.all([loadMoves(u, vi), accountChoices(), !can || group === "staff" ? null : group === "vendors" ? loadPayables(u, vi) : loadReceivables(u, vi)]);
  const rows = data.moves.filter((m) => m.currency === cur && inPeriod(m.date, period)).filter(inGroup(group));
  return (
    <section className="card space-y-5">
      <div className="flex items-start justify-between gap-3">
        <div><div className="muted">{l("Tài chính & Kế toán", "Finance & accounting")} / <Link className="link" href="/transactions">{l("Giao dịch", "Transactions")}</Link></div><h1 className="h1 mt-1">{G.title[vi ? 0 : 1]}</h1></div>
        {group === "clients" ? <span className="flex gap-2">{["VND", "USD"].map((c) => <Link key={c} scroll={false} className={c === cur ? "chip-active" : "chip"} href={groupHref(group) + "?" + new URLSearchParams({ cur: c, ...query })}>{c}</Link>)}</span> : <span className="pill bg-slate-200 text-slate-800 dark:bg-slate-700 dark:text-slate-100">VND</span>}
      </div>
      {!data.ready && <NotReady vi={vi} />}
      <GroupList key={cur} vi={vi} group={group} rows={rows} cur={cur} accounts={accounts.filter((a) => a.currency === cur)} fullDates={period.kind === "all" || period.kind === "custom"}>
        <PeriodMenu key={JSON.stringify(query)} vi={vi} period={period} today={today} href={groupHref(group) + (group === "clients" ? "?cur=" + cur : "")} />
        {owed?.ready && <RefundButton vi={vi} side={group === "vendors" ? "OUT" : "IN"} parties={refundParties(owed.accounts, group === "vendors" ? "OUT" : "IN", vi)} accounts={accounts} today={today} />}
      </GroupList>
    </section>
  );
}
