"use client";

import { useState } from "react";
import { SECTIONS, isCounted, lineIssues, lineRate, lineTotal, nameVi, show, usualVi, type Section, type TripData, type TripLine } from "@/lib/trip";
import { Trash2 } from "lucide-react";
import { Modal } from "../Modal";
import { GREEN_TEXT, ORANGE, Pick, RED_TEXT, type L } from "../stock/kit";
import { caption } from "../ServiceFormParts";
import { Day, Money, Receipt, Text, newId } from "./parts";

/** One document: the original page on the left, what was read from it on the right. */
export function LineDialog({ l, line, d, elsewhere, rates, locked, busy, error, onLines, onDelete, onClose }: {
  l: L;
  line: TripLine;
  d: TripData;
  elsewhere: Record<string, string>;
  rates: Record<string, number>;
  locked: boolean;
  busy: boolean;
  error: string;
  /** saves the whole list; the dialog stays open when `close` is false */
  onLines: (lines: TripLine[], close?: boolean, receipt?: File | null) => void;
  onDelete: () => void;
  onClose: () => void;
}) {
  const [x, setX] = useState<TripLine>({ ...line, nameVi: nameVi(line) });
  const [page, setPage] = useState(line.pages[0]);
  const [file, setFile] = useState<File | null>(null);
  const isNew = !d.lines.includes(line);
  // the usual Vietnamese name isn't stored, so it keeps following the English one
  const result: TripLine = { ...x, nameVi: x.nameVi?.trim() === usualVi(x.description) ? undefined : x.nameVi?.trim() || undefined };
  const changed = !!file || JSON.stringify(result) !== JSON.stringify({ ...line, nameVi: line.nameVi || undefined });
  const before = !line.manual && d.lines.find((y) => y !== line && y.fileId === line.fileId && y.pages.includes(line.pages[0] - 1)) as TripLine | false | undefined;
  const move = (by: -1 | 1) => {
    const same = d.lines.filter((y) => y.section === line.section),
      other = same[same.indexOf(line) + by];
    if (other) onLines(d.lines.map((y) => (y === line ? other : y === other ? line : y)), false);
  };
  const join = () => before && onLines(d.lines.filter((y) => y !== line).map((y) => (y === before ? { ...y, pages: [...y.pages, ...line.pages] } : y)));
  const split = () => onLines(d.lines.flatMap((y) => (y === line ? y.pages.map((p, i) => (i ? { ...y, id: newId(), pages: [p], amount: null, voucher: "", checked: false } : { ...y, pages: [p] })) : [y])));
  const set = (p: Partial<TripLine>) =>
    setX((o) => {
      const n = { ...o, ...p };
      if ("description" in p && (!o.nameVi || o.nameVi === usualVi(o.description))) n.nameVi = usualVi(n.description);
      // a new date brings its own rate, unless the rate came from the invoice or was typed here
      if ("date" in p && (n.rateFrom === "date" || !n.rateFrom)) Object.assign(n, rates[n.date] ? { rate: rates[n.date], rateFrom: "date" } : { rate: null, rateFrom: "" });
      return n;
    });
  const leave = () => {
    if (!changed || confirm(l("Bỏ các thông tin chưa lưu?", "Discard what you haven't saved?"))) onClose();
  };
  const others = { ...d, lines: isNew ? [...d.lines, x] : d.lines.map((y) => (y.id === x.id ? x : y)) };
  // a new row isn't scolded before it is filled in
  const issues = isNew ? [] : lineIssues(x, others, elsewhere);
  const complete = !line.manual || (!!x.section && !!x.amount && !!(x.description.trim() || x.nameVi?.trim()));
  const warned = issues.some((i) => !i.block);
  const c = lineTotal(x, d),
    differs = x.currency !== d.currency,
    rate = lineRate(x, d);
  const src = `/api/job-files/${x.fileId}#page=${page}&navpanes=0`;
  const counted = isCounted(x.section) || !x.section;
  return (
    <Modal full title={isNew ? l("Thêm dòng nhập tay", "Add a row by hand") : l("Chi tiết chứng từ", "Document details")} subtitle={line.manual ? (isNew ? undefined : l("Nhập tay", "Typed by hand")) : `${l("Số chứng từ", "Voucher no.")}: ${line.voucher || "—"} · ${l("Trang", "Page")} ${x.pages.join(", ")} · ${d.files.find((f) => f.id === x.fileId)?.name ?? ""}`} onClose={leave}>
      <div className="grid gap-5 lg:grid-cols-[3fr_2fr]">
        {line.manual ? (
          <Receipt l={l} fileId={x.fileId} name={d.files.find((f) => f.id === x.fileId)?.name ?? ""} file={file} onFile={setFile} disabled={locked || busy} />
        ) : (
        <div className="min-w-0">
          <iframe key={src} src={src} title={l("Chứng từ gốc", "Original document")} className="hidden h-[72vh] w-full rounded-lg border border-slate-200 bg-white lg:block dark:border-slate-700" />
          <div className="flex flex-wrap gap-3 text-sm lg:mt-2">
            <a className="link" href={src} target="_blank">{l("Mở chứng từ gốc", "Open the original")} ↗</a>
            {x.pages.length > 1 && x.pages.map((p) => (
              <button key={p} type="button" className={p === page ? "font-semibold" : "link"} onClick={() => setPage(p)}>{l("Trang", "Page")} {p}</button>
            ))}
          </div>
        </div>
        )}
        <fieldset disabled={locked || busy} className="min-w-0 space-y-3">
          {issues.map((i) => (
            <p key={i.text[0]} className={i.block ? `text-sm ${RED_TEXT}` : `rounded-lg px-3 py-2 text-sm ${ORANGE}`}>{l(...i.text)}</p>
          ))}
          {counted && (
            <>
              <Text label={d.lang === "vi" ? l("Tên khoản mục (VI, in trên Trip Account)", "Item name (Vietnamese, printed on the Trip Account)") : l("Tên khoản mục (VI)", "Item name (VI)")} value={x.nameVi ?? ""} onChange={(v) => set({ nameVi: v })} />
              <Text label={d.lang === "vi" ? l("Tên khoản mục (EN)", "Item name (English)") : l("Tên khoản mục (EN, in trên Trip Account)", "Item name (English, printed on the Trip Account)")} value={x.description} onChange={(v) => set({ description: v })} />
            </>
          )}
          <div>
            <span className={caption}>{l("Phân loại", "Category")}</span>
            <Pick label={l("Phân loại", "Category")} value={x.section} onChange={(v) => set({ section: v as Section })}>
              <option value="">{l("— Chọn phân loại —", "— Choose —")}</option>
              {Object.entries(SECTIONS).filter(([k]) => !line.manual || isCounted(k as Section)).map(([k, n]) => <option key={k} value={k}>{isCounted(k as Section) ? n.join(" / ") : l(...n)}</option>)}
            </Pick>
          </div>
          {counted && (
            <>
              <div className="grid grid-cols-2 gap-3">
                <Money label={l(`Số tiền gốc (${x.currency})`, `Original amount (${x.currency})`)} value={x.amount} currency={x.currency} onChange={(v) => set({ amount: v })} />
                {differs ? (
                  <Money label={l("Tỷ giá (VND/USD)", "Rate (VND/USD)")} value={x.rate} currency="VND" hint={rate?.toLocaleString("vi-VN")} onChange={(v) => set({ rate: v, rateFrom: v ? "manual" : "" })} />
                ) : (
                  <p className="muted self-end pb-2">{l(`Hóa đơn tính bằng ${x.currency}, không cần quy đổi.`, `Billed in ${x.currency}, nothing to convert.`)}</p>
                )}
              </div>
              <div className="rounded-lg bg-slate-100 px-4 py-3 dark:bg-slate-950">
                <p className="muted">{l(`${differs ? "Số tiền quy đổi" : "Thành tiền"} (${d.currency})`, `${differs ? "Converted amount" : "Amount"} (${d.currency})`)}</p>
                <p className={`text-2xl font-semibold tabular-nums ${c === null ? "" : GREEN_TEXT}`}>{c === null ? "—" : d.currency === "USD" ? "$" + show(c, "USD") : show(c, "VND") + " ₫"}</p>
                {differs && x.amount !== null && <p className="muted tabular-nums">{x.currency === "VND" ? x.amount.toLocaleString("vi-VN") + " ÷ " : show(Math.round(x.amount * 100), "USD") + " × "}{rate ? rate.toLocaleString("vi-VN") : l("chưa có tỷ giá", "no rate yet")}</p>}
              </div>
              {differs && rate && (
                <p className="muted">{l("Nguồn tỷ giá", "Rate source")}: {{ invoice: l("Trích xuất từ hóa đơn", "Read from the invoice"), date: l("Theo ngày hóa đơn", "From the invoice date"), manual: l("Nhập tay", "Typed in"), "": l("Tỷ giá quy đổi của Trip Account", "The Trip Account's conversion rate") }[x.rate ? x.rateFrom : ""]}</p>
              )}
            </>
          )}
          <div className="grid grid-cols-2 gap-3 border-t border-slate-200 pt-3 dark:border-slate-700">
            <Text label={l("Số chứng từ", "Voucher no.")} value={x.voucher} max={40} onChange={(v) => set({ voucher: v })} />
            <Day label={l("Ngày", "Date")} value={x.date} onChange={(v) => set({ date: v })} />
          </div>
          <div className={counted ? "grid grid-cols-[1fr_7rem] gap-3" : ""}>
            <Text label={l("Nhà cung cấp", "Supplier")} value={x.supplier} onChange={(v) => set({ supplier: v })} />
            {counted && (
              <div>
                <span className={caption}>{l("Tiền tệ", "Currency")}</span>
                <Pick label={l("Tiền tệ", "Currency")} value={x.currency} onChange={(v) => set({ currency: v === "USD" ? "USD" : "VND" })}>
                  <option>VND</option>
                  <option>USD</option>
                </Pick>
              </div>
            )}
          </div>
          {x.section === "AGENCY" && <p className="muted">{l("Hóa đơn này chỉ được đính kèm. Số tiền phí đại lý lấy từ ô bạn nhập, không cộng hai lần.", "This invoice is only attached. The agency fee comes from the box you fill in, so it isn't counted twice.")}</p>}
          {warned && (
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={x.checked} onChange={(e) => set({ checked: e.target.checked })} />
              {x.fileId ? l("Đã kiểm tra với chứng từ gốc", "Checked against the original") : l("Đã kiểm tra", "Checked")}
            </label>
          )}
          {error && <p role="alert" className={`text-sm ${RED_TEXT}`}>{error}</p>}
          {!locked && (
            <div className="row pt-2">
              <div className="flex flex-wrap gap-3 text-sm">
                {!changed && !isNew && (
                  <>
                    <button type="button" className="link" onClick={() => move(-1)}>↑ {l("Lên", "Up")}</button>
                    <button type="button" className="link" onClick={() => move(1)}>↓ {l("Xuống", "Down")}</button>
                    {before && <button type="button" className="link" onClick={join}>{l("Gộp với trang trước", "Join to previous page")}</button>}
                    {!line.manual && line.pages.length > 1 && <button type="button" className="link" onClick={split}>{l("Tách từng trang", "Split pages")}</button>}
                  </>
                )}
                {!isNew && <button type="button" className={`inline-flex items-center gap-1 ${RED_TEXT}`} onClick={onDelete}><Trash2 size={16} aria-hidden /> {l("Xóa dòng", "Delete row")}</button>}
              </div>
              <button type="button" className="btn-primary" disabled={!changed || !complete || busy} onClick={() => onLines(isNew ? [...d.lines, result] : d.lines.map((y) => (y === line ? result : y)), true, file)}>{busy ? l("Đang lưu…", "Saving…") : l("Lưu", "Save")}</button>
            </div>
          )}
        </fieldset>
      </div>
    </Modal>
  );
}
