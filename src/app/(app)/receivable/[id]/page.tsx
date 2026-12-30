import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Anchor, Download, Handshake } from "lucide-react";
import { eq } from "drizzle-orm";
import { db, t, first } from "@/db";
import { requireUser } from "@/lib/auth";
import { getLang } from "@/lib/i18n-server";
import { canApproveFinance, seesAllFinance } from "@/lib/financeServer";
import { REF_STATE, accountHref, cash, payHref, refDebts, refHref, tidy, type Account, type RefDebt } from "@/lib/accounts";
import { loadReceivables } from "@/lib/accountsServer";
import { clientLedger } from "@/lib/clientLedger";
import { loadSlips } from "@/lib/vendorLedgerServer";
import { shortRefs, vendorLedger } from "@/lib/vendorLedger";
import { fmtDate, todayIso } from "@/lib/format";
import { ServiceTag } from "@/components/Badges";
import { Cards } from "@/components/finance/Cards";
import { FreeMoney } from "@/components/finance/FreeMoney";
import { NotReady, Tabs, good, num, owed } from "@/components/finance/kit";
import { MonthNav } from "@/components/finance/MonthNav";
import { PrintButton } from "@/components/stock/PrintButton";

export const metadata = { title: "Phải thu" };

/** One client's account: agency and client services apart, one balance. */
export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ cur?: string; tab?: string; month?: string; all?: string }> }) {
  const u = await requireUser();
  if (!seesAllFinance(u)) redirect("/dashboard");
  const lang = await getLang(),
    vi = lang === "vi",
    l = (a: string, b: string) => (vi ? a : b);
  const id = decodeURIComponent((await params).id),
    sp = await searchParams;
  const [data, customer, slips] = await Promise.all([loadReceivables(u, vi), first(db.select().from(t.customers).where(eq(t.customers.id, id))), loadSlips()]);
  const mine = data.accounts.filter((a) => a.id === id);
  if (!mine.length && !customer) notFound();
  const a: Account = mine.find((x) => x.currency === sp.cur) ?? mine[0] ?? { id, name: customer!.name, short: customer!.shortName, currency: "VND", profile: "/customers/" + id, charges: [], paid: [], total: 0, got: 0, left: 0, open: 0 };
  const can = canApproveFinance(u) && data.ready,
    tab = sp.tab === "ledger" || sp.tab === "remittance" ? sp.tab : "refs",
    m = (n: number) => cash(n, a.currency),
    code = customer?.code || (a.short !== a.name ? a.short : "");
  return (
    <section className="card space-y-5">
      <div className="muted print:hidden"><Link className="link" href="/receivable">{l("Phải thu", "Accounts receivable")}</Link> / {a.short || a.name}</div>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0"><h1 className="h1 break-words">{a.name}</h1>{code && <p className="muted mt-1">{l("Mã khách hàng", "Client code")}: {code}</p>}</div>
        <div className="flex flex-wrap gap-2 print:hidden">
          {a.profile && <Link className="btn" href={a.profile}>{l("Xem hồ sơ", "Open profile")}</Link>}
          {can && <Link className="btn-primary" href={payHref(a)}>{l("+ Ghi nhận thanh toán", "+ Record payment")}</Link>}
        </div>
      </div>
      {!data.ready && <NotReady vi={vi} />}
      {data.partial && <p className="notice">{l("Bạn không có quyền xem Đại lý tàu nên chưa gồm Trip Account.", "You can't open Agency jobs, so Trip Accounts are not included.")}</p>}
      {mine.length > 1 && <div className="flex gap-2 print:hidden">{mine.map((x) => <Link key={x.currency} className={x === a ? "chip-active" : "chip"} href={accountHref(x, tab === "refs" ? {} : { tab })}>{x.currency}</Link>)}</div>}
      <Cards items={[[l("Tổng phát sinh", "Total charged"), m(a.total)], [l("Đã thu", "Received"), m(a.got), good], [a.left < 0 ? l("Khách dư", "In the client's favour") : l("Còn phải thu", "Outstanding"), m(Math.abs(a.left)), a.left > 0 ? owed.OUT : good]]} />
      <Tabs at={tab} items={[["refs", l("Chi tiết công nợ", "What is owed"), accountHref(a)], ["ledger", l("Sổ công nợ", "Ledger"), accountHref(a, { tab: "ledger" })], ["remittance", "Remittance", accountHref(a, { tab: "remittance" })]]} />
      {tab === "refs" ? <Refs /> : tab === "ledger" ? <Ledger /> : <Remittances />}
    </section>
  );

  function Refs() {
    const every = refDebts(a, todayIso()),
      list = sp.all ? every : every.filter((r) => r.left !== 0),
      hidden = every.length - list.length;
    const part = (rows: RefDebt[], name: string, Icon: typeof Anchor, service: boolean) =>
      rows.length > 0 && (
        <div className="space-y-2 border-t border-slate-200 pt-5 dark:border-slate-700">
          <div className="row"><h2 className="section-title flex items-center gap-2"><Icon size={17} aria-hidden /> {name}</h2><b className="tabular-nums">{m(tidy(rows.reduce((n, r) => n + r.left, 0), a.currency))}</b></div>
          <div className="overflow-x-auto">
            <table className="table">
              <thead><tr><th>Ref</th>{service && <th>{l("Dịch vụ", "Service")}</th>}{[l("Phải thu", "Charged"), l("Đã thu", "Received"), l("Còn lại", "Left")].map((h) => <th key={h} className="!text-right">{h}</th>)}</tr></thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id}>
                    <td><Link className="link font-medium" href={refHref(r.ref, r.currency)}>{r.ref}</Link><div className="text-xs text-slate-500">{[r.vessel, fmtDate(r.date)].filter(Boolean).join(" · ")}{(r.state === "OVERDUE" || r.state === "ADVANCE") && <span className={r.state === "OVERDUE" ? "text-red-600 dark:text-red-400" : ""}> · {REF_STATE[r.state][vi ? 0 : 1]}</span>}</div></td>
                    {service && <td><ServiceTag service={r.service} /></td>}
                    <td className={num}>{r.total ? m(r.total) : "—"}</td><td className={num}>{m(r.paid)}</td><td className={`${num} font-medium ${r.left < 0 ? good : ""}`}>{m(r.left)}</td>
                  </tr>
                ))}
              </tbody>
              {rows.length > 1 && <tfoot><tr className="font-semibold"><td colSpan={service ? 2 : 1}>{l("Tổng", "Total")}</td>{(["total", "paid", "left"] as const).map((k) => <td key={k} className={num}>{m(tidy(rows.reduce((n, r) => n + r[k], 0), a.currency))}</td>)}</tr></tfoot>}
            </table>
          </div>
        </div>
      );
    return (
      <div className="space-y-5">
        <FreeMoney a={a} vi={vi} can={can} />
        {part(list.filter((r) => r.agency), l("Đại lý tàu", "Agency"), Anchor, false)}
        {part(list.filter((r) => !r.agency), l("Dịch vụ khách hàng", "Client services"), Handshake, true)}
        {!list.length && <p className="muted py-6 text-center">{l("Không còn Ref nào chưa thu", "No unpaid Refs")}</p>}
        {(hidden > 0 || sp.all) && <Link scroll={false} className="link text-sm print:hidden" href={accountHref(a, sp.all ? {} : { all: "1" })}>{sp.all ? l("Ẩn Ref đã thu đủ", "Hide paid Refs") : l(`Hiện ${hidden} Ref đã thu đủ`, `Show ${hidden} paid Refs`)}</Link>}
        {[[l("Đã thu chưa phân bổ vào Ref", "Received, not given to a Ref"), tidy((a.free ?? 0) - (a.prepaid ?? 0), a.currency)] as const, [l("Khách trả trước", "Paid in advance"), a.prepaid ?? 0] as const].map(([k, n]) => n > 0 && <div key={k} className="row text-sm"><span>{k}</span><span className={`tabular-nums ${good}`}>−{m(n)}</span></div>)}
        {list.some((r) => r.agency) && list.some((r) => !r.agency) && <div className="row text-sm"><span>{l("Tổng cả đại lý tàu và dịch vụ", "Agency and services together")}</span><span className="tabular-nums">{m(tidy(list.reduce((n, r) => n + r.left, 0), a.currency))}</span></div>}
        <div className="row border-t border-slate-200 pt-4 dark:border-slate-700"><b>{a.left < 0 ? l("Khách dư", "In the client's favour") : l("Tổng còn phải thu", "Total outstanding")}</b><b className={`text-xl tabular-nums ${a.left > 0 ? owed.OUT : good}`}>{m(Math.abs(a.left))}</b></div>
      </div>
    );
  }

  function Ledger() {
    const s = clientLedger(a, slips, lang, sp.month, todayIso()),
      plain = (n: number) => m(n);
    return (
      <div className="space-y-5">
        <div className="flex flex-wrap items-center gap-2 print:hidden">
          <MonthNav vi={vi} month={s.month} href={accountHref(a, { tab: "ledger" })} />
          <span className="flex gap-2 sm:ml-auto"><a className="btn" href={`/api/finance-export?${new URLSearchParams({ what: "statement", id: a.id, cur: a.currency, month: s.month || "all" })}`}><Download size={15} aria-hidden /> {l("Xuất Excel", "Export Excel")}</a><PrintButton text={l("In", "Print")} /></span>
        </div>
        <div><h2 className="section-title">{l("Sổ công nợ", "Ledger")} — {a.short || a.name}</h2><p className="muted">{a.currency} · {s.month ? `${l("Tháng", "Month")} ${s.month.split("-").reverse().join("/")}` : l("Tất cả thời gian", "All time")}</p></div>
        <div className="overflow-x-auto">
          <table className="table">
            <thead><tr><th>{l("Ngày", "Date")}</th><th>{l("Nội dung", "Description")}</th>{[l("Phát sinh", "Charged"), l("Đã thu", "Received"), l("Số dư", "Balance")].map((h) => <th key={h} className="!text-right">{h}</th>)}</tr></thead>
            <tbody>
              {s.month && <tr><td>01/{s.month.slice(5)}</td><td>{l("Số dư đầu kỳ", "Opening balance")}</td><td className={num}>—</td><td className={num}>—</td><td className={num}>{plain(s.opening)}</td></tr>}
              {s.rows.map((r) => <tr key={r.key}><td className="whitespace-nowrap">{fmtDate(r.date) || "—"}</td><td>{r.href ? <Link className="link" href={r.href}>{r.text}</Link> : r.text}{r.sub && <div className="text-xs text-slate-500">{r.sub}</div>}</td><td className={num}>{r.charged ? plain(r.charged) : "—"}</td><td className={`${num} ${good}`}>{r.paid ? plain(r.paid) : "—"}</td><td className={num}>{plain(r.balance)}</td></tr>)}
              {!s.rows.length && <tr><td colSpan={5} className="muted !py-6 text-center">{l("Không có phát sinh trong tháng này", "Nothing this month")}</td></tr>}
            </tbody>
          </table>
        </div>
        <div className="rounded-xl bg-slate-50 p-4 dark:bg-slate-950"><p className="muted">{s.next ? l(`Số dư chuyển sang tháng ${s.next}`, `Balance carried to ${s.next}`) : l("Số dư hiện tại", "Balance now")}</p><p className="mt-1 text-2xl font-bold tabular-nums">{m(s.closing)}</p></div>
      </div>
    );
  }

  function Remittances() {
    const rows = vendorLedger(a).filter((r) => r.type === "PAYMENT").reverse();
    return (
      <div className="space-y-4">
        <FreeMoney a={a} vi={vi} can={can} />
        {!rows.length ? <p className="muted py-6 text-center">{l("Chưa có khoản thanh toán nào", "No payments yet")}</p> : (
          <div className="overflow-x-auto">
            <table className="table">
              <thead><tr><th>{l("Ngày", "Date")}</th><th>Remittance</th><th>Ref</th><th>{l("Hình thức", "Method")}</th><th className="!text-right">{l("Số tiền", "Amount")}</th></tr></thead>
              <tbody>
                {rows.map((r) => {
                  const p = r.parts[0];
                  return <tr key={r.key}><td className="whitespace-nowrap">{fmtDate(r.date) || "—"}</td><td>{r.batch ? <Link className="link font-medium" href={"/transactions/detail/" + r.batch}>{slips?.get(r.batch) ?? l("Xem", "Open")}</Link> : p.what || "—"}{p.reference && <div className="text-xs text-slate-500">{p.reference}</div>}</td><td>{shortRefs(r.parts.map((x) => x.ref), 3) || (p.free ? l("Chưa phân bổ", "Not allocated") : "—")}</td><td>{p.method || "—"}</td><td className={`${num} font-semibold ${r.amount > 0 ? "" : good}`}>{r.amount > 0 && <span className="block text-xs font-normal text-slate-500">{l("Hoàn tiền", "Refund")}</span>}{m(-r.amount)}</td></tr>;
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    );
  }
}
