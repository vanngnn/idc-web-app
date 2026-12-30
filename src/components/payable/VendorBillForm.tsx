"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Plus, Trash2 } from "lucide-react";
import { saveDueDate, saveVendorBill, type BillResult } from "@/actions/vendorBills";
import { toQty } from "@/lib/dunnage";
import { vnd } from "@/lib/finance";
import { fmtDate } from "@/lib/format";
import { digits } from "../stock/kit";
import { VendorInput } from "../VendorInput";
import { Field, Modal } from "../Modal";
import { FileDrop } from "./FileDrop";

export type BillFormData = { refs: { value: string; text: string }[]; materials: { id: string; name: string; unit: string }[]; /** the due date table exists */ dates: boolean; /** quantity, price and VAT can be stored */ lines: boolean };
type Kind = "ref" | "stock" | "general";
type Line = { key: number; material: string; qty: string; price: string };

const whole = (s: string) => Number(s.replace(/\D/g, "").slice(0, 13)) || 0;
const dots = (s: string) => (whole(s) ? whole(s).toLocaleString("vi-VN") : "");
let nextKey = 0;
const blank = (): Line => ({ key: ++nextKey, material: "", qty: "", price: "" });

export function VendorBillButton({ vi, data, today, vendor, className = "btn-primary", text }: { vi: boolean; data: BillFormData; today: string; /** already chosen */ vendor?: string; className?: string; text?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className={className} onClick={() => setOpen(true)}>{text ?? (vi ? "+ Thêm chi phí" : "+ Add cost")}</button>
      {open && <BillForm {...{ vi, data, today, vendor }} onClose={() => setOpen(false)} />}
    </>
  );
}

function BillForm({ vi, data, today, vendor, onClose }: { vi: boolean; data: BillFormData; today: string; vendor?: string; onClose: () => void }) {
  const l = (a: string, b: string) => (vi ? a : b);
  const router = useRouter();
  const [kind, setKind] = useState<Kind>("ref"),
    [mode, setMode] = useState<"total" | "qty">("total"),
    [v, setV] = useState({ vendor: vendor ?? "", date: today, target: "", what: "", amount: "", qty: "", unit: "", price: "", invoiceNo: "", due: "", place: "KHO", extra: "" }),
    [lines, setLines] = useState<Line[]>(() => [blank()]),
    [files, setFiles] = useState<File[]>([]),
    [touched, setTouched] = useState(false),
    [error, setError] = useState(""),
    [alike, setAlike] = useState<BillResult["alike"]>(),
    [pending, start] = useTransition();
  const set = (patch: Partial<typeof v>) => {
    setTouched(true);
    setV({ ...v, ...patch });
  };
  const setLine = (key: number, patch: Partial<Line>) => {
    setTouched(true);
    setLines(lines.map((x) => (x.key === key ? { ...x, ...patch } : x)));
  };
  const of = (x: { qty: string; price: string }) => Math.round((toQty(x.qty) ?? 0) * whole(x.price));
  const total = kind === "stock" ? lines.reduce((n, x) => n + of(x), 0) + whole(v.extra) : mode === "qty" ? of(v) : whole(v.amount);
  const leave = () => {
    if (!pending && (!touched || confirm(l("Bỏ các thông tin chưa lưu?", "Discard what you haven't saved?")))) onClose();
  };
  const save = () => {
    const fd = new FormData();
    for (const [k, x] of Object.entries({ ...v, kind, mode })) fd.set(k, x);
    fd.set("lines", JSON.stringify(lines.map(({ material, qty, price }) => ({ material, qty, price }))));
    for (const f of files) fd.append("files", f);
    setError("");
    start(async () => {
      const r: BillResult = await saveVendorBill(undefined, fd).catch(() => ({ error: l("Không lưu được, thử lại", "Couldn't save, try again") }));
      if (!r.ok) return setError(r.error ?? l("Không lưu được, thử lại", "Couldn't save, try again"));
      router.refresh();
      if (r.alike?.length) setAlike(r.alike);
      else onClose();
    });
  };

  if (alike)
    return (
      <Modal title={l("Đã lưu, nhưng có thể bị trùng", "Saved, but it may be a duplicate")} onClose={onClose}>
        <p>{l("Đã có chi phí giống khoản vừa nhập:", "These costs look like the one you just added:")}</p>
        <ul className="my-3 space-y-1">{alike.map((x) => <li key={x.id}><Link className="link" href={"/expenses/" + x.id}>{x.ref}</Link></li>)}</ul>
        <div className="flex justify-end"><button type="button" className="btn-primary" onClick={onClose}>{l("Đóng", "Close")}</button></div>
      </Modal>
    );
  const star = <span className="text-red-600"> *</span>;
  const name = (text: string, required = true) => <span className="label">{text}{required && star}</span>;
  const radio = "flex cursor-pointer items-center gap-2 text-sm";
  return (
    <Modal title={l("Thêm chi phí Vendor", "Add a vendor cost")} onClose={leave} wide>
      <form className="space-y-5" onSubmit={(e) => { e.preventDefault(); save(); }}>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block">{name(l("Nhà cung cấp", "Vendor"))}<VendorInput l={l} className="input" value={v.vendor} onChange={(x) => set({ vendor: x })} placeholder={l("Chọn hoặc nhập tên", "Choose or type a name")} required /></label>
          <label className="block">{name(l("Ngày phát sinh", "Date"))}<input type="date" className="input dark:[color-scheme:dark]" required value={v.date} onChange={(e) => set({ date: e.target.value })} /></label>
        </div>
        <fieldset>
          <legend className="label">{l("Loại chi phí", "Kind of cost")}</legend>
          <div className="mt-1 flex flex-wrap gap-x-6 gap-y-2">
            {([["ref", l("Theo Ref", "For a Ref")], ["stock", l("Nhập kho", "Into stock")], ["general", l("Chi phí chung", "Company cost")]] as const).map(([k, text]) => (
              <label key={k} className={radio}><input type="radio" name="kind" checked={kind === k} onChange={() => { setTouched(true); setKind(k); }} /> {text}</label>
            ))}
          </div>
          {kind === "stock" && <p className="help">{l("Tạo luôn phiếu nhập kho, tồn kho tăng theo số lượng bên dưới.", "Also makes the stock slip: stock goes up by the quantities below.")}</p>}
          {kind === "general" && <p className="help">{l("Chi phí của công ty, không tính vào Ref nào.", "A company cost, not charged to any Ref.")}</p>}
        </fieldset>
        {kind === "ref" && (
          <label className="block">{name("Ref")}
            <select className="input" required value={v.target} onChange={(e) => set({ target: e.target.value })}>
              <option value="">{l("Chọn Ref", "Choose a Ref")}</option>
              {data.refs.map((r) => <option key={r.value} value={r.value}>{r.text}</option>)}
            </select>
          </label>
        )}
        <label className="block">{name(kind === "stock" ? l("Ghi chú", "Note") : l("Nội dung", "Description"), kind !== "stock")}
          <textarea className="input min-h-20" maxLength={500} required={kind !== "stock"} value={v.what} placeholder={kind === "stock" ? l("Không bắt buộc", "Optional") : l("Chi tiết hàng hóa hoặc dịch vụ…", "Details of the goods or service…")} onChange={(e) => set({ what: e.target.value })} />
        </label>

        {kind === "stock" ? (
          <div className="space-y-3">
            <span className="label">{l("Vật tư", "Materials")}{star}</span>
            {lines.map((x) => (
              <div key={x.key} className="grid grid-cols-[1fr_1fr_auto] gap-2 sm:grid-cols-[2fr_1fr_1fr_auto]">
                <select className="input col-span-3 sm:col-span-1" value={x.material} aria-label={l("Vật tư", "Material")} onChange={(e) => setLine(x.key, { material: e.target.value })}>
                  <option value="">{l("Chọn vật tư", "Choose a material")}</option>
                  {data.materials.map((m) => <option key={m.id} value={m.id}>{m.name} ({m.unit})</option>)}
                </select>
                <input className="input text-right tabular-nums" inputMode="decimal" value={x.qty} placeholder={l("Số lượng", "Quantity")} aria-label={l("Số lượng", "Quantity")} onChange={(e) => setLine(x.key, { qty: digits(e.target.value) })} />
                <input className="input text-right tabular-nums" inputMode="numeric" value={x.price} placeholder={l("Đơn giá", "Unit price")} aria-label={l("Đơn giá", "Unit price")} onChange={(e) => setLine(x.key, { price: dots(e.target.value) })} />
                <button type="button" className="btn" aria-label={l("Xóa dòng", "Remove line")} disabled={lines.length === 1} onClick={() => setLines(lines.filter((y) => y.key !== x.key))}><Trash2 size={15} /></button>
              </div>
            ))}
            <button type="button" className="btn btn-sm" onClick={() => setLines([...lines, blank()])}><Plus size={14} aria-hidden /> {l("Thêm vật tư", "Add material")}</button>
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="block">{name(l("Nhập vào", "Received at"), false)}<select className="input" value={v.place} onChange={(e) => set({ place: e.target.value })}><option value="KHO">{l("Kho", "Warehouse")}</option><option value="DO">{l("Đò", "Boat")}</option></select></label>
              <label className="block">{name(l("Bốc xếp / Vận chuyển", "Handling / transport"), false)}<input className="input text-right tabular-nums" inputMode="numeric" value={v.extra} placeholder="0" onChange={(e) => set({ extra: dots(e.target.value) })} /></label>
            </div>
          </div>
        ) : (
          <fieldset className="space-y-3">
            <legend className="label">{l("Cách nhập số tiền", "How to enter the amount")}</legend>
            <div className="flex flex-wrap gap-2">
              {([["total", l("Nhập tổng tiền", "Enter the total")], ["qty", l("SL × Đơn giá", "Quantity × price")]] as const).map(([k, text]) => <button key={k} type="button" aria-pressed={mode === k} className={mode === k ? "chip-active" : "chip"} onClick={() => setMode(k)}>{text}</button>)}
            </div>
            {mode === "total" ? (
              <label className="block">{name(l("Số tiền phải trả (đã gồm thuế nếu có)", "Amount to pay (tax included, if any)"))}<input className="input text-right tabular-nums" inputMode="numeric" value={v.amount} placeholder="0" onChange={(e) => set({ amount: dots(e.target.value) })} /></label>
            ) : (
              <div className="grid gap-4 sm:grid-cols-3">
                <label className="block">{name(l("Số lượng", "Quantity"))}<input className="input text-right tabular-nums" inputMode="decimal" value={v.qty} onChange={(e) => set({ qty: digits(e.target.value) })} /></label>
                <label className="block">{name(l("Đơn vị", "Unit"), false)}<input className="input" maxLength={30} value={v.unit} placeholder={l("VD: phòng", "e.g. room")} onChange={(e) => set({ unit: e.target.value })} /></label>
                <label className="block">{name(l("Đơn giá (đã gồm thuế)", "Unit price (tax included)"))}<input className="input text-right tabular-nums" inputMode="numeric" value={v.price} onChange={(e) => set({ price: dots(e.target.value) })} /></label>
              </div>
            )}
          </fieldset>
        )}

        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block">{name(l("Số hóa đơn", "Invoice number"), false)}<input className="input" maxLength={100} value={v.invoiceNo} placeholder={l("Không bắt buộc lúc nhập", "Can be added later")} onChange={(e) => set({ invoiceNo: e.target.value })} /></label>
          <label className="block">{name(l("Hạn thanh toán", "Due date"), false)}<input type="date" className="input dark:[color-scheme:dark]" min={v.date} value={v.due} disabled={!data.dates} onChange={(e) => set({ due: e.target.value })} />{!data.dates && <span className="help block">{l("Chưa bật trên cơ sở dữ liệu này", "Not set up in this database yet")}</span>}</label>
        </div>

        <FileDrop title={l("Đính kèm hóa đơn / chứng từ", "Attach the invoice or documents")} hint="PDF, JPG, PNG" remove={l("Bỏ", "Remove")} files={files} onChange={(x) => { setTouched(true); setFiles(x); }} />

        <div className="row rounded-xl bg-slate-50 p-4 dark:bg-slate-800"><span>{l("Tổng phải trả", "Total to pay")}</span><span className="text-xl font-bold tabular-nums">{vnd(total)}</span></div>
        {error && <p role="alert" className="error">{error}</p>}
        <div className="flex justify-end gap-2">
          <button type="button" className="btn" disabled={pending} onClick={leave}>{l("Hủy", "Cancel")}</button>
          <button className="btn-primary" disabled={pending || !total}>{pending ? l("Đang lưu…", "Saving…") : l("Lưu chi phí", "Save cost")}</button>
        </div>
      </form>
    </Modal>
  );
}

/** Deadline of a saved bill, changed in place. */
export function DueDate({ vi, bill, value, canEdit }: { vi: boolean; bill: string; value: string; canEdit: boolean }) {
  const l = (a: string, b: string) => (vi ? a : b);
  const router = useRouter();
  const [open, setOpen] = useState(false),
    [date, setDate] = useState(value),
    [error, setError] = useState(""),
    [pending, start] = useTransition();
  return (
    <>
      {fmtDate(value) || "—"} {canEdit && <button type="button" className="link text-sm font-normal print:hidden" onClick={() => { setDate(value); setOpen(true); }}>{value ? l("Sửa", "Edit") : l("Thêm", "Add")}</button>}
      {open && (
        <Modal title={l("Hạn thanh toán", "Due date")} onClose={() => !pending && setOpen(false)}>
          <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); start(async () => { const r = await saveDueDate(bill, date); if (r.error) return setError(r.error); setOpen(false); router.refresh(); }); }}>
            <Field label={l("Ngày (bỏ trống để xóa)", "Date (empty to clear)")}><input type="date" className="input dark:[color-scheme:dark]" value={date} onChange={(e) => setDate(e.target.value)} aria-label={l("Hạn thanh toán", "Due date")} /></Field>
            {error && <p role="alert" className="error">{error}</p>}
            <div className="flex justify-end"><button className="btn-primary" disabled={pending}>{l("Lưu", "Save")}</button></div>
          </form>
        </Modal>
      )}
    </>
  );
}
