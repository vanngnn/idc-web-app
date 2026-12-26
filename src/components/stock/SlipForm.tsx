"use client";

import { useRef, useState } from "react";
import { Paperclip, Trash2, X } from "lucide-react";
import { todayIso } from "@/lib/format";
import { fmtQty, inputQty, toQty } from "@/lib/dunnage";
import { balances, placeName, type Stock, type StockEntry, type StockPlace } from "@/lib/stock";
import { deleteSlip, saveSlip } from "@/actions/stock";
import { VendorInput } from "../VendorInput";
import { Modal } from "../Modal";
import { DatePick, caption, focus } from "../ServiceFormParts";
import { useSaveForm } from "../useSaveForm";
import { Pick, digits, field, type L } from "./kit";

type Type = "IN" | "OUT" | "MOVE";
let nextKey = 0;

/** Tạo phiếu vật tư: one form for receiving, issuing and transferring. */
export function SlipForm({ l, vi, stock, entry, onClose }: { l: L; vi: boolean; stock: Stock; entry: StockEntry | null; onClose: () => void }) {
  const f = useSaveForm(l, saveSlip, onClose);
  const del = useSaveForm(l, deleteSlip, onClose);
  const [type, setType] = useState<Type>((entry?.type as Type) ?? "IN");
  const [v, setV] = useState({ date: entry?.date ?? todayIso(), party: entry?.party ?? "", orderNo: entry?.orderNo ?? "", note: entry?.note ?? "" });
  const [from, setFrom] = useState<StockPlace>(entry?.from ?? "KHO");
  const [to, setTo] = useState<StockPlace>(entry?.to ?? "KHO");
  const [rows, setRows] = useState(() => (entry ? entry.lines.map((x) => ({ key: ++nextKey, material: x.material ?? "", qty: inputQty(x.qty) })) : [{ key: ++nextKey, material: "", qty: "" }]));
  const [files, setFiles] = useState<File[]>([]);
  const [dropped, setDropped] = useState<string[]>([]);
  const picker = useRef<HTMLInputElement>(null);
  const now = balances(stock, { except: entry?.id });
  const change = (patch: Partial<typeof v>) => {
    f.touch();
    setV({ ...v, ...patch });
  };
  const setRow = (key: number, patch: { material?: string; qty?: string }) => {
    f.touch();
    setRows(rows.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  };
  // a transfer always runs between the two places
  const dest: StockPlace = type === "MOVE" ? (from === "KHO" ? "DO" : "KHO") : to;
  const short = (r: { material: string; qty: string }) => {
    const have = type !== "IN" && now[r.material] ? now[r.material][from] : null;
    return have !== null && (toQty(r.qty) ?? 0) > have ? have : null;
  };
  const save = (status: "PLANNED" | "DONE") => {
    if (
      status === "DONE" &&
      rows.some((r) => short(r) !== null) &&
      !confirm(l(`Số lượng nhiều hơn tồn ${placeName(from, true).toLowerCase()} hiện có, tồn sẽ bị âm. Vẫn xác nhận?`, "This is more than is in stock, so stock will go below zero. Confirm anyway?"))
    )
      return;
    const fd = new FormData();
    for (const [k, x] of Object.entries({ id: entry?.id ?? "", type, status, ...v, from: type === "IN" ? "" : from, to: type === "OUT" ? "" : dest })) fd.set(k, x);
    fd.set("lines", JSON.stringify(rows.map(({ material, qty }) => ({ material, qty }))));
    for (const id of dropped) fd.append("dropFile", id);
    for (const x of files) fd.append("files", x);
    f.send(fd);
  };
  const places = (["KHO", "DO"] as const).map((p) => (
    <option key={p} value={p}>
      {placeName(p, vi)}
    </option>
  ));
  const names: Record<Type, string> = { IN: l("Nhập", "In"), OUT: l("Xuất", "Out"), MOVE: l("Chuyển", "Transfer") };
  const busy = f.pending || del.pending;
  const kept = entry?.files.filter((x) => !dropped.includes(x.id)) ?? [];

  return (
    <Modal title={entry ? `${l("Sửa phiếu", "Edit slip")} ${entry.ref}` : l("Tạo phiếu vật tư", "New stock slip")} hideClose wide onClose={f.leave}>
      {/* the two buttons are the only way to save, so Enter can't confirm a slip by accident */}
      <form className="space-y-4" onSubmit={(e) => e.preventDefault()}>
        {!entry && (
          <div role="tablist" className="flex flex-wrap gap-1">
            {(["IN", "OUT", "MOVE"] as const).map((k) => (
              <button
                key={k}
                type="button"
                role="tab"
                aria-selected={type === k}
                onClick={() => setType(k)}
                className={`rounded-full px-4 py-2 text-sm font-medium ${type === k ? "bg-slate-200 text-slate-900 dark:bg-slate-700 dark:text-white" : "text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"}`}
              >
                {names[k]}
              </button>
            ))}
          </div>
        )}
        <div className="grid gap-3 sm:grid-cols-2">
          <label>
            <span className={caption}>{l("Mã phiếu", "Slip number")}</span>
            <input className={`${field} opacity-60`} disabled value={entry?.ref ?? ""} placeholder={l("Tự động tạo", "Automatic")} />
          </label>
          <DatePick name="date" label={l("Ngày", "Date")} placeholder={l("Chọn ngày", "Choose a date")} value={v.date} onChange={(date) => change({ date })} />
        </div>
        {type !== "MOVE" && (
          <label className="block">
            <span className={caption}>{type === "IN" ? l("Nhà cung cấp", "Supplier") : l("Người nhận / lý do", "Receiver / reason")}</span>
            {type === "IN" ? (
              <VendorInput l={l} className={field} value={v.party} placeholder={l("Chọn hoặc nhập nhà cung cấp", "Choose or type a supplier")} onChange={(party) => change({ party })} />
            ) : (
              <input className={field} maxLength={200} value={v.party} placeholder={l("Hư hỏng, dùng nội bộ, trả nhà cung cấp…", "Damaged, own use, returned…")} onChange={(e) => change({ party: e.target.value })} />
            )}
          </label>
        )}
        {type === "OUT" && !entry && (
          <p className="notice">{l("Cấp cho tàu thì ghi trong hồ sơ Chèn lót (tab Cấp hàng); tồn đò sẽ tự trừ.", "Record deliveries to ships on the dunnage job (Deliveries tab); boat stock goes down by itself.")}</p>
        )}
        {type === "IN" && (
          <label className="block">
            <span className={caption}>{l("Mã đơn hàng", "Order number")}</span>
            <input className={field} maxLength={200} value={v.orderNo} placeholder={l("Mã đơn nhập", "Purchase order")} onChange={(e) => change({ orderNo: e.target.value })} />
          </label>
        )}
        <div>
          <span className={caption}>{type === "IN" ? l("Nhập vào", "Into") : type === "OUT" ? l("Xuất từ", "From") : l("Chuyển", "Transfer")}</span>
          {type === "MOVE" ? (
            <Pick label={l("Chuyển", "Transfer")} value={from} onChange={(x) => (f.touch(), setFrom(x as StockPlace))}>
              <option value="KHO">{l("Kho → Đò", "Warehouse → Boat")}</option>
              <option value="DO">{l("Đò → Kho", "Boat → Warehouse")}</option>
            </Pick>
          ) : type === "IN" ? (
            <Pick label={l("Nhập vào", "Into")} value={to} onChange={(x) => (f.touch(), setTo(x as StockPlace))}>
              {places}
            </Pick>
          ) : (
            <Pick label={l("Xuất từ", "From")} value={from} onChange={(x) => (f.touch(), setFrom(x as StockPlace))}>
              {places}
            </Pick>
          )}
        </div>

        <section className="space-y-2 border-t border-slate-200 pt-4 dark:border-slate-700">
          <h3 className="font-semibold">{l("Vật tư", "Materials")}</h3>
          {rows.map((r, i) => {
            const have = short(r),
              unit = stock.materials.find((m) => m.id === r.material)?.unit;
            return (
              <div key={r.key}>
                <div className="flex items-center gap-2">
                  <Pick className="min-w-0 flex-[2]" label={`${l("Vật tư", "Material")} ${i + 1}`} value={r.material} onChange={(material) => setRow(r.key, { material })}>
                    <option value="">{l("Chọn vật tư", "Choose a material")}</option>
                    {stock.materials
                      .filter((m) => m.id === r.material || (m.active && !rows.some((x) => x.material === m.id)))
                      .map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.name} · {m.code}
                        </option>
                      ))}
                  </Pick>
                  <span className="relative min-w-0 flex-1">
                    <input className={`${field} tabular-nums`} inputMode="decimal" aria-label={`${l("Số lượng", "Quantity")} ${i + 1}`} placeholder={l("SL", "Qty")} value={r.qty} onChange={(e) => setRow(r.key, { qty: digits(e.target.value) })} />
                    {unit && <span className="pointer-events-none absolute right-4 top-2.5 text-sm text-slate-400">{unit}</span>}
                  </span>
                  <button
                    type="button"
                    aria-label={`${l("Bỏ dòng", "Remove line")} ${i + 1}`}
                    className="rounded-md p-2 text-slate-400 hover:bg-slate-100 hover:text-red-600 disabled:opacity-30 dark:hover:bg-slate-800"
                    disabled={rows.length === 1}
                    onClick={() => (f.touch(), setRows(rows.filter((x) => x.key !== r.key)))}
                  >
                    <Trash2 size={16} />
                  </button>
                </div>
                {have !== null && (
                  <p className="mt-1 pl-4 text-xs text-orange-700 dark:text-orange-400">
                    {placeName(from, vi)} {l("hiện còn", "now has")} {fmtQty(have)}
                  </p>
                )}
              </div>
            );
          })}
          <button type="button" className="btn btn-sm w-full !rounded-full !py-1.5" onClick={() => setRows([...rows, { key: ++nextKey, material: "", qty: "" }])}>
            + {l("Thêm vật tư", "Add material")}
          </button>
          {!stock.materials.some((m) => m.active) && <p className="help">{l("Danh mục vật tư còn trống. Thêm vật tư ở mục Danh mục vật tư trước.", "The catalogue is empty. Add materials there first.")}</p>}
        </section>

        <label className="block">
          <span className={caption}>{l("Ghi chú", "Notes")}</span>
          <textarea rows={2} maxLength={1000} className={`w-full rounded-2xl border border-stone-300 bg-white px-4 py-2 text-sm dark:border-slate-700 dark:bg-slate-900 ${focus}`} placeholder={l("Không bắt buộc", "Optional")} value={v.note} onChange={(e) => change({ note: e.target.value })} />
        </label>
        <div className="space-y-1 text-sm">
          <input
            ref={picker}
            type="file"
            multiple
            className="hidden"
            onChange={(e) => {
              f.touch();
              setFiles([...files, ...(e.target.files ?? [])]);
              e.target.value = "";
            }}
          />
          <button type="button" className="link inline-flex items-center gap-2" onClick={() => picker.current?.click()}>
            <Paperclip size={15} /> {l("Đính kèm chứng từ", "Attach documents")}
          </button>
          {kept.map((x) => (
            <div key={x.id} className="flex items-center gap-2">
              <a className="link break-all" href={`/api/stock-files/${x.id}`} target="_blank" rel="noreferrer">
                {x.name}
              </a>
              <button type="button" aria-label={`${l("Bỏ", "Remove")} ${x.name}`} onClick={() => (f.touch(), setDropped([...dropped, x.id]))}>
                <X size={14} />
              </button>
            </div>
          ))}
          {files.map((x, i) => (
            <div key={i} className="flex items-center gap-2">
              <span className="break-all">{x.name}</span>
              <button type="button" aria-label={`${l("Bỏ", "Remove")} ${x.name}`} onClick={() => setFiles(files.filter((_, y) => y !== i))}>
                <X size={14} />
              </button>
            </div>
          ))}
        </div>

        {(f.error || del.error) && (
          <p className="error" role="alert">
            {f.error || del.error}
          </p>
        )}
        <div className="flex flex-wrap justify-end gap-2 border-t border-slate-200 pt-4 dark:border-slate-700">
          {entry && (
            <button type="button" className="btn-danger mr-auto !rounded-full px-4" disabled={busy} onClick={() => confirm(l(`Xóa phiếu ${entry.ref}? Tồn kho sẽ được tính lại.`, `Delete slip ${entry.ref}? Stock will be recalculated.`)) && del.send({ id: entry.id })}>
              {l("Xóa", "Delete")}
            </button>
          )}
          <button type="button" className="btn !rounded-full px-5" onClick={f.leave}>
            {l("Hủy", "Cancel")}
          </button>
          <button type="button" className="btn !rounded-full px-5" disabled={busy} onClick={() => save("PLANNED")}>
            {entry?.done ? l("Chuyển về dự kiến", "Back to planned") : l("Lưu dự kiến", "Save as planned")}
          </button>
          <button type="button" className="btn-primary !rounded-full px-5" disabled={busy} onClick={() => save("DONE")}>
            {f.pending ? l("Đang lưu…", "Saving…") : entry?.done ? l("Lưu", "Save") : l("Xác nhận", "Confirm")}
          </button>
        </div>
      </form>
    </Modal>
  );
}
