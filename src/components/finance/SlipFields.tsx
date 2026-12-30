"use client";

import type { Slip } from "@/lib/reportStatus";
import { AmountInput } from "./DebtPicker";

type Text = Exclude<keyof Slip, "amount" | "currency">;
/** The details of a transfer, to check against its receipt. What isn't on the receipt stays empty. */
export function SlipFields({ vi, f, put, strict = false }: { vi: boolean; f: Slip; put: <K extends keyof Slip>(k: K, v: Slip[K]) => void; /** accounting needs the amount and the date */ strict?: boolean }) {
  const l = (a: string, b: string) => (vi ? a : b);
  const seen = l("Trích xuất từ chứng từ nếu có", "From the receipt, if shown");
  const box = (k: Text, label: string, max: number, hint = seen) => <label className="block"><span className="label">{label}</span><input className="input" maxLength={max} value={f[k]} placeholder={hint} onChange={(e) => put(k, e.target.value)} /></label>;
  return (
    <div className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <div><span className="label">{l("Số tiền", "Amount")}{strict && " *"}</span><AmountInput value={f.amount} cur={f.currency} label={l("Số tiền", "Amount")} onChange={(n) => put("amount", n)} /></div>
        <label className="block"><span className="label">{l("Tiền tệ", "Currency")}</span><select className="input" value={f.currency} onChange={(e) => put("currency", e.target.value === "USD" ? "USD" : "VND")}><option>VND</option><option>USD</option></select></label>
        <label className="block"><span className="label">{l("Ngày giao dịch", "Date")}{strict && " *"}</span><input type="date" required={strict} className="input dark:[color-scheme:dark]" value={f.date} onChange={(e) => put("date", e.target.value)} /></label>
        <label className="block"><span className="label">{l("Giờ giao dịch", "Time")}</span><input type="time" step={1} className="input dark:[color-scheme:dark]" value={f.time} onChange={(e) => put("time", e.target.value)} /></label>
      </div>
      {box("bankRef", l("Mã giao dịch ngân hàng", "Bank transaction number"), 80)}
      <div className="grid gap-4 sm:grid-cols-2">
        {box("payer", l("Người chuyển tiền", "Sent by"), 200)}
        {box("payee", l("Người thụ hưởng", "Payee"), 200)}
        {box("payerBank", l("Ngân hàng chuyển", "Sending bank"), 80)}
        {box("payeeBank", l("Ngân hàng nhận", "Receiving bank"), 80)}
        {box("payerAccount", l("Tài khoản chuyển (4 số cuối)", "Sending account (last 4)"), 4, "")}
        {box("payeeAccount", l("Tài khoản nhận (4 số cuối)", "Receiving account (last 4)"), 4, "")}
      </div>
      {box("content", l("Nội dung chuyển khoản", "Transfer description"), 300)}
    </div>
  );
}

/** The receipts themselves: pictures as pictures, a PDF in a frame. */
export function Evidence({ vi, files }: { vi: boolean; files: { url: string; name: string; pdf: boolean }[] }) {
  return (
    <div className="space-y-3">
      {files.map((f) => (
        <figure key={f.url} className="overflow-hidden rounded-xl border border-slate-200 bg-slate-50 dark:border-slate-700 dark:bg-slate-950">
          {f.pdf ? <iframe src={f.url} title={f.name} className="h-96 w-full" /> : <a href={f.url} target="_blank" rel="noreferrer"><img src={f.url} alt={f.name} className="mx-auto max-h-[36rem] w-full object-contain" /></a>}
          <figcaption className="truncate border-t border-slate-200 px-3 py-2 text-xs dark:border-slate-700"><a className="link" href={f.url} target="_blank" rel="noreferrer">{f.name}</a> · {vi ? "mở tệp gốc" : "open the original"}</figcaption>
        </figure>
      ))}
    </div>
  );
}
