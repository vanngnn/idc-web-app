"use client";

import { useState } from "react";
import { Paperclip, Trash2 } from "lucide-react";
import { attachReceipt, deleteTripRow, saveTrip, type TripResult } from "@/actions/trip";
import { fmtDate } from "@/lib/format";
import { SECTIONS, blankLine, convert, nameVi, paidTotal, show, type Currency, type Remittance, type Section, type TripData } from "@/lib/trip";
import { Modal } from "../Modal";
import { ORANGE_TEXT, Pick, RED_TEXT, type L } from "../stock/kit";
import { caption } from "../ServiceFormParts";
import { LineDialog } from "./LineDialog";
import { Day, Money, Receipt, Text, newId } from "./parts";
import type { TripState } from "./useTrip";

type Step = (label: string, act: () => Promise<TripResult>) => Promise<TripState | null>;
/** What the "add" menu offers: an expense section, the previous balance, or money received. */
type Kind = "PORT" | "CARGO" | "VESSEL" | "outstanding" | "remittance";

const cell = (n: number | null, c: Currency) => (n === null ? "—" : c === "USD" ? show(Math.round(n * 100), "USD") : show(n, "VND"));

/** Opening, saving and deleting single rows; the same in the Hóa đơn and Trip Account tabs. */
export function useRows({ l, jobId, d, rev, elsewhere, rates, locked, busy, error, setError, step, current }: {
  l: L;
  jobId: string;
  d: TripData;
  rev: number;
  elsewhere: Record<string, string>;
  rates: Record<string, number>;
  locked: boolean;
  busy: boolean;
  error: string;
  setError: (s: string) => void;
  step: Step;
  /** the stored state, after saving what is still only typed */
  current: () => Promise<TripState | null>;
}) {
  const [openId, setOpenId] = useState("");
  const [draft, setDraft] = useState(() => blankLine("", "PORT", "USD"));
  const open = (id: string) => {
    setError("");
    setOpenId(id);
  };
  const add = (kind: Kind) => {
    const id = kind === "outstanding" ? kind : newId();
    if (isSection(kind)) setDraft(blankLine(id, kind, d.currency));
    open(id);
  };
  const save = async (data: TripData, key: string, receipt?: File | null, close = true) => {
    const now = await step(l("Đang lưu…", "Saving…"), () => saveTrip(jobId, rev, data));
    if (!now) return;
    if (receipt) {
      const fd = new FormData();
      fd.set("file", receipt);
      // when refused, the row is kept and its window stays open with the reason
      if (!(await step(l("Đang tải chứng từ…", "Uploading the receipt…"), () => attachReceipt(jobId, now.rev, key, fd)))) return;
    }
    if (close) setOpenId("");
  };
  const remove = async (id: string) => {
    const x = d.lines.find((y) => y.id === id),
      fileId = x?.fileId || d.receipts?.[id],
      file = d.files.find((f) => f.id === fileId),
      shared = d.lines.filter((y) => y.fileId === fileId).length > 1;
    const what = x ? [(l("vi", "en") === "vi" && nameVi(x)) || x.description || l("dòng này", "this row"), x.voucher].filter(Boolean).join(" · ") : id === "agency" ? l("phí đại lý", "the agency fee") : id === "outstanding" ? l("số dư kỳ trước", "the previous balance") : l("khoản tiền khách đã chuyển này", "this remittance");
    const also = !file ? "" : shared ? l(`\nTệp ${file.name} vẫn được giữ vì còn hóa đơn khác.`, `\n${file.name} is kept because it holds other invoices.`) : l(`\nTệp ${file.name} cũng bị xóa.`, `\n${file.name} is removed too.`);
    if (!confirm(l(`Xóa ${what}?`, `Delete ${what}?`) + also)) return;
    const now = await current();
    if (now && (await step(l("Đang xóa…", "Deleting…"), () => deleteTripRow(jobId, now.rev, id)))) setOpenId("");
  };

  const line = openId ? (d.lines.find((x) => x.id === openId) ?? (draft.id === openId ? draft : undefined)) : undefined;
  const shared = { l, d, locked, busy, error, onDelete: () => void remove(openId), onClose: () => setOpenId("") };
  const dialog = !openId ? null : line ? (
    <LineDialog key={line.id + rev} {...shared} line={line} elsewhere={elsewhere} rates={rates} onLines={(lines, close, receipt) => void save({ ...d, lines }, line.id, receipt, close)} />
  ) : (
    <HandDialog key={openId + rev} {...shared} id={openId} onSave={(p, receipt) => void save({ ...d, ...p }, openId, receipt)} />
  );
  return { open, add, remove: (id: string) => void remove(id), dialog, isOpen: !!openId };
}
const isSection = (k: string): k is "PORT" | "CARGO" | "VESSEL" => k === "PORT" || k === "CARGO" || k === "VESSEL";

/** Thông tin nhập tay: everything on the Trip Account that wasn't read from an uploaded invoice. */
export function HandSection({ l, d, edit, busy, onOpen, onAdd, onDelete }: { l: L; d: TripData; edit: boolean; busy: boolean; onOpen: (id: string) => void; onAdd: (k: Kind) => void; onDelete: (id: string) => void }) {
  const vi = l("vi", "en") === "vi";
  type Row = { id: string; name: string; info: string; amount: number | null; currency: Currency; fileId?: string; filled: boolean };
  const receipt = (id: string) => d.receipts?.[id];
  const rows: Row[] = [
    { id: "agency", name: l("Phí đại lý", "Agency fee"), info: d.agencyVoucher && l(`Số ${d.agencyVoucher}`, `No. ${d.agencyVoucher}`), amount: d.agencyFee, currency: d.agencyCurrency ?? "USD", fileId: receipt("agency") ?? d.lines.find((x) => x.section === "AGENCY")?.fileId, filled: d.agencyFee !== null || !!receipt("agency") },
    ...(d.outstanding || receipt("outstanding") ? [{ id: "outstanding", name: l("Số dư kỳ trước", "Outstanding balance"), info: d.outstandingNote, amount: d.outstanding, currency: d.outstandingCurrency ?? "USD", fileId: receipt("outstanding"), filled: true } satisfies Row] : []),
    ...d.remittances.map((r): Row => ({ id: r.id, name: l("Tiền khách đã chuyển", "Remittance received"), info: r.date ? fmtDate(r.date) : l("thiếu ngày", "no date"), amount: r.amount, currency: r.currency ?? "USD", fileId: receipt(r.id), filled: true })),
    ...d.lines.filter((x) => x.manual).map((x): Row => ({ id: x.id, name: (vi && nameVi(x)) || x.description || x.nameVi || "—", info: [x.section && l(...SECTIONS[x.section as Exclude<Section, "">]), x.voucher && l(`Số ${x.voucher}`, `No. ${x.voucher}`)].filter(Boolean).join(" · "), amount: x.amount, currency: x.currency, fileId: x.fileId, filled: true })),
  ];
  const kinds: [Kind, string][] = [["PORT", l(...SECTIONS.PORT)], ["CARGO", l(...SECTIONS.CARGO)], ["VESSEL", l(...SECTIONS.VESSEL)], ...(rows.some((r) => r.id === "outstanding") ? [] : [["outstanding", l("Số dư kỳ trước", "Outstanding balance")] as [Kind, string]]), ["remittance", l("Tiền khách đã chuyển", "Remittance received")]];
  return (
    <section className="rounded-xl border border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-900">
      <div className="row rounded-t-xl bg-slate-50 px-4 py-3 dark:bg-slate-950">
        <div>
          <h3 className="font-semibold">{l("Thông tin nhập tay", "Filled in by hand")}</h3>
          <p className="muted">{l("Chi phí thêm ở đây được cộng vào mục tương ứng.", "Expenses added here count in their own section.")}</p>
        </div>
        {edit && (
          <details
            className="relative"
            onBlur={(e) => {
              if (!e.currentTarget.contains(e.relatedTarget)) e.currentTarget.open = false;
            }}
          >
            <summary className="btn cursor-pointer list-none">+ {l("Thêm dòng", "Add a row")}</summary>
            <div className="absolute right-0 z-10 mt-1 w-56 rounded-lg border border-slate-200 bg-white py-1 text-sm shadow-lg dark:border-slate-700 dark:bg-slate-900">
              {kinds.map(([k, n]) => (
                <button
                  key={k}
                  type="button"
                  disabled={busy}
                  className="block w-full px-4 py-2 text-left hover:bg-slate-100 disabled:opacity-50 dark:hover:bg-slate-800"
                  onClick={(e) => {
                    e.currentTarget.closest("details")!.open = false;
                    onAdd(k);
                  }}
                >
                  {n}
                </button>
              ))}
            </div>
          </details>
        )}
      </div>
      <ul className="divide-y divide-slate-200 dark:divide-slate-800">
        {rows.map((r) => (
          <li key={r.id} className="flex items-center gap-1 pr-2 text-sm hover:bg-slate-50 dark:hover:bg-slate-800/60">
            <button type="button" className="flex min-w-0 flex-1 items-start justify-between gap-4 py-2.5 pl-4 text-left" onClick={() => onOpen(r.id)}>
              <span className="min-w-0">
                <span className="font-medium">{r.name}</span>
                {r.info && <span className="muted block truncate">{r.info}</span>}
              </span>
              <span className="shrink-0 text-right font-medium tabular-nums">{r.amount === null ? <span className={ORANGE_TEXT}>{l("Chưa nhập", "Not filled in")}</span> : `${cell(r.amount, r.currency)} ${r.currency}`}</span>
            </button>
            {r.fileId ? (
              <a className={rowIcon} href={`/api/job-files/${r.fileId}`} target="_blank" rel="noreferrer" title={l("Xem chứng từ", "View receipt")} aria-label={l(`Xem chứng từ của ${r.name}`, `View the receipt of ${r.name}`)}><Paperclip size={17} /></a>
            ) : edit ? (
              <button type="button" className="link shrink-0 px-1.5 text-xs" onClick={() => onOpen(r.id)}>+ {l("Chứng từ", "Receipt")}</button>
            ) : null}
            {edit && r.filled && <DeleteButton l={l} name={r.name} busy={busy} onClick={() => onDelete(r.id)} />}
          </li>
        ))}
      </ul>
    </section>
  );
}

export const rowIcon = "shrink-0 rounded p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900 disabled:opacity-50 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white";
export function DeleteButton({ l, name, busy, onClick }: { l: L; name: string; busy: boolean; onClick: () => void }) {
  return (
    <button type="button" className={`${rowIcon} hover:!text-red-700 dark:hover:!text-red-400`} disabled={busy} title={l("Xóa dòng", "Delete row")} aria-label={l(`Xóa ${name}`, `Delete ${name}`)} onClick={onClick}>
      <Trash2 size={17} />
    </button>
  );
}

/** Agency fee, previous balance or one remittance, with its receipt. */
function HandDialog({ l, d, id, locked, busy, error, onSave, onDelete, onClose }: { l: L; d: TripData; id: string; locked: boolean; busy: boolean; error: string; onSave: (p: Partial<TripData>, receipt: File | null) => void; onDelete: () => void; onClose: () => void }) {
  const old = d.remittances.find((r) => r.id === id);
  const start =
    id === "agency"
      ? { amount: d.agencyFee, currency: d.agencyCurrency ?? "USD", rate: d.fx, note: d.agencyVoucher, date: "" }
      : id === "outstanding"
        ? { amount: d.outstanding, currency: d.outstanding ? (d.outstandingCurrency ?? "USD") : d.currency, rate: d.fx, note: d.outstandingNote, date: "" }
        : { amount: old?.amount ?? null, currency: old ? (old.currency ?? "USD") : d.currency, rate: old?.rate ?? null, note: old?.note ?? "", date: old?.date ?? "" };
  const [x, setX] = useState(start);
  const [file, setFile] = useState<File | null>(null);
  const set = (p: Partial<typeof x>) => setX((o) => ({ ...o, ...p }));
  const paid = id !== "agency" && id !== "outstanding";
  const isNew = paid ? !old : id === "outstanding" ? !d.outstanding && !d.receipts?.outstanding : d.agencyFee === null && !d.receipts?.agency;
  const changed = !!file || JSON.stringify(x) !== JSON.stringify(start);
  const differs = x.currency !== d.currency,
    rate = x.rate ?? (paid ? d.fx : null),
    total = paid ? paidTotal({ id, date: "", note: "", amount: x.amount, currency: x.currency, rate: x.rate }, d) : convert(x.amount, x.currency, d.currency, rate);
  const fileId = d.receipts?.[id] ?? (id === "agency" ? d.lines.find((y) => y.section === "AGENCY")?.fileId : "") ?? "";
  const save = () => {
    if (paid) {
      const r: Remittance = { id, date: x.date, amount: x.amount, note: x.note, currency: x.currency, rate: x.rate };
      return onSave({ remittances: old ? d.remittances.map((y) => (y === old ? r : y)) : [...d.remittances, r] }, file);
    }
    const fx = differs ? x.rate : d.fx;
    onSave(id === "agency" ? { agencyFee: x.amount, agencyCurrency: x.currency, agencyVoucher: x.note, fx } : { outstanding: x.amount, outstandingCurrency: x.currency, outstandingNote: x.note, fx }, file);
  };
  const title = id === "agency" ? l("Phí đại lý", "Agency fee") : id === "outstanding" ? l("Số dư kỳ trước", "Outstanding balance") : l("Tiền khách đã chuyển", "Remittance received");
  return (
    <Modal wide title={title} subtitle={l("Nhập tay", "Typed by hand")} onClose={() => (!changed || confirm(l("Bỏ các thông tin chưa lưu?", "Discard what you haven't saved?"))) && onClose()}>
      <div className="grid gap-5 lg:grid-cols-2">
        <Receipt l={l} fileId={fileId} name={d.files.find((f) => f.id === fileId)?.name ?? ""} file={file} onFile={setFile} disabled={locked || busy} />
        <fieldset disabled={locked || busy} className="min-w-0 space-y-3">
          {paid && <Day label={l("Ngày nhận", "Date received")} value={x.date} onChange={(v) => set({ date: v })} />}
          <div className="grid grid-cols-[minmax(0,1fr)_6.5rem] items-end gap-3">
            <Money label={l("Số tiền", "Amount")} currency={x.currency} value={x.amount} onChange={(v) => set({ amount: v })} />
            <div>
              <span className={caption}>{l("Tiền tệ", "Currency")}</span>
              <Pick label={l("Tiền tệ", "Currency")} value={x.currency} onChange={(v) => set({ currency: v as Currency })}>
                <option>USD</option>
                <option>VND</option>
              </Pick>
            </div>
          </div>
          {differs && (
            <>
              <Money label={paid ? l("Tỷ giá (VND/USD)", "Rate (VND/USD)") : l("Tỷ giá quy đổi (VND/USD), dùng chung", "Conversion rate (VND/USD), shared")} currency="VND" hint={paid ? d.fx?.toLocaleString("vi-VN") : undefined} value={x.rate} onChange={(v) => set({ rate: v })} />
              <p className="muted text-right tabular-nums">= {total === null ? "—" : show(total, d.currency)} {d.currency}</p>
            </>
          )}
          {id === "agency" && <Text label={l("Số hóa đơn", "Invoice no.")} max={40} value={x.note} onChange={(v) => set({ note: v })} />}
          {id === "outstanding" && <Text label={l(`Diễn giải (${d.lang === "vi" ? "tiếng Việt" : "tiếng Anh"})`, `Description (${d.lang === "vi" ? "Vietnamese" : "English"})`)} hint={d.lang === "vi" ? "Số dư kỳ trước" : "Outstanding balance"} value={x.note} onChange={(v) => set({ note: v })} />}
          {error && <p role="alert" className={`text-sm ${RED_TEXT}`}>{error}</p>}
          {!locked && (
            <div className="row pt-2">
              {isNew ? <span /> : <button type="button" className={`inline-flex items-center gap-1 text-sm ${RED_TEXT}`} onClick={onDelete}><Trash2 size={16} aria-hidden /> {l("Xóa dòng", "Delete row")}</button>}
              <button type="button" className="btn-primary" disabled={!changed || !x.amount || busy} onClick={save}>{busy ? l("Đang lưu…", "Saving…") : l("Lưu", "Save")}</button>
            </div>
          )}
        </fieldset>
      </div>
    </Modal>
  );
}
