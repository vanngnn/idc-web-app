import Link from "next/link";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { getLang } from "@/lib/i18n-server";
import { canApproveFinance, seesAllFinance } from "@/lib/financeServer";
import { accountHref } from "@/lib/accounts";
import { loadPayables } from "@/lib/accountsServer";
import { listExpenses } from "@/lib/expenseQueries";
import { vnd } from "@/lib/finance";
import { fmtDate, todayIso } from "@/lib/format";
import { loadPayments } from "@/lib/paymentsServer";
import { Cards } from "@/components/finance/Cards";
import { NotReady, PaidTable, Tabs, accountNames, good, num, owed, payersOf } from "@/components/finance/kit";
import { PaymentButton } from "@/components/finance/PaymentDialog";

export const metadata = { title: "Phải trả" };

export default async function Payable({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const u = await requireUser();
  if (!seesAllFinance(u)) redirect("/dashboard");
  const lang = await getLang(),
    vi = lang === "vi",
    l = (a: string, b: string) => (vi ? a : b);
  const asked = (await searchParams).tab ?? "";
  const tab = ["bills", "payments", "staff"].includes(asked) ? asked : "suppliers";
  const [{ accounts, ready, waiting }, payments, expenses] = await Promise.all([loadPayables(u, vi), loadPayments(), listExpenses(u)]);
  const canPay = canApproveFinance(u) && ready;
  const sum = (f: (a: (typeof accounts)[number]) => number) => vnd(accounts.reduce((n, a) => n + f(a), 0));
  const bills = accounts.flatMap((a) => a.charges.map((c) => ({ a, c }))).sort((x, y) => Number(y.c.left > 0) - Number(x.c.left > 0) || y.c.date.localeCompare(x.c.date));
  const claims = expenses.filter((e) => e.status === "APPROVED" && e.paidBy === "EMPLOYEE" && !e.reimbursementId);
  const people = [...new Set(claims.map((e) => e.employeeId))].map((id) => {
    const own = claims.filter((e) => e.employeeId === id);
    return { id: id ?? "", name: own[0].employee ?? "—", n: own.length, total: own.reduce((n, e) => n + e.amountVnd, 0) };
  });
  const pending = [...waiting.values()].reduce((n, x) => n + x, 0);
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <h1 className="h1">{l("Phải trả", "Accounts payable")}</h1>
        {canPay && <PaymentButton vi={vi} modes={["OUT"]} payers={{ OUT: payersOf(accounts) }} accounts={accountNames(payments)} today={todayIso()} label={l("+ Thanh toán", "+ Pay")} />}
      </div>
      {!ready && <NotReady vi={vi} />}
      <Cards items={[[l("Tổng phát sinh", "Total charged"), sum((a) => a.total)], [l("Đã trả", "Paid"), sum((a) => a.got), good], [l("Còn phải trả", "Outstanding"), sum((a) => a.left), owed.OUT]]} />
      {pending > 0 && <p className="notice">{l(`${pending} chi phí nhà cung cấp đang chờ duyệt, chưa tính vào đây.`, `${pending} supplier expenses are waiting for approval and not counted here.`)} <Link className="underline" href="/expense-approvals">{l("Mở phần duyệt", "Open approvals")}</Link></p>}
      <Tabs
        at={tab}
        items={[
          ["suppliers", l("Theo nhà cung cấp", "By supplier"), "/payable"],
          ["bills", l("Theo hóa đơn", "By bill"), "/payable?tab=bills"],
          ["payments", l("Thanh toán", "Payments"), "/payable?tab=payments"],
          ["staff", l("Hoàn ứng nhân viên", "Staff reimbursements") + (people.length ? ` (${people.length})` : ""), "/payable?tab=staff"],
        ]}
      />
      <section className="card !p-0">
        {tab === "payments" ? (
          <PaidTable accounts={accounts} vi={vi} canPay={canPay} side="OUT" />
        ) : tab === "staff" ? (
          !people.length ? (
            <p className="muted py-8 text-center">{l("Không còn khoản nào chờ hoàn ứng", "Nobody is waiting to be reimbursed")}</p>
          ) : (
            <>
              <div className="row px-5 py-4">
                <p className="muted">{l("Chi phí nhân viên đã tự trả, không gồm trong số liệu nhà cung cấp ở trên.", "Expenses staff paid themselves; not part of the supplier figures above.")}</p>
                {canApproveFinance(u) && <Link className="btn btn-sm" href="/reimbursements">{l("Trả hoàn ứng", "Pay reimbursements")}</Link>}
              </div>
              <table className="table">
                <thead><tr><th>{l("Nhân viên", "Employee")}</th><th className="!text-right">{l("Số khoản", "Expenses")}</th><th className="!text-right">{l("Còn phải trả", "Outstanding")}</th></tr></thead>
                <tbody>{people.map((p) => <tr key={p.id}><td>{p.name}</td><td className={num}>{p.n}</td><td className={`${num} font-semibold ${owed.OUT}`}>{vnd(p.total)}</td></tr>)}</tbody>
              </table>
            </>
          )
        ) : !accounts.length ? (
          <p className="muted py-8 text-center">{l("Chưa có khoản phải trả nào", "Nothing to pay yet")}</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="table">
              <thead>
                <tr>
                  {tab === "suppliers" ? <><th>{l("Nhà cung cấp", "Supplier")}</th><th className="!text-right">{l("Khoản còn nợ", "Bills left")}</th></> : <><th>{l("Ngày / Nội dung", "Date / What")}</th><th>{l("Nhà cung cấp", "Supplier")}</th><th>Ref</th></>}
                  {[l("Tổng tiền", "Total"), l("Đã trả", "Paid"), l("Còn lại", "Left")].map((h) => <th key={h} className="!text-right">{h}</th>)}
                </tr>
              </thead>
              <tbody>
                {tab === "suppliers"
                  ? accounts.map((a) => (
                      <tr key={a.id}>
                        <td><Link className="link font-medium" href={accountHref("OUT", a)}>{a.name}</Link></td>
                        <td className={num}>{a.open}</td>
                        <td className={num}>{vnd(a.total)}</td>
                        <td className={num}>{vnd(a.got)}</td>
                        <td className={`${num} font-semibold ${a.left > 0 ? owed.OUT : ""}`}>{vnd(a.left)}</td>
                      </tr>
                    ))
                  : bills.map(({ a, c }) => (
                      <tr key={c.key}>
                        <td>
                          <div className="text-xs text-slate-500">{fmtDate(c.date)} · {c.title}</div>
                          <Link className="link" href={"/payable/bill/" + encodeURIComponent(c.key)}>{c.sub || c.title}</Link>
                          {c.notes.map((n) => <div key={n} className="text-xs text-amber-700 dark:text-amber-400">{n}</div>)}
                        </td>
                        <td><Link className="link" href={accountHref("OUT", a)}>{a.short || a.name}</Link></td>
                        <td>{c.ref}</td>
                        <td className={num}>{vnd(c.amount)}</td>
                        <td className={num}>{vnd(c.paid)}</td>
                        <td className={`${num} font-semibold ${c.left > 0 ? owed.OUT : ""}`}>{vnd(c.left)}</td>
                      </tr>
                    ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
