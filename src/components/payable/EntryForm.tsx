"use client";

import { removePayroll } from "@/actions/payroll";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { removeVendorEntry, removeBatch, saveVendorEntry } from "@/actions/payments";
import { Modal } from "../Modal";
import { FileDrop } from "./FileDrop";

/** Balance brought forward, corrections and refunds of a vendor. */
export function EntryButton({ vi, account, jobs, today, opened }: { vi: boolean; account: string; jobs: { id: string; text: string }[]; today: string; /** there is a balance brought forward already */ opened: boolean }) {
  const l = (a: string, b: string) => (vi ? a : b);
  const router = useRouter();
  const [open, setOpen] = useState(false),
    [type, setType] = useState(opened ? "MORE" : "OPENING"),
    [amount, setAmount] = useState(""),
    [files, setFiles] = useState<File[]>([]),
    [error, setError] = useState(""),
    [pending, start] = useTransition();
  const help: Record<string, string> = {
    OPENING: l("Số tiền IDC còn nợ vendor trước khi bắt đầu ghi trên hệ thống.", "What IDC already owed this vendor before using this system."),
    MORE: l("Tăng số tiền IDC còn nợ.", "Raises what IDC owes."),
    LESS: l("Giảm số tiền IDC còn nợ, ví dụ vendor giảm giá.", "Lowers what IDC owes, such as a discount."),
    REFUND: l("Vendor trừ tiền vào công nợ, dùng cho lần thanh toán sau. Nếu vendor chuyển tiền về IDC, ghi ở Giao dịch → Vendor.", "Taken off what IDC owes, for a later payment. If the vendor sends the money back, record it under Transactions → Vendors."),
  };
  const save = (fd: FormData) => {
    for (const f of files) fd.append("files", f);
    setError("");
    start(async () => {
      const r = await saveVendorEntry(account, fd).catch(() => ({ error: l("Không lưu được, thử lại", "Couldn't save, try again") }));
      if (r.error) return setError(r.error);
      setOpen(false);
      setAmount("");
      setFiles([]);
      setType("MORE");
      router.refresh();
    });
  };
  return (
    <>
      <button type="button" className="btn" onClick={() => setOpen(true)}>{opened ? l("+ Điều chỉnh", "+ Correction") : l("+ Số dư đầu / Điều chỉnh", "+ Opening balance / Correction")}</button>
      {open && (
        <Modal title={l("Ghi vào sổ công nợ", "Add to the ledger")} onClose={() => !pending && setOpen(false)}>
          <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); save(new FormData(e.currentTarget)); }}>
            <label className="block"><span className="label">{l("Loại giao dịch", "Kind")}</span>
              <select name="type" className="input" value={type} onChange={(e) => setType(e.target.value)}>
                {!opened && <option value="OPENING">{l("Công nợ từ kỳ trước", "Balance brought forward")}</option>}
                <option value="MORE">{l("Điều chỉnh tăng", "Correction up")}</option>
                <option value="LESS">{l("Điều chỉnh giảm", "Correction down")}</option>
                <option value="REFUND">{l("Vendor hoàn tiền", "Refund from the vendor")}</option>
              </select>
              <span className="help block">{help[type]} {l("Không tính vào lợi nhuận.", "Not counted in profit.")}</span>
            </label>
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="block"><span className="label">{l("Ngày phát sinh", "Date")} *</span><input type="date" name="date" required defaultValue={today} className="input dark:[color-scheme:dark]" /></label>
              <label className="block"><span className="label">{l("Số tiền (VND)", "Amount (VND)")} *</span><input name="amount" required inputMode="numeric" className="input text-right tabular-nums" value={amount} onChange={(e) => setAmount(e.target.value.replace(/\D/g, "").slice(0, 13).replace(/^0+/, "").replace(/\B(?=(\d{3})+$)/g, "."))} /></label>
            </div>
            {type !== "OPENING" && <label className="block"><span className="label">Ref</span><select name="jobId" className="input" defaultValue=""><option value="">{l("Không gắn Ref", "No Ref")}</option>{jobs.map((j) => <option key={j.id} value={j.id}>{j.text}</option>)}</select></label>}
            <label className="block"><span className="label">{type === "OPENING" ? l("Ghi chú", "Note") : l("Lý do", "Reason") + " *"}</span><input name="note" className="input" maxLength={500} required={type !== "OPENING"} /></label>
            <FileDrop title={l("Đính kèm chứng từ", "Attach documents")} hint="PDF, JPG, PNG" remove={l("Bỏ", "Remove")} files={files} onChange={setFiles} />
            {error && <p role="alert" className="error">{error}</p>}
            <div className="flex justify-end gap-2"><button type="button" className="btn" disabled={pending} onClick={() => setOpen(false)}>{l("Hủy", "Cancel")}</button><button className="btn-primary" disabled={pending || !amount}>{pending ? l("Đang lưu…", "Saving…") : l("Lưu", "Save")}</button></div>
          </form>
        </Modal>
      )}
    </>
  );
}

/** Takes back a payment or a ledger entry, then returns to the vendor. */
export function RemoveLedger({ vi, kind, id, what, back }: { vi: boolean; kind: "payment" | "remittance" | "other" | "entry" | "payroll"; id: string; what: string; back: string }) {
  const l = (a: string, b: string) => (vi ? a : b);
  const router = useRouter();
  const [error, setError] = useState(""),
    [pending, start] = useTransition();
  const ask = kind === "remittance" ? l(`Xóa ${what}? Các Ref đã thu sẽ còn nợ lại.`, `Remove ${what}? The Refs it paid will be owed again.`) : kind === "payment" ? l(`Xóa ${what}? Các khoản đã trả sẽ còn nợ lại.`, `Remove ${what}? What it paid will be owed again.`) : kind === "payroll" ? l(`Xóa ${what}? Lương và chi phí đã trả trong khoản này sẽ còn nợ lại.`, `Remove ${what}? The salary and expenses it paid will be owed again.`) : l(`Xóa ${what}?`, `Remove ${what}?`);
  return (
    <span className="print:hidden">
      <button type="button" className="btn text-red-600 dark:text-red-400" disabled={pending} onClick={() => confirm(ask) && start(async () => {
        const r = await (kind === "entry" ? removeVendorEntry(id) : kind === "payroll" ? removePayroll(id) : removeBatch(id));
        if (r.error) return setError(r.error);
        router.push(back);
      })}>{pending ? l("Đang xóa…", "Removing…") : l("Xóa", "Remove")}</button>
      {error && <span role="alert" className="error mt-1 block">{error}</span>}
    </span>
  );
}
