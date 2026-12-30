"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { X } from "lucide-react";
import { saveInvoice } from "@/actions/invoices";
import { cash, tidy, type Cur } from "@/lib/accounts";
import { Field, Modal } from "../Modal";
import { readAmount, writeAmount } from "./amount";

export function InvoiceButton({ vi, jobs, today, rate }: { vi: boolean; jobs: { id: string; text: string }[]; today: string; /** last known VND per USD */ rate?: number }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className="btn-primary" onClick={() => setOpen(true)}>{vi ? "+ Tạo hóa đơn" : "+ New invoice"}</button>
      {open && <Dialog {...{ vi, jobs, today, rate }} onClose={() => setOpen(false)} />}
    </>
  );
}

function Dialog({ vi, jobs, today, rate, onClose }: { vi: boolean; jobs: { id: string; text: string }[]; today: string; rate?: number; onClose: () => void }) {
  const l = (a: string, b: string) => (vi ? a : b);
  const router = useRouter();
  const [f, setF] = useState({ jobId: jobs.length === 1 ? jobs[0].id : "", number: "", currency: "VND" as Cur, rate: rate ? writeAmount(rate, "VND") : "", issuedOn: today, due: "", note: "" });
  const [lines, setLines] = useState([{ text: "", amount: "" }]);
  const [error, setError] = useState(""),
    [pending, start] = useTransition();
  const cur = f.currency,
    total = tidy(lines.reduce((n, x) => n + readAmount(x.amount, cur), 0), cur);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF({ ...f, [k]: e.target.value });
  const line = (i: number, p: Partial<(typeof lines)[number]>) => setLines(lines.map((x, j) => (j === i ? { ...x, ...p } : x)));
  const leave = () => (!lines.some((x) => x.text || x.amount) || confirm(l("Bỏ các thông tin chưa lưu?", "Discard what you haven't saved?"))) && onClose();
  const save = () => {
    setError("");
    start(async () => {
      const r = await saveInvoice({ ...f, rate: readAmount(f.rate, "VND"), lines: lines.map((x) => ({ text: x.text, amount: readAmount(x.amount, cur) })) }).catch(() => ({ error: l("Không lưu được, thử lại", "Couldn't save, try again") }));
      if (r.error) return setError(r.error);
      onClose();
      router.refresh();
    });
  };
  return (
    <Modal title={l("Tạo hóa đơn", "New invoice")} onClose={leave} wide>
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); save(); }}>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Ref"><select className="input" required value={f.jobId} onChange={set("jobId")}><option value="">{l("Chọn…", "Choose…")}</option>{jobs.map((j) => <option key={j.id} value={j.id}>{j.text}</option>)}</select></Field>
          <Field label={l("Số hóa đơn", "Invoice no.")}><input className="input" maxLength={60} value={f.number} onChange={set("number")} placeholder={l("Để trống: lấy mã Ref", "Blank: the Ref")} /></Field>
          <Field label={l("Ngày phát hành", "Issue date")}><input type="date" required className="input dark:[color-scheme:dark]" value={f.issuedOn} onChange={set("issuedOn")} /></Field>
          <Field label={l("Hạn thanh toán", "Due date")}><input type="date" className="input dark:[color-scheme:dark]" min={f.issuedOn} value={f.due} onChange={set("due")} /></Field>
          <Field label={l("Tiền tệ", "Currency")}><select className="input" value={cur} onChange={set("currency")}><option>VND</option><option>USD</option></select></Field>
          {cur === "USD" && <Field label={l("Tỷ giá (VND/USD)", "Rate (VND/USD)")}><input className="input text-right tabular-nums" required inputMode="numeric" value={f.rate} onChange={set("rate")} onBlur={() => setF({ ...f, rate: writeAmount(readAmount(f.rate, "VND"), "VND") })} /></Field>}
        </div>
        <div className="space-y-2">
          <p className="label !mb-0">{l("Khoản mục", "Items")}</p>
          {lines.map((x, i) => (
            <div key={i} className="flex items-center gap-2">
              <input className="input min-w-0 flex-1" maxLength={200} value={x.text} aria-label={`${l("Khoản mục", "Item")} ${i + 1}`} placeholder={l("VD: Phí thay thuyền viên", "e.g. Crew change fee")} onChange={(e) => line(i, { text: e.target.value })} />
              <input className="input !w-36 shrink-0 text-right tabular-nums" inputMode="decimal" value={x.amount} aria-label={`${l("Số tiền", "Amount")} ${i + 1}`} placeholder={cur} onChange={(e) => line(i, { amount: e.target.value })} onBlur={() => line(i, { amount: writeAmount(readAmount(x.amount, cur), cur) })} />
              <button type="button" disabled={lines.length === 1} className="p-1 disabled:opacity-30" aria-label={`${l("Bỏ dòng", "Remove line")} ${i + 1}`} onClick={() => setLines(lines.filter((_, j) => j !== i))}><X size={16} /></button>
            </div>
          ))}
          <div className="row"><button type="button" className="btn btn-sm" onClick={() => setLines([...lines, { text: "", amount: "" }])}>{l("+ Thêm dòng", "+ Add a line")}</button><b className="tabular-nums">{l("Tổng", "Total")} {cash(total, cur)}</b></div>
        </div>
        <Field label={l("Ghi chú", "Notes")}><input className="input" maxLength={500} value={f.note} onChange={set("note")} /></Field>
        {error && <p className="error" role="alert">{error}</p>}
        <div className="flex justify-end gap-2"><button type="button" className="btn" onClick={leave}>{l("Hủy", "Cancel")}</button><button className="btn-primary" disabled={pending}>{pending ? l("Đang lưu…", "Saving…") : l("Lưu", "Save")}</button></div>
      </form>
    </Modal>
  );
}
