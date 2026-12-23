"use client";

import { ActionForm } from "@/components/ActionForm";
import { useActionState, useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { translator, type Lang } from "@/lib/i18n";
import { Field, Modal } from "@/components/Modal";

import {
  deleteTrip,
  importCustomersFromFolder,
  importTripsFromFolder,
  openCustomerFolder,
  saveCustomer,
  toggleCustomerHidden,
} from "./actions";

export type CustomerLite = {
  id: string;
  code: string | null;
  name: string;
  shortName: string;
  contact?: string | null;
  address?: string | null;
  note: string | null;
  folderName: string | null;
  hidden: boolean;
};

export function CustomerToolbar({
  lang,
  year,
  canEdit,
}: {
  lang: Lang;
  year: number;
  canEdit: boolean;
}) {
  const t = translator(lang);
  const [adding, setAdding] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  if (!canEdit) return null;
  return (
    <>
      <div className="flex flex-wrap gap-2">
        <button
          className="btn"
          disabled={pending}
          onClick={() =>
            start(async () => {
              const r = await importCustomersFromFolder(year);
              setMsg(
                r.error
                  ? { ok: false, text: r.error }
                  : { ok: true, text: r.message ?? "" },
              );
            })
          }
        >
          {t("cus.import")}
        </button>
        <button className="btn-primary" onClick={() => setAdding(true)}>
          {t("cus.add")}
        </button>
      </div>
      {msg && <p className={msg.ok ? "notice" : "error"}>{msg.text}</p>}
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
            <input
              name="code"
              defaultValue={customer?.code ?? ""}
              className="input"
            />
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
        <Field label={t("cus.short")}>
          <input
            name="shortName"
            defaultValue={customer?.shortName ?? ""}
            className="input"
          />
        </Field>
        <Field label={t("f.folder")} help={t("agy.folderTpl")}>
          <input
            name="folderName"
            defaultValue={customer?.folderName ?? ""}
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
  year,
  customer,
  trips,
  canEdit,
  folderRel,
}: {
  lang: Lang;
  year: number;
  customer: CustomerLite;
  trips: TripLite[];
  canEdit: boolean;
  folderRel: string;
}) {
  const t = translator(lang);
  const router = useRouter();
  const [q, setQ] = useState("");
  const [editing, setEditing] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();

  const open = (sub?: string) =>
    start(async () => {
      const r = await openCustomerFolder(customer.id, year, sub);
      if (r.error)
        router.push(
          `/files?path=${encodeURIComponent(folderRel + (sub ? `/${sub}` : ""))}`,
        );
    });

  const shown = trips.filter((tr) =>
    `${tr.ref} ${tr.vessel} ${tr.service ?? ""}`
      .toLowerCase()
      .includes(q.toLowerCase()),
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        <button className="btn" onClick={() => open()} disabled={pending}>
          📁 {t("c.open")}
        </button>
        {canEdit && (
          <button className="btn" onClick={() => setEditing(true)}>
            {t("c.edit")}
          </button>
        )}
      </div>
      {msg && <p className={msg.ok ? "notice" : "error"}>{msg.text}</p>}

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
              <>
                <button
                  className="btn"
                  disabled={pending}
                  onClick={() =>
                    start(async () => {
                      const r = await importTripsFromFolder(customer.id, year);
                      setMsg(
                        r.error
                          ? { ok: false, text: r.error }
                          : { ok: true, text: r.message ?? "" },
                      );
                    })
                  }
                >
                  {t("cus.importTrips")}
                </button>
                <a
                  className="btn-primary"
                  href={"/jobs?customer=" + customer.id}
                >
                  {t("nav.jobs")} ↗
                </a>
              </>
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
                <th>📁</th>
                {canEdit && <th />}
              </tr>
            </thead>
            <tbody>
              {shown.map((tr) => (
                <tr key={tr.id}>
                  <td className="font-medium">{tr.ref}</td>
                  <td>{tr.service}</td>
                  <td>{tr.vessel}</td>
                  <td>
                    <button
                      className="btn btn-sm"
                      onClick={() => open(tr.folderName ?? undefined)}
                    >
                      📁
                    </button>
                  </td>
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
