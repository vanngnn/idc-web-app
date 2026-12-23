"use client";

import { ActionForm } from "@/components/ActionForm";
import {
  useActionState,
  useEffect,
  useRef,
  useState,
  useTransition,
} from "react";
import { useRouter } from "next/navigation";
import { translator, type Lang } from "@/lib/i18n";
import { balanceOf, type AgyRow } from "@/lib/agy";
import { fmtDate, fmtMoney } from "@/lib/format";
import { Field, Modal } from "@/components/Modal";
import {
  importVoyagesFromFolder,
  openVoyageFolder,
  parseTripAccount,
  saveVoyage,
  updatePic,
} from "./actions";

type Props = {
  lang: Lang;
  year: number;
  rows: AgyRow[];
  canEdit: boolean;
  pics: string[];
  yearDir: string;
  filters: {
    q: string;
    month: string;
    onlyBalance: boolean;
    balanceCount: number;
  };
};

export function AgyView({
  lang,
  year,
  rows,
  canEdit,
  pics,
  yearDir,
  filters,
}: Props) {
  const t = translator(lang);
  const router = useRouter();
  const [editing, setEditing] = useState<AgyRow | "new" | null>(null);
  const [flash, setFlash] = useState<{
    kind: "ok" | "err";
    text: string;
  } | null>(null);
  const [pending, start] = useTransition();

  const totals = (cur: "USD" | "VND") => {
    const rs = rows.filter((r) => r.currency === cur);
    const sum = (f: (r: AgyRow) => number | null) =>
      rs.reduce((s, r) => s + (f(r) ?? 0), 0);
    return {
      advance: sum((r) => r.advanceAmount),
      ta: sum((r) => r.tripAccount),
      p1: sum((r) => r.payment1Amount),
      p2: sum((r) => r.payment2Amount),
      bal: sum((r) => balanceOf(r)),
    };
  };

  const openFolder = (r: AgyRow) =>
    start(async () => {
      const res = await openVoyageFolder(r.id);
      if (res.error) {
        // Not on the server machine → show the folder's files in the browser instead.
        const folder = r.folderName ?? `${r.ref} - ${r.vesselName}`;
        router.push(
          `/files?path=${encodeURIComponent(`${yearDir}/${folder}`)}`,
        );
      }
    });

  return (
    <>
      <div className="flex flex-wrap gap-2">
        {canEdit && (
          <>
            <button
              className="btn"
              disabled={pending}
              onClick={() =>
                start(async () => {
                  const res = await importVoyagesFromFolder(year);
                  setFlash(
                    res.error
                      ? { kind: "err", text: res.error }
                      : { kind: "ok", text: res.message ?? "" },
                  );
                })
              }
            >
              {t("agy.import")}
            </button>
            <button className="btn-primary" onClick={() => setEditing("new")}>
              {t("agy.add")}
            </button>
          </>
        )}
      </div>
      <p className="notice">{t("c.importFolderLocalOnly")}</p>
      {flash && (
        <p className={flash.kind === "ok" ? "notice" : "error"}>{flash.text}</p>
      )}

      <form
        className="card grid gap-3 md:grid-cols-[2fr_1fr_auto_auto] md:items-end"
        method="get"
      >
        <input type="hidden" name="year" value={year} />
        <Field label={t("c.search")}>
          <input
            name="q"
            defaultValue={filters.q}
            className="input"
            placeholder={t("agy.searchPh")}
          />
        </Field>
        <Field label={t("agy.month")}>
          <input
            name="month"
            type="month"
            defaultValue={filters.month}
            className="input"
          />
        </Field>
        <label className="flex items-center gap-2 pb-2 text-sm">
          <input
            type="checkbox"
            name="bal"
            value="1"
            defaultChecked={filters.onlyBalance}
          />
          {t("agy.onlyBalance")} ({filters.balanceCount})
        </label>
        <button className="btn-primary">{t("c.filter")}</button>
      </form>

      <div className="card overflow-x-auto p-0">
        <table className="table">
          <thead>
            <tr>
              <th>{t("col.ref")}</th>
              <th>{t("col.vessel")}</th>
              <th>📁</th>
              <th>{t("col.owner")}</th>
              <th>{t("col.arrival")}</th>
              <th>{t("col.departure")}</th>
              <th>{t("col.cargo")}</th>
              <th>{t("col.quantity")}</th>
              <th>{t("col.port")}</th>
              <th>{t("col.broker")}</th>
              <th>{t("col.pic")}</th>
              <th>{t("col.currency")}</th>
              <th>{t("col.advDate")}</th>
              <th className="text-right">{t("col.advance")}</th>
              <th className="text-right">{t("col.ta")}</th>
              <th>{t("col.p1Date")}</th>
              <th className="text-right">{t("col.p1")}</th>
              <th>{t("col.p2Date")}</th>
              <th className="text-right">{t("col.p2")}</th>
              <th className="text-right">{t("col.balance")}</th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 && (
              <tr>
                <td colSpan={20} className="py-8 text-center text-slate-500">
                  {t("agy.empty")}
                </td>
              </tr>
            )}
            {rows.map((r) => {
              const bal = balanceOf(r);
              return (
                <tr key={r.id}>
                  <td>
                    <a
                      className="link whitespace-nowrap font-medium"
                      href={`/jobs?ref=${encodeURIComponent(r.ref)}`}
                    >
                      {r.ref}
                    </a>
                    <button
                      className="ml-2 link text-xs"
                      onClick={() => setEditing(r)}
                    >
                      {canEdit?t("c.edit"):t("c.open")}
                    </button>
                  </td>
                  <td className="whitespace-nowrap font-medium">
                    {r.vesselName}
                  </td>
                  <td>
                    <button
                      aria-label={`${t("c.open")} ${r.ref}`}
                      className="btn btn-sm"
                      onClick={() => openFolder(r)}
                    >
                      📁
                    </button>
                  </td>
                  <td>{r.owner}</td>
                  <td className="whitespace-nowrap">
                    {fmtDate(r.arrivalDate)}
                  </td>
                  <td className="whitespace-nowrap">
                    {fmtDate(r.departureDate)}
                  </td>
                  <td className="whitespace-nowrap">{r.cargo}</td>
                  <td className="whitespace-nowrap">{r.quantity}</td>
                  <td>{r.port}</td>
                  <td className="whitespace-nowrap">{r.broker}</td>
                  <td>
                    <select
                      aria-label="PIC"
                      className="input w-28 py-1"
                      value={r.pic ?? ""}
                      disabled={!canEdit}
                      onChange={(e) =>
                        start(
                          async () =>
                            void (await updatePic(r.id, e.target.value)),
                        )
                      }
                    >
                      <option value="">—</option>
                      {pics.map((p) => (
                        <option key={p}>{p}</option>
                      ))}
                      {r.pic && !pics.includes(r.pic) && (
                        <option>{r.pic}</option>
                      )}
                    </select>
                  </td>
                  <td>{r.currency}</td>
                  <td className="whitespace-nowrap">
                    {fmtDate(r.advanceDate)}
                  </td>
                  <td className="text-right tabular-nums">
                    {fmtMoney(r.advanceAmount, r.currency)}
                  </td>
                  <td className="text-right tabular-nums">
                    {fmtMoney(r.tripAccount, r.currency)}
                  </td>
                  <td className="whitespace-nowrap">
                    {fmtDate(r.payment1Date)}
                  </td>
                  <td className="text-right tabular-nums">
                    {fmtMoney(r.payment1Amount, r.currency)}
                  </td>
                  <td className="whitespace-nowrap">
                    {fmtDate(r.payment2Date)}
                  </td>
                  <td className="text-right tabular-nums">
                    {fmtMoney(r.payment2Amount, r.currency)}
                  </td>
                  <td className="whitespace-nowrap text-right tabular-nums">
                    {bal === null ? (
                      <span className="pill bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300">
                        {t("agy.noTA")}
                      </span>
                    ) : (
                      <span
                        className={
                          Math.abs(bal) > 0.004
                            ? "font-semibold text-red-600 dark:text-red-400"
                            : ""
                        }
                      >
                        {fmtMoney(bal, r.currency)}
                      </span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
          <tfoot className="font-semibold">
            {(["USD", "VND"] as const).map((cur) => {
              const s = totals(cur);
              return (
                <tr key={cur} className="bg-slate-50 dark:bg-slate-900">
                  <td colSpan={13} className="px-3 py-2">
                    {t(cur === "USD" ? "agy.totalUsd" : "agy.totalVnd")}
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums">
                    {fmtMoney(s.advance, cur)}
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums">
                    {fmtMoney(s.ta, cur)}
                  </td>
                  <td />
                  <td className="px-3 py-2 text-right tabular-nums">
                    {fmtMoney(s.p1, cur)}
                  </td>
                  <td />
                  <td className="px-3 py-2 text-right tabular-nums">
                    {fmtMoney(s.p2, cur)}
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums">
                    {fmtMoney(s.bal, cur)}
                  </td>
                </tr>
              );
            })}
          </tfoot>
        </table>
      </div>

      {editing && (
        <VoyageForm
          key={editing === "new" ? "new" : editing.id}
          lang={lang}
          year={year}
          row={editing === "new" ? null : editing}
          pics={pics}
          canEdit={canEdit}
          onClose={() => setEditing(null)}
        />
      )}
    </>
  );
}

type FormState = Record<string, string>;

function toState(r: AgyRow | null): FormState {
  const s = (v: unknown) => (v === null || v === undefined ? "" : String(v));
  return {
    ref: s(r?.ref),
    vesselName: s(r?.vesselName),
    owner: s(r?.owner),
    port: s(r?.port),
    arrivalDate: s(r?.arrivalDate),
    departureDate: s(r?.departureDate),
    cargo: s(r?.cargo),
    quantity: s(r?.quantity),
    loadType: s(r?.loadType),
    broker: s(r?.broker),
    pic: s(r?.pic),
    folderName: s(r?.folderName),
    currency: r?.currency ?? "USD",
    advanceDate: s(r?.advanceDate),
    advanceAmount: s(r?.advanceAmount),
    tripAccount: s(r?.tripAccount),
    payment1Date: s(r?.payment1Date),
    payment1Amount: s(r?.payment1Amount),
    payment2Date: s(r?.payment2Date),
    payment2Amount: s(r?.payment2Amount),
  };
}

function VoyageForm({
  lang,
  year,
  row,
  pics,
  canEdit,
  onClose,
}: {
  lang: Lang;
  year: number;
  row: AgyRow | null;
  pics: string[];
  canEdit: boolean;
  onClose: () => void;
}) {
  const t = translator(lang);
  const [v, setV] = useState<FormState>(() => toState(row));
  const [state, action, saving] = useActionState(saveVoyage, undefined);
  const [pdfMsg, setPdfMsg] = useState<{ ok: boolean; text: string } | null>(
    null,
  );
  const [reading, startRead] = useTransition();

  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (state?.ok) onClose();
  }, [state, onClose]);

  const set =
    (k: string) =>
    (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
      setV((p) => ({ ...p, [k]: e.target.value }));
  const num = (k: string) => Number(String(v[k]).replace(/,/g, "")) || 0;
  const preview =
    v.tripAccount === ""
      ? null
      : num("tripAccount") -
        num("advanceAmount") -
        num("payment1Amount") -
        num("payment2Amount");

  const onPdf = (file: File | undefined) => {
    if (!file) return;
    const fd = new FormData();
    fd.set("pdf", file);
    startRead(async () => {
      const res = await parseTripAccount(fd);
      if (res.error || !res.fields) {
        setPdfMsg({
          ok: false,
          text: `${t("agy.pdfFail")}: ${res.error ?? ""}`,
        });
        return;
      }
      const f = res.fields;
      setV((p) => ({
        ...p,
        ...Object.fromEntries(
          Object.entries(f).map(([k, val]) => [k, String(val)]),
        ),
        // keep an existing ref when editing
        ref: p.ref || "",
      }));
      setPdfMsg({ ok: true, text: t("agy.pdfRead") });
    });
  };

  const text = (
    k: string,
    label: string,
    extra?: React.InputHTMLAttributes<HTMLInputElement>,
  ) => (
    <Field label={label}>
      <input
        name={k}
        value={v[k]}
        onChange={set(k)}
        className="input"
        disabled={!canEdit}
        {...extra}
      />
    </Field>
  );
  const date = (k: string, label: string) => text(k, label, { type: "date" });
  const money = (k: string, label: string) =>
    text(k, label, { inputMode: "decimal", className: "input text-right" });

  return (
    <Modal
      title={row ? `${t("agy.editTitle")}: ${row.ref}` : t("agy.newTitle")}
      onClose={onClose}
      wide
    >
      <ActionForm action={action} className="space-y-4">
        <input type="hidden" name="id" value={row?.id ?? ""} />
        <input type="hidden" name="year" value={row?.year ?? year} />

        {canEdit && (
          <div className="rounded-lg border border-dashed border-slate-300 p-3 dark:border-slate-700">
            <label className="btn cursor-pointer">
              {reading ? "…" : t("agy.readPdf")}
              <input
                ref={fileRef}
                type="file"
                name="pdf"
                accept="application/pdf"
                className="hidden"
                onChange={(e) => onPdf(e.target.files?.[0])}
              />
            </label>
            <p className="help">{t("agy.readPdfHelp")}</p>
            {pdfMsg && (
              <p className={pdfMsg.ok ? "notice mt-2" : "error mt-2"}>
                {pdfMsg.text}
              </p>
            )}
            {row?.tripAccountPdf && (
              <p className="help">📄 {row.tripAccountPdf}</p>
            )}
          </div>
        )}

        <div className="grid gap-3 md:grid-cols-3">
          <Field label={t("f.ref")} help={t("c.autoBlank")}>
            <input
              name="ref"
              value={v.ref}
              readOnly
              className="input"
              disabled={!canEdit}
            />
          </Field>
          {text("vesselName", t("f.vessel"), { required: true })}
          {text("owner", t("f.owner"))}
          {text("port", t("f.port"))}
          {date("arrivalDate", t("f.arrival"))}
          {date("departureDate", t("f.departure"))}
          {text("cargo", t("f.cargo"))}
          {text("quantity", t("f.quantity"))}
          <Field label={t("f.loadType")}>
            <select
              name="loadType"
              value={v.loadType}
              onChange={set("loadType")}
              className="input"
              disabled={!canEdit}
            >
              <option value="">—</option>
              <option value="LOAD">Load</option>
              <option value="DISCHARGE">Discharge</option>
            </select>
          </Field>
          {text("broker", t("f.broker"))}
          <Field label={t("f.pic")}>
            <select
              name="pic"
              value={v.pic}
              onChange={set("pic")}
              className="input"
              disabled={!canEdit}
            >
              <option value="">—</option>
              {pics.map((p) => (
                <option key={p}>{p}</option>
              ))}
            </select>
          </Field>
          <Field label={t("f.folder")} help={t("agy.folderTpl")}>
            <input
              name="folderName"
              value={v.folderName}
              onChange={set("folderName")}
              className="input"
              disabled={!canEdit}
            />
          </Field>
        </div>

        <div className="grid gap-3 border-t border-slate-200 pt-4 dark:border-slate-800 md:grid-cols-3">
          <Field label={t("f.currency")}>
            <select
              name="currency"
              value={v.currency}
              onChange={set("currency")}
              className="input"
              disabled={!canEdit}
            >
              <option>USD</option>
              <option>VND</option>
            </select>
          </Field>
          {date("advanceDate", t("f.advanceDate"))}
          {money("advanceAmount", t("f.advanceAmount"))}
          {money("tripAccount", t("f.tripAccount"))}
          {date("payment1Date", t("f.p1Date"))}
          {money("payment1Amount", t("f.p1Amount"))}
          <div />
          {date("payment2Date", t("f.p2Date"))}
          {money("payment2Amount", t("f.p2Amount"))}
          <Field label={t("f.balance")}>
            <div className="input bg-slate-50 text-right tabular-nums dark:bg-slate-800">
              {preview === null
                ? t("agy.noTA")
                : fmtMoney(preview, v.currency as "USD" | "VND")}
            </div>
          </Field>
        </div>

        {state?.error && <p className="error">{state.error}</p>}

        {canEdit && (
          <div className="flex justify-between gap-2">
            <button className="btn-primary" disabled={saving || reading}>
              {t("c.save")}
            </button>
          </div>
        )}
      </ActionForm>
    </Modal>
  );
}
