"use client";

import { useCallback, useState } from "react";
import { Trash2 } from "lucide-react";
import type { Lang } from "@/lib/i18n";
import { fmtDate, todayIso } from "@/lib/format";
import { fmtQty, toQty } from "@/lib/dunnage";
import { balances, byDate, placeName, type Stock, type StockPlace } from "@/lib/stock";
import { deleteSlip, saveCount } from "@/actions/stock";
import { Modal } from "../Modal";
import { DatePick, caption } from "../ServiceFormParts";
import { useSaveForm } from "../useSaveForm";
import { Pick, RED_TEXT, digits, field, num, type L } from "./kit";

const round = (n: number) => Math.round(n * 1000) / 1000;
function Diff({ n }: { n: number }) {
  return <span className={n > 0 ? "text-emerald-700 dark:text-emerald-400" : n < 0 ? RED_TEXT : "text-slate-400"}>{n ? (n > 0 ? "+" : "−") + fmtQty(Math.abs(n)) : "0"}</span>;
}

/** Kiểm kê: past stock counts and the form that sets stock to what was counted. */
export function Counts({ lang, stock, canEdit }: { lang: Lang; stock: Stock; canEdit: boolean }) {
  const vi = lang === "vi";
  const l: L = (a, b) => (vi ? a : b);
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);
  const del = useSaveForm(l, deleteSlip, close);
  const list = stock.entries.filter((e) => e.type === "COUNT").sort((a, b) => byDate(b, a));
  return (
    <section className="card space-y-4">
      <div className="row">
        <h1 className="h1">{l("Kiểm kê", "Stock counts")}</h1>
        {canEdit && stock.materials.length > 0 && (
          <button type="button" className="btn-primary !rounded-full px-4" onClick={() => setOpen(true)}>
            + {l("Kiểm kê mới", "New count")}
          </button>
        )}
      </div>
      {del.error && (
        <p className="error" role="alert">
          {del.error}
        </p>
      )}
      {!list.length && (
        <p className="muted">
          {stock.materials.length
            ? l("Chưa có lần kiểm kê nào. Kiểm kê lần đầu để nhập số tồn hiện có.", "No counts yet. Use the first one to enter the stock you have now.")
            : l("Thêm vật tư ở mục Danh mục vật tư trước.", "Add materials to the catalogue first.")}
        </p>
      )}
      {list.map((e) => (
        <article key={e.id} className="rounded-2xl border border-slate-200 p-4 dark:border-slate-700">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="font-semibold">
                {e.ref} · {placeName(e.to, vi)}
              </h2>
              <p className="muted">
                {fmtDate(e.date)} · {e.lines.filter((x) => x.qty).length}/{e.lines.length} {l("vật tư chênh lệch", "materials differ")}
              </p>
            </div>
            {canEdit && (
              <button
                type="button"
                aria-label={`${l("Xóa", "Delete")} ${e.ref}`}
                className="rounded-md p-2 text-slate-400 hover:bg-slate-100 hover:text-red-600 dark:hover:bg-slate-800"
                disabled={del.pending}
                onClick={() => confirm(l(`Xóa ${e.ref}? Tồn kho sẽ được tính lại.`, `Delete ${e.ref}? Stock will be recalculated.`)) && del.send({ id: e.id })}
              >
                <Trash2 size={16} />
              </button>
            )}
          </div>
          <div className="mt-2 overflow-x-auto">
            <table className="table">
              <thead>
                <tr>
                  <th>{l("Vật tư", "Material")}</th>
                  <th className="!text-right">{l("Hệ thống", "System")}</th>
                  <th className="!text-right">{l("Thực tế", "Counted")}</th>
                  <th className="!text-right">{l("Chênh lệch", "Difference")}</th>
                </tr>
              </thead>
              <tbody>
                {e.lines.map((x) => (
                  <tr key={x.material}>
                    <td>
                      {x.name} <span className="text-slate-500">({x.unit})</span>
                    </td>
                    <td className={num}>{fmtQty(round((x.counted ?? 0) - x.qty))}</td>
                    <td className={num}>{fmtQty(x.counted ?? 0)}</td>
                    <td className={num}>
                      <Diff n={x.qty} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {e.note && <p className="mt-2 whitespace-pre-wrap break-words text-sm">{e.note}</p>}
        </article>
      ))}
      {open && <CountForm l={l} vi={vi} stock={stock} onClose={close} />}
    </section>
  );
}

function CountForm({ l, vi, stock, onClose }: { l: L; vi: boolean; stock: Stock; onClose: () => void }) {
  const f = useSaveForm(l, saveCount, onClose);
  const [place, setPlace] = useState<StockPlace>("KHO");
  const [date, setDate] = useState(todayIso());
  const [note, setNote] = useState("");
  const [qty, setQty] = useState<Record<string, string>>({});
  const now = balances(stock, { until: date });
  const rows = stock.materials.filter((m) => m.active || now[m.id][place]);
  return (
    <Modal title={l("Kiểm kê mới", "New count")} hideClose wide onClose={f.leave}>
      <form className="space-y-4" onSubmit={(e) => e.preventDefault()}>
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <span className={caption}>{l("Vị trí", "Place")}</span>
            {/* counted numbers belong to one place, so switching starts them again */}
            <Pick label={l("Vị trí", "Place")} value={place} onChange={(x) => (setPlace(x as StockPlace), setQty({}))}>
              <option value="KHO">{placeName("KHO", vi)}</option>
              <option value="DO">{placeName("DO", vi)}</option>
            </Pick>
          </div>
          <DatePick name="date" label={l("Ngày kiểm kê", "Date")} placeholder={l("Chọn ngày", "Choose a date")} value={date} onChange={setDate} />
        </div>
        <table className="table">
          <thead>
            <tr>
              <th>{l("Vật tư", "Material")}</th>
              <th className="!text-right">{l("Hệ thống", "System")}</th>
              <th className="w-32">{l("Thực tế", "Counted")}</th>
              <th className="!text-right">{l("Chênh lệch", "Difference")}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((m) => {
              const n = toQty(qty[m.id]);
              return (
                <tr key={m.id}>
                  <td>
                    {m.name} <span className="text-slate-500">({m.unit})</span>
                  </td>
                  <td className={num}>{fmtQty(now[m.id][place])}</td>
                  <td>
                    <input
                      className={`${field} tabular-nums`}
                      inputMode="decimal"
                      aria-label={`${l("Thực tế", "Counted")} ${m.name}`}
                      value={qty[m.id] ?? ""}
                      onChange={(e) => {
                        f.touch();
                        setQty({ ...qty, [m.id]: digits(e.target.value) });
                      }}
                    />
                  </td>
                  <td className={num}>{n === null ? "—" : <Diff n={round(n - now[m.id][place])} />}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <p className="help">{l("Để trống vật tư chưa đếm; nhập 0 nếu đã hết.", "Leave blank what you didn't count; enter 0 if there is none.")}</p>
        <label className="block">
          <span className={caption}>{l("Ghi chú", "Notes")}</span>
          <input className={field} maxLength={1000} placeholder={l("Không bắt buộc", "Optional")} value={note} onChange={(e) => setNote(e.target.value)} />
        </label>
        {f.error && (
          <p className="error" role="alert">
            {f.error}
          </p>
        )}
        <div className="flex justify-end gap-2 border-t border-slate-200 pt-4 dark:border-slate-700">
          <button type="button" className="btn !rounded-full px-5" onClick={f.leave}>
            {l("Hủy", "Cancel")}
          </button>
          <button type="button" className="btn-primary !rounded-full px-5" disabled={f.pending} onClick={() => f.send({ place, date, note, ...Object.fromEntries(Object.entries(qty).map(([k, x]) => ["qty:" + k, x])) })}>
            {f.pending ? l("Đang lưu…", "Saving…") : l("Lưu kiểm kê", "Save count")}
          </button>
        </div>
      </form>
    </Modal>
  );
}
