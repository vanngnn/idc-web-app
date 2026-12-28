import Link from "next/link";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { getLang } from "@/lib/i18n-server";
import { canApproveFinance, seesAllFinance } from "@/lib/financeServer";
import { portfolio } from "@/lib/portfolio";
import { accountHref, cash, perCurrency } from "@/lib/accounts";
import { loadReceivables } from "@/lib/accountsServer";
import { loadPayments, loadRecords } from "@/lib/paymentsServer";
import { fmtDate, todayIso } from "@/lib/format";
import { Ledger } from "@/components/Ledger";
import { Cards } from "@/components/finance/Cards";
import { NotReady, PaidTable, Tabs, accountNames, good, num, owed, payersOf } from "@/components/finance/kit";
import { PaymentButton } from "@/components/finance/PaymentDialog";

export const metadata = { title: "Phải thu" };

export default async function Receivable({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const u = await requireUser();
  if (!seesAllFinance(u)) redirect("/dashboard");
  const lang = await getLang(),
    vi = lang === "vi",
    l = (a: string, b: string) => (vi ? a : b);
  const asked = (await searchParams).tab ?? "";
  const tab = ["refs", "remittance", "invoices"].includes(asked) ? asked : "clients";
  const [{ accounts, ready, partial }, payments, jobs, records] = await Promise.all([loadReceivables(u, vi), loadPayments(), portfolio(u), loadRecords()]);
  const canPay = canApproveFinance(u) && ready;
  const ids = new Set(jobs.map((j) => j.id));
  const rows = records.filter((r) => r.jobId && ids.has(r.jobId));
  const waiting = rows.filter((r) => r.kind === "invoice" && (r.state === "draft" || r.state === "approved")).length;
  // one client's advance doesn't pay another client's debt
  const credit = accounts.filter((a) => a.left < 0);
  const refs = accounts.flatMap((a) => a.charges.map((c) => ({ a, c }))).sort((x, y) => Number(y.c.left > 0) - Number(x.c.left > 0) || y.c.date.localeCompare(x.c.date));
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <h1 className="h1">{l("Phải thu", "Accounts receivable")}</h1>
        {canPay && <PaymentButton vi={vi} modes={["IN"]} payers={{ IN: payersOf(accounts) }} accounts={accountNames(payments)} today={todayIso()} label={l("+ Ghi nhận thanh toán", "+ Record payment")} />}
      </div>
      {!ready && <NotReady vi={vi} />}
      {partial && <p className="notice">{l("Bạn không có quyền xem Đại lý tàu nên chưa gồm Trip Account.", "You can't open Agency jobs, so Trip Accounts are not included.")}</p>}
      <Cards
        items={[
          [l("Tổng phát sinh", "Total charged"), perCurrency(accounts, (a) => a.total, vi)],
          [l("Đã thu", "Received"), perCurrency(accounts, (a) => a.got, vi), good],
          [l("Còn phải thu", "Outstanding"), perCurrency(accounts, (a) => Math.max(0, a.left), vi), owed.IN],
        ]}
      />
      {credit.length > 0 && <p className="muted">{l("Không trừ tiền khách trả trước:", "Not reduced by clients' advances:")} <b className="tabular-nums">{perCurrency(credit, (a) => -a.left, vi)}</b></p>}
      <Tabs
        at={tab}
        items={[
          ["clients", l("Theo khách hàng", "By client"), "/receivable"],
          ["refs", l("Theo Ref", "By job"), "/receivable?tab=refs"],
          ["remittance", "Remittance", "/receivable?tab=remittance"],
          ["invoices", l("Hóa đơn", "Invoices") + (waiting ? ` (${waiting})` : ""), "/receivable?tab=invoices"],
        ]}
      />
      {tab === "invoices" ? (
        <>
          <p className="muted">{l("Tạo, duyệt và phát hành hóa đơn cho khách. Hóa đơn đã phát hành mới tính vào phải thu.", "Create, approve and issue client invoices. Only issued ones count as receivable.")}</p>
          <Ledger jobs={jobs} rows={rows} lang={lang} u={u} page="receivable" />
        </>
      ) : (
        <section className="card !p-0">
          {tab === "remittance" ? (
            <PaidTable accounts={accounts} vi={vi} canPay={canPay} side="IN" />
          ) : !accounts.length ? (
            <p className="muted py-8 text-center">{l("Chưa có khoản phải thu nào", "Nothing to collect yet")}</p>
          ) : tab === "clients" ? (
            <div className="overflow-x-auto">
              <table className="table">
                <thead>
                  <tr>
                    <th>{l("Khách hàng", "Client")}</th>
                    {[l("Ref còn nợ", "Jobs owing"), l("Phát sinh", "Charged"), l("Đã thu", "Received"), l("Còn lại", "Left")].map((h) => <th key={h} className="!text-right">{h}</th>)}
                  </tr>
                </thead>
                <tbody>
                  {accounts.map((a) => (
                    <tr key={a.id + a.currency}>
                      <td><Link className="link font-medium" href={accountHref("IN", a)}>{a.name}</Link></td>
                      <td className={num}>{a.open}</td>
                      <td className={num}>{cash(a.total, a.currency, vi)}</td>
                      <td className={num}>{cash(a.got, a.currency, vi)}</td>
                      <td className={`${num} font-semibold ${a.left > 0 ? owed.IN : a.left < 0 ? good : ""}`}>{a.left < 0 ? `${l("Dư", "Credit")} ${cash(-a.left, a.currency, vi)}` : cash(a.left, a.currency, vi)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="table">
                <thead>
                  <tr>
                    <th>{l("Ref / Tàu", "Job / Vessel")}</th>
                    <th>{l("Khách hàng", "Client")}</th>
                    <th>{l("Ngày", "Date")}</th>
                    {[l("Phát sinh", "Charged"), l("Đã thu", "Received"), l("Còn lại", "Left")].map((h) => <th key={h} className="!text-right">{h}</th>)}
                  </tr>
                </thead>
                <tbody>
                  {refs.map(({ a, c }) => (
                    <tr key={c.key}>
                      <td>
                        {c.href ? <Link className="link font-medium" href={c.href}>{c.ref}</Link> : c.ref}
                        <div className="text-xs text-slate-500">{c.sub} · {c.title}</div>
                        {c.notes.map((n) => <div key={n} className="text-xs text-amber-700 dark:text-amber-400">{n}</div>)}
                      </td>
                      <td><Link className="link" href={accountHref("IN", a)}>{a.short || a.name}</Link></td>
                      <td className="whitespace-nowrap">{fmtDate(c.date)}</td>
                      <td className={num}>{c.noTa ? <span className="text-slate-500">{l("Chưa có TA", "No TA yet")}</span> : cash(c.amount, a.currency, vi)}</td>
                      <td className={num}>{cash(c.paid, a.currency, vi)}</td>
                      <td className={`${num} font-semibold ${c.left > 0 ? owed.IN : c.left < 0 ? good : ""}`}>{c.left < 0 ? `${l("Dư", "Credit")} ${cash(-c.left, a.currency, vi)}` : cash(c.left, a.currency, vi)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
