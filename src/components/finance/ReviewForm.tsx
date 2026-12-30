"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CircleCheck } from "lucide-react";
import { confirmReport, returnReport, type Decision, type Kind } from "@/actions/moneyReports";
import { ADVANCE, FREE, cash, tidy, type Debt } from "@/lib/accounts";
import type { AccountChoice } from "@/lib/books";
import { fmtDate } from "@/lib/format";
import type { RefChoice } from "@/lib/reportRefs";
import type { Slip } from "@/lib/reportStatus";
import { Field, Modal } from "../Modal";
import { AccountSelect } from "./BankAccounts";
import { readAmount, writeAmount } from "./amount";
import { BeforeAfter, DebtPicker, pickedRows, pickedTotal, type Picked } from "./DebtPicker";
import { RefPicker } from "./RefPicker";
import type { Client } from "./RemittanceForm";
import type { RefundParty } from "@/lib/refunds";
import { RefundFields, refundCredit, type RefundChoice } from "./RefundDialog";
import { SlipFields } from "./SlipFields";

export type Payee = { id: string; text: string; left: number; debts: Debt[] };
export type Colleague = {
  id: string;
  name: string;
  /** approved expenses to repay, by weekly report */
  weeks: { name: string; due: { id: string; ref: string; date: string; title: string; amount: number }[] }[];
  /** approved, waiting to be paid out */
  approved: { id: string; ref: string; purpose: string; amount: number }[];
  /** paid out and not settled: positive is to be returned, negative was spent above it */
  open: { id: string; ref: string; purpose: string; balance: number; pending: number }[];
  /** recent payroll months */
  payroll: { month: string; name: string; listed: boolean; left: number; salaryLeft: number; expenseLeft: number }[];
};
type Side = "OUT" | "IN";
type How = "REF" | "TOTAL" | "ADVANCE";

/** Accounting checks the figures, says what a transfer was and what it settles. Nothing changes until this is confirmed. */
export function ReviewForm({ vi, id, start, slip, vendors, clients, staff, accounts, refs, refunds }: { vi: boolean; id: string; start: { kind: Kind; vendorId: string; clientId: string; employeeId: string }; slip: Slip; vendors: Payee[]; clients: Client[]; staff: Colleague[]; accounts: AccountChoice[]; refs: RefChoice[]; /** who can give money back or get it back */ refunds: Record<Side, RefundParty[]> }) {
  const l = (a: string, b: string) => (vi ? a : b);
  const router = useRouter();
  const [s, setS] = useState(slip),
    [kind, setKind] = useState<Kind>(start.kind),
    [vendorId, setVendorId] = useState(start.vendorId),
    [clientId, setClientId] = useState(start.clientId),
    [employeeId, setEmployeeId] = useState(start.employeeId),
    [how, setHow] = useState<Record<Side, How>>({ OUT: "REF", IN: "REF" }),
    [picked, setPicked] = useState<Record<Side, Picked>>({ OUT: {}, IN: {} }),
    [future, setFuture] = useState<Record<Side, string[]>>({ OUT: [], IN: [] }),
    [expenseIds, setExpenseIds] = useState<string[]>([]),
    [advanceId, setAdvanceId] = useState(""),
    [refund, setRefund] = useState<RefundChoice>({ accountId: "", source: "" }),
    [month, setMonth] = useState(""),
    [expensePart, setExpensePart] = useState<number | null>(null),
    [purpose, setPurpose] = useState(""),
    [accountId, setAccountId] = useState(() => (accounts.filter((a) => a.last4 && a.last4 === (start.kind === "CLIENT" ? slip.payeeAccount : slip.payerAccount))[0]?.id ?? "")),
    [toAccountId, setToAccountId] = useState(""),
    [note, setNote] = useState(""),
    [asking, setAsking] = useState<"" | "MORE" | "REJECTED">(""),
    [why, setWhy] = useState(""),
    [error, setError] = useState(""),
    [pending, go] = useTransition();
  const { amount, currency: cur } = s;
  const put = <K extends keyof Slip>(k: K, v: Slip[K]) => { setS((o) => ({ ...o, [k]: v })); if (k === "currency") setPicked({ OUT: {}, IN: {} }); };
  const vendor = vendors.find((v) => v.id === vendorId),
    client = clients.find((c) => c.id === clientId),
    person = staff.find((x) => x.id === employeeId);
  const sides: Side[] = kind === "VENDOR" ? ["OUT"] : kind === "CLIENT" ? ["IN"] : kind === "DIRECT" ? ["OUT", "IN"] : [];
  const account = (x: Side) => (x === "OUT" ? { id: vendorId, name: vendor?.text ?? "", left: vendor?.left ?? 0, debts: vendor?.debts ?? [] } : { id: clientId, name: client?.text ?? "", left: client?.accounts[cur]?.left ?? 0, debts: client?.accounts[cur]?.debts ?? [] });
  const chosen = (x: Side) => pickedTotal(picked[x], cur),
    rest = (x: Side) => tidy(amount - chosen(x), cur);
  /** what goes beyond everything owed is an advance */
  const above = (x: Side) => { const used = how[x] === "REF" ? chosen(x) : 0; return Math.max(0, tidy(amount - used - Math.max(0, account(x).left - used), cur)); };
  const due = person?.weeks.flatMap((w) => w.due) ?? [],
    repaid = due.filter((x) => expenseIds.includes(x.id)).reduce((n, x) => n + x.amount, 0),
    over = person?.open.filter((a) => a.balance < 0) ?? [],
    surplus = person?.open.filter((a) => a.balance > 0) ?? [];
  const wrongCur = cur !== "VND" && !["CLIENT", "CLIENT_BACK", "OTHER_IN", "OTHER_OUT", "INTERNAL"].includes(kind);
  const pay = person?.payroll.find((p) => p.month === month) ?? person?.payroll.find((p) => p.left > 0) ?? person?.payroll[0],
    // salary first, expenses with what is left of the transfer, unless accounting says otherwise
    toExpenses = pay ? Math.min(amount, expensePart ?? Math.min(pay.expenseLeft, Math.max(0, amount - Math.max(0, pay.salaryLeft)))) : 0,
    toSalary = amount - toExpenses;
  const back: Side | "" = kind === "VENDOR_BACK" ? "OUT" : kind === "CLIENT_BACK" ? "IN" : "",
    credit = back ? refundCredit(refunds[back], refund, cur) : undefined;
  const ready =
    amount > 0 && !!s.date && !wrongCur &&
    (kind === "STAFF" ? !!person && (advanceId ? -(over.find((a) => a.id === advanceId)?.balance ?? 0) === amount : repaid === amount)
      : back ? !!credit && amount <= credit.max
      : kind === "SALARY" ? !!pay && toExpenses <= pay.expenseLeft && (!toSalary || pay.listed)
      : kind === "ADVANCE" ? !!employeeId && (advanceId ? person?.approved.find((a) => a.id === advanceId)?.amount === amount : !!purpose.trim())
      : kind === "SETTLE" ? surplus.find((a) => a.id === advanceId)?.balance === amount
      : kind === "INTERNAL" ? !!accountId && !!toAccountId && accountId !== toAccountId
      : kind === "OTHER_IN" ? !!(purpose.trim() || s.payer)
      : kind === "OTHER_OUT" ? !!(purpose.trim() || s.payee)
      : sides.every((x) => account(x).id && (how[x] !== "REF" || (Object.keys(picked[x]).length > 0 && rest(x) >= 0))));
  const rowsOf = (x: Side) => {
    if (!sides.includes(x)) return [];
    if (how[x] === "TOTAL") return [{ key: FREE, amount }];
    if (how[x] === "ADVANCE") { const job = refs.find((r) => r.code === future[x][0]); return [{ key: job ? `${ADVANCE}:${job.id}` : ADVANCE, amount }]; }
    // what the Refs don't take stays on the account, to be given to a Ref later
    return [...pickedRows(picked[x]).filter((r) => r.amount), ...(rest(x) > 0 ? [{ key: FREE, amount: rest(x) }] : [])];
  };
  const run = (act: () => Promise<{ error?: string }>) => {
    setError("");
    go(async () => {
      const r = await act().catch(() => ({ error: l("Không lưu được, thử lại", "Couldn't save, try again") }));
      if (r.error) return setError(r.error);
      setAsking("");
      router.push("/transactions?tab=pending");
    });
  };
  const decision = (): Decision => ({ kind, slip: s, accountId, toAccountId, vendorId, vendorRows: rowsOf("OUT"), clientId, clientRows: rowsOf("IN"), employeeId, expenseIds: advanceId ? [] : expenseIds, refund, month: pay?.month ?? "", expensePart: toExpenses, left: pay?.left ?? 0, advanceId: ["STAFF", "ADVANCE", "SETTLE"].includes(kind) ? advanceId : "", purpose, note });
  const kinds: [Kind, string][] = [["VENDOR", l("Thanh toán Vendor", "Vendor payment")], ["CLIENT", l("Khách hàng thanh toán", "Client payment")], ["VENDOR_BACK", l("Vendor hoàn tiền", "Refund from a vendor")], ["CLIENT_BACK", l("Hoàn tiền khách hàng", "Refund to a client")], ["DIRECT", l("Khách hàng trả trực tiếp Vendor", "Client paid the vendor directly")], ["STAFF", l("Hoàn ứng nhân viên", "Staff reimbursement")], ["SALARY", l("Thanh toán lương nhân viên", "Employee pay")], ["ADVANCE", l("Tạm ứng nhân viên", "Staff advance")], ["SETTLE", l("Nhân viên hoàn trả tạm ứng", "Advance returned by an employee")], ["INTERNAL", l("Chuyển tiền nội bộ", "Internal transfer")], ["OTHER_IN", l("Thu khác", "Other income")], ["OTHER_OUT", l("Chi khác", "Other payment")]];
  const pickAccount = (x: Side, v: string) => { if (x === "OUT") setVendorId(v); else setClientId(v); setPicked({ ...picked, [x]: {} }); };
  const staffOf = kind === "ADVANCE" ? staff : staff.filter((x) => x.id === employeeId || (kind === "SALARY" ? x.payroll.length : kind === "SETTLE" ? x.open.some((a) => a.balance > 0) : x.weeks.length || x.open.some((a) => a.balance < 0)));
  const radio = (name: string, on: boolean, set: () => void, title: React.ReactNode, hint?: React.ReactNode) => <label className="flex items-start gap-3"><input type="radio" name={name} className="mt-1 h-4 w-4 shrink-0" checked={on} onChange={set} /><span className="min-w-0"><span className="font-medium">{title}</span>{hint && <span className="block text-xs text-slate-500">{hint}</span>}</span></label>;
  const short = (x: Side) => (x === "OUT" ? l("công nợ vendor", "what is owed to the vendor") : l("công nợ khách hàng", "what the client owes"));
  const advanceNote = (x: Side) => above(x) > 0 && account(x).id && <p className="notice">{l(`${cash(above(x), cur)} vượt ${short(x)} nên được ghi là trả trước, dùng cho các Ref sau.`, `${cash(above(x), cur)} is above ${short(x)}, so it is kept as an advance for later Refs.`)}</p>;

  return (
    <form className="min-w-0 space-y-5" onSubmit={(e) => { e.preventDefault(); run(() => confirmReport(id, decision())); }}>
      <label className="block"><span className="label">{l("Loại giao dịch", "Type of transaction")}</span><select className="input" value={kind} onChange={(e) => { setKind(e.target.value as Kind); setAdvanceId(""); setExpenseIds([]); setRefund({ accountId: "", source: "" }); setError(""); }}>{kinds.map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select></label>
      {kind !== "DIRECT" && (accounts.some((a) => a.currency === cur) ? <AccountSelect vi={vi} accounts={accounts} cur={cur} value={accountId} label={kind === "INTERNAL" ? l("Từ tài khoản", "From account") : undefined} onChange={setAccountId} /> : <p className="muted">{l(`Chưa có tài khoản ${cur} của công ty. Thêm ở mục Đối soát ngân hàng để ghi nhận tài khoản giao dịch.`, `No company ${cur} account yet. Add one under Bank matching to record which account was used.`)}</p>)}
      {kind === "INTERNAL" && <AccountSelect vi={vi} accounts={accounts} cur={cur} value={toAccountId} label={l("Đến tài khoản", "To account")} onChange={setToAccountId} />}
      {sides.map((x) => <label key={x} className="block"><span className="label">{x === "OUT" ? "Vendor" : l("Khách hàng", "Client")}</span><select className="input" value={x === "OUT" ? vendorId : clientId} onChange={(e) => pickAccount(x, e.target.value)}><option value="">{l("Chọn…", "Choose…")}</option>{(x === "OUT" ? vendors : clients).map((y) => <option key={y.id} value={y.id}>{y.text}</option>)}</select></label>)}
      {["STAFF", "SALARY", "ADVANCE", "SETTLE"].includes(kind) && <label className="block"><span className="label">{l("Nhân viên", "Employee")}</span><select className="input" value={employeeId} onChange={(e) => { setEmployeeId(e.target.value); setExpenseIds([]); setAdvanceId(""); setMonth(""); setExpensePart(null); }}><option value="">{l("Chọn…", "Choose…")}</option>{staffOf.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></label>}

      <details open={!slip.amount || !slip.date} className="rounded-xl border border-slate-200 p-4 dark:border-slate-700">
        <summary className="cursor-pointer"><span className="font-medium">{l("Thông tin đã kiểm tra", "Checked details")}</span><span className="mt-1 block text-lg font-bold tabular-nums">{amount ? cash(amount, cur) : l("Chưa có số tiền", "No amount yet")}</span><span className="muted">{[fmtDate(s.date) || l("chưa có ngày", "no date"), s.time, s.bankRef && "#" + s.bankRef].filter(Boolean).join(" · ")} · <span className="link">{l("sửa", "edit")}</span></span></summary>
        <div className="mt-4"><SlipFields vi={vi} f={s} put={put} strict /></div>
      </details>

      {wrongCur && <p className="error">{l("Công nợ vendor và nhân viên chỉ tính bằng VND.", "Vendors and employees are owed in VND only.")}</p>}
      {kind === "DIRECT" && <p className="notice">{l("Giảm công nợ của cả khách hàng và vendor. Không tính vào tổng thu, tổng chi vì tiền không qua tài khoản công ty.", "Lowers what the client owes and what the vendor is owed. Not counted in money in or out, as it never went through the company's account.")}</p>}
      {kind === "INTERNAL" && <p className="muted">{l("Không thay đổi công nợ và không tính vào tổng thu, tổng chi.", "Changes no balance and isn't counted in money in or out.")}</p>}
      {(kind === "OTHER_IN" || kind === "OTHER_OUT") && <Field label={l("Đối tượng / Nội dung", "Who or what for")}><input className="input" maxLength={200} value={purpose} placeholder={kind === "OTHER_IN" ? s.payer : s.payee} onChange={(e) => setPurpose(e.target.value)} /></Field>}

      {sides.map((x) => account(x).id && (
        <fieldset key={x} className="min-w-0 space-y-3 border-t border-slate-200 pt-5 dark:border-slate-700">
          <legend className="sr-only">{l("Phân bổ thanh toán", "What it pays")}</legend>
          <h2 className="section-title">{l("Phân bổ thanh toán", "What it pays")}{sides.length > 1 && ` · ${account(x).name}`}</h2>
          {radio("how" + x, how[x] === "REF", () => setHow({ ...how, [x]: "REF" }), l("Thanh toán theo Ref", "By Ref"), l("Chọn một hoặc nhiều Ref cụ thể.", "Choose one or more Refs."))}
          {radio("how" + x, how[x] === "TOTAL", () => setHow({ ...how, [x]: "TOTAL" }), l("Thanh toán công nợ tổng", "Against the total owed"), l("Giảm số dư ngay, chưa cần chọn Ref.", "Lowers the balance now, without a Ref."))}
          {radio("how" + x, how[x] === "ADVANCE", () => setHow({ ...how, [x]: "ADVANCE" }), l("Thanh toán trước", "In advance"), l("Chưa phát sinh công nợ. Dùng cho Ref sau, không tính là doanh thu hay chi phí.", "Nothing is owed yet. For a later Ref; not revenue or a cost."))}
          {how[x] === "REF" ? (
            <>
              <DebtPicker vi={vi} cur={cur} side={x} debts={account(x).debts} picked={picked[x]} onChange={(p) => setPicked({ ...picked, [x]: p })} max={amount} />
              <dl className="space-y-2 rounded-xl bg-slate-50 p-4 dark:bg-slate-950">
                <div className="row"><dt>{l("Số tiền giao dịch", "Transaction")}</dt><dd className="tabular-nums">{cash(amount, cur)}</dd></div>
                <div className="row font-semibold"><dt>{l("Tổng đã chọn", "Chosen")}</dt><dd className="tabular-nums">{cash(chosen(x), cur)}</dd></div>
                {amount > 0 && rest(x) === 0 ? <span className="pill inline-flex items-center gap-1 bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300"><CircleCheck size={14} aria-hidden /> {l("Đã phân bổ đủ", "Fully allocated")}</span>
                  : rest(x) < 0 ? <span className="pill bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300">{l(`Vượt ${cash(-rest(x), cur)}`, `${cash(-rest(x), cur)} too much`)}</span>
                  : chosen(x) > 0 && <span className="pill bg-orange-100 text-orange-800 dark:bg-orange-950 dark:text-orange-300">{l(`${cash(rest(x), cur)} chưa phân bổ theo Ref`, `${cash(rest(x), cur)} not given to a Ref`)}</span>}
              </dl>
              {chosen(x) > 0 && rest(x) > 0 && advanceNote(x)}
            </>
          ) : how[x] === "TOTAL" ? (
            <>
              <BeforeAfter vi={vi} side={x} cur={cur} before={account(x).left} amount={amount} />
              {amount > above(x) && <span className="pill bg-orange-100 text-orange-800 dark:bg-orange-950 dark:text-orange-300">{l(`${cash(tidy(amount - above(x), cur), cur)} chưa phân bổ theo Ref`, `${cash(tidy(amount - above(x), cur), cur)} not given to a Ref`)}</span>}
              {advanceNote(x)}
              <p className="muted">{l("Công nợ từng Ref giữ nguyên cho đến khi kế toán phân bổ. Phân bổ sau không tạo thêm giao dịch.", "Each Ref stays as it is until this is allocated. Allocating later doesn't create another transaction.")}</p>
            </>
          ) : (
            <Field label={l("Dành cho Ref (không bắt buộc)", "Meant for a Ref (optional)")}><RefPicker vi={vi} one refs={refs} picked={future[x]} onChange={(c) => setFuture({ ...future, [x]: c })} /></Field>
          )}
        </fieldset>
      ))}

      {back && <RefundFields vi={vi} side={back} parties={refunds[back]} cur={cur} value={refund} onChange={setRefund} />}
      {credit && amount > credit.max && <p className="error">{l(`Khoản này chỉ hoàn được tối đa ${cash(credit.max, cur)}.`, `At most ${cash(credit.max, cur)} can be refunded from this.`)}</p>}

      {kind === "STAFF" && person && (
        <div className="space-y-3 border-t border-slate-200 pt-5 dark:border-slate-700">
          <h2 className="section-title">{l("Chi phí được hoàn", "What it repays")}</h2>
          {!person.weeks.length && !over.length && <p className="muted">{l("Nhân viên này không có khoản nào chờ hoàn.", "Nothing is waiting to be repaid to this employee.")}</p>}
          {person.weeks.map((w) => {
            const ids = w.due.map((x) => x.id),
              on = ids.filter((x) => expenseIds.includes(x)).length;
            return (
              <div key={w.name} className="rounded-xl border border-slate-200 p-3 dark:border-slate-700">
                <label className="flex items-center gap-3 text-sm font-medium"><input type="checkbox" className="h-4 w-4" ref={(el) => { if (el) el.indeterminate = on > 0 && on < ids.length; }} checked={on === ids.length} onChange={(e) => { setAdvanceId(""); setExpenseIds([...expenseIds.filter((y) => !ids.includes(y)), ...(e.target.checked ? ids : [])]); }} /><span className="min-w-0 flex-1">{w.name}</span><span className="tabular-nums">{cash(w.due.reduce((n, x) => n + x.amount, 0), "VND")}</span></label>
                <details className="mt-2 pl-7"><summary className="link cursor-pointer text-xs">{l(`${ids.length} chi phí`, `${ids.length} expenses`)}</summary>{w.due.map((x) => <label key={x.id} className="mt-2 flex items-center gap-3 text-sm"><input type="checkbox" className="h-4 w-4" checked={expenseIds.includes(x.id)} onChange={(e) => { setAdvanceId(""); setExpenseIds(e.target.checked ? [...expenseIds, x.id] : expenseIds.filter((y) => y !== x.id)); }} /><span className="min-w-0 flex-1">{x.title}<span className="block text-xs text-slate-500">{x.ref} · {fmtDate(x.date)}</span></span><span className="tabular-nums">{cash(x.amount, "VND")}</span></label>)}</details>
              </div>
            );
          })}
          {over.map((a) => <div key={a.id}>{radio("over", advanceId === a.id, () => { setAdvanceId(a.id); setExpenseIds([]); }, <>{l("Chi vượt tạm ứng", "Spent above the advance")} {a.ref} · {cash(-a.balance, "VND")}</>, a.pending ? l("Còn chi phí chờ duyệt", "Expenses still pending approval") : a.purpose)}</div>)}
          {!advanceId && person.weeks.length > 0 && <div className="row border-t border-slate-200 pt-2 dark:border-slate-700"><span>{l("Đã chọn", "Chosen")}</span><b className={`tabular-nums ${repaid === amount ? "" : "text-orange-600 dark:text-orange-400"}`}>{cash(repaid, "VND")} / {cash(amount, cur)}</b></div>}
          <p className="muted">{l("Số đã chọn phải bằng số tiền giao dịch. Hoàn ứng không tạo thêm chi phí.", "What is chosen must equal the transaction. Repaying doesn't add another expense.")}</p>
        </div>
      )}
      {kind === "SALARY" && person && (
        <div className="space-y-3 border-t border-slate-200 pt-5 dark:border-slate-700">
          <h2 className="section-title">{l("Phân bổ thanh toán", "What it pays")}</h2>
          {!pay ? <p className="muted">{l("Nhân viên này chưa có trong kỳ lương nào gần đây. Thêm ở Bảng lương → Thiết lập kỳ lương.", "This employee isn't on a recent payroll. Add them under Payroll → Payroll settings.")}</p> : (
            <>
              <Field label={l("Kỳ lương", "Payroll month")}><select className="input" value={pay.month} onChange={(e) => { setMonth(e.target.value); setExpensePart(null); }}>{person.payroll.map((p) => <option key={p.month} value={p.month}>{p.name} · {l("còn", "left")} {cash(p.left, "VND")}</option>)}</select></Field>
              <Field label={l("CTP & chi phí", "CTP & expenses")}><input className="input text-right tabular-nums" inputMode="numeric" placeholder="0" disabled={pay.expenseLeft <= 0} value={writeAmount(toExpenses, "VND")} onChange={(e) => setExpensePart(Math.min(readAmount(e.target.value, "VND"), pay.expenseLeft, amount))} /></Field>
              <dl className="space-y-2 rounded-xl bg-slate-50 p-4 dark:bg-slate-950">
                <div className="row"><dt>{l("Lương & thưởng", "Salary & bonus")}</dt><dd className="tabular-nums">{cash(toSalary, "VND")}</dd></div>
                <div className="row"><dt>{l("CTP & chi phí", "CTP & expenses")}</dt><dd className="tabular-nums">{cash(toExpenses, "VND")}</dd></div>
                <div className="row border-t border-slate-200 pt-2 font-semibold dark:border-slate-700"><dt>{l("Số dư sau", "Balance after")}</dt><dd className={`tabular-nums ${pay.left - amount < 0 ? "text-red-600 dark:text-red-400" : ""}`}>{cash(pay.left - amount, "VND")}</dd></div>
              </dl>
              {toSalary > 0 && !pay.listed && <p className="error">{l("Chưa nhập lương của nhân viên này trong kỳ.", "No salary has been entered for this employee this month.")}</p>}
            </>
          )}
        </div>
      )}
      {kind === "ADVANCE" && person && (
        <div className="space-y-3 border-t border-slate-200 pt-5 dark:border-slate-700">
          <h2 className="section-title">{l("Khoản tạm ứng", "Advance")}</h2>
          {person.approved.map((a) => <div key={a.id}>{radio("adv", advanceId === a.id, () => setAdvanceId(a.id), `${a.ref} · ${cash(a.amount, "VND")}`, a.purpose)}</div>)}
          {person.approved.length > 0 && radio("adv", !advanceId, () => setAdvanceId(""), l("Khoản tạm ứng mới", "A new advance"))}
          {!advanceId ? <Field label={l("Mục đích", "Purpose")}><input className="input" maxLength={200} value={purpose} onChange={(e) => setPurpose(e.target.value)} /></Field> : person.approved.find((a) => a.id === advanceId)?.amount !== amount && <p className="error">{l("Số tiền giao dịch khác khoản tạm ứng đã duyệt.", "The transaction differs from the approved advance.")}</p>}
          <p className="muted">{l("Tạm ứng không phải chi phí. Chi phí được tính khi nhân viên gửi chứng từ chi.", "An advance isn't an expense. Costs count when the employee hands in what was spent.")}</p>
        </div>
      )}
      {kind === "SETTLE" && person && (
        <div className="space-y-3 border-t border-slate-200 pt-5 dark:border-slate-700">
          <h2 className="section-title">{l("Tạm ứng được hoàn trả", "Which advance")}</h2>
          {!surplus.length && <p className="muted">{l("Nhân viên này không còn tạm ứng phải hoàn trả.", "This employee has no advance to return.")}</p>}
          {surplus.map((a) => <div key={a.id}>{radio("back", advanceId === a.id, () => setAdvanceId(a.id), `${a.ref} · ${l("còn phải trả", "to return")} ${cash(a.balance, "VND")}`, a.pending ? l("Còn chi phí chờ duyệt", "Expenses still pending approval") : a.purpose)}</div>)}
          {advanceId && surplus.find((a) => a.id === advanceId)?.balance !== amount && <p className="error">{l("Số tiền giao dịch phải bằng số còn phải hoàn trả.", "The transaction must equal what is still to return.")}</p>}
        </div>
      )}

      <label className="block"><span className="label">{l("Ghi chú kế toán", "Accounting's note")}</span><textarea className="input min-h-16" maxLength={500} value={note} placeholder={l("Nhập ghi chú nếu cần…", "If needed…")} onChange={(e) => setNote(e.target.value)} /></label>
      {error && !asking && <p role="alert" className="error">{error}</p>}
      <div className="flex flex-wrap justify-end gap-2 border-t border-slate-200 pt-4 dark:border-slate-700">
        <button type="button" className="btn text-red-600 dark:text-red-400" disabled={pending} onClick={() => { setError(""); setAsking("REJECTED"); }}>{l("Từ chối", "Refuse")}</button>
        <button type="button" className="btn" disabled={pending} onClick={() => { setError(""); setAsking("MORE"); }}>{l("Yêu cầu bổ sung", "Ask for more")}</button>
        <button className="btn-primary" disabled={pending || !ready}>{pending && !asking ? l("Đang lưu…", "Saving…") : l("Xác nhận giao dịch", "Confirm")}</button>
      </div>
      {asking && (
        <Modal title={asking === "MORE" ? l("Yêu cầu bổ sung", "Ask for more") : l("Từ chối chứng từ", "Refuse the receipt")} onClose={() => setAsking("")}>
          <div className="space-y-4">
            <Field label={asking === "MORE" ? l("Cần bổ sung gì? Người gửi sẽ thấy nội dung này.", "What is missing? The sender will see this.") : l("Lý do. Người gửi sẽ thấy nội dung này.", "The reason. The sender will see this.")}><textarea className="input min-h-20" autoFocus maxLength={500} value={why} onChange={(e) => setWhy(e.target.value)} /></Field>
            {error && <p role="alert" className="error">{error}</p>}
            <div className="flex justify-end gap-2"><button type="button" className="btn" onClick={() => setAsking("")}>{l("Hủy", "Cancel")}</button><button type="button" className="btn-primary" disabled={pending || !why.trim()} onClick={() => run(() => returnReport(id, asking, why))}>{pending ? l("Đang gửi…", "Sending…") : asking === "MORE" ? l("Gửi yêu cầu", "Send") : l("Từ chối", "Refuse")}</button></div>
          </div>
        </Modal>
      )}
    </form>
  );
}
