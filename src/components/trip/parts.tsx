"use client";

import { useEffect, useRef, useState } from "react";
import { CloudUpload } from "lucide-react";
import { readNumber } from "@/lib/tripParse";
import type { Currency } from "@/lib/trip";
import { RED_TEXT, field, type L } from "../stock/kit";
import { DatePick, caption } from "../ServiceFormParts";

const show = (v: number | null, c: Currency) => (v === null ? "" : c === "USD" ? v.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : v.toLocaleString("vi-VN"));

/** USD is written 1,234.56 here, but "1234,5" and "1.234,56" are understood too. */
export function readUsd(s: string): number | null {
  const v = s.replace(/[^\d.,-]/g, "");
  if (!/\d/.test(v)) return null;
  const n = Number(/,\d{1,2}$/.test(v) ? v.replace(/\./g, "").replace(",", ".") : v.replace(/,/g, ""));
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : null;
}

export function Money({ label, value, currency, onChange, disabled, hint }: { label: string; value: number | null; currency: Currency; onChange: (v: number | null) => void; disabled?: boolean; hint?: string }) {
  const [typing, setTyping] = useState<string | null>(null);
  return (
    <label className="block min-w-0">
      <span className={caption}>{label}</span>
      <input
        className={`${field} text-right tabular-nums disabled:opacity-60`}
        inputMode="decimal"
        disabled={disabled}
        placeholder={hint}
        value={(disabled ? null : typing) ?? show(value, currency)}
        onChange={(e) => {
          const s = e.target.value.replace(/[^\d.,-]/g, "").slice(0, 18);
          setTyping(s);
          onChange(currency === "USD" ? readUsd(s) : readNumber(s));
        }}
        onBlur={() => setTyping(null)}
      />
    </label>
  );
}

export function Text({ label, value, onChange, disabled, hint, max = 160 }: { label: string; value: string; onChange: (v: string) => void; disabled?: boolean; hint?: string; max?: number }) {
  return (
    <label className="block min-w-0">
      <span className={caption}>{label}</span>
      <input className={`${field} disabled:opacity-60`} value={value} disabled={disabled} placeholder={hint} maxLength={max} onChange={(e) => onChange(e.target.value)} />
    </label>
  );
}

export function Day({ label, value, onChange, disabled }: { label: string; value: string; onChange: (v: string) => void; disabled?: boolean }) {
  return (
    <fieldset disabled={disabled} className="min-w-0 disabled:opacity-60">
      <DatePick name="" label={label} placeholder="dd/mm/yyyy" value={value} onChange={onChange} />
    </fieldset>
  );
}

let serial = 0;
export const newId = () => `n${Date.now().toString(36)}${serial++}`;
export const MAX_FILE = 25 * 1024 * 1024;

/** The receipt of one hand-typed row: the stored one, or the one just chosen, with a button to change it. */
export function Receipt({ l, fileId, name, file, onFile, disabled }: { l: L; fileId: string; name: string; file: File | null; onFile: (f: File | null) => void; disabled: boolean }) {
  const picker = useRef<HTMLInputElement>(null);
  const [url, setUrl] = useState("");
  const [over, setOver] = useState(false);
  const [wrong, setWrong] = useState("");
  useEffect(() => {
    if (!file) return setUrl("");
    const u = URL.createObjectURL(file);
    setUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [file]);
  const take = (f: File | undefined) => {
    if (!f || disabled) return;
    const ok = f.size <= MAX_FILE;
    setWrong(ok ? "" : l(`${f.name} lớn hơn 25 MB`, `${f.name} is over 25 MB`));
    if (ok) onFile(f);
  };
  const src = url || (fileId && `/api/job-files/${fileId}#navpanes=0`);
  const frame = "w-full rounded-lg border border-slate-200 bg-white dark:border-slate-700";
  return (
    <div
      className={`min-w-0 rounded-lg ${over ? "ring-2 ring-sky-400" : ""}`}
      onDragOver={(e) => {
        e.preventDefault();
        setOver(!disabled);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setOver(false);
        take(e.dataTransfer.files[0]);
      }}
    >
      {src ? (
        <>
          {file?.type.startsWith("image/") ? <img src={src} alt={file.name} className={`${frame} max-h-[60vh] object-contain`} /> : <iframe key={src} src={src} title={l("Chứng từ", "Receipt")} className={`${frame} hidden h-[60vh] lg:block`} />}
          <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
            <a className="link break-all" href={src} target="_blank">{file?.name ?? name} ↗</a>
            {!disabled && <button type="button" className="link" onClick={() => picker.current?.click()}>{l("Đổi chứng từ", "Change receipt")}</button>}
            {file && !disabled && <button type="button" className="link" onClick={() => onFile(null)}>{l("Bỏ chọn", "Undo")}</button>}
          </div>
        </>
      ) : (
        <button type="button" disabled={disabled} className="flex w-full flex-col items-center justify-center gap-1 rounded-lg border border-dashed border-slate-300 px-4 py-10 text-center hover:border-sky-500 disabled:opacity-60 lg:min-h-64 dark:border-slate-600" onClick={() => picker.current?.click()}>
          <CloudUpload size={22} aria-hidden />
          <span className="font-medium">{disabled ? l("Chưa có chứng từ", "No receipt") : l("Thêm chứng từ cho dòng này", "Add the receipt for this row")}</span>
          {!disabled && <span className="muted">{l("Kéo thả hoặc bấm để chọn · PDF, JPG, PNG · tối đa 25 MB", "Drop it here or click to choose · PDF, JPG, PNG · up to 25 MB")}</span>}
        </button>
      )}
      {wrong && <p role="alert" className={`mt-2 text-sm ${RED_TEXT}`}>{wrong}</p>}
      <input
        ref={picker}
        type="file"
        accept="application/pdf,image/png,image/jpeg"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          take(f);
        }}
      />
    </div>
  );
}
