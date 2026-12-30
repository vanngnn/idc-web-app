"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { allocateAdvance, savePayment } from "@/actions/payments";
import { FREE, cash, tidy, type Cur, type Debt } from "@/lib/accounts";
import type { AccountChoice } from "@/lib/books";
import { FileDrop } from "../payable/FileDrop";
import { AccountSelect } from "./BankAccounts";
import { AmountInput, BeforeAfter, DebtPicker, pickedRows, pickedTotal, type Picked } from "./DebtPicker";

export type Client = { id: string; text: string; /** by currency */ accounts: Partial<Record<Cur, { left: number; debts: Debt[] }>> };

/** One transfer from a client for one or several Refs, or in advance for none yet. */
export function RemittanceForm({ vi, clients, start, today, canAttach, accounts }: { vi: boolean; clients: Client[]; start: { client: string; cur: Cur | ""; only: string }; today: string; canAttach: boolean; accounts: AccountChoice[] }) {
  const l = (a: string, b: string) => (vi ? a : b);
  const router = useRouter();
  const usual = (id: string): Cur => {
    const a = clients.find((c) => c.id === id)?.accounts;
    return a?.USD?.debts.length || (a?.USD && !a.VND) ? "USD" : "VND";
  };
  const debtsFor = (id: string, c: Cur) => clients.find((x) => x.id === id)?.accounts[c]?.debts ?? [];
  const [id, setId] = useState(start.client),
    [cur, setCur] = useState<Cur>(start.cur || usual(start.client));
  const [picked, setPicked] = useState<Picked>(() => Object.fromEntries(debtsFor(start.client, start.cur || usual(start.client)).filter((d) => start.only && (d.key === start.only || d.ref === start.only)).map((d) => [d.key, Math.max(0, d.left)])));
  const [advance, setAdvance] = useState<number | null>(null);
  const [f, setF] = useState({ date: today, method: "BANK", account: "", reference: "", note: "", accountId: "" }),
    [files, setFiles] = useState<File[]>([]),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [pending, go] = useTransition();
  const debts = debtsFor(id, cur),
    total = tidy(pickedTotal(picked, cur) + (advance ?? 0), cur);
  const switchTo = (client: string, c: Cur) => { setId(client); setCur(c); setPicked({}); setAdvance(null); setError(""); };
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => setF({ ...f, [k]: e.target.value });
  const save = () => {
    const docs = new FormData();
    for (const x of files) docs.append("files", x);
    setError("");
    go(async () => {
      const r = await savePayment("IN", id, cur, f, [...pickedRows(picked), ...(advance ? [{ key: FREE, amount: advance }] : [])], docs).catch(() => ({ error: l("Không lưu được, thử lại", "Couldn't save, try again"), batch: undefined }));
      if (!r.batch) return setError(r.error ?? l("Không lưu được, thử lại", "Couldn't save, try again"));
      setBusy(true); // until the next page opens, so it can't be saved twice
      router.push("/transactions/detail/" + r.batch);
    });
  };
  return (
    <form className="space-y-5" onSubmit={(e) => { e.preventDefault(); save(); }}>
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="block"><span className="label">{l("Khách hàng", "Client")}</span><select className="input" required value={id} onChange={(e) => switchTo(e.target.value, usual(e.target.value))}><option value="">{l("Chọn khách hàng…", "Choose a client…")}</option>{clients.map((c) => <option key={c.id} value={c.id}>{c.text}</option>)}</select></label>
        <label className="block"><span className="label">{l("Ngày nhận tiền", "Received on")}</span><input type="date" required className="input dark:[color-scheme:dark]" value={f.date} onChange={set("date")} /></label>
        <label className="block"><span className="label">{l("Hình thức", "Method")}</span><select className="input" value={f.method} onChange={set("method")}><option value="BANK">{l("Chuyển khoản", "Bank transfer")}</option><option value="CASH">{l("Tiền mặt", "Cash")}</option></select></label>
        <label className="block"><span className="label">{l("Mã Remittance", "Remittance no.")}</span><input className="input" maxLength={120} placeholder={l("Mã giao dịch", "Bank reference")} value={f.reference} onChange={set("reference")} /></label>
        {id && f.method === "BANK" && <AccountSelect vi={vi} accounts={accounts} cur={cur} value={f.accountId} onChange={(accountId) => setF({ ...f, accountId })} />}
      </div>
      {id && (
        <>
          <div className="space-y-3">
            <div className="row"><h2 className="section-title">{l("Chọn các Ref thanh toán", "Choose the Refs it pays")}</h2><span className="flex gap-1">{(["USD", "VND"] as const).map((c) => <button key={c} type="button" className={c === cur ? "chip-active" : "chip"} aria-pressed={c === cur} onClick={() => c !== cur && switchTo(id, c)}>{c}</button>)}</span></div>
            <DebtPicker vi={vi} cur={cur} side="IN" debts={debts} picked={picked} onChange={setPicked} />
            <label className="flex flex-wrap items-center gap-3 text-sm">
              <input type="checkbox" className="h-4 w-4" checked={advance !== null} onChange={(e) => setAdvance(e.target.checked ? 0 : null)} />
              <span className="min-w-0 flex-1">{l("Chưa gắn Ref", "No Ref yet")}<span className="block text-xs text-slate-500">{l("Trừ vào công nợ tổng, phần vượt công nợ là trả trước. Phân bổ vào Ref sau.", "Lowers the total owed; anything above it is an advance. Give it to a Ref later.")}</span></span>
              {advance !== null && <AmountInput className="!w-32" cur={cur} value={advance} label={l("Số tiền chưa gắn Ref", "Amount without a Ref")} onChange={setAdvance} />}
            </label>
          </div>
          <BeforeAfter vi={vi} side="IN" cur={cur} before={clients.find((c) => c.id === id)?.accounts[cur]?.left ?? 0} amount={total} />
        </>
      )}
      <label className="block"><span className="label">{l("Ghi chú", "Notes")}</span><textarea className="input min-h-16" maxLength={500} placeholder={l("Nội dung thanh toán…", "What the transfer says…")} value={f.note} onChange={set("note")} /></label>
      {canAttach && <FileDrop title={l("Đính kèm Remittance", "Attach the remittance")} hint={l("Giấy báo có, điện chuyển tiền", "Credit advice, transfer message")} remove={l("Bỏ", "Remove")} files={files} onChange={setFiles} />}
      {error && <p role="alert" className="error">{error}</p>}
      <div className="flex justify-end gap-2"><Link className="btn" href="/receivable">{l("Hủy", "Cancel")}</Link><button className="btn-primary" disabled={pending || busy || !id || total <= 0}>{pending || busy ? l("Đang lưu…", "Saving…") : l("Xác nhận", "Confirm")}</button></div>
    </form>
  );
}

/** Gives a payment without a Ref to Refs. */
export function AllocateForm({ vi, id, side, cur, amount, debts, back }: { vi: boolean; id: string; side: "IN" | "OUT"; cur: Cur; amount: number; debts: Debt[]; back: string }) {
  const l = (a: string, b: string) => (vi ? a : b);
  const router = useRouter();
  const [picked, setPicked] = useState<Picked>({}),
    [error, setError] = useState(""),
    [pending, go] = useTransition();
  const total = pickedTotal(picked, cur),
    rest = tidy(amount - total, cur);
  return (
    <form className="space-y-5" onSubmit={(e) => { e.preventDefault(); setError(""); go(async () => { const r = await allocateAdvance(id, pickedRows(picked)); if (r.error) return setError(r.error); router.push(back); }); }}>
      <DebtPicker vi={vi} cur={cur} side={side} debts={debts} picked={picked} onChange={setPicked} max={amount} />
      <dl className="space-y-3 rounded-xl bg-slate-50 p-4 dark:bg-slate-950">
        <div className="row"><dt>{l("Chưa phân bổ", "Not allocated")}</dt><dd className="tabular-nums">{cash(amount, cur)}</dd></div>
        <div className="row"><dt>{l("Phân bổ lần này", "Allocating now")}</dt><dd className="font-semibold tabular-nums">{cash(total, cur)}</dd></div>
        <div className="row border-t border-slate-200 pt-3 font-semibold dark:border-slate-700"><dt>{l("Còn lại chưa phân bổ", "Still not allocated")}</dt><dd className={`tabular-nums ${rest < 0 ? "text-red-600 dark:text-red-400" : ""}`}>{cash(rest, cur)}</dd></div>
      </dl>
      {error && <p role="alert" className="error">{error}</p>}
      <div className="flex justify-end gap-2"><Link className="btn" href={back}>{l("Hủy", "Cancel")}</Link><button className="btn-primary" disabled={pending || total <= 0 || rest < 0}>{pending ? l("Đang lưu…", "Saving…") : l("Phân bổ vào Ref", "Give to Refs")}</button></div>
    </form>
  );
}
