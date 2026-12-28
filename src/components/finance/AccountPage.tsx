import Link from "next/link";
import { notFound } from "next/navigation";
import { accountHref, cash, movements, statement, type Side } from "@/lib/accounts";
import { loadPayables, loadReceivables } from "@/lib/accountsServer";
import type { CurrentUser } from "@/lib/auth";
import { expenseFormData } from "@/lib/expenseOptions";
import { canApproveFinance } from "@/lib/financeServer";
import { fmtDate, todayIso } from "@/lib/format";
import type { Lang } from "@/lib/i18n";
import { loadPayments } from "@/lib/paymentsServer";
import { ExpenseButton } from "../ExpenseForm";
import { PrintButton } from "../stock/PrintButton";
import { NotReady, PaidTable, Tabs, accountNames, good, num, owed, payersOf } from "./kit";
import { PaymentButton } from "./PaymentDialog";

export type AccountQuery = { cur?: string; tab?: string; from?: string; to?: string };
const isDay = (v?: string) => !!v && /^\d{4}-\d{2}-\d{2}$/.test(v);

/** Financial account of one client (Phải thu) or supplier (Phải trả). */
export async function AccountPage({ side, id, u, lang, sp, partner }: { side: Side; id: string; u: CurrentUser; lang: Lang; sp: AccountQuery; /** from the directory, when nothing is recorded for them yet */ partner?: { name: string; profile: string } }) {
  const vi = lang === "vi",
    l = (a: string, b: string) => (vi ? a : b);
  const [data, payments] = await Promise.all([side === "IN" ? loadReceivables(u, vi) : loadPayables(u, vi), loadPayments()]);
  const mine = data.accounts.filter((a) => a.id === id);
  const root = side === "IN" ? "/receivable" : "/payable",
    rootName = side === "IN" ? l("Phải thu", "Accounts receivable") : l("Phải trả", "Accounts payable");
  const a = mine.find((x) => x.currency === sp.cur) ?? mine[0];
  const canPay = canApproveFinance(u) && data.ready;
  const waiting = "waiting" in data ? ((data as { waiting: Map<string, number> }).waiting.get(id) ?? 0) : 0;
  const addBill = side === "OUT" && <ExpenseButton lang={lang} data={await expenseFormData(u, lang)} supplier={a?.short || a?.name || partner?.name} label={l("+ Thêm giao dịch", "+ Add bill")} className="btn" />;
  const crumbs = (name: string) => (
    <div className="muted print:hidden">
      {l("Tài chính & Kế toán", "Finance & accounting")} / <Link className="link" href={root}>{rootName}</Link> / {name}
    </div>
  );
  if (!a) {
    if (!partner) notFound();
    return (
      <section className="card space-y-4">
        {crumbs(partner.name)}
        <div className="row">
          <h1 className="h1">{partner.name}</h1>
          <div className="flex gap-2">{addBill}<Link className="btn" href={partner.profile}>{l("Xem hồ sơ", "Open profile")}</Link></div>
        </div>
        <p className="muted">{l("Chưa có công nợ nào.", "Nothing is owed yet.")}{waiting > 0 && " " + l(`${waiting} chi phí đang chờ duyệt.`, `${waiting} expenses are waiting for approval.`)}</p>
      </section>
    );
  }
  const tab = ["ledger", "statement"].includes(sp.tab ?? "") ? sp.tab! : "refs";
  const today = todayIso();
  const from = isDay(sp.from) ? sp.from! : today.slice(0, 4) + "-01-01",
    to = isDay(sp.to) ? sp.to! : today;
  const m = (n: number) => cash(n, a.currency, vi);
  const firstTab = side === "IN" ? l("Công nợ theo Ref", "Owed by job") : l("Công nợ theo hóa đơn", "Owed by bill");
  const owes = a.left > 0 ? owed[side] : a.left < 0 ? good : "";
  const exportHref = (what: string) => `/api/finance-export?${new URLSearchParams({ what, side, id: a.id, cur: a.currency, from, to })}`;
  const st = tab === "statement" ? statement(a, from, to) : null;

  return (
    <section className="card space-y-5">
      {crumbs(a.short || a.name)}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="h1 break-words">{a.name}</h1>
          <p className="muted">{[a.short !== a.name && a.short, a.currency].filter(Boolean).join(" · ")}</p>
          {mine.length > 1 && (
            <div className="mt-2 flex gap-2 print:hidden">
              {mine.map((x) => <Link key={x.currency} className={x === a ? "chip-active" : "chip"} href={accountHref(side, x, tab === "refs" ? {} : { tab })}>{x.currency}</Link>)}
            </div>
          )}
        </div>
        <div className="flex flex-wrap gap-2 print:hidden">
          {a.profile && <Link className="btn" href={a.profile}>{l("Xem hồ sơ", "Open profile")}</Link>}
          {canPay && payersOf([a]).length > 0 && (
            <PaymentButton vi={vi} modes={[side]} payers={{ [side]: payersOf([a]) }} accounts={accountNames(payments)} today={today} label={side === "IN" ? l("+ Ghi nhận thanh toán", "+ Record payment") : l("+ Thanh toán", "+ Pay")} />
          )}
        </div>
      </div>
      {!data.ready && <NotReady vi={vi} />}
      <dl className="grid gap-4 border-b border-slate-200 pb-5 dark:border-slate-700 sm:grid-cols-3">
        {[
          [l("Tổng phát sinh", "Total charged"), m(a.total), ""],
          [l("Đã thanh toán", "Paid"), m(a.got), good],
          [side === "IN" ? l("Còn phải thu", "Still owed to us") : l("Còn phải trả", "Still to pay"), m(a.left), owes],
        ].map(([k, v, cls]) => (
          <div key={k}>
            <dt className="muted">{k}</dt>
            <dd className={`text-xl font-bold tabular-nums ${cls}`}>{v}</dd>
          </div>
        ))}
      </dl>
      <Tabs at={tab} items={[["refs", firstTab, accountHref(side, a)], ["ledger", l("Sổ công nợ", "Ledger"), accountHref(side, a, { tab: "ledger" })], ["statement", l("Sao kê", "Statement"), accountHref(side, a, { tab: "statement" })]]} />

      {tab === "refs" && (
        <>
          <div className="row">
            <h2 className="section-title">{firstTab}</h2>
            <div className="flex items-center gap-3">
              <span className="muted">{side === "IN" ? l(`${a.open} Ref còn nợ`, `${a.open} jobs still owe`) : l(`${a.open} khoản còn nợ`, `${a.open} bills left`)}</span>
              {addBill}
            </div>
          </div>
          {waiting > 0 && <p className="notice">{l(`${waiting} chi phí của nhà cung cấp này đang chờ duyệt, chưa tính vào công nợ.`, `${waiting} expenses of this supplier are waiting for approval and not counted yet.`)}</p>}
          <div className="overflow-x-auto">
            <table className="table">
              <thead>
                <tr>
                  {side === "IN" ? <th>{l("Ref / Tàu", "Job / Vessel")}</th> : <><th>{l("Ngày / Nội dung", "Date / What")}</th><th>Ref</th></>}
                  {[side === "IN" ? l("Phát sinh", "Charged") : l("Tổng tiền", "Total"), side === "IN" ? l("Đã thu", "Received") : l("Đã trả", "Paid"), l("Còn lại", "Left")].map((h) => <th key={h} className="!text-right">{h}</th>)}
                </tr>
              </thead>
              <tbody>
                {a.charges.map((c) => (
                  <tr key={c.key}>
                    {side === "IN" ? (
                      <td>
                        {c.href ? <Link className="link font-medium" href={c.href}>{c.ref}</Link> : c.ref}
                        <div className="text-xs text-slate-500">{c.sub} · {c.title}</div>
                        {c.notes.map((n) => <div key={n} className="text-xs text-amber-700 dark:text-amber-400">{n}</div>)}
                      </td>
                    ) : (
                      <>
                        <td>
                          <div className="text-xs text-slate-500">{fmtDate(c.date)} · {c.title}</div>
                          <Link className="link" href={"/payable/bill/" + encodeURIComponent(c.key)}>{c.sub || c.title}</Link>
                          {c.notes.map((n) => <div key={n} className="text-xs text-amber-700 dark:text-amber-400">{n}</div>)}
                        </td>
                        <td>{c.ref}</td>
                      </>
                    )}
                    <td className={num}>{c.noTa ? <span className="text-slate-500">{l("Chưa có TA", "No TA yet")}</span> : m(c.amount)}</td>
                    <td className={num}>{m(c.paid)}</td>
                    <td className={`${num} font-semibold ${c.left > 0 ? owed[side] : c.left < 0 ? good : ""}`}>{c.left < 0 ? `${l("Dư", "Credit")} ${m(-c.left)}` : m(c.left)}</td>
                  </tr>
                ))}
                <tr className="font-bold">
                  <td colSpan={side === "IN" ? 1 : 2}>{l("Tổng cộng", "Total")}</td>
                  <td className={num}>{m(a.total)}</td>
                  <td className={num}>{m(a.got)}</td>
                  <td className={num}>{m(a.left)}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </>
      )}

      {tab === "ledger" && (
        <>
          <div>
            <h2 className="section-title">{l("Sổ công nợ", "Ledger")}</h2>
            <p className="muted">{l("Mọi khoản phát sinh và thanh toán theo ngày, kèm số dư sau mỗi khoản.", "Every charge and payment by date, with the balance after each.")}</p>
          </div>
          <Movements rows={movements(a)} vi={vi} m={m} />
          <h2 className="section-title">{side === "IN" ? l("Lịch sử thanh toán", "Payment history") : l("Lịch sử thanh toán", "Payment history")}</h2>
          <PaidTable accounts={[a]} vi={vi} canPay={canPay} side={side} showName={false} />
        </>
      )}

      {st && (
        <>
          <form className="flex flex-wrap items-end gap-3 print:hidden">
            <input type="hidden" name="cur" value={a.currency} />
            <input type="hidden" name="tab" value="statement" />
            <label className="text-sm">{l("Từ ngày", "From")}<input type="date" name="from" defaultValue={from} className="input dark:[color-scheme:dark]" /></label>
            <label className="text-sm">{l("Đến ngày", "To")}<input type="date" name="to" defaultValue={to} className="input dark:[color-scheme:dark]" /></label>
            <button className="btn">{l("Xem", "Show")}</button>
            <span className="ml-auto flex gap-2">
              <a className="btn" href={exportHref("statement")}>{l("Xuất Excel", "Export to Excel")}</a>
              <PrintButton text={l("In", "Print")} />
            </span>
          </form>
          <h2 className="section-title">{l("Sao kê công nợ", "Statement of account")} · {fmtDate(from)} – {fmtDate(to)}</h2>
          <Movements rows={st.rows} vi={vi} m={m} opening={st.opening} totals={st} />
        </>
      )}
    </section>
  );
}

function Movements({ rows, vi, m, opening, totals }: { rows: ReturnType<typeof movements>; vi: boolean; m: (n: number) => string; opening?: number; totals?: { charged: number; paid: number; closing: number } }) {
  const l = (a: string, b: string) => (vi ? a : b);
  return (
    <div className="overflow-x-auto">
      <table className="table">
        <thead>
          <tr>
            <th>{l("Ngày", "Date")}</th>
            <th>Ref</th>
            <th>{l("Nội dung", "Description")}</th>
            {[l("Phát sinh", "Charged"), l("Thanh toán", "Paid"), l("Số dư", "Balance")].map((h) => <th key={h} className="!text-right">{h}</th>)}
          </tr>
        </thead>
        <tbody>
          {opening !== undefined && <tr className="font-semibold"><td colSpan={5}>{l("Số dư đầu kỳ", "Opening balance")}</td><td className={num}>{m(opening)}</td></tr>}
          {rows.map((r) => (
            <tr key={r.key}>
              <td className="whitespace-nowrap">{fmtDate(r.date) || "—"}</td>
              <td className="whitespace-nowrap">{r.ref}</td>
              <td>{r.text || "—"}</td>
              <td className={num}>{r.charge ? m(r.charge) : ""}</td>
              <td className={`${num} ${good}`}>{r.paid ? m(r.paid) : ""}</td>
              <td className={num}>{m(r.balance)}</td>
            </tr>
          ))}
          {!rows.length && <tr><td colSpan={6} className="py-6 text-center text-slate-500">{l("Không có phát sinh", "Nothing in this period")}</td></tr>}
          {totals && <tr className="font-bold"><td colSpan={3}>{l("Số dư cuối kỳ", "Closing balance")}</td><td className={num}>{m(totals.charged)}</td><td className={num}>{m(totals.paid)}</td><td className={num}>{m(totals.closing)}</td></tr>}
        </tbody>
      </table>
    </div>
  );
}
