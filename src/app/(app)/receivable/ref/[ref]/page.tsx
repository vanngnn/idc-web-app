import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { FileText } from "lucide-react";
import { requireUser } from "@/lib/auth";
import { getLang } from "@/lib/i18n-server";
import { canApproveFinance, seesAllFinance } from "@/lib/financeServer";
import { REF_STATE, accountHref, cash, payHref, refDebts, refHref } from "@/lib/accounts";
import { loadReceivables } from "@/lib/accountsServer";
import { loadDueDates } from "@/lib/paymentsServer";
import { loadSlips } from "@/lib/vendorLedgerServer";
import { fmtDate, todayIso } from "@/lib/format";
import { good, num, owed } from "@/components/finance/look";
import { ServiceTag } from "@/components/Badges";
import { DueDate } from "@/components/payable/VendorBillForm";
import { PrintButton } from "@/components/stock/PrintButton";

export const metadata = { title: "Phải thu" };

/** One job's billing: what was charged, what came in, what is left. */
export default async function Page({ params, searchParams }: { params: Promise<{ ref: string }>; searchParams: Promise<{ cur?: string }> }) {
  const u = await requireUser();
  if (!seesAllFinance(u)) redirect("/dashboard");
  const vi = (await getLang()) === "vi",
    l = (a: string, b: string) => (vi ? a : b);
  const ref = decodeURIComponent((await params).ref),
    { cur } = await searchParams;
  const [{ accounts, ready }, slips, dues] = await Promise.all([loadReceivables(u, vi), loadSlips(), loadDueDates()]);
  const found = accounts.flatMap((a) => refDebts(a, todayIso()).filter((r) => r.ref === ref).map((r) => ({ a, r })));
  const one = found.find((x) => x.r.currency === cur) ?? found[0];
  if (!one) notFound();
  const { a, r } = one,
    m = (n: number) => cash(n, r.currency),
    state = REF_STATE[r.state],
    keys = new Set(r.charges.map((c) => c.key)),
    paid = a.paid.filter((p) => keys.has(p.charge)).sort((x, y) => x.date.localeCompare(y.date)),
    call = r.charges.find((c) => c.key.startsWith("call:")),
    pdfs = r.charges.flatMap((c) => (c.pdf ? [c.pdf] : [])),
    job = r.charges.find((c) => c.jobHref)?.jobHref,
    can = canApproveFinance(u) && ready;
  const lines = r.charges.filter((c) => c.amount).flatMap((c) => (c.lines?.length ? c.lines.map((x, i) => ({ key: c.key + i, text: x.text, sub: r.charges.length > 1 && i === 0 ? c.title : "", amount: x.amount })) : [{ key: c.key, text: c.title, sub: "", amount: c.amount }]));
  const fact = (k: string, v: React.ReactNode) => <div><dt className="muted">{k}</dt><dd className="font-medium">{v || "—"}</dd></div>;
  return (
    <section className="card mx-auto max-w-4xl space-y-5">
      <div className="muted print:hidden"><Link className="link" href="/receivable">{l("Phải thu", "Accounts receivable")}</Link> / {ref}</div>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div><h1 className="h1">{r.vessel || ref}</h1><p className="mt-1 flex flex-wrap items-center gap-2"><span>{ref}</span><ServiceTag service={r.service || l("Khác", "Other")} /><span className={`pill ${state[2]}`}>{state[vi ? 0 : 1]}</span></p></div>
        <div className="flex flex-wrap gap-2 print:hidden">{job && <Link className="btn" href={job}>{l("Mở hồ sơ", "Open job")}</Link>}{can && (r.left > 0 || r.state === "ADVANCE") && <Link className="btn-primary" href={payHref(a, { only: ref })}>{l("+ Ghi nhận thanh toán", "+ Record payment")}</Link>}</div>
      </div>
      {found.length > 1 && <div className="flex gap-2 print:hidden">{found.map((x) => <Link key={x.r.id} className={x === one ? "chip-active" : "chip"} href={refHref(ref, x.r.currency)}>{x.r.currency}</Link>)}</div>}
      <dl className="grid gap-4 border-b border-slate-200 pb-5 dark:border-slate-700 sm:grid-cols-4">
        {fact(l("Khách hàng", "Client"), <Link className="link" href={accountHref(a)}>{a.name}</Link>)}
        {fact(l("Loại chứng từ", "Document"), r.doc)}
        {fact(l("Tiền tệ", "Currency"), r.currency)}
        {fact(l("Hạn thanh toán", "Due date"), call && call.amount > 0 && dues ? <DueDate vi={vi} bill={call.key} value={call.due ?? ""} canEdit={canApproveFinance(u)} /> : fmtDate(r.due || r.charges[0].due || ""))}
      </dl>
      {r.charges.flatMap((c) => (c.key.startsWith("call:") ? c.notes : [])).map((n) => <p key={n} className="notice">{n}</p>)}
      <div className="space-y-2">
        <h2 className="section-title">{l("Chi tiết khoản thu", "What was charged")}</h2>
        {!lines.length ? <p className="muted">{l("Chưa có Trip Account cho hồ sơ này.", "This job has no Trip Account yet.")}</p> : (
          <table className="table">
            <thead><tr><th>{l("Khoản mục", "Item")}</th><th className="!text-right">{l("Số tiền", "Amount")}</th></tr></thead>
            <tbody>{lines.map((x) => <tr key={x.key}><td>{x.sub && <div className="text-xs text-slate-500">{x.sub}</div>}{x.text}</td><td className={num}>{m(x.amount)}</td></tr>)}</tbody>
            <tfoot><tr className="font-semibold"><td>{l("Tổng phát sinh Ref này", "Total for this Ref")}</td><td className={num}>{m(r.total)}</td></tr></tfoot>
          </table>
        )}
      </div>
      <div className="space-y-2">
        <h2 className="section-title">{l("Lịch sử thanh toán", "Payments")}</h2>
        {!paid.length ? <p className="muted">{l("Chưa có khoản thanh toán nào", "No payments yet")}</p> : (
          <table className="table">
            <thead><tr><th>{l("Ngày", "Date")}</th><th>Remittance</th><th className="!text-right">{l("Số tiền", "Amount")}</th></tr></thead>
            <tbody>{paid.map((p) => <tr key={p.id}><td className="whitespace-nowrap">{fmtDate(p.date) || "—"}</td><td>{p.batch ? <Link className="link" href={"/transactions/detail/" + p.batch}>{slips?.get(p.batch) ?? l("Xem", "Open")}</Link> : p.what || "—"}{p.reference && <div className="text-xs text-slate-500">{p.reference}</div>}</td><td className={num}>{m(p.amount)}</td></tr>)}</tbody>
          </table>
        )}
      </div>
      <dl className="space-y-3 rounded-xl bg-slate-50 p-4 dark:bg-slate-950">
        <div className="row"><dt>{l("Tổng phát sinh", "Total charged")}</dt><dd className="tabular-nums">{m(r.total)}</dd></div>
        <div className="row"><dt>{l("Đã thu", "Received")}</dt><dd className={`tabular-nums ${good}`}>−{m(r.paid)}</dd></div>
        <div className="row border-t border-slate-200 pt-3 font-semibold dark:border-slate-700"><dt>{r.left < 0 ? l("Khách dư", "In the client's favour") : l("Còn phải thu", "Outstanding")}</dt><dd className={`text-xl font-bold tabular-nums ${r.left > 0 ? owed.OUT : good}`}>{m(Math.abs(r.left))}</dd></div>
      </dl>
      <div className="flex flex-wrap items-center gap-3 print:hidden">{pdfs.map((p) => <a key={p.href} className="link mr-auto inline-flex items-center gap-2" href={p.href} target="_blank" rel="noreferrer"><FileText size={16} aria-hidden /> {p.name}</a>)}<span className="ml-auto"><PrintButton text={l("In", "Print")} /></span></div>
    </section>
  );
}
