import Link from "next/link";
import { notFound } from "next/navigation";
import { Download } from "lucide-react";
import type { CurrentUser } from "@/lib/auth";
import { dayOf } from "@/lib/dates";
import { expenseFormData } from "@/lib/expenseOptions";
import { vnd } from "@/lib/finance";
import { canApproveFinance } from "@/lib/financeServer";
import { fmtDate, todayIso } from "@/lib/format";
import type { Lang } from "@/lib/i18n";
import { ledgerRange, recordedBy, vendorAccount } from "@/lib/vendorAccountServer";
import { writeFilter } from "@/lib/vendorCosts";
import { loadVendorCosts } from "@/lib/vendorCostsServer";
import { ENTRY, ledgerPeriod, shortRefs, vendorLedger } from "@/lib/vendorLedger";
import { loadSlips } from "@/lib/vendorLedgerServer";
import { billFormData } from "@/lib/vendorFormData";
import { Cards } from "../finance/Cards";
import { FreeMoney } from "../finance/FreeMoney";
import { NotReady, Tabs, good, num, owed } from "../finance/kit";
import { PrintButton } from "../stock/PrintButton";
import { VendorBillButton } from "./VendorBillForm";
import { EntryButton } from "./EntryForm";

const money = (n: number) => (n < 0 ? "−" : "") + Math.abs(n).toLocaleString("vi-VN");

/** One vendor's account: what is still owed, the ledger, and the payments made. */
export async function VendorAccount({ id, u, lang, sp }: { id: string; u: CurrentUser; lang: Lang; sp: { tab?: string; from?: string; to?: string } }) {
  const vi = lang === "vi",
    l = (a: string, b: string) => (vi ? a : b);
  const [v, slips] = await Promise.all([vendorAccount(u, vi, id), loadSlips()]);
  if (!v) notFound();
  const { a, code, label, href } = v,
    can = canApproveFinance(u),
    today = todayIso(),
    tab = sp.tab === "ledger" || sp.tab === "history" ? sp.tab : "refs";
  const pending = "/payable?tab=costs&" + writeFilter({ from: "", to: "", q: "", vendor: id, service: "", state: "PENDING" });
  return (
    <section className="card space-y-5">
      <div className="muted print:hidden">
        <Link className="link" href="/payable">{l("Phải trả", "Accounts payable")}</Link> / Vendor / {code || label}
      </div>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="h1 break-words">{v.name}</h1>
          {code && <p className="muted mt-1">{code}</p>}
        </div>
        <div className="flex flex-wrap gap-2 print:hidden">
          {v.profile && <Link className="btn" href={v.profile}>{l("Xem hồ sơ", "Open profile")}</Link>}
          {can && <VendorBillButton vi={vi} data={await billFormData(u, lang)} today={today} vendor={label} className="btn" />}
          {can && v.ready && a.open > 0 && <Link className="btn-primary" href={href + "/pay"}>{l("+ Thanh toán", "+ Pay")}</Link>}
        </div>
      </div>
      {!v.ready && <NotReady vi={vi} />}
      {a.free ? (
        <Cards items={[[l("Công nợ theo Ref", "Owed on Refs"), vnd(a.left + a.free)], [a.prepaid ? (a.prepaid === a.free ? l("Đã trả trước", "Paid in advance") : l("Chưa phân bổ và trả trước", "Not allocated and in advance")) : l("Đã trả chưa phân bổ", "Paid, not allocated"), vnd(a.free), good], [l("Công nợ hiện tại", "Owed now"), a.left < 0 ? `${l("Dư", "Credit")} ${vnd(-a.left)}` : vnd(a.left), a.left > 0 ? owed.OUT : good]]} />
      ) : (
        <div className="rounded-xl border border-slate-200 p-4 dark:border-slate-700">
          <div className="muted">{l("Công nợ hiện tại", "Owed now")} · {fmtDate(today)}</div>
          <div className={`mt-1 text-3xl font-bold tabular-nums ${a.left > 0 ? owed.OUT : good}`}>{a.left < 0 ? `${l("Dư", "Credit")} ${vnd(-a.left)}` : vnd(a.left)}</div>
        </div>
      )}
      <FreeMoney a={a} vi={vi} can={can} />
      {v.waiting > 0 && <p className="notice print:hidden">{l(`${v.waiting} chi phí đang chờ duyệt, chưa tính vào công nợ.`, `${v.waiting} costs are waiting for approval and not counted yet.`)} <Link className="underline" href={pending}>{l("Xem", "Show")}</Link></p>}
      <Tabs at={tab} items={[["refs", l("Chi tiết công nợ", "What is owed"), href], ["ledger", l("Sổ công nợ", "Ledger"), href + "?tab=ledger"], ["history", l("Lịch sử thanh toán", "Payment history"), href + "?tab=history"]]} />
      {tab === "refs" ? <Owed /> : tab === "ledger" ? <Ledger /> : <History />}
    </section>
  );

  async function Owed() {
    const costs = (await loadVendorCosts(u, vi)).rows.filter((r) => r.vendorId === id && r.left && r.state !== "PENDING");
    const rows = [
      ...a.charges.filter((c) => c.entry && c.left).map((c) => ({ key: c.key, bill: c.key, ref: c.ref, first: c.entry === "OPENING", date: c.date, what: c.entry === "OPENING" ? c.title : `${c.title}: ${c.sub}`, sub: "", due: "", paid: c.paid, left: c.left })),
      ...costs.map((r) => ({ key: r.id, bill: r.bill, ref: r.ref, first: false, date: r.date, what: r.what, sub: r.vessel, due: r.due, paid: r.paid, left: r.left })),
    ].sort((x, y) => Number(y.first) - Number(x.first) || x.date.localeCompare(y.date));
    if (!rows.length) return <p className="muted py-6 text-center">{l("Không còn khoản nào phải trả", "Nothing left to pay")}</p>;
    return (
      <div className="overflow-x-auto">
        <table className="table">
          <thead><tr><th>{l("Ref / Khoản chi", "Ref / Cost")}</th><th className="!text-right">{l("Còn phải trả", "Still to pay")}</th></tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.key}>
                <td>
                  <Link className="hover:underline" href={"/payable/bill/" + encodeURIComponent(r.bill)}>{r.ref && <span className="font-medium">{r.ref} · </span>}{r.what}</Link>
                  <div className="text-xs text-slate-500">{[fmtDate(r.date), r.sub, r.paid !== 0 && `${l("Đã trả", "Paid")} ${money(r.paid)}`].filter(Boolean).join(" · ")}{r.due && <span className={r.due < today ? "text-red-600 dark:text-red-400" : ""}> · {r.due < today ? l("Quá hạn", "Overdue") : l("Hạn", "Due")} {fmtDate(r.due)}</span>}</div>
                </td>
                <td className={`${num} font-medium ${r.left < 0 ? good : ""}`}>{money(r.left)}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            {([[l("Đã trả chưa phân bổ", "Paid, not allocated"), (a.free ?? 0) - (a.prepaid ?? 0)], [l("Đã trả trước", "Paid in advance"), a.prepaid ?? 0]] as const).map(([k, n]) => n > 0 && <tr key={k}><td>{k}</td><td className={`${num} ${good}`}>−{money(n)}</td></tr>)}
            <tr className="font-semibold"><td>{l("Tổng cộng", "Total")}</td><td className={num}>{money(a.left)}</td></tr>
          </tfoot>
        </table>
      </div>
    );
  }

  async function Ledger() {
    const range = ledgerRange(sp, today),
      led = ledgerPeriod(vendorLedger(a), range.from && range.from + "-01", range.to && range.to + "-31"),
      seen = await recordedBy(a.charges.map((c) => c.key));
    const jobs = can && slips ? (await expenseFormData(u, lang)).masters.map((m) => ({ id: m.id, text: [m.code, m.vessel].filter(Boolean).join(" · ") })) : [];
    const openings = a.charges.filter((c) => c.entry === "OPENING");
    const sums: [string, number][] = [[l("Số dư đầu kỳ", "Opening balance"), led.opening], [l("+ Chi phí phát sinh", "+ New costs"), led.charged], ...(led.adjusted ? [[l("± Điều chỉnh, hoàn tiền", "± Corrections, refunds"), led.adjusted] as [string, number]] : []), [l("− Thanh toán", "− Payments"), led.paid]];
    return (
      <div className="space-y-5">
        <div className="flex flex-wrap items-end gap-3 print:hidden">
        <form className="flex flex-wrap items-end gap-3">
          <input type="hidden" name="tab" value="ledger" />
          <label className="text-sm">{l("Từ tháng", "From")}<input type="month" name="from" defaultValue={range.from} className="input dark:[color-scheme:dark]" /></label>
          <label className="text-sm">{l("Đến tháng", "To")}<input type="month" name="to" defaultValue={range.to} className="input dark:[color-scheme:dark]" /></label>
          <button className="btn">{l("Xem", "Show")}</button>
          <Link className="btn" scroll={false} href={href + "?tab=ledger&from=all"}>{l("Tất cả", "All")}</Link>
        </form>
          <span className="flex flex-wrap gap-2 sm:ml-auto">
            {can && slips && <EntryButton vi={vi} account={id} jobs={jobs} today={today} opened={openings.length > 0} />}
            <a className="btn" href={`/api/finance-export?${new URLSearchParams({ what: "vendor-ledger", id, from: range.from || "all", to: range.to })}`}><Download size={15} aria-hidden /> {l("Xuất Excel", "Export Excel")}</a>
            <PrintButton text={l("In", "Print")} />
          </span>
        </div>
        <dl className="max-w-xl space-y-2 rounded-xl border border-slate-200 p-4 dark:border-slate-700">
          {sums.map(([k, n]) => <div key={k} className="row"><dt className="muted">{k}</dt><dd className="tabular-nums">{vnd(n)}</dd></div>)}
          <div className="row border-t border-slate-200 pt-2 dark:border-slate-700"><dt>{led.closing < 0 ? l("Số dư cuối kỳ – IDC trả dư", "Closing balance – IDC is in credit") : l("Số dư cuối kỳ – IDC còn nợ", "Closing balance – IDC owes")}</dt><dd className={`text-xl font-bold tabular-nums ${led.closing > 0 ? owed.OUT : good}`}>{vnd(Math.abs(led.closing))}</dd></div>
        </dl>
        <div className="overflow-x-auto">
          <table className="table">
            <thead><tr><th>{l("Ngày", "Date")}</th><th>{l("Nội dung", "Description")}</th><th>Ref</th><th className="!text-right">{l("Phát sinh", "Charged")}</th><th className="!text-right">{l("Đã trả", "Paid")}</th><th className="!text-right">{l("Số dư", "Balance")}</th></tr></thead>
            <tbody>
              <tr className="font-semibold">
                <td colSpan={5}>{l("Số dư đầu kỳ", "Opening balance")}{openings.map((c) => <Link key={c.key} className="link ml-2 text-xs font-normal print:hidden" href={"/payable/bill/" + encodeURIComponent(c.key)}>{c.title}</Link>)}</td>
                <td className={num}>{money(led.opening)}</td>
              </tr>
              {led.rows.map((r) => {
                const c = r.charge,
                  who = c ? seen.get(c.key) : { at: r.parts[0].at && dayOf(new Date(r.parts[0].at)), by: r.parts[0].by },
                  noted = who?.at ? `${l("Ghi nhận", "Recorded")} ${fmtDate(who.at)}${who.by ? " · " + who.by : ""}` : "";
                const name = c ? (c.entry ? `${c.title}: ${c.sub}` : c.sub || c.title) : `${r.amount > 0 ? ENTRY.REFUND[vi ? 0 : 1] : r.parts.every((x) => x.advance !== undefined) ? l("Thanh toán trước", "Payment in advance") : r.parts.every((x) => x.free) ? l("Thanh toán công nợ tổng", "Payment on the total") : l("Thanh toán", "Payment")} ${slips?.get(r.batch) ?? ""}`,
                  to = c ? "/payable/bill/" + encodeURIComponent(c.key) : r.batch ? "/transactions/detail/" + r.batch : "";
                return (
                  <tr key={r.key}>
                    <td className="whitespace-nowrap">{fmtDate(r.date) || "—"}</td>
                    <td>{to ? <Link className="link" href={to}>{name}</Link> : name}{noted && <div className="text-xs text-slate-500">{noted}</div>}</td>
                    <td className="whitespace-nowrap">{(c ? c.ref : shortRefs(r.parts.map((p) => p.ref))) || "—"}</td>
                    <td className={num}>{c ? money(r.amount) : ""}</td>
                    <td className={`${num} ${good}`}>{c ? "" : money(-r.amount)}</td>
                    <td className={num}>{money(r.balance)}</td>
                  </tr>
                );
              })}
              {!led.rows.length && <tr><td colSpan={6} className="muted !py-6 text-center">{l("Không có phát sinh", "Nothing in this period")}</td></tr>}
            </tbody>
            <tfoot><tr className="font-semibold"><td colSpan={3}>{l("Số dư cuối kỳ", "Closing balance")}</td><td className={num}>{money(led.charged + led.adjusted)}</td><td className={num}>{money(led.paid)}</td><td className={num}>{money(led.closing)}</td></tr></tfoot>
          </table>
        </div>
        <div className="rounded-xl bg-slate-50 p-4 dark:bg-slate-950"><p className="muted">{l("Công nợ hiện tại", "Owed now")} · {fmtDate(today)}</p><p className={`mt-1 text-2xl font-bold tabular-nums ${a.left > 0 ? owed.OUT : good}`}>{a.left < 0 ? `${l("Dư", "Credit")} ${vnd(-a.left)}` : vnd(a.left)}</p></div>
      </div>
    );
  }

  function History() {
    const rows = vendorLedger(a).filter((r) => r.type === "PAYMENT").reverse();
    if (!rows.length) return <p className="muted py-6 text-center">{l("Chưa có khoản thanh toán nào", "No payments yet")}</p>;
    return (
      <div className="overflow-x-auto">
        <table className="table">
          <thead><tr><th>{l("Ngày", "Date")}</th><th>{l("Phiếu", "Slip")}</th><th>Ref</th><th>{l("Hình thức", "Method")}</th><th>{l("Số chứng từ", "Document no.")}</th><th className="!text-right">{l("Số tiền", "Amount")}</th></tr></thead>
          <tbody>
            {rows.map((r) => {
              const p = r.parts[0];
              return (
                <tr key={r.key}>
                  <td className="whitespace-nowrap">{fmtDate(r.date) || "—"}</td>
                  <td className="whitespace-nowrap">{r.batch ? <Link className="link font-medium" href={"/transactions/detail/" + r.batch}>{slips?.get(r.batch) ?? l("Xem", "Open")}</Link> : "—"}</td>
                  <td className="whitespace-nowrap">{shortRefs(r.parts.map((x) => x.ref), 3) || "—"}</td>
                  <td>{p.method || p.what || "—"}</td>
                  <td>{p.reference || "—"}</td>
                  <td className={`${num} font-semibold ${good}`}>{money(-r.amount)}</td>
                </tr>
              );
            })}
          </tbody>
          <tfoot><tr className="font-semibold"><td colSpan={5}>{l("Tổng đã trả", "Total paid")}</td><td className={num}>{money(a.got)}</td></tr></tfoot>
        </table>
      </div>
    );
  }
}
