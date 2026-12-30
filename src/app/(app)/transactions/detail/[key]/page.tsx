import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { db, t, first } from "@/db";
import { requireUser } from "@/lib/auth";
import { getLang } from "@/lib/i18n-server";
import { canApproveFinance, seesAllFinance } from "@/lib/financeServer";
import { accountHref, cash, refHref, tidy, type Account } from "@/lib/accounts";
import { loadPayables, loadReceivables } from "@/lib/accountsServer";
import { accountChoices } from "@/lib/books";
import { chargedText } from "@/lib/expenseText";
import { listExpenses } from "@/lib/expenseQueries";
import { fmtStamp } from "@/lib/dates";
import { fmtDate } from "@/lib/format";
import { MOVE_TYPE } from "@/lib/moveFilter";
import { loadMoves } from "@/lib/moves";
import { loadReports } from "@/lib/reportsMoney";
import { slipOf } from "@/lib/twins";
import { paymentDetail } from "@/lib/vendorLedger";
import { loadLedgerFiles } from "@/lib/vendorLedgerServer";
import { RemoveLedger } from "@/components/payable/EntryForm";
import { LedgerFiles } from "@/components/payable/LedgerFiles";
import { PrintButton } from "@/components/stock/PrintButton";
import { good, num, owed } from "@/components/finance/look";
import { MoveDetails } from "@/components/finance/MoveDetails";
import { signed, tone } from "@/components/finance/moveLook";

export const metadata = { title: "Chi tiết giao dịch" };

/** One confirmed transaction, whatever kind: what it was, the balance before and after, what it was given to, its documents. */
export default async function Page({ params, searchParams }: { params: Promise<{ key: string }>; searchParams: Promise<{ view?: string }> }) {
  const u = await requireUser();
  if (!seesAllFinance(u)) redirect("/dashboard");
  const vi = (await getLang()) === "vi",
    l = (a: string, b: string) => (vi ? a : b),
    key = decodeURIComponent((await params).key),
    slipView = (await searchParams).view === "slip";
  const { moves, books } = await loadMoves(u, vi),
    m = moves.find((x) => x.key === key);
  if (!m) notFound();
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
  const repaid = m.type === "REIMB" ? (await listExpenses(u)).filter((e) => e.reimbursementId === key) : [];
  const receipts = m.type === "COMPANY" ? await db.select({ id: t.expenseFiles.id, fileName: t.expenseFiles.fileName }).from(t.expenseFiles).where(eq(t.expenseFiles.expenseId, key)) : [];
  const by = sides[0]?.d.first.by || (m.type === "REIMB" ? name((await first(db.select({ by: t.reimbursements.createdById }).from(t.reimbursements).where(eq(t.reimbursements.id, key))))?.by) : "") || (m.removable ? name((await first(db.select({ by: t.payments.createdById }).from(t.payments).where(eq(t.payments.batch, key))))?.by) : "");
  const matchedBy = books?.details.get(key),
    toName = books?.accounts.find((a) => a.id === m.toAccountId)?.name,
    title = m.code || l("Giao dịch", "Transaction"),
    text = MOVE_TYPE[m.type][vi ? 0 : 1];
  const fact = (k: string, v: React.ReactNode) => v ? <div className="row items-start gap-4 border-b border-slate-100 py-2.5 text-sm dark:border-slate-800"><dt className="muted shrink-0">{k}</dt><dd className="min-w-0 break-words text-right font-medium">{v}</dd></div> : null;
  const whoLabel = m.dir === "in" ? l("Người chuyển", "Paid by") : l("Người nhận", "Paid to");
  const link = (a: Account, side: "IN" | "OUT") => (side === "IN" ? accountHref(a) : "/payable/" + encodeURIComponent(a.id));
  const back = sides[0] ? (sides[0].side === "IN" ? accountHref(sides[0].a, { tab: "remittance" }) : link(sides[0].a, "OUT") + "?tab=history") : "/transactions";

  return (
    <section className="card mx-auto max-w-4xl space-y-6">
      <div className="muted print:hidden"><Link className="link" href="/transactions">{l("Giao dịch", "Transactions")}</Link> / {title}</div>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div><h1 className="h1">{slipView ? l("Phiếu thanh toán", "Payment slip") : l("Chi tiết giao dịch", "Transaction")}</h1><p className="muted mt-1">{title}</p></div>
        <span className="pill bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300">{l("Đã xác nhận", "Confirmed")}</span>
      </div>
      <p className={`text-3xl font-bold tabular-nums ${tone(m.dir)}`}>{signed(m)}</p>

      <dl>
        {fact(l("Loại giao dịch", "Type"), text)}
        {fact(l("Ngày giao dịch", "Date"), [fmtDate(m.date) || "—", m.time].filter(Boolean).join(" · "))}
        {sides.length ? sides.map(({ side, a }) => <div key={side}>{fact(sides.length > 1 ? (side === "IN" ? l("Khách hàng", "Client") : "Vendor") : whoLabel, <Link className="link" href={link(a, side)}>{a.name}</Link>)}</div>) : fact(m.type === "INTERNAL" ? l("Từ → đến", "From → to") : whoLabel, m.source ? <Link className="link" href={m.source}>{m.who}</Link> : m.who)}
        {fact(l("Tài khoản", "Account"), [m.account, toName].filter(Boolean).join(" → ") || (m.dir === "direct" ? l("Không qua tài khoản công ty", "Not through a company account") : m.bank ? <span className="font-normal text-slate-500">{l("Chưa xác định", "Not set")}</span> : m.method))}
        {fact(l("Mã ngân hàng", "Bank reference"), m.bankRef && "#" + m.bankRef)}
        {!slipView && slip && fact(l("Người chuyển tiền trên chứng từ", "Sender on the receipt"), [slip.payer, slip.payerBank, slip.payerAccount && "•••• " + slip.payerAccount].filter(Boolean).join(" · "))}
        {!slipView && slip && fact(l("Người thụ hưởng trên chứng từ", "Payee on the receipt"), [slip.payee, slip.payeeBank, slip.payeeAccount && "•••• " + slip.payeeAccount].filter(Boolean).join(" · "))}
        {fact(l("Nội dung", "Description"), slip?.content || m.detail.split(" · ").filter((x) => x !== m.bankRef).join(" · "))}
        {!slipView && confirmed && fact(l("Người gửi chứng từ", "Receipt sent by"), <Link className="link" href={"/transactions/" + confirmed.id}>{name(confirmed.submittedById)} · {fmtStamp(confirmed.createdAt)}</Link>)}
        {!slipView && fact(confirmed ? l("Kế toán xác nhận", "Confirmed by") : l("Người ghi nhận", "Recorded by"), confirmed ? [name(confirmed.reviewedById), fmtStamp(confirmed.reviewedAt)].filter(Boolean).join(" · ") : [by, m.at && fmtStamp(new Date(m.at))].filter(Boolean).join(" · "))}
        {!slipView && fact(l("Ghi chú kế toán", "Accounting's note"), confirmed?.reviewNote)}
      </dl>

      {!slipView && sides.map(({ side, a, d }) => (
        <div key={side} className="space-y-3">
          <h2 className="section-title">{l("Biến động công nợ", "Change in what is owed")}{sides.length > 1 && ` · ${a.short || a.name}`}</h2>
          <dl className="space-y-3 rounded-xl bg-slate-50 p-4 dark:bg-slate-950">
            <div className="row"><dt>{l("Trước thanh toán", "Before")}</dt><dd className="tabular-nums">{money(d.before)}</dd></div>
            <div className="row"><dt>{l("Thanh toán", "Payment")}</dt><dd className={`font-semibold tabular-nums ${good}`}>−{money(d.total)}</dd></div>
            <div className="row border-t border-slate-200 pt-3 font-semibold dark:border-slate-700"><dt>{d.after < 0 ? l("Dư sau thanh toán", "Credit after") : l("Sau thanh toán", "After")}</dt><dd className={`text-lg font-bold tabular-nums ${d.after > 0 ? owed.OUT : good}`}>{money(Math.abs(d.after))}</dd></div>
          </dl>
        </div>
      ))}
      {sides.map(({ side, a, d }) => {
        const loose = a.paid.filter((x) => x.batch === key && x.free);
        return (
          <div key={side} className="space-y-3">
            <h2 className="section-title">{l("Chi tiết phân bổ", "What it was given to")}{sides.length > 1 && ` · ${a.short || a.name}`}</h2>
            <div className="overflow-x-auto"><table className="table">
              <thead><tr><th>Ref</th>{!slipView && <th className="!text-right">{l("Trước", "Before")}</th>}<th className="!text-right">{l("Đã thanh toán", "Paid")}</th>{!slipView && <th className="!text-right">{l("Còn lại", "Left")}</th>}</tr></thead>
              <tbody>{d.parts.map((x) => {
                const free = x.charge.key.startsWith("free"),
                  href = free ? "" : side === "IN" ? refHref(x.charge.ref, a.currency) : "/payable/bill/" + encodeURIComponent(x.charge.key),
                  known = !free && !x.charge.noTa;
                return (
                  <tr key={x.charge.key}>
                    <td>{free ? <>{x.charge.title}{can && <Link className="link block text-sm print:hidden" href={"/transactions/allocate/" + x.charge.key.slice(4)}>{l("Phân bổ vào Ref", "Give to Refs")}</Link>}</> : <><Link className="link font-medium" href={href}>{x.charge.ref || x.charge.title}</Link><div className="text-xs text-slate-500">{[x.charge.vessel, side === "IN" ? x.charge.title : x.charge.sub || x.charge.title].filter(Boolean).join(" · ")}</div></>}</td>
                    {!slipView && <td className={num}>{known ? money(x.before) : "—"}</td>}<td className={`${num} font-medium`}>{money(x.paid)}</td>{!slipView && <td className={num}>{known ? money(x.left) : "—"}</td>}
                  </tr>
                );
              })}</tbody>
              <tfoot><tr className="font-semibold"><td>{l("Tổng", "Total")}</td>{!slipView && <td />}<td className={num}>{money(d.total)}</td>{!slipView && <td />}</tr></tfoot>
            </table></div>
            {!slipView && loose.length > 0 && <p className="muted">{l("Phân bổ sau vẫn dùng giao dịch này, không tạo giao dịch thứ hai.", "Allocating later uses this same transaction; it doesn't create a second one.")}</p>}
          </div>
        );
      })}
      {repaid.length > 0 && (
        <div className="space-y-3">
          <h2 className="section-title">{l("Chi phí đã hoàn", "Expenses repaid")}</h2>
          <div className="overflow-x-auto"><table className="table"><thead><tr><th>{l("Chi phí", "Expense")}</th><th>Ref</th><th className="!text-right">{l("Số tiền", "Amount")}</th></tr></thead><tbody>{repaid.map((e) => <tr key={e.id}><td><Link className="link font-medium" href={"/expenses/" + e.id}>{e.ref}</Link><div className="text-xs text-slate-500">{fmtDate(e.expenseDate)} · {e.title}</div></td><td>{chargedText(e, vi)}</td><td className={num}>{money(e.amountVnd)}</td></tr>)}</tbody><tfoot><tr className="font-semibold"><td colSpan={2}>{l("Tổng", "Total")}</td><td className={num}>{money(tidy(repaid.reduce((n, e) => n + e.amountVnd, 0), cur))}</td></tr></tfoot></table></div>
        </div>
      )}
      {m.source && m.type !== "REIMB" && <Link className="link print:hidden" href={m.source}>{m.type === "COMPANY" ? l("Xem chi phí", "Open the expense") : l("Xem khoản tạm ứng và quyết toán", "Open the advance and its settlement")}</Link>}

      {m.type === "COMPANY" ? <Receipts /> : <LedgerFiles vi={vi} files={files} title={l("Chứng từ chuyển khoản", "Transfer documents")} />}
      {!slipView && m.bank && (
        <div className="space-y-3 border-t border-slate-200 pt-5 dark:border-slate-700">
          <div className="row"><h2 className="section-title">{l("Đối soát ngân hàng", "Bank matching")}</h2><span className={`pill ${m.matched ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300" : "bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300"}`}>{m.matched ? l("Đã khớp", "Matched") : l("Chưa đối soát", "Not matched")}</span></div>
          {m.matched && <p className="muted">{[name(matchedBy?.matchedById), fmtStamp(matchedBy?.matchedAt)].filter(Boolean).join(" · ")}</p>}
          {can && books && <MoveDetails key={m.accountId + m.time} vi={vi} id={m.key} accounts={choices} cur={cur} accountId={m.accountId} time={m.time} matched={m.matched} fixed={m.dir === "internal"} />}
        </div>
      )}
      <div className="flex flex-wrap items-center justify-end gap-2 print:hidden">
        {can && m.removable && <RemoveLedger vi={vi} kind={m.dir === "in" ? "remittance" : sides.length ? "payment" : "other"} id={key} what={`${title}, ${money(m.amount)}`} back={back} />}
        {m.type === "VENDOR" && payment && <Link className="btn" href={slipView ? "?" : "?view=slip"}>{slipView ? l("Xem công nợ trước / sau", "Show owed before / after") : l("Xem phiếu thanh toán", "Show payment slip")}</Link>}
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
