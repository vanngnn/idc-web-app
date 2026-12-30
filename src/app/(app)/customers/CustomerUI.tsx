"use client";

import { ActionForm } from "@/components/ActionForm";
import { useActionState, useEffect, useState, useTransition } from "react";
import { translator, type Lang } from "@/lib/i18n";
import { Field, Modal } from "@/components/Modal";

import {
  deleteTrip,
  saveCustomer,
  toggleCustomerHidden,
} from "./actions";

export type CustomerLite = {
  id: string;
  name: string;
  shortName: string;
  contact?: string | null;
  address?: string | null;
  note: string | null;
  folderName: string | null;
  hidden: boolean;
  /** letters of its Refs (LP) */
  refCode?: string;
  /** already used on a job */
  refLocked?: boolean;
};

export function CustomerToolbar({
  lang,
  canEdit,
}: {
  lang: Lang;
  canEdit: boolean;
}) {
  const t = translator(lang);
  const [adding, setAdding] = useState(false);
  if (!canEdit) return null;
  return (
    <>
      <div className="flex flex-wrap gap-2">
        <button className="btn-primary" onClick={() => setAdding(true)}>
          {t("cus.add")}
        </button>
      </div>
      {adding && (
        <CustomerForm
          lang={lang}
          customer={null}
          onClose={() => setAdding(false)}
        />
      )}
    </>
  );
}

export function CustomerRowActions({
  lang,
  customer,
}: {
  lang: Lang;
  customer: CustomerLite;
}) {
  const t = translator(lang);
  const [editing, setEditing] = useState(false);
  const [pending, start] = useTransition();
  return (
    <div className="flex gap-2">
      <button className="btn btn-sm" onClick={() => setEditing(true)}>
        {t("c.edit")}
      </button>
      <button
        className="btn btn-sm"
        disabled={pending}
        onClick={() => start(async () => (await toggleCustomerHidden(customer.id)))}
      >
        {customer.hidden ? t("c.unhide") : t("c.hide")}
      </button>
      {editing && (
        <CustomerForm
          lang={lang}
          customer={customer}
          onClose={() => setEditing(false)}
        />
      )}
    </div>
  );
}

export function CustomerForm({
  lang,
  customer,
  onClose,
}: {
  lang: Lang;
  customer: CustomerLite | null;
  onClose: () => void;
}) {
  const t = translator(lang);
  const [state, action, pending] = useActionState(saveCustomer, undefined);
  useEffect(() => {
    if (state?.ok) onClose();
  }, [state, onClose]);
  return (
    <Modal
      title={customer ? t("cus.editTitle") : t("cus.newTitle")}
      onClose={onClose}
    >
      <ActionForm action={action} className="space-y-3">
        <input type="hidden" name="id" value={customer?.id ?? ""} />
        <div className="grid gap-3 sm:grid-cols-[120px_1fr]">
          <Field label={t("cus.code")}>
            <input name="refCode" defaultValue={customer?.refCode ?? ""} readOnly={customer?.refLocked} maxLength={6} placeholder="LP" className="input uppercase placeholder:normal-case read-only:bg-slate-50 dark:read-only:bg-slate-800" />
          </Field>
          <Field label={t("cus.name")}>
            <input
              name="name"
              defaultValue={customer?.name ?? ""}
              className="input"
              required
            />
          </Field>
        </div>
        <p className="help">
          {customer?.refLocked
            ? lang === "vi" ? "Đã có hồ sơ dùng mã này nên không đổi được." : "Jobs already use this code, so it can't change."
            : lang === "vi" ? "Mã đứng đầu số Ref: LP → LP27-001. Để trống thì hệ thống tự đề xuất." : "The code starts every Ref: LP → LP27-001. Leave it empty to have one proposed."}
        </p>
        <Field label={t("cus.short")}>
          <input
            name="shortName"
            defaultValue={customer?.shortName ?? ""}
            className="input"
          />
        </Field>
        <Field label={t("contact")}>
          <input
            className="input"
            name="contact"
            defaultValue={customer?.contact ?? ""}
          />
        </Field>
        <Field label={t("address")}>
          <input
            className="input"
            name="address"
            defaultValue={customer?.address ?? ""}
          />
        </Field>
        <Field label={t("c.notes")}>
          <textarea
            name="note"
            defaultValue={customer?.note ?? ""}
            className="input"
            rows={3}
          />
        </Field>
        {state?.error && <p className="error">{state.error}</p>}
        <div className="flex justify-end">
          <button className="btn-primary" disabled={pending}>
            {customer ? t("c.save") : t("c.create")}
          </button>
        </div>
      </ActionForm>
    </Modal>
  );
}

export type TripLite = {
  id: string;
  ref: string;
  service: string | null;
  vessel: string;
  folderName: string | null;
};

export function CustomerDetail({
  lang,
  customer,
  trips,
  canEdit,
}: {
  lang: Lang;
  customer: CustomerLite;
  trips: TripLite[];
  canEdit: boolean;
}) {
  const t = translator(lang);
  const [q, setQ] = useState("");
  const [editing, setEditing] = useState(false);
  const [, start] = useTransition();

  const shown = trips.filter((tr) =>
    `${tr.ref} ${tr.vessel} ${tr.service ?? ""}`
      .toLowerCase()
      .includes(q.toLowerCase()),
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        {canEdit && (
          <button className="btn" onClick={() => setEditing(true)}>
            {t("c.edit")}
          </button>
        )}
      </div>

      <div className="card space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-semibold">
            {t("cus.tripList")} ({trips.length})
          </h2>
          <div className="flex flex-wrap gap-2">
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              className="input w-64"
              placeholder={t("agy.searchPh")}
            />
            {canEdit && (
              <a
                className="btn-primary"
                href={"/jobs?customer=" + customer.id}
              >
                {t("nav.jobs")} ↗
              </a>
            )}
          </div>
        </div>
        {shown.length === 0 ? (
          <p className="muted py-6 text-center">{t("cus.noTrips")}</p>
        ) : (
          <table className="table">
            <thead>
              <tr>
                <th>{t("f.ref")}</th>
                <th>{t("cus.service")}</th>
                <th>{t("cus.vessel")}</th>
                {canEdit && <th />}
              </tr>
            </thead>
            <tbody>
              {shown.map((tr) => (
                <tr key={tr.id}>
                  <td className="font-medium">{tr.ref}</td>
                  <td>{tr.service}</td>
                  <td>{tr.vessel}</td>
                  {canEdit && (
                    <td className="text-right">
                      <button
                        className="btn-danger btn-sm"
                        onClick={() =>
                          confirm(t("c.confirmDelete")) &&
                          start(async () => (await deleteTrip(tr.id)))
                        }
                      >
                        {t("c.delete")}
                      </button>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {editing && (
        <CustomerForm
          lang={lang}
          customer={customer}
          onClose={() => setEditing(false)}
        />
      )}
    </div>
  );
}
