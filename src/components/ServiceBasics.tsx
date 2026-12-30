"use client";

import { useState } from "react";
import { Lock } from "lucide-react";
import { translator, type Lang } from "@/lib/i18n";
import { VesselOwner } from "./fleet/VesselOwner";
import { Select } from "./ServiceFormParts";
import type { JobLite, Option } from "./JobForm";

/* Customer, vessel and port at the top of the dunnage and spare parts forms. */

export const PORTS = ["HCM", "Cái Mép", "Vũng Tàu", "Hải Phòng", "Đà Nẵng", "Quy Nhơn", "Nghi Sơn", "Cần Thơ"];
export function PortInput({ value, onChange, className, placeholder }: { value: string; onChange: (v: string) => void; className: string; placeholder?: string }) {
  return (
    <>
      <input id="job-port" name="port" list="job-ports" className={className} placeholder={placeholder} value={value} onChange={(e) => onChange(e.target.value)} />
      <datalist id="job-ports">
        {PORTS.map((p) => (
          <option key={p} value={p} />
        ))}
      </datalist>
    </>
  );
}

/** Client, vessel and port (fixed by the AGY for older records), then person in charge and status. */
export function ServiceBasics({
  lang,
  master,
  customers,
  users,
  job,
}: {
  lang: Lang;
  /** AGY of an older service record */
  master?: JobLite;
  customers: Option[];
  users: Option[];
  job?: JobLite | null;
}) {
  const t = translator(lang);
  const l = (vi: string, en: string) => (lang === "vi" ? vi : en);
  const [vessel, setVessel] = useState(job?.vesselName ?? ""),
    [port, setPort] = useState(job?.port ?? "");
  const name = (id?: string) => customers.find((c) => c.id === id)?.name;
  return (
    <>
        {!master ? (
          <section className="space-y-3">
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <span className="label">{t("job.customer")}</span>
                <div className="input bg-slate-50 dark:bg-slate-800">{name(job?.customerId) ?? "—"}</div>
              </div>
              <label className="block">
                <span className="label">{t("f.port")}</span>
                <PortInput className="input" value={port} onChange={setPort} />
              </label>
            </div>
            <VesselOwner l={l} value={vessel} onChange={setVessel} autoFocus={false} />
          </section>
        ) : (
        <section className="rounded-xl bg-stone-100 p-3 dark:bg-slate-800">
          <div className="mb-2 flex items-center justify-between text-sm font-medium">
            {l("Thông tin AGY gốc", "Master AGY details")}
            <Lock size={14} className="text-stone-500" aria-hidden />
          </div>
          <dl className="grid gap-3 sm:grid-cols-3">
            {[
              [t("job.customer"), name(master.customerId)],
              [t("f.vessel"), master.vesselName || master.title],
              [t("f.port"), master.port],
            ].map(([k, v]) => (
              <div key={k} className="min-w-0">
                <dt className="text-sm text-stone-500 dark:text-slate-400">{k}</dt>
                <dd className="break-words font-semibold">{v || "—"}</dd>
              </div>
            ))}
          </dl>
        </section>
        )}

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
