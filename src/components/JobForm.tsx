"use client";

import { details, detailValues, hasItems, isDirect } from "@/lib/workspace";
import { ActionForm } from "@/components/ActionForm";
import { useActionState, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { translator, type Lang } from "@/lib/i18n";
import { saveJob } from "@/actions/jobs";
import { Field, Modal } from "./Modal";
import { AgyCreateForm } from "./AgyCreateForm";
import { ServiceItemsForm } from "./ServiceItemsForm";
import { ClientPicker } from "./ClientPicker";

export type Option = { id: string; name: string };
export type JobLite = {
  id: string;
  masterId: string | null;
  service: string | null;
  instructions: string | null;
  code: string;
  title: string;
  status: string;
  customerId: string;
  departmentId: string | null;
  vesselName: string | null;
  port: string | null;
  eta: string | null;
  etd: string | null;
  assigneeId: string | null;
  note: string | null;
};

type Common = {
  initialClient?: string;
  source?: { id: string; service: string; title: string; customerId: string };
  /** AGY of an older service record */
  master?: JobLite;
  preview?: string;
  lang: Lang;
  customers: Option[];
  departments: Option[];
  users: Option[];
};

export function JobForm({
  lang,
  job,
  customers,
  initialClient,
  master,
  source,
  preview,
  users,
  onClose,
}: Common & { job: JobLite | null; onClose: () => void }) {
  const t = translator(lang);
  const vi = lang === "vi",
    category = job?.service ?? "AGY",
    direct = !!job && isDirect(job);
  const values = detailValues(job?.instructions);
  const [clientId, setClientId] = useState(
    job?.customerId && job.customerId !== "pending-client"
      ? job.customerId
      : (source?.customerId ?? initialClient ?? ""),
  );
  // An older service record follows its AGY; a customer's own job keeps the customer its Ref is numbered for.
  const linked = !!master || !!job?.masterId,
    fixed = linked || direct;
  const router = useRouter();
  const [state, action, pending] = useActionState(saveJob, undefined);
  useEffect(() => {
    if (state?.ok) {
      onClose();
      if (!job && state.id) router.push(`/jobs/${state.id}`);
    }
  }, [state, onClose, job, router]);

  return (
    <Modal
      title={job ? t("job.editTitle") : t("job.newTitle")}
      onClose={onClose}
      wide
    >
      <ActionForm action={action} className="grid gap-3 md:grid-cols-2">
        <input type="hidden" name="id" value={job?.id ?? ""} />
        <input type="hidden" name="service" value={category} />
        <input type="hidden" name="quoteId" value={source?.id ?? ""} />
        <div className="notice">
          {master && master.code + " → "}
          {job?.code ??
            preview ??
            category + " · " + (vi ? "Tự động" : "Automatic")}
        </div>
        <Field label={t("job.status")}>
          <select
            name="status"
            defaultValue={job?.status ?? "OPEN"}
            className="input"
          >
            {(["OPEN", "IN_PROGRESS", "DONE", "CANCELLED"] as const).map(
              (s) => (
                <option key={s} value={s}>
                  {t(`js.${s}`)}
                </option>
              ),
            )}
          </select>
        </Field>
        <Field label={t("job.name")} className="md:col-span-2">
          <input
            name="title"
            defaultValue={job?.title ?? source?.title ?? ""}
            className="input"
            required
          />
        </Field>
        <Field label={t("job.customer")}>
          {fixed ? (
            <div className="input bg-slate-50 dark:bg-slate-800">
              {customers.find((c) => c.id === (master?.customerId ?? job?.customerId))?.name ?? (vi ? "Chưa gán khách hàng" : "No client yet")}
              <span className="ml-1 text-xs text-slate-500">{direct ? (vi ? "(theo mã Ref)" : "(set by the Ref)") : vi ? "(theo hồ sơ AGY)" : "(from the AGY job)"}</span>
            </div>
          ) : (
            <ClientPicker
              customers={customers}
              value={clientId}
              onChange={setClientId}
              vi={vi}
              required
            />
          )}
        </Field>
        {(details[category] || []).map(([key, vn, en, type]) => (
          <Field key={key} label={vi ? vn : en}>
            {type === "done" ? (
              <select className="input" name={key} defaultValue={values[key] || ""}>
                <option value="">{vi ? "Chưa hoàn thành" : "Not done"}</option>
                <option value="done">{vi ? "Đã hoàn thành" : "Done"}</option>
              </select>
            ) : (
            <input
              type={type || "text"}
              min={type === "number" ? 0 : undefined}
              className="input"
              name={key}
              defaultValue={values[key] || ""}
            />
            )}
          </Field>
        ))}
        <Field label={vi ? "Hướng dẫn" : "Instructions"}>
          <textarea
            name="extra"
            defaultValue={values.extra || ""}
            className="input"
          />
        </Field>
        <Field label={t("f.vessel")}>
          <input
            name="vesselName"
            readOnly={linked}
            defaultValue={master?.vesselName ?? job?.vesselName ?? ""}
            className="input"
          />
        </Field>
        <Field label={t("f.port")}>
          <input
            name="port"
            readOnly={linked}
            defaultValue={master?.port ?? job?.port ?? ""}
            className="input"
          />
        </Field>
        <Field label={vi ? "Ngày bắt đầu / ETA" : "Start date / ETA"}>
          <input
            name="eta"
            type="date"
            defaultValue={job?.eta ?? ""}
            className="input"
          />
        </Field>
        <Field label={vi ? "Hạn chót / ETD" : "Due date / ETD"}>
          <input
            name="etd"
            type="date"
            defaultValue={job?.etd ?? ""}
            className="input"
          />
        </Field>
        <Field label={t("job.assignee")}>
          <select
            name="assigneeId"
            defaultValue={job?.assigneeId ?? ""}
            className="input"
          >
            <option value="">{t("c.unassigned")}</option>
            {users.map((u) => (
              <option key={u.id} value={u.id}>
                {u.name}
              </option>
            ))}
          </select>
        </Field>
        <Field label={t("c.notes")} className="md:col-span-2">
          <textarea
            name="note"
            defaultValue={job?.note ?? ""}
            className="input"
            rows={3}
          />
        </Field>
        {state?.error && <p className="error md:col-span-2">{state.error}</p>}
        <div className="flex justify-end md:col-span-2">
          <button className="btn-primary" disabled={pending}>
            {job ? t("c.save") : t("c.create")}
          </button>
        </div>
      </ActionForm>
    </Modal>
  );
}

/** Button that opens the job form. */
export function JobFormButton(
  props: Common & { job: JobLite | null; label: string; className?: string },
) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        className={props.className ?? "btn-primary"}
        onClick={() => setOpen(true)}
      >
        {props.label}
      </button>
      {open &&
        (!props.job ? (
          <AgyCreateForm
            lang={props.lang}
            customers={props.customers}
            users={props.users}
            preview={props.preview}
            initialClient={props.source?.customerId ?? props.initialClient}
            quote={props.source ? { id: props.source.id, title: props.source.title } : undefined}
            onClose={() => setOpen(false)}
          />
        ) : hasItems(props.job.service) ? (
          <ServiceItemsForm
            service={props.job.service}
            lang={props.lang}
            job={props.job}
            master={props.master}
            customers={props.customers}
            users={props.users}
            onClose={() => setOpen(false)}
          />
        ) : (
          <JobForm {...props} onClose={() => setOpen(false)} />
        ))}
    </>
  );
}
