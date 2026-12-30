"use client";

import Link from "next/link";
import { Calendar, CheckCircle2, ChevronDown } from "lucide-react";
import type { Lang } from "@/lib/i18n";
import { fmtDate } from "@/lib/format";
import { Modal } from "./Modal";

/* Building blocks shared by the crew change, dunnage and spare parts forms. */

export const control =
  "h-10 w-full rounded-full border border-stone-300 bg-white text-sm dark:border-slate-700 dark:bg-slate-900";
export const focus =
  "outline-none focus:border-stone-500 focus:ring-2 focus:ring-stone-200 dark:focus:ring-slate-700";
export const caption = "mb-1 block text-sm text-stone-600 dark:text-slate-400";
export const section = "space-y-3 border-t border-stone-200 pt-5 dark:border-slate-700";

export const primary =
  "inline-flex items-center justify-center rounded-lg bg-[#766a58] px-4 py-2.5 text-sm font-medium text-white hover:bg-[#635949] disabled:opacity-50";

/** Confirmation shown once a new service has been saved. */
export function ServiceCreated({
  lang,
  title,
  id,
  code,
  saved,
  facts,
  onClose,
}: {
  lang: Lang;
  title: string;
  id: string;
  code: string;
  /** who and what it is for */
  saved: string;
  facts: [string, React.ReactNode][];
  onClose: () => void;
}) {
  const l = (vi: string, en: string) => (lang === "vi" ? vi : en);
  return (
    <Modal title={title} onClose={onClose}>
      <div className="space-y-5">
        <div role="status" className="flex flex-col items-center gap-2 text-center">
          <CheckCircle2 size={44} strokeWidth={1.6} className="text-emerald-600 dark:text-emerald-400" aria-hidden />
          <p className="text-2xl font-semibold tabular-nums">{code}</p>
          <p className="muted">
            {l("Đã lưu cho", "Saved for")} {saved}
          </p>
        </div>
        <dl className="grid grid-cols-3 gap-2 rounded-xl bg-stone-100 p-3 text-center dark:bg-slate-800">
          {facts.map(([k, v]) => (
            <div key={k}>
              <dt className="text-sm text-stone-500 dark:text-slate-400">{k}</dt>
              <dd className="font-semibold tabular-nums">{v}</dd>
            </div>
          ))}
        </dl>
        <div className="grid gap-2 sm:grid-cols-2">
          <Link className="btn py-2.5" href={"/jobs/" + id}>
            {l("Xem hồ sơ", "Open the job")}
          </Link>
          <Link
            autoFocus
            className={primary}
            href="/dashboard"
          >
            {l("Về trang chủ", "Back to home page")}
          </Link>
        </div>
      </div>
    </Modal>
  );
}

export function Select({ name, label, defaultValue, value, onChange, children }: { name: string; label: React.ReactNode; defaultValue?: string; value?: string; onChange?: (v: string) => void; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className={caption}>{label}</span>
      <span className="relative block">
        <select name={name} defaultValue={defaultValue} value={value} onChange={onChange && ((e) => onChange(e.target.value))} className={`${control} ${focus} appearance-none pl-4 pr-10`}>
          {children}
        </select>
        <ChevronDown size={16} aria-hidden className="pointer-events-none absolute right-4 top-3 text-stone-500" />
      </span>
    </label>
  );
}

/** Native date input behind a dd/mm/yyyy pill; clicking anywhere on it opens the calendar. */
export function DatePick({
  name,
  label,
  placeholder,
  value,
  min,
  onChange,
}: {
  name: string;
  label: string;
  placeholder: string;
  value: string;
  min?: string;
  onChange: (v: string) => void;
}) {
  return (
    <label className="block">
      <span className={caption}>{label}</span>
      <span
        className={`relative flex items-center gap-2 px-4 ${control} focus-within:border-stone-500 focus-within:ring-2 focus-within:ring-stone-200 dark:focus-within:ring-slate-700`}
      >
        <Calendar size={15} aria-hidden className="text-stone-500" />
        <span className={`flex-1 ${value ? "" : "text-stone-400"}`}>{value ? fmtDate(value) : placeholder}</span>
        <ChevronDown size={16} aria-hidden className="text-stone-500" />
        <input
          type="date"
          name={name}
          value={value}
          min={min || undefined}
          onChange={(e) => onChange(e.target.value)}
          onClick={(e) => {
            try {
              e.currentTarget.showPicker();
            } catch {
              // older browsers: the field still accepts typing
            }
          }}
          className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
        />
      </span>
    </label>
  );
}
