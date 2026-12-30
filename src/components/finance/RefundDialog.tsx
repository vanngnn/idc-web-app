"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { saveRefund } from "@/actions/payments";
import { cash, type Cur, type Side } from "@/lib/accounts";
import type { AccountChoice } from "@/lib/books";
import { DISCOUNT, type RefundParty } from "@/lib/refunds";
import { Field, Modal } from "../Modal";
import { FileDrop } from "../payable/FileDrop";
import { AccountSelect } from "./BankAccounts";
import { AmountInput } from "./DebtPicker";

export type RefundChoice = { accountId: string; source: string };
export const refundCredit = (parties: RefundParty[], x: RefundChoice, cur: Cur) => parties.find((p) => p.id === x.accountId && p.currency === cur)?.credits.find((c) => c.key === x.source);

/** Who gives back or gets back, and out of what. */
export function RefundFields({ vi, side, parties, cur, value, onChange }: { vi: boolean; side: Side; parties: RefundParty[]; cur: Cur; value: RefundChoice; onChange: (x: RefundChoice) => void }) {
  const l = (a: string, b: string) => (vi ? a : b),
    own = parties.filter((p) => p.currency === cur),
    credits = own.find((p) => p.id === value.accountId)?.credits ?? [];
  if (!own.length) return <p className="notice">{side === "IN" ? l("Không có khách hàng nào đang dư tiền để hoàn. Nếu hoàn do giảm giá, sửa hóa đơn hoặc Trip Account trước.", "No client has money in their favour to refund. If the price was lowered, change the invoice or Trip Account first.") : l("Chưa trả vendor nào nên không có gì để hoàn.", "No vendor has been paid yet, so there is nothing to refund.")}</p>;
  return (
    <>
      <Field label={side === "IN" ? l("Khách hàng", "Client") : "Vendor"}><select className="input" required value={value.accountId} onChange={(e) => { const p = own.find((x) => x.id === e.target.value); onChange({ accountId: e.target.value, source: p?.credits.length === 1 ? p.credits[0].key : "" }); }}><option value="">{l("Chọn…", "Choose…")}</option>{own.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></Field>
      {value.accountId && <Field label={l("Hoàn từ khoản", "Refund of")}><select className="input" required value={value.source} onChange={(e) => onChange({ ...value, source: e.target.value })}><option value="">{l("Chọn…", "Choose…")}</option>{credits.map((c) => <option key={c.key} value={c.key}>{[c.ref, c.sub].filter(Boolean).join(" · ")} ({l("tối đa", "up to")} {cash(c.max, cur)})</option>)}</select></Field>}
      {value.source === DISCOUNT && <p className="help">{l("Dùng khi khoản đã trả được giảm giá. Hệ thống ghi giảm chi phí phải trả cùng lúc, nên công nợ không thay đổi.", "For a price lowered after it was paid. What was charged goes down at the same time, so the balance stays the same.")}</p>}
    </>
  );
}

export function RefundButton({ vi, side, parties, accounts, today }: { vi: boolean; side: Side; parties: RefundParty[]; accounts: AccountChoice[]; today: string }) {
  const l = (a: string, b: string) => (vi ? a : b);
  const router = useRouter();
  const [open, setOpen] = useState(false),
    [cur, setCur] = useState<Cur>("VND"),
    [who, setWho] = useState<RefundChoice>({ accountId: "", source: "" }),
    [amount, setAmount] = useState(0),
    [f, setF] = useState({ date: today, method: "BANK", account: "", accountId: "", reference: "", note: "" }),
    [files, setFiles] = useState<File[]>([]),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [pending, start] = useTransition();
  const title = side === "IN" ? l("Hoàn tiền khách hàng", "Refund a client") : l("Vendor hoàn tiền", "Refund from a vendor"),
    credit = refundCredit(parties, who, cur),
    set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF({ ...f, [k]: e.target.value }),
    waiting = pending || busy;
  const save = () => {
    const docs = new FormData();
    for (const x of files) docs.append("files", x);
    setError("");
    start(async () => {
      const r = await saveRefund(side, { ...who, currency: cur, amount }, f, docs).catch(() => ({ error: l("Không lưu được, thử lại", "Couldn't save, try again"), batch: undefined }));
      if (!r.batch) return setError(r.error ?? l("Không lưu được, thử lại", "Couldn't save, try again"));
      setBusy(true); // until the transaction opens, so it can't be recorded twice
      router.push(`/transactions/detail/${r.batch}?from=${side === "IN" ? "clients" : "vendors"}`);
    });
  };
  return (
    <>
      <button type="button" className="btn" onClick={() => setOpen(true)}>+ {title}</button>
      {open && (
        <Modal wide title={title} subtitle={l("Chỉ ghi khi tiền đã chuyển", "Only record money that has moved")} onClose={() => !waiting && setOpen(false)}>
          <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); save(); }}>
            {side === "IN" && parties.some((p) => p.currency === "USD") && <div className="flex gap-2">{(["VND", "USD"] as const).map((c) => <button key={c} type="button" className={c === cur ? "chip-active" : "chip"} aria-pressed={c === cur} onClick={() => { setCur(c); setWho({ accountId: "", source: "" }); setAmount(0); }}>{c}</button>)}</div>}
            <RefundFields vi={vi} side={side} parties={parties} cur={cur} value={who} onChange={(x) => { setWho(x); setError(""); }} />
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label={l("Số tiền", "Amount")}><AmountInput value={amount} cur={cur} onChange={setAmount} label={l("Số tiền", "Amount")} /></Field>
              <Field label={l("Ngày", "Date")}><input className="input dark:[color-scheme:dark]" type="date" required value={f.date} onChange={set("date")} /></Field>
              <Field label={l("Hình thức", "Method")}><select className="input" value={f.method} onChange={set("method")}><option value="BANK">{l("Chuyển khoản", "Bank transfer")}</option><option value="CASH">{l("Tiền mặt", "Cash")}</option></select></Field>
              {f.method === "BANK" && <AccountSelect vi={vi} accounts={accounts} cur={cur} value={f.accountId} onChange={(accountId) => setF({ ...f, accountId })} />}
              <Field label={l("Mã giao dịch", "Bank reference")}><input className="input" maxLength={120} value={f.reference} onChange={set("reference")} /></Field>
              <Field label={l("Nội dung", "Description")}><input className="input" maxLength={500} value={f.note} onChange={set("note")} /></Field>
            </div>
            <FileDrop title={l("Đính kèm chứng từ", "Attach documents")} hint={l("Ủy nhiệm chi, biên lai chuyển khoản", "Payment order, transfer receipt")} remove={l("Bỏ", "Remove")} files={files} onChange={setFiles} />
            {credit && amount > credit.max && <p className="error">{l(`Tối đa ${cash(credit.max, cur)}`, `At most ${cash(credit.max, cur)}`)}</p>}
            {error && <p role="alert" className="error">{error}</p>}
            <div className="flex justify-end gap-2"><button type="button" className="btn" disabled={waiting} onClick={() => setOpen(false)}>{l("Hủy", "Cancel")}</button><button className="btn-primary" disabled={waiting || !credit || !(amount > 0) || amount > credit.max}>{waiting ? l("Đang lưu…", "Saving…") : l("Ghi nhận", "Record")}</button></div>
          </form>
        </Modal>
      )}
    </>
  );
}
