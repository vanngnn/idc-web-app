"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { payEmployee } from "@/actions/payroll";
import type { AccountChoice } from "@/lib/books";
import { vnd } from "@/lib/finance";
import { readAmount, writeAmount } from "../finance/amount";
import { AccountSelect } from "../finance/BankAccounts";
import { good, owed } from "../finance/look";
import { FileDrop } from "../payable/FileDrop";

/** One transfer for salary, expenses, or both. Salary paid too much is taken back here too. */
export function PayEmployee({ vi, month, monthName, today, who, people, accounts }: { vi: boolean; month: string; monthName: string; today: string; who: { id: string; listed: boolean; left: number; salaryLeft: number; expenseLeft: number; over: number }; people: { id: string; name: string }[]; accounts: AccountChoice[] }) {
  const l = (a: string, b: string) => (vi ? a : b);
  const router = useRouter(),
    href = `/payroll/${who.id}?month=${month}`,
    surplus = Math.max(0, -who.salaryLeft);
  const [salary, setSalary] = useState(surplus || Math.max(0, who.salaryLeft)),
    [expense, setExpense] = useState(who.expenseLeft),
    [f, setF] = useState({ date: today, method: "BANK", accountId: "", reference: "", note: `${l("Quyết toán", "Settlement")} ${monthName.toLowerCase()}` }),
    [files, setFiles] = useState<File[]>([]),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [pending, start] = useTransition();
  const signed = surplus ? -salary : salary,
    total = signed + expense,
    after = who.left - total,
    over = !surplus && salary > who.salaryLeft;
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => setF({ ...f, [k]: e.target.value });
  const save = () => {
    const docs = new FormData();
    for (const x of files) docs.append("files", x);
    setError("");
    start(async () => {
      const r = await payEmployee({ month, employeeId: who.id, salary: signed, expense, left: who.left, ...f }, docs).catch(() => ({ error: l("Không lưu được, thử lại", "Couldn't save, try again"), id: undefined }));
      if (!r.id) return setError(r.error ?? l("Không lưu được, thử lại", "Couldn't save, try again"));
      setBusy(true); // until the next page opens, so it can't be paid twice
      router.push(total ? "/transactions/detail/" + r.id : href);
    });
  };
  const amount = (name: string, hint: string, value: number, change: (n: number) => void, max: number, off = false) => (
    <label className="block"><span className="label">{name}</span><input className="input text-right tabular-nums" inputMode="numeric" placeholder="0" disabled={off} value={writeAmount(value, "VND")} onChange={(e) => change(Math.min(readAmount(e.target.value, "VND"), max))} /><span className="help">{hint}</span></label>
  );
  return (
    <form className="space-y-5" onSubmit={(e) => { e.preventDefault(); save(); }}>
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="block"><span className="label">{l("Nhân viên", "Employee")}</span><select className="input" value={who.id} onChange={(e) => router.replace(`/payroll/${e.target.value}/pay?month=${month}`)}>{people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
        <div><span className="label">{l("Kỳ lương", "Payroll month")}</span><div className="input">{monthName}</div></div>
      </div>
      <div className="rounded-xl bg-slate-50 p-4 dark:bg-slate-950"><div className="muted">{who.left < 0 ? l("Cần quyết toán lại", "To settle") : l("Còn phải trả", "Still to pay")}</div><div className={`mt-1 text-2xl font-bold tabular-nums ${who.left < 0 ? owed.IN : owed.OUT}`}>{vnd(Math.abs(who.left))}</div>{who.over > 0 && <p className="muted mt-1">{l(`Gồm ${vnd(who.over)} chi vượt tạm ứng, trả ở mục Tạm ứng & Quyết toán.`, `Includes ${vnd(who.over)} spent above an advance, paid under Advances & settlement.`)}</p>}</div>
      <fieldset className="space-y-3">
        <legend className="section-title">{l("Phân bổ thanh toán", "What it pays")}</legend>
        <div className="grid gap-4 sm:grid-cols-2">
          {surplus
            ? amount(l("Thu lại lương đã trả dư", "Take back overpaid salary"), l(`Đã trả dư ${vnd(surplus)}`, `${vnd(surplus)} overpaid`), salary, setSalary, surplus)
            : amount(l("Lương & thưởng", "Salary & bonus"), who.listed ? `${l("Còn", "Left")} ${vnd(who.salaryLeft)}` : l("Chưa có lương trong kỳ này", "No salary entered for this month"), salary, setSalary, 1e11, !who.listed)}
          {amount(l("CTP & chi phí", "CTP & expenses"), `${l("Còn", "Left")} ${vnd(who.expenseLeft)}`, expense, setExpense, who.expenseLeft, !who.expenseLeft)}
        </div>
        {over && <p className="notice">{l(`Trả vượt lương ${vnd(salary - who.salaryLeft)}. Phần vượt sẽ hiện là cần quyết toán lại.`, `${vnd(salary - who.salaryLeft)} more than the salary due. The excess will show as to be settled.`)}</p>}
        <div className="row border-t border-slate-200 pt-3 dark:border-slate-700"><b>{total < 0 ? l("Nhân viên hoàn trả công ty", "Returned by the employee") : l("Tổng thanh toán", "Total")}</b><b className="text-xl tabular-nums">{vnd(Math.abs(total))}</b></div>
        {total === 0 && (salary > 0 || expense > 0) && <p className="muted">{l("Lương trả dư bù vừa đủ chi phí. Không có tiền chuyển nên không tạo giao dịch.", "The overpaid salary covers the expenses. No money moves, so there is no transaction.")}</p>}
      </fieldset>
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="block"><span className="label">{l("Ngày thanh toán", "Paid on")} *</span><input type="date" required className="input dark:[color-scheme:dark]" value={f.date} onChange={set("date")} /></label>
        <label className="block"><span className="label">{l("Hình thức", "Method")}</span><select className="input" value={f.method} onChange={set("method")}><option value="BANK">{l("Chuyển khoản", "Bank transfer")}</option><option value="CASH">{l("Tiền mặt", "Cash")}</option></select></label>
        {f.method === "BANK" && <AccountSelect vi={vi} accounts={accounts} cur="VND" value={f.accountId} onChange={(accountId) => setF({ ...f, accountId })} />}
        <label className="block"><span className="label">{l("Mã ngân hàng / Số chứng từ", "Bank reference / document number")}</span><input className="input" maxLength={120} value={f.reference} onChange={set("reference")} /></label>
      </div>
      <label className="block"><span className="label">{l("Nội dung", "Description")}</span><textarea className="input min-h-16" maxLength={500} value={f.note} onChange={set("note")} /></label>
      <FileDrop title={l("Đính kèm chứng từ thanh toán", "Attach payment documents")} hint={l("Ủy nhiệm chi, biên lai chuyển khoản", "Payment order, transfer receipt")} remove={l("Bỏ", "Remove")} files={files} onChange={setFiles} />
      <dl className="space-y-3 rounded-xl bg-slate-50 p-4 dark:bg-slate-950">
        <div className="row"><dt>{l("Số dư trước", "Balance before")}</dt><dd className="tabular-nums">{vnd(who.left)}</dd></div>
        <div className="row"><dt>{l("Thanh toán lần này", "This payment")}</dt><dd className="font-semibold tabular-nums">{vnd(total)}</dd></div>
        <div className="row border-t border-slate-200 pt-3 font-semibold dark:border-slate-700"><dt>{l("Số dư sau", "Balance after")}</dt><dd className={`text-lg font-bold tabular-nums ${after < 0 ? owed.IN : after ? owed.OUT : good}`}>{vnd(after)}</dd></div>
      </dl>
      {error && <p role="alert" className="error">{error}</p>}
      <div className="flex justify-end gap-2"><Link className="btn" href={href}>{l("Hủy", "Cancel")}</Link><button className="btn-primary" disabled={pending || busy || (!salary && !expense)}>{pending || busy ? l("Đang lưu…", "Saving…") : l("Xác nhận thanh toán", "Confirm payment")}</button></div>
    </form>
  );
}
