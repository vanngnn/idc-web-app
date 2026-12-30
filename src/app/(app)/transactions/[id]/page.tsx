import Link from "next/link";
import { notFound } from "next/navigation";
import { and, eq, inArray, isNull } from "drizzle-orm";
import { db, t } from "@/db";
import { requireUser, type CurrentUser } from "@/lib/auth";
import { getLang } from "@/lib/i18n-server";
import { advanceBalance, canApproveFinance, seesAllFinance } from "@/lib/financeServer";
import { cash, debtsOf } from "@/lib/accounts";
import { loadPayables, loadReceivables } from "@/lib/accountsServer";
import { accountChoices } from "@/lib/books";
import { fmtStamp } from "@/lib/dates";
import { moveHref } from "@/lib/moveFilter";
import { loadMoves } from "@/lib/moves";
import { clientChoices } from "@/lib/payForms";
import { loadReports, type MoneyReport } from "@/lib/reportsMoney";
import { reportRefs } from "@/lib/reportRefs";
import { REPORT_STATUS, isPdf, type Slip } from "@/lib/reportStatus";
import { fmtDate, todayIso } from "@/lib/format";
import { slipOf, twinFinder } from "@/lib/twins";
import { plainText } from "@/lib/vendorCosts";
import { loadLedgerFiles } from "@/lib/vendorLedgerServer";
import { loadVendors } from "@/lib/vendorServer";
import { findVendor } from "@/lib/vendors";
import { weekFrom, weekName } from "@/lib/weekReport";
import { loadReportWeeks, reportWeek } from "@/lib/weekReportServer";
import { ReportForm } from "@/components/finance/ReportForm";
import { ReviewForm, type Payee } from "@/components/finance/ReviewForm";
import { Evidence } from "@/components/finance/SlipFields";
import { monthName, stepMonth } from "@/lib/payroll";
import { leftOn, paidParts } from "@/lib/payrollBooks";
import { payrollMonth } from "@/lib/payrollServer";
import { refundParties } from "@/lib/refunds";
import { TwinBox } from "@/components/finance/TwinBox";

export const metadata = { title: "Giao dịch" };

/** A receipt someone sent: accounting decides on it, its sender follows it and can complete it. */
export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ sent?: string; edit?: string }> }) {
  const u = await requireUser(),
    vi = (await getLang()) === "vi",
    l = (a: string, b: string) => (vi ? a : b);
  const id = (await params).id,
    sp = await searchParams;
  const reports = (await loadReports()) ?? [],
    r = reports.find((x) => x.id === id),
    own = r?.submittedById === u.id;
  if (!r || (!own && !(r.kind === "SALARY" ? canApproveFinance(u) : seesAllFinance(u)))) notFound();
  const [files, users] = await Promise.all([loadLedgerFiles("sub:" + id), db.select({ id: t.users.id, n: t.users.fullName }).from(t.users)]);
  const names = new Map(users.map((x) => [x.id, x.n])),
    name = (x: string | null) => names.get(x ?? "") ?? "—",
    s = REPORT_STATUS[r.status],
    can = canApproveFinance(u) && r.status === "PENDING" && !sp.edit,
    open = own && (r.status === "PENDING" || r.status === "MORE"),
    editing = open && (r.status === "MORE" || !!sp.edit),
    slip = slipOf(r),
    asSent = slipOf({ ...r, checked: null });
  const twins = can && !r.notDuplicate ? (await twinFinder(reports, (await loadMoves(u, vi)).moves, name, vi))(r, slip) : [];
  const line = (k: string, v: React.ReactNode, strong = false) => v && <div><dt className="muted">{k}</dt><dd className={`break-words ${strong ? "font-semibold" : ""}`}>{v}</dd></div>;
  const party = (n: string, bank: string, last: string) => [n, bank, last && "•••• " + last].filter(Boolean).join(" · ");
  const result = r.batch && seesAllFinance(u) ? (r.batch.startsWith("sub:") ? "/transactions/" + r.batch.slice(4) : r.status === "CONFIRMED" || r.status === "DUPLICATE" ? moveHref({ key: r.batch }) : "") : "";
  const shown = r.status === "PENDING" || r.status === "MORE" ? asSent : slip;
  const evidence = <Evidence vi={vi} files={files.map((f) => ({ url: "/api/ledger-files/" + f.id, name: f.fileName, pdf: isPdf(f.fileName) }))} />;
  return (
    <section className={`card mx-auto space-y-5 ${can || editing ? "max-w-6xl" : "max-w-4xl"}`}>
      <div className="muted"><Link className="link" href="/transactions">{l("Giao dịch", "Transactions")}</Link> / <Link className="link" href="/transactions?tab=pending">{l("Chờ xác nhận", "To confirm")}</Link></div>
      <div className="flex items-start justify-between gap-3"><h1 className="h1">{can ? l("Xác nhận giao dịch", "Confirm a transaction") : l("Chứng từ thanh toán", "Payment receipt")}</h1><span className={`pill ${s[2]}`}>{s[vi ? 0 : 1]}</span></div>
      {sp.sent && own && r.status === "PENDING" && <p className="notice">{l("Đã gửi kế toán. Bạn sẽ thấy kết quả ở đây.", "Sent to accounting. You'll see the outcome here.")}</p>}
      {r.reviewNote && <p className={r.status === "REJECTED" ? "error" : "notice"}>{l("Kế toán", "Accounting")}: {r.reviewNote}</p>}
      {result && <p className="notice">{r.status === "DUPLICATE" ? l("Chứng từ này đã được gắn vào một giao dịch có sẵn, công nợ không thay đổi.", "This receipt was added to an existing transaction; no balance changed.") : l("Đã ghi vào Sổ giao dịch.", "Recorded in the ledger.")} <Link className="underline" href={result}>{l("Xem giao dịch", "Open the transaction")}</Link></p>}
      {twins.length > 0 && <TwinBox vi={vi} id={r.id} sender={name(r.submittedById)} slip={slip} twins={twins} />}
      {editing ? (
        <ReportForm vi={vi} id={r.id} refs={await reportRefs(u)} filed={files} start={{ slip: asSent, refs: (r.refText ?? "").split(", ").filter(Boolean), note: r.note ?? "" }} />
      ) : (
        <div className="grid items-start gap-6 md:grid-cols-2">
          <div className={can ? "space-y-4" : "contents"}>
            {evidence}
            <div className="space-y-4">
              <div className="rounded-xl bg-sky-700 p-4 text-white"><div className="text-sm">{[shown.payerBank || shown.payeeBank, shown.bankRef && "#" + shown.bankRef].filter(Boolean).join(" · ") || l("Chuyển khoản", "Bank transfer")}</div><div className="mt-1 text-2xl font-bold tabular-nums">{shown.amount ? cash(shown.amount, shown.currency) : l("Chưa đọc được số tiền", "Amount not readable")}</div></div>
              <dl className="space-y-3 text-sm">
                {line(l("Người thụ hưởng", "Payee"), party(shown.payee, shown.payeeBank, shown.payeeAccount), true)}
                {line(l("Người chuyển tiền", "Sent by"), party(shown.payer, shown.payerBank, shown.payerAccount))}
                {line(l("Ngày · giờ", "Date · time"), [fmtDate(shown.date), shown.time].filter(Boolean).join(" · "))}
                {line(l("Nội dung chuyển khoản", "Transfer description"), shown.content)}
                {line(l("Ref liên quan", "Related Refs"), r.refText)}
                {line(l("Ghi chú", "Notes"), r.note)}
                {line(l("Người gửi chứng từ", "Receipt sent by"), `${name(r.submittedById)} · ${fmtStamp(r.createdAt)}`)}
                {r.reviewedById && r.status !== "PENDING" && line(l("Người xử lý", "Dealt with by"), [name(r.reviewedById), fmtStamp(r.reviewedAt)].filter(Boolean).join(" · "))}
              </dl>
              {open && <Link className="btn" href={`/transactions/${r.id}?edit=1`}>{l("Sửa thông tin đã gửi", "Change what I sent")}</Link>}
            </div>
          </div>
          {can && <Review u={u} vi={vi} r={r} slip={slip} />}
        </div>
      )}
    </section>
  );
}

async function Review({ u, vi, r, slip }: { u: CurrentUser; vi: boolean; r: MoneyReport; slip: Slip }) {
  const months = [0, -1, -2].map((n) => stepMonth((/^\d{4}-\d\d/.test(slip.date) ? slip.date : todayIso()).slice(0, 7), n));
  const [IN, OUT, customers, list, users, due, advances, weeks, accounts, refs, parts, payroll] = await Promise.all([
    loadReceivables(u, vi),
    loadPayables(u, vi),
    db.select().from(t.customers),
    loadVendors(),
    db.select({ id: t.users.id, n: t.users.fullName, active: t.users.active }).from(t.users),
    db.select().from(t.expenses).where(and(eq(t.expenses.paidBy, "EMPLOYEE"), eq(t.expenses.status, "APPROVED"), isNull(t.expenses.reimbursementId))),
    db.select().from(t.advances).where(inArray(t.advances.status, ["APPROVED", "ISSUED"])),
    loadReportWeeks(),
    accountChoices(),
    reportRefs(u),
    paidParts(),
    Promise.all(months.map((m) => payrollMonth(m, vi))),
  ]);
  const vendors = new Map<string, Payee>((list ?? []).map((v) => [v.id, { id: v.id, text: v.name, left: 0, debts: [] }]));
  for (const a of OUT.accounts) vendors.set(a.id, { id: a.id, text: a.name, left: a.left, debts: debtsOf(a) });
  const clients = clientChoices(IN.accounts, customers);
  const held = await Promise.all(advances.filter((a) => a.status === "ISSUED").map(async (a) => ({ a, b: await advanceBalance(a) })));
  const staff = users
    .map((x) => {
      const byWeek = Map.groupBy(due.filter((e) => e.employeeId === x.id).sort((a, b) => a.expenseDate.localeCompare(b.expenseDate)), (e) => reportWeek(e, weeks));
      return {
        id: x.id, name: x.n, active: x.active,
        weeks: [...byWeek].sort(([a], [b]) => a.localeCompare(b)).map(([k, own]) => { const w = weekFrom(k); return { name: w ? weekName(w, vi) : k, due: own.map((e) => ({ id: e.id, ref: e.ref, date: e.expenseDate, title: e.title, amount: leftOn(e, parts) })) }; }),
        approved: advances.filter((a) => a.status === "APPROVED" && a.employeeId === x.id).map((a) => ({ id: a.id, ref: a.ref, purpose: a.purpose, amount: a.amountVnd })),
        payroll: payroll.flatMap((p, i) => { const y = p.ready && p.rows.find((z) => z.id === x.id); return y ? [{ month: months[i], name: monthName(months[i], vi), listed: y.listed, left: y.left, salaryLeft: y.salaryLeft, expenseLeft: y.expenseLeft }] : []; }),
        open: held.filter(({ a }) => a.employeeId === x.id).map(({ a, b }) => ({ id: a.id, ref: a.ref, purpose: a.purpose, balance: b.balance, pending: b.pending })),
      };
    })
    .filter((x) => x.active || x.weeks.length || x.approved.length || x.open.length || x.payroll.length)
    .sort((a, b) => a.name.localeCompare(b.name, "vi"));

  // guessed from the names, accounts and Refs on the receipt, where names have no accents; accounting can change it
  const words = (x: string) => ` ${plainText(x).replace(/[^a-z0-9]+/g, " ").trim()} `,
    like = (key: string, ...of: (string | null)[]) => of.some((n) => { const k = words(n ?? ""); return key.trim().length > 4 && k.trim().length > 4 && (key.includes(k) || k.includes(key)); }),
    said = words([r.refText, slip.content, r.note].filter(Boolean).join(" ")),
    [payee, payer] = [words(slip.payee), words(slip.payer)],
    ours = (last: string, bank: string) => !!last && accounts.some((a) => a.last4 === last && (!bank || words(a.name + " ").includes(words(bank).trim()))),
    us = (key: string) => /\bindochina\b|\bidc\b/.test(key);
  const vendorId = (slip.payee && (findVendor(list ?? [], slip.payee)?.id ?? list?.find((v) => like(payee, v.name, v.shortName))?.id ?? [...vendors.values()].find((v) => like(payee, v.text))?.id)) || "",
    payingClient = customers.find((c) => c.id !== "pending-client" && like(payer, c.name, c.shortName))?.id ?? "",
    clientId = payingClient || (IN.accounts.find((a) => a.charges.some((c) => c.ref && said.includes(words(c.ref))))?.id ?? ""),
    employeeId = staff.find((x) => words(x.name) === payee || words(x.name) === payer)?.id ?? "",
    toUs = us(payee) || ours(slip.payeeAccount, slip.payeeBank),
    fromUs = us(payer) || ours(slip.payerAccount, slip.payerBank);
  const kind = toUs && fromUs ? "INTERNAL" : payingClient && vendorId && !fromUs ? "DIRECT" : employeeId && toUs ? "SETTLE" : toUs || (payingClient && !vendorId) || (!slip.payee && slip.payer && !fromUs) ? "CLIENT" : employeeId && !vendorId ? (/ (luong|thuong) /.test(words(slip.content)) && staff.find((x) => x.id === employeeId)?.payroll.length ? "SALARY" : "STAFF") : "VENDOR";
  return <ReviewForm vi={vi} id={r.id} slip={slip} start={{ kind, vendorId, clientId: clients.some((c) => c.id === clientId) ? clientId : "", employeeId }} vendors={[...vendors.values()].sort((a, b) => a.text.localeCompare(b.text, "vi"))} clients={clients} staff={staff} accounts={accounts} refs={refs} refunds={{ OUT: refundParties(OUT.accounts, "OUT", vi), IN: refundParties(IN.accounts, "IN", vi) }} />;
}
