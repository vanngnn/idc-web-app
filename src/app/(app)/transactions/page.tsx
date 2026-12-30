import Link from "next/link";
import { db, t } from "@/db";
import { requireUser } from "@/lib/auth";
import { getLang } from "@/lib/i18n-server";
import { canApproveFinance, seesAllFinance } from "@/lib/financeServer";
import { cash } from "@/lib/accounts";
import { fmtStamp } from "@/lib/dates";
import { loadBooks } from "@/lib/books";
import { loadMoves } from "@/lib/moves";
import { inPeriod, periodQuery, readPeriod } from "@/lib/period";
import { loadReports } from "@/lib/reportsMoney";
import { REPORT_STATUS } from "@/lib/reportStatus";
import { slipOf, twinFinder } from "@/lib/twins";
import { todayIso } from "@/lib/format";
import { NotReady, PageTabs, num } from "@/components/finance/kit";
import { MoveList } from "@/components/finance/MoveList";
import { OtherMoneyButton } from "@/components/finance/PaymentDialog";
import { PeriodNav } from "@/components/finance/PeriodNav";
import { Queue, type QueueRow } from "@/components/finance/Queue";
import { Reconcile } from "@/components/finance/Reconcile";

export const metadata = { title: "Giao dịch" };
type Search = { tab?: string; cur?: string; account?: string; p?: string; d?: string; from?: string; to?: string };

/** The ledger of confirmed money, the transfers people reported, and matching with the bank. Everyone but accounting sees only their own reports. */
export default async function Transactions({ searchParams }: { searchParams: Promise<Search> }) {
  const u = await requireUser(),
    vi = (await getLang()) === "vi",
    l = (a: string, b: string) => (vi ? a : b);
  const sp = await searchParams,
    finance = seesAllFinance(u),
    [reports, users] = await Promise.all([loadReports(), db.select({ id: t.users.id, n: t.users.fullName }).from(t.users)]);
  const name = new Map(users.map((x) => [x.id, x.n]));
  const send = reports && <Link className="btn-primary" href="/transactions/new">{l("+ Gửi chứng từ", "+ Send a receipt")}</Link>;
  const missing = reports === null && <p className="notice">{l("Cơ sở dữ liệu chưa được cập nhật cho phần gửi chứng từ nên chưa gửi được giao dịch.", "The database hasn't been updated for sending receipts yet, so transactions can't be sent.")}</p>;

  if (!finance) {
    const mine = (reports ?? []).filter((r) => r.submittedById === u.id);
    return (
      <div className="space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3"><div><h1 className="h1">{l("Chứng từ đã gửi", "Receipts I sent")}</h1><p className="muted mt-1">{l("Gửi ảnh chuyển khoản để kế toán xác nhận.", "Send transfer receipts for accounting to confirm.")}</p></div>{send}</div>
        {missing}
        {reports && (
          <div className="card !p-0">
            {!mine.length ? <p className="muted py-8 text-center">{l("Bạn chưa gửi chứng từ nào", "You haven't sent any receipts yet")}</p> : (
              <div className="overflow-x-auto"><table className="table">
                <thead><tr><th>{l("Ngày gửi", "Sent")}</th><th>{l("Nội dung", "Description")}</th><th className="!text-right">{l("Số tiền", "Amount")}</th><th className="max-sm:hidden">{l("Trạng thái", "Status")}</th></tr></thead>
                <tbody>{mine.map((r) => { const s = REPORT_STATUS[r.status]; return (
                  <tr key={r.id}><td className="whitespace-nowrap">{fmtStamp(r.createdAt)}</td><td><span className={`pill mb-1 whitespace-nowrap sm:hidden ${s[2]}`}>{s[vi ? 0 : 1]}</span><Link className="link block font-medium" href={"/transactions/" + r.id}>{r.payee || r.content || r.note || l("Xem chứng từ", "Open the receipt")}</Link>{r.refText && <div className="text-xs text-slate-500">{r.refText}</div>}{r.status !== "CONFIRMED" && r.reviewNote && <div className="text-xs text-slate-500">{l("Kế toán", "Accounting")}: {r.reviewNote}</div>}</td><td className={num}>{r.amount ? cash(r.amount, r.currency) : "—"}</td><td className="max-sm:hidden"><span className={`pill whitespace-nowrap ${s[2]}`}>{s[vi ? 0 : 1]}</span></td></tr>
                ); })}</tbody>
              </table></div>
            )}
          </div>
        )}
      </div>
    );
  }

  const can = canApproveFinance(u),
    today = todayIso(),
    period = readPeriod(sp, today),
    query = periodQuery(period),
    tab = sp.tab === "pending" || sp.tab === "bank" ? sp.tab : "ledger",
    pending = (reports ?? []).filter((r) => r.status === "PENDING").length;
  const [data, books] = await Promise.all([loadMoves(u, vi), loadBooks()]);
  const accounts = (books?.accounts ?? []).map((a) => ({ id: a.id, name: a.name, currency: a.currency, last4: a.last4 ?? "", bank: a.bank ?? "", active: a.active })),
    cur = sp.cur === "USD" ? "USD" : "VND",
    inside = data.moves.filter((m) => inPeriod(m.date, period));

  let queue: QueueRow[] = [];
  if (tab === "pending" && reports) {
    const twins = await twinFinder(reports, data.moves, (id) => name.get(id) ?? "—", vi);
    queue = reports.filter((r) => can || r.kind !== "SALARY" || r.submittedById === u.id).map((r) => {
      const s = slipOf(r);
      return { id: r.id, sent: fmtStamp(r.createdAt), who: name.get(r.submittedById) ?? "—", what: [/\b(indochina|idc)\b/i.test(s.payee) || !s.payee ? s.payer || s.payee : s.payee, s.content || r.note].filter(Boolean).join(" · "), refs: r.refText ?? "", amount: s.amount, currency: s.currency, status: r.status === "PENDING" && !r.notDuplicate && twins(r).length ? "TWIN" : r.status, reply: r.status === "CONFIRMED" ? "" : (r.reviewNote ?? "") };
    });
  }
  const account = tab === "bank" ? (accounts.find((a) => a.id === sp.account) ?? accounts.find((a) => a.active) ?? accounts[0]) : undefined;
  const at = (more: Record<string, string>) => "/transactions?" + new URLSearchParams({ ...(tab === "ledger" ? {} : { tab }), ...more });
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <h1 className="h1">{l("Giao dịch", "Transactions")}</h1>
        <div className="flex flex-wrap gap-2">{tab === "ledger" && can && data.ready && <OtherMoneyButton vi={vi} today={today} accounts={accounts.filter((a) => a.active)} />}{send}</div>
      </div>
      <PageTabs at={tab} items={[["ledger", l("Sổ giao dịch", "Ledger"), "/transactions"], ["pending", l("Chờ xác nhận", "To confirm"), "/transactions?tab=pending", pending], ["bank", l("Đối soát ngân hàng", "Bank matching"), "/transactions?tab=bank"]]} />
      {tab === "pending" ? (
        <>{missing}{reports && <Queue vi={vi} rows={queue} />}</>
      ) : (
        <>
          {!data.ready && <NotReady vi={vi} />}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <PeriodNav key={JSON.stringify(query)} vi={vi} period={period} today={today} href={at(tab === "ledger" ? { cur } : account ? { account: account.id } : {})} />
            {tab === "ledger" && <span className="flex gap-2">{["VND", "USD"].map((c) => <Link key={c} scroll={false} className={c === cur ? "chip-active" : "chip"} href={at({ cur: c, ...query })}>{c}</Link>)}</span>}
          </div>
          {tab === "ledger" ? (
            <MoveList key={cur} vi={vi} cur={cur} rows={inside.filter((m) => m.currency === cur)} accounts={accounts.filter((a) => a.currency === cur)} query={{ cur, ...query }} />
          ) : books === null ? (
            <p className="notice">{l("Cơ sở dữ liệu chưa có bảng tài khoản ngân hàng nên chưa đối soát được.", "The bank account tables haven't been added to this database, so matching isn't possible yet.")}</p>
          ) : (
            <Reconcile key={account?.id} vi={vi} can={can} accounts={accounts} account={account} href={at(query)} rows={inside.filter((m) => account && (m.accountId === account.id || m.toAccountId === account.id))} loose={inside.filter((m) => m.bank && !m.accountId)} />
          )}
        </>
      )}
    </div>
  );
}
