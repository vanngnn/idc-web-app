"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import type { Cur, Side } from "@/lib/accounts";
import { saveOther } from "@/actions/payments";
import { Field, Modal } from "../Modal";
import type { AccountChoice } from "@/lib/books";
import { AccountSelect } from "./BankAccounts";
import { AmountInput } from "./DebtPicker";

/** Money that belongs to no client, vendor or employee, such as bank interest or fees, or that moved between own accounts. */
export function OtherMoneyButton({ vi, today, accounts }: { vi: boolean; today: string; accounts: AccountChoice[] }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className="btn" onClick={() => setOpen(true)}>{vi ? "+ Thu / Chi khác" : "+ Other in / out"}</button>
      {open && <Dialog vi={vi} today={today} accounts={accounts} onClose={() => setOpen(false)} />}
    </>
  );
}

function Dialog({ vi, today, accounts, onClose }: { vi: boolean; today: string; accounts: AccountChoice[]; onClose: () => void }) {
  const l = (a: string, b: string) => (vi ? a : b);
  const router = useRouter();
  const [side, setSide] = useState<Side | "INTERNAL">("OUT"),
    [cur, setCur] = useState<Cur>("VND"),
    [amount, setAmount] = useState(0),
    [what, setWhat] = useState(""),
    [f, setF] = useState({ date: today, method: "BANK", account: "", reference: "", note: "", accountId: "", toAccountId: "" }),
    [error, setError] = useState(""),
    [pending, start] = useTransition();
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF({ ...f, [k]: e.target.value });
  const inner = side === "INTERNAL";
  const leave = () => (!(amount || what || f.reference || f.note) || confirm(l("Bỏ các thông tin chưa lưu?", "Discard what you haven't saved?"))) && onClose();
  const save = () => {
    setError("");
    start(async () => {
      const r = await saveOther(side, cur, amount, what, f).catch(() => ({ error: l("Không lưu được, thử lại", "Couldn't save, try again") }));
      if (r.error) return setError(r.error);
      onClose();
      router.refresh();
    });
  };
  return (
    <Modal title={l("Thu / Chi khác", "Other in / out")} onClose={leave} wide>
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); save(); }}>
        <div className="flex gap-2">{([["OUT", l("Chi khác", "Other payment")], ["IN", l("Thu khác", "Other income")], ["INTERNAL", l("Chuyển nội bộ", "Internal transfer")]] as const).map(([k, n]) => <button key={k} type="button" className={k === side ? "chip-active" : "chip"} aria-pressed={k === side} onClick={() => setSide(k)}>{n}</button>)}</div>
        <p className="help">{inner ? (accounts.length > 1 ? l("Chuyển giữa hai tài khoản cùng loại tiền của công ty. Không tính vào tổng thu, tổng chi.", "Between two company accounts in the same currency. Not counted in money in or out.") : l("Cần ít nhất hai tài khoản. Thêm tài khoản ở Đối soát ngân hàng.", "This needs two accounts. Add them under Bank matching.")) : l("Chỉ dùng cho tiền không thuộc khách hàng, vendor hay nhân viên, ví dụ phí ngân hàng. Chi phí của hồ sơ thì nhập ở Thêm chi phí để được tính vào lợi nhuận.", "Only for money that belongs to no client, vendor or employee, such as bank fees. Enter job costs under Add expense so they count towards profit.")}</p>
        <Field label={inner ? l("Nội dung (không bắt buộc)", "What for (optional)") : l("Nội dung", "What for")}><input className="input" value={what} maxLength={200} autoFocus onChange={(e) => setWhat(e.target.value)} /></Field>
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label={l("Số tiền", "Amount")}><AmountInput value={amount} cur={cur} onChange={setAmount} label={l("Số tiền", "Amount")} /></Field>
          <Field label={l("Loại tiền", "Currency")}><select className="input" value={cur} onChange={(e) => setCur(e.target.value as Cur)}><option>VND</option><option>USD</option></select></Field>
          <Field label={l("Ngày", "Date")}><input className="input dark:[color-scheme:dark]" type="date" required value={f.date} onChange={set("date")} /></Field>
          {!inner && <Field label={l("Hình thức", "Method")}><select className="input" value={f.method} onChange={set("method")}><option value="BANK">{l("Chuyển khoản", "Bank transfer")}</option><option value="CASH">{l("Tiền mặt", "Cash")}</option></select></Field>}
          {(inner || f.method === "BANK") && <AccountSelect vi={vi} accounts={accounts} cur={cur} value={f.accountId} label={inner ? l("Từ tài khoản", "From") : undefined} onChange={(accountId) => setF({ ...f, accountId })} />}
          {inner && <AccountSelect vi={vi} accounts={accounts} cur={cur} value={f.toAccountId} label={l("Đến tài khoản", "To")} onChange={(toAccountId) => setF({ ...f, toAccountId })} />}
          <Field label={l("Mã giao dịch", "Bank reference")}><input className="input" maxLength={120} value={f.reference} onChange={set("reference")} /></Field>
          <Field label={l("Ghi chú", "Notes")}><input className="input" maxLength={500} value={f.note} onChange={set("note")} /></Field>
        </div>
        {error && <p className="error" role="alert">{error}</p>}
        <div className="flex justify-end gap-2"><button type="button" className="btn" onClick={leave}>{l("Hủy", "Cancel")}</button><button className="btn-primary" disabled={pending}>{pending ? l("Đang lưu…", "Saving…") : l("Lưu", "Save")}</button></div>
      </form>
    </Modal>
  );
}
