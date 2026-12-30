"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { approveTrip, reopenTrip, saveTrip, submitTrip, tripBalance, type TripResult } from "@/actions/trip";
import { fmtDate } from "@/lib/format";
import { SECTIONS, TRIP_STATUS, lineIssues, lineRate, lineTotal, nameVi, needsFx, numerals, show, tripNotices, tripProblems, tripTotals, withBalance, type Currency, type TripBank, type TripData, type TripJob, type TripRule } from "@/lib/trip";
import { GREEN, ORANGE, Pick, RED_TEXT, num, type L } from "../stock/kit";
import { DeleteButton, HandSection, useRows } from "./HandRows";
import { caption } from "../ServiceFormParts";
import { Day, Money, Text } from "./parts";
import { SettingsDialog } from "./SettingsDialog";
import { useTrip, type TripState } from "./useTrip";

export function TripEditor({ vi, jobId, start, job, elsewhere, rates: savedRates, canEdit, canApprove, bankReady, settings }: {
  vi: boolean;
  jobId: string;
  start: TripState;
  job: TripJob;
  elsewhere: Record<string, string>;
  rates: Record<string, number>;
  canEdit: boolean;
  canApprove: boolean;
  bankReady: boolean;
  settings: { bank: TripBank; rules: TripRule[] } | null;
}) {
  const l: L = (a, b) => (vi ? a : b);
  const { saved, busy, error, setError, note, step: run } = useTrip(start, l);
  const [d, setD] = useState(start.data);
  const [showSettings, setShowSettings] = useState(false);
  const dirty = d !== saved.data && JSON.stringify(d) !== JSON.stringify(saved.data);
  const locked = !canEdit || saved.status !== "DRAFT";

  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    // links inside the app don't reload the page, so they need their own question
    const ask = (e: MouseEvent) => {
      const a = (e.target as Element).closest?.("a[href]");
      if (!a || a.getAttribute("target") === "_blank" || confirm(vi ? "Bỏ các thông tin chưa lưu?" : "Discard what you haven't saved?")) return;
      e.preventDefault();
      e.stopPropagation();
    };
    window.addEventListener("beforeunload", warn);
    document.addEventListener("click", ask, true);
    return () => {
      window.removeEventListener("beforeunload", warn);
      document.removeEventListener("click", ask, true);
    };
  }, [dirty, vi]);

  const step = async (label: string, act: () => Promise<TripResult>) => {
    const now = await run(label, act);
    if (now) setD(now.data);
    return now;
  };
  const saving = l("Đang lưu…", "Saving…");
  const save = (data: TripData) => step(saving, () => saveTrip(jobId, saved.rev, data));
  /** What's typed is saved first, so the next step works on it. */
  const current = async () => (dirty ? save(d) : saved);

  const act = async (label: string, fn: (rev: number) => Promise<TripResult>) => {
    const now = await current();
    if (now) await step(label, () => fn(now.rev));
  };
  const preview = async () => {
    // opened at once, or the browser would block it as a pop-up
    const tab = window.open("", "_blank");
    const now = await current();
    if (now && tab) tab.location.href = `/api/trip/${jobId}`;
    else tab?.close();
  };

  const [fetching, setFetching] = useState(false);
  const fromBooks = async () => {
    setFetching(true);
    setError("");
    const r = await tripBalance(jobId, d.currency).catch(() => ({ balance: undefined, error: l("Không tải được, thử lại", "Couldn't load, try again") }));
    setFetching(false);
    if (!r.balance) return setError(r.error ?? "");
    setD((o) => withBalance(o, r.balance!));
  };
  const set = (p: Partial<TripData>) => setD((o) => ({ ...o, ...p }));
  const rows = useRows({ l, jobId, d, rev: saved.rev, elsewhere, rates: savedRates, locked, busy: !!busy, error, setError, step, current });

  const sums = tripTotals(d),
    problems = tripProblems(d, elsewhere),
    notices = tripNotices(d, job);
  const [name, nameEn, tone] = TRIP_STATUS[saved.status];
  const no = numerals(d);
  const groups = [
    ["", l("Cần phân loại", "To be sorted")],
    ...Object.entries(SECTIONS).map(([k, n]) => [k, (k === "PORT" || k === "CARGO" || k === "VESSEL" ? `${no[k]}. ${vi ? n.join(" / ") : n[1]}` : l(...n))]),
  ] as const;
  const off = locked || !!busy;
  const choice = (label: string, value: string, options: [string, string][], onChange: (v: string) => void) => (
    <fieldset disabled={off} className="min-w-0 disabled:opacity-60">
      <span className={caption}>{label}</span>
      <Pick label={label} value={value} onChange={onChange}>
        {options.map(([k, n]) => <option key={k} value={k}>{n}</option>)}
      </Pick>
    </fieldset>
  );
  /** Amounts already typed keep the currency they were typed in; empty boxes follow the new one. */
  const setCurrency = (currency: Currency) =>
    set({
      currency,
      ...(d.agencyFee ? {} : { agencyCurrency: currency }),
      ...(d.outstanding ? {} : { outstandingCurrency: currency }),
      remittances: d.remittances.map((r) => (r.amount ? r : { ...r, currency })),
    });
  const Row = ({ k, v, strong }: { k: string; v: number; strong?: boolean }) => (
    <div className={`flex justify-between gap-3 ${strong ? "border-t border-slate-200 pt-2 font-semibold dark:border-slate-700" : ""}`}>
      <span>{k}</span>
      <span className="tabular-nums">{show(v, d.currency)}</span>
    </div>
  );

  return (
    <div className="stack">
      <section className="card stack">
        <div className="row">
          <div className="flex flex-wrap items-center gap-3">
            <h2 className="section-title !mb-0">Voyage Disbursement Account</h2>
            <span className={`pill ${tone}`}>{l(name, nameEn)}</span>
            {busy && <span role="status" className="muted">{busy}</span>}
          </div>
          <div className="flex flex-wrap gap-2">
            {settings && <button type="button" className="btn" onClick={() => setShowSettings(true)}>{l("Cài đặt", "Settings")}</button>}
            {saved.status !== "APPROVED" && d.lines.length > 0 && <button type="button" className="btn" disabled={!!busy} onClick={preview}>{l("Xem bản nháp PDF", "Preview PDF")}</button>}
            {!locked && dirty && <button type="button" className="btn" disabled={!!busy} onClick={() => save(d)}>{l("Lưu", "Save")}</button>}
            {!locked && d.lines.length > 0 && <button type="button" className="btn-primary" disabled={!!busy || problems.length > 0} onClick={() => act(l("Đang gửi…", "Sending…"), (rev) => submitTrip(jobId, rev))}>{l("Gửi duyệt", "Send for approval")}</button>}
            {saved.status === "SUBMITTED" && (canApprove || canEdit) && (
              <button
                type="button"
                className="btn"
                disabled={!!busy}
                onClick={() => {
                  const why = canApprove ? prompt(l("Lý do trả lại", "Why is it being returned?")) : "";
                  if (why !== null) void act(saving, (rev) => reopenTrip(jobId, rev, why));
                }}
              >
                {canApprove ? l("Trả lại", "Return") : l("Rút lại để sửa", "Withdraw to edit")}
              </button>
            )}
            {saved.status === "SUBMITTED" && canApprove && <button type="button" className="btn-primary" disabled={!!busy} onClick={() => act(l("Đang tạo PDF…", "Creating the PDF…"), (rev) => approveTrip(jobId, rev))}>{l("Duyệt & tạo PDF", "Approve & create PDF")}</button>}
            {saved.status === "APPROVED" && (canEdit || canApprove) && (
              <button type="button" className="btn" disabled={!!busy} onClick={() => confirm(l("Mở lại để sửa? Bản đã duyệt vẫn được giữ.", "Reopen to edit? The approved version is kept.")) && act(saving, (rev) => reopenTrip(jobId, rev, ""))}>{l("Sửa & tạo phiên bản mới", "Edit as a new version")}</button>
            )}
          </div>
        </div>
        {error && !rows.isOpen && <p role="alert" className={`text-sm ${RED_TEXT}`}>{error}</p>}
        {note && <p className={`rounded-lg px-3 py-2 text-sm ${ORANGE}`}>{note}</p>}
        {d.returnNote && saved.status === "DRAFT" && <p className={`rounded-lg px-3 py-2 text-sm ${ORANGE}`}>{l("Bị trả lại", "Returned")}: {d.returnNote}</p>}
        <p className="text-sm">
          {d.files.length} {l("tệp hóa đơn", d.files.length === 1 ? "invoice file" : "invoice files")}
          {d.covers.length > 0 && ` · ${l(`đã bỏ qua ${d.covers.length} trang tổng hợp cũ`, `${d.covers.length} old summary page(s) skipped`)}`}
          {" · "}
          <Link className="link" href="?tab=invoices" scroll={false}>{locked ? l("Xem hóa đơn", "See invoices") : l("Tải thêm hóa đơn", "Upload invoices")}</Link>
        </p>
        <div className="grid max-w-xl grid-cols-2 gap-3 border-t border-slate-200 pt-4 dark:border-slate-700">
          {choice(l("Ngôn ngữ bản in", "Printed in"), d.lang, [["en", "English"], ["vi", "Tiếng Việt"]], (v) => set({ lang: v as TripData["lang"] }))}
          {choice(l("Tiền tệ", "Currency"), d.currency, [["USD", "USD"], ["VND", "VND"]], (v) => setCurrency(v as Currency))}
        </div>
      </section>

      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="stack min-w-0">
        <section className="card min-w-0 !p-0">
          {!d.lines.length && <p className="muted p-6 text-center">{l("Chưa có chứng từ. Tải hóa đơn lên ở tab Hóa đơn để bắt đầu.", "No documents yet. Upload them on the Invoices tab to start.")}</p>}
          {groups.map(([key, title]) => {
            const list = d.lines.filter((x) => x.section === key);
            if (!list.length) return null;
            const total = key === "PORT" ? sums.port : key === "CARGO" ? sums.cargo : key === "VESSEL" ? sums.vessel : null;
            return (
              <div key={key} className="border-b border-slate-200 last:border-0 dark:border-slate-800">
                <h3 className={`px-5 pb-1 pt-4 font-semibold ${key ? "" : RED_TEXT}`}>{title}</h3>
                <ul>
                  {list.map((x) => {
                    const issues = lineIssues(x, d, elsewhere),
                      open = issues.filter((i) => i.block || !x.checked),
                      c = lineTotal(x, d);
                    return (
                      <li key={x.id} className="flex items-start pr-2 hover:bg-slate-50 dark:hover:bg-slate-800/60">
                        <button type="button" className="grid min-w-0 flex-1 grid-cols-[minmax(0,1fr)_auto] gap-x-4 py-2.5 pl-5 pr-2 text-left text-sm" onClick={() => rows.open(x.id)}>
                          <span className="min-w-0">
                            <span className="font-medium">{(d.lang === "vi" && nameVi(x)) || x.description || l("Chưa nhận dạng", "Not recognised")}</span>
                            <span className="muted block truncate">{[x.manual && l("nhập tay", "by hand"), x.voucher || (x.manual ? "" : l("thiếu số", "no number")), x.date && fmtDate(x.date), x.supplier].filter(Boolean).join(" · ")}</span>
                          </span>
                          {key !== "AGENCY" && key !== "SKIP" && (
                            <span className={num}>
                              <span className="font-medium">{c === null ? "—" : show(c, d.currency)}</span>
                              {x.currency !== d.currency && x.amount !== null && <span className="muted block">{x.currency === "VND" ? x.amount.toLocaleString("vi-VN") + " ₫" : "USD " + show(Math.round(x.amount * 100), "USD")}{lineRate(x, d) ? ` ${x.currency === "VND" ? "÷" : "×"} ${lineRate(x, d)!.toLocaleString("vi-VN")}` : ""}</span>}
                            </span>
                          )}
                          {(open.length > 0 || (x.checked && issues.length > 0)) && (
                            <span className="col-span-2 mt-1 flex flex-wrap gap-1">
                              {open.map((i) => <span key={i.text[0]} className={`pill ${i.block ? "bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300" : ORANGE}`}>{l(...i.text)}</span>)}
                              {!open.length && <span className={`pill ${GREEN}`}>{l("Đã kiểm tra", "Checked")}</span>}
                            </span>
                          )}
                        </button>
                        {!locked && <span className="mt-1.5 flex"><DeleteButton l={l} name={`${x.description} ${x.voucher}`.trim()} busy={!!busy} onClick={() => rows.remove(x.id)} /></span>}
                      </li>
                    );
                  })}
                </ul>
                {total !== null && <div className="flex justify-between px-5 pb-3 pt-1 text-sm font-semibold"><span>{l("Cộng", "Total")}</span><span className="tabular-nums">{show(total, d.currency)}</span></div>}
              </div>
            );
          })}
        </section>
        <HandSection l={l} d={d} edit={!locked} busy={!!busy} onOpen={rows.open} onAdd={rows.add} onDelete={rows.remove} />
        </div>

        <div className="stack min-w-0">
          <section className="card space-y-3">
            <h3 className="font-semibold">{l("Thông tin chuyến", "Voyage details")}</h3>
            {(needsFx(d) || d.fx !== null) && <Money label={l("Tỷ giá quy đổi (VND/USD)", "Conversion rate (VND/USD)")} currency="VND" disabled={off} value={d.fx} onChange={(v) => set({ fx: v })} />}
            <div className="grid grid-cols-2 gap-3">
              <Text label={l("Số chuyến", "Voyage no.")} max={40} disabled={locked || !!busy} value={d.voyageNo} onChange={(v) => set({ voyageNo: v })} />
              <Day label={l("Ngày lập", "Issue date")} disabled={locked || !!busy} value={d.date} onChange={(v) => set({ date: v })} />
              <Text label={l("Hàng hóa", "Cargo")} max={120} disabled={locked || !!busy} value={d.cargo} onChange={(v) => set({ cargo: v })} />
              <Text label={l("Cảng", "Port of call")} max={80} hint={job.port} disabled={locked || !!busy} value={d.port} onChange={(v) => set({ port: v })} />
            </div>
          </section>
          <section className="card space-y-2 text-sm">
            <h3 className="text-base font-semibold">{l(`Tổng hợp (${d.currency})`, `Summary (${d.currency})`)}{problems.length > 0 && <span className="muted font-normal"> · {l("tạm tính", "provisional")}</span>}</h3>
            <Row k="I. Port Charges" v={sums.port} />
            {no.CARGO && <Row k={`${no.CARGO}. Cargo Expenses`} v={sums.cargo} />}
            <Row k={`${no.VESSEL}. Vessel Expenses`} v={sums.vessel} />
            <Row k={`${no.AGENCY}. Agency Charges`} v={sums.agency} />
            <Row k={`${no.OUTSTANDING}. Outstanding balance`} v={sums.outstanding} />
            {!locked && <button type="button" className="link text-xs" disabled={fetching || !!busy} onClick={fromBooks}>{fetching ? l("Đang tải…", "Loading…") : l("Lấy số dư và tiền đã nhận từ Phải thu", "Take the balance and remittances from Receivables")}</button>}
            <Row k="Grand total" v={sums.grand} strong />
            <Row k={`${no.REMITTANCES}. Remittances`} v={sums.remitted} />
            <Row k={sums.balance < 0 ? l("Còn phải trả khách", "Balance in client's favour") : l("Khách còn phải trả", "Balance due to us")} v={Math.abs(sums.balance)} strong />
            {saved.status !== "APPROVED" && (problems.length > 0 || notices.length > 0 || !bankReady) && (
              <ul className="list-disc space-y-1 border-t border-slate-200 pl-4 pt-3 dark:border-slate-700">
                {problems.map((p) => <li key={p[0]} className={RED_TEXT}>{l(...p)}</li>)}
                {notices.map((p) => <li key={p[0]}>{l(...p)}</li>)}
                {!bankReady && <li>{l("Chưa nhập tài khoản ngân hàng nhận tiền (Cài đặt, dành cho kế toán)", "Bank details aren't filled in (Settings, for accounting)")}</li>}
              </ul>
            )}
          </section>
          {d.versions.length > 0 && (
            <section className="card space-y-2 text-sm">
              <h3 className="text-base font-semibold">{l("Các phiên bản đã duyệt", "Approved versions")}</h3>
              {d.versions.map((v) => (
                <div key={v.no}>
                  <a className="link break-words" href={`/api/job-files/${v.fileId}`} target="_blank">{v.name}</a>
                  <div className="muted">{v.currency ?? "USD"} {show(v.grand, v.currency ?? "USD")} · {l("duyệt bởi", "approved by")} {v.approvedBy} · {new Date(v.at).toLocaleDateString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" })}</div>
                </div>
              ))}
            </section>
          )}
        </div>
      </div>

      {rows.dialog}
      {showSettings && settings && <SettingsDialog l={l} start={settings} onClose={() => setShowSettings(false)} />}
    </div>
  );
}
