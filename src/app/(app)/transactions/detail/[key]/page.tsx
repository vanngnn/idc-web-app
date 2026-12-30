import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { db, t, first } from "@/db";
import { requireUser } from "@/lib/auth";
import { getLang } from "@/lib/i18n-server";
import { advanceBalance, canApproveFinance, seesAllFinance } from "@/lib/financeServer";
import { accountHref, cash, refHref, stillFree, tidy, type Account } from "@/lib/accounts";
import { loadPayables, loadReceivables } from "@/lib/accountsServer";
import { accountChoices } from "@/lib/books";
import { chargedText } from "@/lib/expenseText";
import { listExpenses } from "@/lib/expenseQueries";
import { fmtStamp } from "@/lib/dates";
import { fmtDate } from "@/lib/format";
import { MOVE_TYPE } from "@/lib/moveFilter";
import { MOVE_GROUP, groupHref, groupOf } from "@/lib/moveGroups";
import { payrollMonth } from "@/lib/payrollServer";
import { staffBalances } from "@/lib/weekReportServer";
import { loadMoves } from "@/lib/moves";
import { monthName } from "@/lib/payroll";
import { loadPayrollBooks } from "@/lib/payrollBooks";
import { loadReports } from "@/lib/reportsMoney";
import { slipOf } from "@/lib/twins";
import { paymentDetail } from "@/lib/vendorLedger";
import { loadLedgerFiles } from "@/lib/vendorLedgerServer";
import { RemoveLedger } from "@/components/payable/EntryForm";
import { LedgerFiles } from "@/components/payable/LedgerFiles";
import { PrintButton } from "@/components/stock/PrintButton";
import { good, num, owed } from "@/components/finance/look";
import { MoveDetails } from "@/components/finance/MoveDetails";
import { signed } from "@/components/finance/moveLook";

export const metadata = { title: "Chi tiết giao dịch" };

/** One confirmed transaction, whatever kind: what it was, the balance before and after, what it was given to, its documents. */
export default async function Page({ params, searchParams }: { params: Promise<{ key: string }>; searchParams: Promise<{ view?: string; from?: string }> }) {
  const u = await requireUser();
  if (!seesAllFinance(u)) redirect("/dashboard");
  const vi = (await getLang()) === "vi",
    l = (a: string, b: string) => (vi ? a : b),
    key = decodeURIComponent((await params).key),
    sp = await searchParams,
    slipView = sp.view === "slip";
  const { moves, books } = await loadMoves(u, vi),
    m = moves.find((x) => x.key === key);
  if (!m) notFound();
  if (m.type === "SALARY" && !canApproveFinance(u)) return <section className="card mx-auto max-w-4xl space-y-4"><h1 className="h1">{l("Chi tiết giao dịch", "Transaction")}</h1><p className="notice">{l("Thanh toán lương chỉ kế toán và quản trị viên xem được.", "Only accounting and admins can open salary payments.")}</p><Link className="btn" href="/transactions">{l("Giao dịch", "Transactions")}</Link></section>;
  const payment = !!m.side && m.removable;
  const [IN, OUT, files, reports, users, choices] = await Promise.all([
    payment && m.side === "IN" ? loadReceivables(u, vi) : null,
    payment && (m.side === "OUT" || m.dir === "direct") ? loadPayables(u, vi) : null,
    loadLedgerFiles(key),
    loadReports(),
    db.select({ id: t.users.id, n: t.users.fullName }).from(t.users),
    accountChoices(),
  ]);
  const name = (id: string | null | undefined) => users.find((x) => x.id === id)?.n ?? "";
  const can = canApproveFinance(u),
    cur = m.currency,
    money = (n: number) => cash(n, cur);
  const sides = ([["IN", IN], ["OUT", OUT]] as const).flatMap(([side, list]) => {
    const a = list?.accounts.find((x) => x.paid.some((p) => p.batch === key)),
      d = a && paymentDetail(a, key, vi);
    return a && d ? [{ side, a, d }] : [];
  });
  const sent = (reports ?? []).filter((r) => r.batch === key),
    confirmed = sent.find((r) => r.status === "CONFIRMED"),
    slip = confirmed && slipOf(confirmed);
  // a reimbursement pays expenses; an advance has its own page with what was spent from it
  const salary = (await loadPayrollBooks())?.payments.find((p) => p.id === key),
    parts = (await loadPayrollBooks())?.parts ?? [],
    mine = new Map(parts.filter((p) => p.paymentId === key).map((p) => [p.expenseId, p.amountVnd])),
    already = Map.groupBy(parts, (p) => p.expenseId);
  const repaid = m.type === "REIMB" || salary ? (await listExpenses(u)).filter((e) => (salary ? mine.has(e.id) : e.reimbursementId === key)).map((e) => ({ ...e, amountVnd: salary ? mine.get(e.id)! : e.amountVnd - (already.get(e.id) ?? []).reduce((n, p) => n + p.amountVnd, 0) })) : [];
  const receipts = m.type === "COMPANY" ? await db.select({ id: t.expenseFiles.id, fileName: t.expenseFiles.fileName }).from(t.expenseFiles).where(eq(t.expenseFiles.expenseId, key)) : [];
  const by = sides[0]?.d.first.by || (m.type === "REIMB" ? name((await first(db.select({ by: t.reimbursements.createdById }).from(t.reimbursements).where(eq(t.reimbursements.id, key))))?.by) : "") || (salary ? name(salary.createdById) : "") || (m.removable ? name((await first(db.select({ by: t.payments.createdById }).from(t.payments).where(eq(t.payments.batch, key))))?.by) : "");
  const matchedBy = books?.details.get(key),
    toName = books?.accounts.find((a) => a.id === m.toAccountId)?.name,
    title = m.code || l("Giao dịch", "Transaction"),
    text = MOVE_TYPE[m.type][vi ? 0 : 1];
  const fact = (k: string, v: React.ReactNode) => v ? <div className="row items-start gap-4 border-b border-slate-100 py-2.5 text-sm dark:border-slate-800"><dt className="muted shrink-0">{k}</dt><dd className="min-w-0 break-words text-right font-medium">{v}</dd></div> : null;
  const link = (a: Account, side: "IN" | "OUT") => (side === "IN" ? accountHref(a) : "/payable/" + encodeURIComponent(a.id));
  const back = sides[0] ? (sides[0].side === "IN" ? accountHref(sides[0].a, { tab: "remittance" }) : link(sides[0].a, "OUT") + "?tab=history") : "/transactions";

  const refund = m.type === "VENDOR_BACK" || m.type === "CLIENT_BACK",
    group = sp.from === "clients" && m.type === "DIRECT" ? "clients" : groupOf(m.type),
    vesselOf = new Map(sides.length ? (await db.select({ code: t.jobs.code, vessel: t.jobs.vesselName }).from(t.jobs)).map((j) => [j.code, j.vessel ?? ""]) : []);
  // the balance this payment changed, for employees: their payroll month, their advance, or what is owed to them now
  const month = salary && can ? (await payrollMonth(salary.month, vi)).rows.find((x) => x.id === salary.employeeId) : undefined,
    at = month ? month.history.findIndex((x) => x.id === key) : -1,
    later = month && at >= 0 ? month.history.slice(at + 1).reduce((n, x) => n + x.amount, 0) : 0,
    adv = ["ADVANCE", "RETURN", "TOPUP"].includes(m.type) ? await first(db.select().from(t.advances).where(eq(t.advances.id, key.slice(0, -1)))) : undefined,
    spent = adv && (await advanceBalance(adv)),
    repaidTo = m.type === "REIMB" && !salary ? (await first(db.select({ who: t.reimbursements.employeeId }).from(t.reimbursements).where(eq(t.reimbursements.id, key))))?.who : undefined,
    dueNow = repaidTo ? ((await staffBalances()).rows.find((x) => x.id === repaidTo)?.due ?? 0) : null;
  const box = "rounded-xl border border-slate-200 p-4 dark:border-slate-700",
    line = (k: React.ReactNode, v: string, tone = "") => <div className="row"><dt>{k}</dt><dd className={`tabular-nums ${tone}`}>{v}</dd></div>,
    end = (k: string, n: number, tone: string) => <div className="row border-t border-slate-200 pt-3 text-lg font-semibold dark:border-slate-700"><dt>{k}</dt><dd className={`tabular-nums ${tone}`}>{money(n)}</dd></div>;
  const reviewer = confirmed ? name(confirmed.reviewedById) : by;

  return (
    <section className="card mx-auto max-w-4xl space-y-6">
      <div className="flex items-start justify-between gap-3">
        <div><div className="muted print:hidden">{group ? <Link className="link" href={groupHref(group)}>{MOVE_GROUP[group].title[vi ? 0 : 1]}</Link> : <Link className="link" href="/transactions">{l("Giao dịch", "Transactions")}</Link>} / {title}</div><h1 className="h1 mt-1">{slipView ? l("Phiếu thanh toán", "Payment slip") : l("Chi tiết giao dịch", "Transaction")}</h1>{slipView && <p className="muted hidden print:block">{title}</p>}</div>
        <span className="pill whitespace-nowrap bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300">{l("Đã xác nhận", "Confirmed")}</span>
      </div>

      <div className="rounded-xl bg-slate-100 p-5 dark:bg-black">
        <div className="muted">{text}</div>
        <p className={`my-1 text-3xl font-bold tabular-nums ${m.dir === "in" ? good : ""}`}>{signed(m)}</p>
        <div className="font-semibold">{sides.length ? sides.map(({ side, a }, i) => <span key={side}>{i > 0 && " · "}<Link className="hover:underline" href={link(a, side)}>{a.name}</Link></span>) : m.source ? <Link className="hover:underline" href={m.source}>{m.who}</Link> : m.who}</div>
        <div className="muted mt-1">{[fmtDate(m.date) || l("Chưa có ngày", "No date"), m.time.slice(0, 5), [m.account, toName].filter(Boolean).join(" → ") || (m.dir === "direct" ? l("Không qua tài khoản IDC", "Not through IDC's accounts") : m.bank ? l("Chưa xác định tài khoản", "Account not set") : m.method)].filter(Boolean).join(" · ")}</div>
      </div>

      {sides.map(({ side, a, d }) => {
        const loose = a.paid.filter((x) => x.batch === key && stillFree(a, x) > 0);
        return (
          <div key={side} className="space-y-3">
            <h2 className="section-title">{refund ? l("Khoản được hoàn", "What was refunded") : l("Phân bổ thanh toán", "What it pays")}{sides.length > 1 && ` · ${a.short || a.name}`}</h2>
            <div className="overflow-x-auto"><table className="table">
              <thead><tr><th>Ref</th><th>{l("Tàu", "Vessel")}</th><th className="!text-right">{refund ? l("Hoàn tiền", "Refund") : l("Thanh toán", "Paid")}</th></tr></thead>
              <tbody>{d.parts.map((x) => {
                const free = x.charge.key.startsWith("free"),
                  href = free ? "" : side === "IN" ? refHref(x.charge.ref, a.currency) : "/payable/bill/" + encodeURIComponent(x.charge.key),
                  open = loose.some((y) => "free" + y.id === x.charge.key);
                return (
                  <tr key={x.charge.key}>
                    <td>{free ? <>{x.charge.title}{can && open && <Link className="link block text-sm print:hidden" href={"/transactions/allocate/" + x.charge.key.slice(4)}>{l("Phân bổ vào Ref", "Give to Refs")}</Link>}</> : <><Link className="link font-medium" href={href}>{x.charge.ref || x.charge.title}</Link><div className="text-xs text-slate-500">{side === "IN" ? x.charge.title : x.charge.sub || x.charge.title}</div></>}</td>
                    <td>{x.charge.vessel || vesselOf.get(x.charge.ref) || "—"}</td>
                    <td className={`${num} font-medium`}>{money(refund ? -x.paid : x.paid)}</td>
                  </tr>
                );
              })}</tbody>
              <tfoot><tr className="font-semibold"><td colSpan={2}>{refund ? l("Tổng hoàn tiền", "Total refund") : l("Tổng thanh toán", "Total paid")}</td><td className={num}>{money(Math.abs(d.total))}</td></tr></tfoot>
            </table></div>
            {!slipView && loose.length > 0 && <p className="muted">{l("Phân bổ sau vẫn dùng giao dịch này, không tạo giao dịch thứ hai.", "Allocating later uses this same transaction; it doesn't create a second one.")}</p>}
          </div>
        );
      })}
      {salary && (
        <div className="space-y-3">
          <h2 className="section-title">{l("Phân bổ thanh toán", "What it pays")} · {monthName(salary.month, vi)}</h2>
          <div className="overflow-x-auto"><table className="table">
            <thead><tr><th>{l("Khoản", "What")}</th><th className="!text-right">{l("Thanh toán", "Paid")}</th></tr></thead>
            <tbody>
              {salary.salaryVnd !== 0 && <tr><td>{salary.salaryVnd < 0 ? l("Thu lại lương trả dư", "Overpaid salary taken back") : l("Lương & thưởng", "Salary & bonus")}</td><td className={num}>{money(salary.salaryVnd)}</td></tr>}
              {salary.expenseVnd !== 0 && <tr><td>{l("CTP & chi phí", "CTP & expenses")}</td><td className={num}>{money(salary.expenseVnd)}</td></tr>}
            </tbody>
            <tfoot><tr className="font-semibold"><td>{salary.salaryVnd + salary.expenseVnd < 0 ? l("Nhân viên hoàn trả", "Returned by the employee") : l("Tổng thanh toán", "Total paid")}</td><td className={num}>{money(m.amount)}</td></tr></tfoot>
          </table></div>
        </div>
      )}
      {repaid.length > 0 && (
        <div className="space-y-3">
          <h2 className="section-title">{salary ? l("Chi phí đã hoàn", "Expenses repaid") : l("Phân bổ thanh toán", "What it pays")}</h2>
          <div className="overflow-x-auto"><table className="table"><thead><tr><th>Ref</th><th>{l("Chi phí", "Expense")}</th><th className="!text-right">{l("Thanh toán", "Paid")}</th></tr></thead><tbody>{repaid.map((e) => <tr key={e.id}><td>{chargedText(e, vi)}</td><td><Link className="link font-medium" href={"/expenses/" + e.id}>{e.ref}</Link><div className="text-xs text-slate-500">{fmtDate(e.expenseDate)} · {e.title}</div></td><td className={num}>{money(e.amountVnd)}</td></tr>)}</tbody><tfoot><tr className="font-semibold"><td colSpan={2}>{l("Tổng thanh toán", "Total paid")}</td><td className={num}>{money(tidy(repaid.reduce((n, e) => n + e.amountVnd, 0), cur))}</td></tr></tfoot></table></div>
        </div>
      )}
      {m.source && !salary && m.type !== "REIMB" && <Link className="link print:hidden" href={m.source}>{m.type === "COMPANY" ? l("Xem chi phí", "Open the expense") : l("Xem khoản tạm ứng và quyết toán", "Open the advance and its settlement")}</Link>}

      {!slipView && sides.map(({ side, a, d }) => (
        <div key={side} className="space-y-3">
          <h2 className="section-title">{l("Cập nhật công nợ", "Change in what is owed")}{sides.length > 1 && ` · ${a.short || a.name}`}</h2>
          <dl className={`space-y-3 ${box}`}>
            {line(l("Công nợ trước giao dịch", "Owed before"), money(d.before))}
            {line(refund ? l("Hoàn tiền lần này", "This refund") : l("Thanh toán lần này", "This payment"), (d.total < 0 ? "+" : "−") + money(Math.abs(d.total)), refund ? "" : good)}
            {end(d.after < 0 ? l("Dư sau giao dịch", "Credit after") : l("Công nợ sau giao dịch", "Owed after"), Math.abs(d.after), d.after > 0 ? owed.OUT : good)}
          </dl>
        </div>
      ))}
      {month && at >= 0 && (
        <div className="space-y-3">
          <h2 className="section-title">{l("Cập nhật số dư kỳ lương", "Change in the payroll balance")}</h2>
          <dl className={`space-y-3 ${box}`}>
            {line(l("Còn phải trả trước giao dịch", "To pay before"), money(month.left + later + month.history[at].amount))}
            {line(m.dir === "in" ? l("Nhân viên hoàn trả", "Returned by the employee") : l("Thanh toán lần này", "This payment"), (month.history[at].amount < 0 ? "+" : "−") + money(Math.abs(month.history[at].amount)), good)}
            {end(month.left + later < 0 ? l("Cần quyết toán lại", "To settle") : l("Còn phải trả sau giao dịch", "To pay after"), Math.abs(month.left + later), month.left + later < 0 ? owed.IN : month.left + later ? owed.OUT : good)}
          </dl>
          <Link className="link print:hidden" href={m.source ?? "/payroll"}>{l("Xem bảng lương của nhân viên", "Open the employee's payroll")}</Link>
        </div>
      )}
      {adv && spent && (
        <div className="space-y-3">
          <h2 className="section-title">{l("Tình trạng tạm ứng", "The advance now")} · {adv.ref}</h2>
          <dl className={`space-y-3 ${box}`}>
            {line(l("Đã tạm ứng", "Advanced"), money(spent.issued))}
            {spent.applied > 0 && line(l("Chi phí đã duyệt", "Approved expenses"), "−" + money(spent.applied))}
            {adv.refundedVnd > 0 && line(l("Nhân viên đã hoàn trả", "Returned"), "−" + money(adv.refundedVnd))}
            {adv.extraPaidVnd > 0 && line(l("Công ty đã chi bù", "Topped up"), "+" + money(adv.extraPaidVnd))}
            {end(spent.balance < 0 ? l("Công ty còn phải chi bù", "Still to top up") : l("Nhân viên còn giữ", "Still held"), Math.abs(spent.balance), spent.balance ? owed.OUT : good)}
          </dl>
        </div>
      )}
      {dueNow !== null && <dl className={box}>{line(l("Chi phí còn phải hoàn cho nhân viên hiện nay", "Expenses still owed to the employee now"), money(dueNow), dueNow ? owed.OUT : good)}</dl>}

      {m.type === "COMPANY" ? <Receipts /> : <LedgerFiles vi={vi} files={files} title={l("Chứng từ", "Documents")} />}

      <dl className="border-t border-slate-200 pt-2 dark:border-slate-700">
        {!slipView && fact(confirmed ? l("Người xác nhận", "Confirmed by") : l("Người ghi nhận", "Recorded by"), [reviewer, confirmed ? fmtStamp(confirmed.reviewedAt) : m.at && fmtStamp(new Date(m.at))].filter(Boolean).join(" · "))}
        {!slipView && confirmed && fact(l("Người gửi chứng từ", "Receipt sent by"), <Link className="link" href={"/transactions/" + confirmed.id}>{name(confirmed.submittedById)} · {fmtStamp(confirmed.createdAt)}</Link>)}
        {fact(l("Mã ngân hàng", "Bank reference"), m.bankRef && "#" + m.bankRef)}
        {!slipView && slip && fact(l("Người chuyển tiền trên chứng từ", "Sender on the receipt"), [slip.payer, slip.payerBank, slip.payerAccount && "•••• " + slip.payerAccount].filter(Boolean).join(" · "))}
        {!slipView && slip && fact(l("Người thụ hưởng trên chứng từ", "Payee on the receipt"), [slip.payee, slip.payeeBank, slip.payeeAccount && "•••• " + slip.payeeAccount].filter(Boolean).join(" · "))}
        {fact(l("Nội dung", "Description"), slip?.content || m.detail.split(" · ").filter((x) => x !== m.bankRef).join(" · "))}
        {!slipView && fact(l("Ghi chú kế toán", "Accounting's note"), confirmed?.reviewNote)}
      </dl>
      {!slipView && m.bank && (
        <div className="space-y-3 border-t border-slate-200 pt-5 dark:border-slate-700">
          <div className="row"><h2 className="section-title">{l("Đối soát ngân hàng", "Bank matching")}</h2><span className={`pill ${m.matched ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300" : "bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300"}`}>{m.matched ? l("Đã khớp", "Matched") : l("Chưa đối soát", "Not matched")}</span></div>
          {m.matched && <p className="muted">{[name(matchedBy?.matchedById), fmtStamp(matchedBy?.matchedAt)].filter(Boolean).join(" · ")}</p>}
          {can && books && <MoveDetails key={m.accountId + m.time} vi={vi} id={m.key} accounts={choices} cur={cur} accountId={m.accountId} time={m.time} matched={m.matched} fixed={m.dir === "internal"} />}
        </div>
      )}
      <div className="flex flex-wrap items-center justify-end gap-2 print:hidden">
        {can && m.removable && <RemoveLedger vi={vi} kind={salary ? "payroll" : refund ? "other" : m.dir === "in" ? "remittance" : sides.length ? "payment" : "other"} id={key} what={`${title}, ${money(m.amount)}`} back={salary && m.source ? m.source : back} />}
        {(m.type === "VENDOR" || m.type === "VENDOR_ADV") && payment && <Link className="btn" href={slipView ? "?" : "?view=slip"}>{slipView ? l("Xem công nợ trước / sau", "Show owed before / after") : l("Xem phiếu thanh toán", "Show payment slip")}</Link>}
        <PrintButton text={l("In", "Print")} />
      </div>
    </section>
  );

  function Receipts() {
    return (
      <div><h2 className="font-medium">{l("Chứng từ", "Documents")}</h2>{!receipts.length && <p className="muted">{l("Chưa có chứng từ", "No documents")}</p>}{receipts.map((f) => <a key={f.id} className="link block py-1 text-sm" href={"/api/receipts/" + f.id} target="_blank" rel="noreferrer">{f.fileName}</a>)}</div>
    );
  }
}
