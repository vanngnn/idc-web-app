"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { savePayment } from "@/actions/payments";
import { vnd } from "@/lib/finance";
import { fmtDate } from "@/lib/format";
import { plainText } from "@/lib/vendorCosts";
import type { AccountChoice } from "@/lib/books";
import { AccountSelect } from "../finance/BankAccounts";
import { SearchBox } from "../stock/kit";
import { good, num, owed } from "../finance/look";
import { FileDrop } from "./FileDrop";

export type Payable = { key: string; date: string; ref: string; refHref: string; vessel: string; what: string; amount: number; paid: number; /** negative: credit to use up */ left: number };

/** Thanh toán Vendor: tick what is paid; each bill is paid in full unless a smaller amount is typed. */
export function VendorPayment({ vi, vendor, rows, debt, today, only, canAttach, accounts }: { vi: boolean; vendor: { id: string; name: string; code: string; label: string; href: string }; rows: Payable[]; debt: number; today: string; /** ticked from the start */ only?: string; canAttach: boolean; accounts: AccountChoice[] }) {
  const l = (a: string, b: string) => (vi ? a : b);
  const router = useRouter();
  const [picked, setPicked] = useState<Record<string, number>>(() => Object.fromEntries(rows.filter((r) => r.key === only).map((r) => [r.key, r.left])));
  const [q, setQ] = useState(""),
    [f, setF] = useState({ date: today, method: "BANK", account: "", accountId: "", reference: "", note: `IDC ${vi ? "thanh toán chi phí dịch vụ" : "payment for services"} - ${vendor.code || vendor.label}` }),
    [files, setFiles] = useState<File[]>([]),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [pending, start] = useTransition();
  const words = plainText(q).split(/\s+/).filter(Boolean),
    shown = rows.filter((r) => words.every((w) => plainText([r.ref, r.vessel, r.what].join(" ")).includes(w)));
  const chosen = rows.filter((r) => r.key in picked),
    total = chosen.reduce((n, r) => n + picked[r.key], 0),
    allShown = shown.length > 0 && shown.every((r) => r.key in picked);
  const money = (n: number) => (n < 0 ? "−" : "") + Math.abs(n).toLocaleString("vi-VN");
  const toggle = (list: Payable[], on: boolean) => {
    const next = { ...picked };
    for (const r of list) if (!on) delete next[r.key];
      else next[r.key] ??= r.left;
    setPicked(next);
  };
  const setPart = (r: Payable, text: string) => {
    const n = Math.min(Number(text.replace(/\D/g, "").slice(0, 13)) || 0, Math.abs(r.left));
    setPicked({ ...picked, [r.key]: r.left < 0 ? -n : n });
  };
  const waiting = pending || busy;
  const save = () => {
    const docs = new FormData();
    for (const x of files) docs.append("files", x);
    setError("");
    start(async () => {
      const r = await savePayment("OUT", vendor.id, "VND", f, chosen.map((x) => ({ key: x.key, amount: picked[x.key] })), docs).catch(() => ({ error: l("Không lưu được, thử lại", "Couldn't save, try again"), batch: undefined }));
      if (!r.batch) return setError(r.error ?? l("Không lưu được, thử lại", "Couldn't save, try again"));
      setBusy(true); // until the slip opens, so it can't be paid twice
      router.push(`/transactions/detail/${r.batch}?view=slip`);
    });
  };
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => setF({ ...f, [k]: e.target.value });
  return (
    <form className="space-y-5" onSubmit={(e) => { e.preventDefault(); save(); }}>
      <div className="grid gap-4 sm:grid-cols-2">
        <div><span className="label">{l("Nhà cung cấp", "Vendor")}</span><div className="rounded-xl border border-slate-200 px-3 py-2 dark:border-slate-700"><div className="font-medium">{vendor.name}</div>{vendor.code && <div className="text-xs text-slate-500">{vendor.code}</div>}</div></div>
        <label className="block"><span className="label">{l("Ngày thanh toán", "Paid on")} *</span><input type="date" required className="input dark:[color-scheme:dark]" value={f.date} onChange={set("date")} /></label>
        <label className="block"><span className="label">{l("Hình thức thanh toán", "Method")}</span><select className="input" value={f.method} onChange={set("method")}><option value="BANK">{l("Chuyển khoản", "Bank transfer")}</option><option value="CASH">{l("Tiền mặt", "Cash")}</option></select></label>
        <label className="block"><span className="label">{l("Số chứng từ thanh toán", "Document number")}</span><input className="input" maxLength={120} placeholder={l("Nhập số chứng từ", "Enter the number")} value={f.reference} onChange={set("reference")} /></label>
        {f.method === "BANK" && <AccountSelect vi={vi} accounts={accounts} cur="VND" value={f.accountId} onChange={(accountId) => setF({ ...f, accountId })} />}
      </div>
      <div className="rounded-xl bg-slate-50 p-4 dark:bg-slate-800">
        <div className="muted">{l("Tổng công nợ hiện tại", "Owed now")}</div>
        <div className="mt-1 text-2xl font-bold tabular-nums">{vnd(debt)}</div>
        <div className="muted mt-1">{l(`${rows.filter((r) => r.left > 0).length} khoản chi chưa thanh toán hết`, `${rows.filter((r) => r.left > 0).length} costs not fully paid`)}</div>
      </div>
      <div className="space-y-3">
        <h2 className="section-title">{l("Chọn khoản cần thanh toán", "Choose what to pay")}</h2>
        <div className="flex"><SearchBox value={q} onChange={setQ} hint={l("Tìm Ref, tên tàu, nội dung…", "Find a Ref, vessel, description…")} /></div>
        <div className="overflow-x-auto">
          <table className="table">
            <thead>
              <tr>
                <th className="w-8"><input type="checkbox" className="h-4 w-4" checked={allShown} disabled={!shown.length} aria-label={l("Chọn tất cả", "Choose all")} onChange={(e) => toggle(shown, e.target.checked)} /></th>
                <th>{l("Ngày", "Date")}</th><th>{l("Ref / Tàu", "Ref / Vessel")}</th><th>{l("Nội dung", "Description")}</th><th className="!text-right">{l("Số tiền", "Amount")}</th><th className="!text-right">{l("Còn phải trả", "Still to pay")}</th><th className="!text-right">{l("Trả lần này", "Paying now")}</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((r) => {
                const on = r.key in picked;
                return (
                  <tr key={r.key}>
                    <td><input type="checkbox" className="h-4 w-4" checked={on} aria-label={`${l("Trả", "Pay")} ${r.ref} ${r.what}`} onChange={(e) => toggle([r], e.target.checked)} /></td>
                    <td className="whitespace-nowrap" title={fmtDate(r.date)}>{fmtDate(r.date).slice(0, 5) || "—"}</td>
                    <td className="whitespace-nowrap">{r.refHref ? <Link className="link font-medium" href={r.refHref} target="_blank">{r.ref}</Link> : <span className="font-medium">{r.ref}</span>}{r.vessel && <div className="text-xs text-slate-500">{r.vessel}</div>}</td>
                    <td className="min-w-40">{r.what}</td>
                    <td className={num}>{money(r.amount)}</td>
                    <td className={`${num} font-medium ${r.left < 0 ? good : ""}`}>{money(r.left)}{r.paid !== 0 && <div className="text-xs font-normal text-slate-500">{l("Đã trả", "Paid")} {money(r.paid)}</div>}</td>
                    <td className="text-right">{on && <span className="inline-flex items-center gap-1">{r.left < 0 && "−"}<input className="input !w-32 text-right tabular-nums" inputMode="numeric" aria-label={`${l("Trả lần này cho", "Paying now for")} ${r.ref} ${r.what}`} value={picked[r.key] ? Math.abs(picked[r.key]).toLocaleString("vi-VN") : ""} onChange={(e) => setPart(r, e.target.value)} /></span>}</td>
                  </tr>
                );
              })}
              {!shown.length && <tr><td colSpan={7} className="muted !py-6 text-center">{rows.length ? l("Không tìm thấy", "Nothing found") : l("Không còn khoản nào phải trả", "Nothing left to pay")}</td></tr>}
            </tbody>
          </table>
        </div>
        <p className="muted">{l(`Đã chọn ${chosen.length} khoản chi · ${new Set(chosen.map((r) => r.ref)).size} Ref`, `${chosen.length} costs chosen · ${new Set(chosen.map((r) => r.ref)).size} Refs`)}</p>
      </div>
      <label className="block border-t border-slate-200 pt-5 dark:border-slate-700"><span className="label">{l("Nội dung chuyển khoản", "Transfer description")}</span><textarea className="input min-h-16" maxLength={500} value={f.note} onChange={set("note")} /></label>
      {canAttach ? <FileDrop title={l("Đính kèm chứng từ thanh toán", "Attach payment documents")} hint={l("Ủy nhiệm chi, biên lai chuyển khoản", "Payment order, transfer receipt")} remove={l("Bỏ", "Remove")} files={files} onChange={setFiles} /> : <p className="help">{l("Chưa đính kèm được chứng từ: cơ sở dữ liệu chưa có bảng này.", "Documents can't be attached yet: this database doesn't have the table.")}</p>}
      <dl className="space-y-3 rounded-xl bg-slate-50 p-4 dark:bg-slate-800">
        <div className="row"><dt>{l("Công nợ hiện tại", "Owed now")}</dt><dd className="tabular-nums">{vnd(debt)}</dd></div>
        <div className="row"><dt>{l("Thanh toán lần này", "Paying now")}</dt><dd className="text-lg font-bold tabular-nums text-teal-700 dark:text-teal-400">{vnd(total)}</dd></div>
        <div className="row border-t border-slate-200 pt-3 font-semibold dark:border-slate-700"><dt>{l("Công nợ sau thanh toán", "Owed after")}</dt><dd className={`text-lg font-bold tabular-nums ${debt - total > 0 ? owed.OUT : good}`}>{vnd(debt - total)}</dd></div>
      </dl>
      {error && <p role="alert" className="error">{error}</p>}
      <div className="flex justify-end gap-2">
        <Link className="btn" href={vendor.href}>{l("Hủy", "Cancel")}</Link>
        <button className="btn-primary" disabled={waiting || total <= 0}>{waiting ? l("Đang lưu…", "Saving…") : l("Xác nhận thanh toán", "Confirm payment")}</button>
      </div>
    </form>
  );
}
