"use client";

import Link from "next/link";
import { Calendar, CheckCircle2, ChevronDown, Lock } from "lucide-react";
import { translator, type Lang } from "@/lib/i18n";
import { fmtDate } from "@/lib/format";
import { Modal } from "./Modal";
import type { JobLite, Option } from "./JobForm";

/* Building blocks shared by the crew change, dunnage and spare parts forms. */

export const control =
  "h-10 w-full rounded-full border border-stone-300 bg-white text-sm dark:border-slate-700 dark:bg-slate-900";
export const focus =
  "outline-none focus:border-stone-500 focus:ring-2 focus:ring-stone-200 dark:focus:ring-slate-700";
export const caption = "mb-1 block text-sm text-stone-600 dark:text-slate-400";
export const section = "space-y-3 border-t border-stone-200 pt-5 dark:border-slate-700";

export const primary =
  "inline-flex items-center justify-center rounded-lg bg-[#766a58] px-4 py-2.5 text-sm font-medium text-white hover:bg-[#635949] disabled:opacity-50";

/** Read-only client / vessel / port, then person in charge and status. */
export function ServiceBasics({
  lang,
  master,
  customers,
  users,
  job,
}: {
  lang: Lang;
  master: JobLite;
  customers: Option[];
  users: Option[];
  job?: JobLite | null;
}) {
  const t = translator(lang);
  const l = (vi: string, en: string) => (lang === "vi" ? vi : en);
  const vessel = master.vesselName || master.title;
  return (
    <>
        <section className="rounded-xl bg-stone-100 p-3 dark:bg-slate-800">
          <div className="mb-2 flex items-center justify-between text-sm font-medium">
            {l("Thông tin AGY gốc", "Master AGY details")}
            <Lock size={14} className="text-stone-500" aria-hidden />
          </div>
          <dl className="grid gap-3 sm:grid-cols-3">
            {[
              [t("job.customer"), customers.find((c) => c.id === master.customerId)?.name],
              [t("f.vessel"), vessel],
              [t("f.port"), master.port],
            ].map(([k, v]) => (
              <div key={k} className="min-w-0">
                <dt className="text-sm text-stone-500 dark:text-slate-400">{k}</dt>
                <dd className="break-words font-semibold">{v || "—"}</dd>
              </div>
            ))}
          </dl>
        </section>

        <section className="space-y-3">
          <h3 className="font-semibold">{l("Thông tin dịch vụ", "Service details")}</h3>
          <div className="grid gap-3 sm:grid-cols-2">
            <Select name="assigneeId" label={t("job.assignee")} defaultValue={job?.assigneeId ?? ""}>
              <option value="">{l("Chọn nhân viên", "Choose a person")}</option>
              {users.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.name}
                </option>
              ))}
            </Select>
            <Select name="status" label={t("job.status")} defaultValue={job?.status ?? "OPEN"}>
              {(["OPEN", "IN_PROGRESS", "DONE", "CANCELLED"] as const).map((s) => (
                <option key={s} value={s}>
                  {t(`js.${s}`)}
                </option>
              ))}
            </Select>
          </div>
        </section>
    </>
  );
}

/** Confirmation shown once a new service has been saved. */
export function ServiceCreated({
  lang,
  title,
  id,
  code,
  linkedTo,
  facts,
  onClose,
}: {
  lang: Lang;
  title: string;
  id: string;
  code: string;
  linkedTo: string;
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
            {l("Đã lưu và liên kết với", "Saved and linked to")} {linkedTo}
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
            {l("Xem dịch vụ", "View service")}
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

export function Select({ name, label, defaultValue, children }: { name: string; label: string; defaultValue?: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className={caption}>{label}</span>
      <span className="relative block">
        <select name={name} defaultValue={defaultValue} className={`${control} ${focus} appearance-none pl-4 pr-10`}>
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
