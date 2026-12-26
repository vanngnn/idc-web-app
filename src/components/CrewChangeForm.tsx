"use client";

import { useActionState, useState } from "react";
import { useRouter } from "next/navigation";
import { LogIn, LogOut, Minus, Plus, type LucideIcon } from "lucide-react";
import type { Lang } from "@/lib/i18n";
import { fmtDate } from "@/lib/format";
import { serviceName } from "@/lib/workspace";
import { saveJob } from "@/actions/jobs";
import { ActionForm } from "./ActionForm";
import { Modal } from "./Modal";
import { DatePick, ServiceBasics, ServiceCreated, caption, control, focus, primary, section } from "./ServiceFormParts";
import type { JobLite, Option } from "./JobForm";

/** "Thêm dịch vụ thay thuyền viên": adds a crew change (CC) record to a master AGY job. */
export function CrewChangeForm({
  lang,
  master,
  customers,
  users,
  preview,
  source,
  onClose,
}: {
  lang: Lang;
  master: JobLite;
  customers: Option[];
  users: Option[];
  preview?: string;
  /** accepted quotation being converted into this record */
  source?: { id: string; title: string };
  onClose: () => void;
}) {
  const l = (vi: string, en: string) => (lang === "vi" ? vi : en);
  const router = useRouter();
  const [state, action, pending] = useActionState(saveJob, undefined);
  const [on, setOn] = useState(0);
  const [off, setOff] = useState(0);
  // Blank dates are saved as the master's, so start from those.
  const [eta, setEta] = useState(master.eta ?? "");
  const [etd, setEtd] = useState(master.etd ?? "");
  const [date, setDate] = useState("");

  const vessel = master.vesselName || master.title;
  const pick = l("Chọn ngày", "Choose a date");

  if (state?.ok && state.id)
    return (
      <ServiceCreated
        lang={lang}
        title={l("Đã tạo dịch vụ thay thuyền viên", "Crew change service created")}
        id={state.id}
        code={state.code ?? "CC"}
        linkedTo={`${master.code} · ${vessel}`}
        facts={[
          [l("Lên tàu", "Joining"), on],
          [l("Rời tàu", "Leaving"), off],
          [l("Ngày thay", "Change date"), fmtDate(date) || "—"],
        ]}
        onClose={() => {
          onClose();
          router.refresh();
        }}
      />
    );

  return (
    <Modal
      title={l("Thêm dịch vụ thay thuyền viên", "Add crew change service")}
      subtitle={`${master.code} → ${preview || "CC"}`}
      hideClose
      onClose={onClose}
      wide
    >
      <ActionForm action={action} className="space-y-5">
        <input type="hidden" name="service" value="CC" />
        <input type="hidden" name="masterId" value={master.id} />
        <input type="hidden" name="quoteId" value={source?.id ?? ""} />
        <input type="hidden" name="title" value={source?.title || `${serviceName("CC", lang)} · ${vessel}`} />

        <ServiceBasics lang={lang} master={master} customers={customers} users={users} />

        <div className="grid gap-3 sm:grid-cols-2">
          {[
            ["agent", "Agent", "OCN"],
            ["flag", l("Cờ tàu", "Flag"), "Singapore"],
            ["terminal", l("Cầu cảng", "Terminal"), "SITV"],
            ["letter", l("Công văn", "Official letter"), "VT"],
          ].map(([name, text, hint]) => (
            <label key={name} className="block">
              <span className={caption}>{text}</span>
              <input name={name} placeholder={hint} className={`${control} ${focus} px-4`} />
            </label>
          ))}
        </div>

        <section className={section}>
          <h3 className="font-semibold">{l("Thông tin thuyền viên", "Crew details")}</h3>
          <div className="grid gap-3 sm:grid-cols-2">
            <Stepper name="on" label={l("Lên tàu", "Joining")} Icon={LogIn} tone="text-emerald-700 dark:text-emerald-400" value={on} onChange={setOn} l={l} />
            <Stepper name="off" label={l("Rời tàu", "Leaving")} Icon={LogOut} tone="text-orange-700 dark:text-orange-400" value={off} onChange={setOff} l={l} />
          </div>
          <div className="flex items-center justify-between text-sm">
            <span className="text-stone-600 dark:text-slate-400">{l("Tổng số thuyền viên", "Total crew")}</span>
            <output className="text-base font-semibold">
              {on + off} {l("người", on + off === 1 ? "person" : "people")}
            </output>
          </div>
        </section>

        <section className={section}>
          <h3 className="font-semibold">{l("Lịch trình", "Schedule")}</h3>
          <DatePick name="date" label={l("Ngày thay thuyền viên dự kiến", "Planned crew change date")} placeholder={pick} value={date} onChange={setDate} />
          <div className="grid gap-3 sm:grid-cols-2">
            <DatePick name="eta" label={l("Ngày bắt đầu", "Start date")} placeholder={pick} value={eta} onChange={setEta} />
            <DatePick name="etd" label={l("Hạn hoàn thành", "Due date")} placeholder={pick} value={etd} min={eta} onChange={setEtd} />
          </div>
        </section>

        <section className={section}>
          <h3 className="font-semibold">{l("Thông tin bổ sung", "Additional information")}</h3>
          <label className="block">
            <span className={caption}>{l("Ghi chú & yêu cầu đặc biệt", "Notes & special requests")}</span>
            <textarea
              name="extra"
              rows={3}
              className={`w-full rounded-lg border border-stone-300 bg-white px-3 py-2 dark:border-slate-700 dark:bg-slate-900 ${focus}`}
              placeholder={l("Nhập hướng dẫn hoặc yêu cầu đặc biệt (nếu có)...", "Enter instructions or special requests (if any)...")}
            />
          </label>
        </section>

        {state?.error && <p className="error" role="alert">{state.error}</p>}

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-stone-200 pt-5 dark:border-slate-700">
          <span className="text-sm text-stone-600 dark:text-slate-400">
            {l("Mã dịch vụ được tạo tự động", "The service code is created automatically")}
          </span>
          <div className="flex gap-2">
            <button type="button" className="btn px-4 py-2.5" onClick={onClose}>
              {l("Hủy", "Cancel")}
            </button>
            <button
              className={primary}
              disabled={pending}
            >
              {pending ? l("Đang tạo…", "Creating…") : l("Tạo dịch vụ", "Create service")}
            </button>
          </div>
        </div>
      </ActionForm>
    </Modal>
  );
}

function Stepper({
  name,
  label,
  Icon,
  tone,
  value,
  onChange,
  l,
}: {
  name: string;
  label: string;
  Icon: LucideIcon;
  tone: string;
  value: number;
  onChange: (n: number) => void;
  l: (vi: string, en: string) => string;
}) {
  const set = (n: number) => onChange(Math.min(999, Math.max(0, Math.trunc(n) || 0)));
  const round =
    "grid h-9 w-9 shrink-0 place-items-center rounded-full border border-stone-300 hover:bg-stone-100 disabled:opacity-40 dark:border-slate-700 dark:hover:bg-slate-800";
  return (
    <div className="rounded-xl border border-stone-300 p-3 dark:border-slate-700">
      <div className="mb-3 flex items-center gap-2 font-medium">
        <Icon size={15} className={tone} aria-hidden />
        {label}
      </div>
      <div className="flex items-center justify-between gap-2">
        <button type="button" className={round} disabled={value === 0} onClick={() => set(value - 1)} aria-label={`${l("Bớt", "Decrease")}: ${label}`}>
          <Minus size={14} />
        </button>
        <input
          name={name}
          inputMode="numeric"
          aria-label={label}
          value={value}
          onFocus={(e) => e.target.select()}
          onChange={(e) => set(Number(e.target.value.replace(/\D/g, "")))}
          className={`w-20 rounded-lg border border-transparent bg-transparent text-center text-2xl font-semibold tabular-nums ${tone} ${focus}`}
        />
        <button type="button" className={round} onClick={() => set(value + 1)} aria-label={`${l("Thêm", "Increase")}: ${label}`}>
          <Plus size={14} />
        </button>
      </div>
    </div>
  );
}
