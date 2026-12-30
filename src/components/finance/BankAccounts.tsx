"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Landmark, Pencil } from "lucide-react";
import { saveBankAccount } from "@/actions/books";
import type { AccountChoice } from "@/lib/books";
import type { Cur } from "@/lib/accounts";
import { Field, Modal } from "../Modal";

export type OwnAccount = AccountChoice & { bank: string; active: boolean };

/** Which of the company's accounts it went through. Nothing is shown when there are none yet. */
export function AccountSelect({ vi, accounts, cur, value, onChange, label }: { vi: boolean; accounts: AccountChoice[]; cur: Cur; value: string; onChange: (id: string) => void; label?: string }) {
  const own = accounts.filter((a) => a.currency === cur);
  if (!own.length) return null;
  return (
    <label className="block">
      <span className="label">{label ?? (vi ? "Tài khoản giao dịch" : "Company account")}</span>
      <select className="input" value={own.some((a) => a.id === value) ? value : ""} onChange={(e) => onChange(e.target.value)}>
        <option value="">{vi ? "Xác định tài khoản…" : "Choose the account…"}</option>
        {own.map((a) => <option key={a.id} value={a.id}>{a.name}{a.last4 && ` ••${a.last4}`}</option>)}
      </select>
    </label>
  );
}

/** Adds a company account, or changes one. */
export function AccountButton({ vi, account }: { vi: boolean; account?: OwnAccount }) {
  const l = (a: string, b: string) => (vi ? a : b);
  const router = useRouter();
  const [open, setOpen] = useState(false),
    [f, setF] = useState({ name: account?.name ?? "", bank: account?.bank ?? "", currency: account?.currency ?? "VND", last4: account?.last4 ?? "", active: account?.active ?? true }),
    [error, setError] = useState(""),
    [pending, go] = useTransition();
  const set = (k: "name" | "bank" | "last4" | "currency") => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF({ ...f, [k]: e.target.value });
  const save = () => go(async () => {
    setError("");
    const r = await saveBankAccount(account?.id ?? "", f).catch(() => ({ error: l("Không lưu được, thử lại", "Couldn't save, try again") }));
    if (r.error) return setError(r.error);
    setOpen(false);
    if (!account) setF({ name: "", bank: "", currency: "VND", last4: "", active: true });
    router.refresh();
  });
  return (
    <>
      {account ? <button type="button" className="btn !px-2" aria-label={`${l("Sửa", "Edit")} ${account.name}`} onClick={() => setOpen(true)}><Pencil size={15} /></button> : <button type="button" className="btn" onClick={() => setOpen(true)}><Landmark size={15} aria-hidden /> {l("+ Tài khoản", "+ Account")}</button>}
      {open && (
        <Modal title={account ? l("Sửa tài khoản", "Edit account") : l("Thêm tài khoản ngân hàng", "Add a bank account")} onClose={() => setOpen(false)}>
          <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); save(); }}>
            <Field label={l("Tên tài khoản", "Name")}><input className="input" autoFocus required maxLength={80} placeholder="ACB – IDC" value={f.name} onChange={set("name")} /></Field>
            <div className="grid gap-3 sm:grid-cols-3">
              <Field label={l("Ngân hàng", "Bank")}><input className="input" maxLength={80} placeholder="ACB" value={f.bank} onChange={set("bank")} /></Field>
              <Field label={l("4 số cuối", "Last 4 digits")}><input className="input" inputMode="numeric" maxLength={4} value={f.last4} onChange={set("last4")} /></Field>
              <Field label={l("Loại tiền", "Currency")}><select className="input" value={f.currency} onChange={set("currency")}><option>VND</option><option>USD</option></select></Field>
            </div>
            {account && <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="h-4 w-4" checked={f.active} onChange={(e) => setF({ ...f, active: e.target.checked })} /> {l("Đang sử dụng", "In use")}</label>}
            {error && <p role="alert" className="error">{error}</p>}
            <div className="flex justify-end gap-2"><button type="button" className="btn" onClick={() => setOpen(false)}>{l("Hủy", "Cancel")}</button><button className="btn-primary" disabled={pending}>{pending ? l("Đang lưu…", "Saving…") : l("Lưu", "Save")}</button></div>
          </form>
        </Modal>
      )}
    </>
  );
}
