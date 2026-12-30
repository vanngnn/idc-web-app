"use client";

import Link from "next/link";
import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Paperclip, X } from "lucide-react";
import { removeCostLine, saveCostLine, type BillResult } from "@/actions/vendorBills";
import { inputQty, toQty } from "@/lib/dunnage";
import { vnd } from "@/lib/finance";
import { lineTotal, type VendorCost } from "@/lib/vendorCosts";
import { VendorInput } from "../VendorInput";
import { digits, field } from "../stock/kit";
import type { BillFormData } from "./VendorBillForm";

const whole = (s: string) => Number(s.replace(/\D/g, "").slice(0, 13)) || 0;
const dots = (s: string) => (whole(s) ? whole(s).toLocaleString("vi-VN") : "");
const UNITS = ["Chuyến", "Lần", "Cuộn", "Tấm", "m³", "Kg", "Cái", "Bộ", "Người", "Phòng", "Suất", "Vé", "Ngày"];

/** One line of the table, typed in place. Without a line it adds new ones and stays open for the next. */
export function CostLine({ vi, data, today, line, more, onClose }: { vi: boolean; data: BillFormData; today: string; line?: VendorCost; /** shown beside the title */ more?: React.ReactNode; onClose: () => void }) {
  const l = (a: string, b: string) => (vi ? a : b);
  const router = useRouter();
  const e = line?.edit;
  const first = {
    date: line?.date ?? today,
    target: e?.target ?? "",
    vendor: e?.vendor ?? "",
    what: line?.what ?? "",
    qty: line?.qty ? inputQty(line.qty) : "",
    unit: line?.unit ?? "",
    price: line?.price ? line.price.toLocaleString("vi-VN") : "",
    extra: line?.extra ? line.extra.toLocaleString("vi-VN") : "",
    vat: line?.vat ? String(line.vat).replace(".", ",") : "",
    material: e?.material ?? "",
    place: e?.place ?? "KHO",
    invoiceNo: e?.invoiceNo ?? "",
    due: line?.due ?? "",
  };
  const [v, setV] = useState(first),
    [files, setFiles] = useState<File[]>([]),
    [error, setError] = useState(""),
    [saved, setSaved] = useState<{ text: string; alike: NonNullable<BillResult["alike"]> }>(),
    [pending, start] = useTransition();
  const picker = useRef<HTMLInputElement>(null),
    what = useRef<HTMLInputElement>(null);
  const set = (patch: Partial<typeof v>) => setV({ ...v, ...patch });
  const stock = v.target === "NVL",
    material = stock ? data.materials.find((m) => m.id === v.material) : undefined;
  const total = lineTotal({ qty: toQty(v.qty) || null, price: whole(v.price) || null, extra: whole(v.extra), vat: Number(v.vat.replace(",", ".")) || 0 });
  // typed since it was opened or last saved; what carries over to the next line doesn't count
  const [base, setBase] = useState(first);
  const touched = files.length > 0 || JSON.stringify(v) !== JSON.stringify(base);
  const leave = () => {
    if (!pending && (!touched || confirm(l("Bỏ các thông tin chưa lưu?", "Discard what you haven't saved?")))) onClose();
  };
  const run = (action: () => Promise<BillResult>, done: (r: BillResult) => void) => {
    setError("");
    setSaved(undefined);
    start(async () => {
      const r: BillResult = await action().catch(() => ({ error: l("Không lưu được, thử lại", "Couldn't save, try again") }));
      if (!r.ok) return setError(r.error ?? l("Không lưu được, thử lại", "Couldn't save, try again"));
      router.refresh();
      done(r);
    });
  };
  const save = () => {
    const fd = new FormData();
    for (const [k, x] of Object.entries(v)) fd.set(k, x);
    if (!stock) fd.delete("material");
    if (line) fd.set("bill", line.bill);
    for (const f of files) fd.append("files", f);
    run(
      () => saveCostLine(fd),
      (r) => {
        if (line && !r.alike?.length) return onClose();
        setSaved({ text: `${v.what || material?.name || ""} · ${total === null ? l("chưa đủ số lượng, đơn giá", "quantity or price still missing") : vnd(total)}`, alike: r.alike ?? [] });
        setFiles([]);
        if (line) return setBase(v);
        // the next line is usually the same day, Ref and vendor
        const next = { ...v, what: "", qty: "", unit: "", price: "", extra: "", material: "", invoiceNo: "", due: "" };
        setV(next);
        setBase(next);
        what.current?.focus();
      },
    );
  };
  const remove = () => {
    if (confirm(l(`Xóa dòng "${line!.what}"?`, `Delete "${line!.what}"?`) + (e?.slip ? " " + l("Phiếu nhập kho cũng bị xóa và tồn kho giảm theo.", "Its stock slip goes too, and stock goes down with it.") : ""))) run(() => removeCostLine(line!.bill), onClose);
  };
  const box = (name: string, input: React.ReactNode, cls = "") => <label className={`block min-w-0 ${cls}`}><span className="mb-1 block text-sm text-slate-600 dark:text-slate-300">{name}</span>{input}</label>;
  const right = `${field} text-right tabular-nums`;
  const units = [...new Set([...UNITS, ...data.materials.map((m) => m.unit)])];
  return (
    <form className="space-y-4 rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-700 dark:bg-slate-900 sm:p-5" onSubmit={(x) => { x.preventDefault(); save(); }}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-semibold">{line ? l("Sửa dòng chi phí", "Edit cost line") : l("Thêm dòng chi phí", "Add a cost line")}</h2>
        <span className="flex items-center gap-3">{more}<button type="button" className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800" aria-label={l("Đóng", "Close")} onClick={leave}><X size={18} /></button></span>
      </div>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {box(l("Ngày", "Date"), <input type="date" required className={`${field} dark:[color-scheme:dark]`} value={v.date} onChange={(x) => set({ date: x.target.value })} />)}
        {box("Ref", (
          <select required className={field} value={v.target} disabled={e?.slip} onChange={(x) => set({ target: x.target.value })}>
            <option value="">{l("Chọn Ref", "Choose a Ref")}</option>
            <option value="NVL">{l("NVL — Nguyên vật liệu", "NVL — Materials")}</option>
            <option value="CHUNG">{l("Chi phí chung", "Company cost")}</option>
            {line?.jobId && !data.refs.some((r) => r.value === first.target) && <option value={first.target}>{line.ref}</option>}
            {data.refs.map((r) => <option key={r.value} value={r.value}>{r.text}</option>)}
          </select>
        ))}
        {box("Vendor", <VendorInput l={l} className={field} value={v.vendor} required placeholder={l("Chọn hoặc nhập tên", "Choose or type a name")} onChange={(vendor) => set({ vendor })} />, "sm:col-span-2")}
        {stock && !(e?.booked && !e.slip) && data.materials.length > 0 && (
          <div className="grid gap-4 sm:col-span-2 sm:grid-cols-2 xl:col-span-4">
            {box(l("Cộng vào tồn kho", "Add to stock"), (
              <select className={field} value={v.material} disabled={e?.slip} onChange={(x) => set({ material: x.target.value })}>
                <option value="">{l("Không cộng vào tồn kho", "Don't add to stock")}</option>
                {data.materials.map((m) => <option key={m.id} value={m.id}>{m.name} ({m.unit})</option>)}
              </select>
            ))}
            {material && box(l("Nhập vào", "Received at"), <select className={field} value={v.place} onChange={(x) => set({ place: x.target.value as "KHO" })}><option value="KHO">{l("Kho", "Warehouse")}</option><option value="DO">{l("Đò", "Boat")}</option></select>)}
          </div>
        )}
        {box(l("Nội dung", "Description"), <input ref={what} className={field} maxLength={500} required={!material} value={v.what} placeholder={material ? l("Không bắt buộc", "Optional") : l("VD: Đón 2 OFF + trình BP", "e.g. Pick up 2 OFF")} onChange={(x) => set({ what: x.target.value })} />, "sm:col-span-2 xl:col-span-4")}
        {box(l("SL", "Quantity"), <input className={right} inputMode="decimal" value={v.qty} onChange={(x) => set({ qty: digits(x.target.value) })} />)}
        {box(l("ĐVT", "Unit"), <input className={field} list="cost-units" maxLength={30} value={material?.unit ?? v.unit} disabled={!!material || e?.slip} onChange={(x) => set({ unit: x.target.value })} />)}
        {box(l("Đơn giá", "Unit price"), <input className={right} inputMode="numeric" value={v.price} onChange={(x) => set({ price: dots(x.target.value) })} />)}
        {box(l("Bốc xếp, xe", "Handling, transport"), <input className={right} inputMode="numeric" placeholder="0" value={v.extra} onChange={(x) => set({ extra: dots(x.target.value) })} />)}
        {box(l("VAT bổ sung (%)", "Extra VAT (%)"), <input className={right} inputMode="decimal" placeholder="0" value={v.vat} onChange={(x) => set({ vat: x.target.value.replace(/[^\d.,]/g, "").slice(0, 5) })} />)}
        <div className="min-w-0">
          <span className="mb-1 block text-sm text-slate-600 dark:text-slate-300">{l("Tổng số tiền", "Total")}</span>
          <output className="flex min-h-10 items-center rounded-xl bg-slate-100 px-4 text-lg font-semibold tabular-nums dark:bg-black">{total === null ? "—" : vnd(total)}</output>
        </div>
        {box(l("Số hóa đơn", "Invoice number"), <input className={field} maxLength={100} placeholder={l("Không bắt buộc", "Optional")} value={v.invoiceNo} onChange={(x) => set({ invoiceNo: x.target.value })} />)}
        {data.dates && box(l("Hạn thanh toán", "Due date"), <input type="date" min={v.date} className={`${field} dark:[color-scheme:dark]`} value={v.due} onChange={(x) => set({ due: x.target.value })} />)}
      </div>
      <datalist id="cost-units">{units.map((x) => <option key={x} value={x} />)}</datalist>
      {total === null && !e?.booked && <p className="help">{l("Chưa có số lượng hoặc đơn giá vẫn lưu được: dòng sẽ ghi “Chưa đủ” và chưa tính vào công nợ.", "You can save without a quantity or price: the line is marked “Incomplete” and isn't counted as owed yet.")}</p>}
      {error && <p role="alert" className="error">{error}</p>}
      {saved && (
        <div role="status" className="notice">
          {l("Đã lưu:", "Saved:")} {saved.text}
          {saved.alike.length > 0 && <div>{l("Có thể bị trùng với", "It may be a duplicate of")} {saved.alike.map((x) => <Link key={x.id} className="mr-2 underline" href={"/expenses/" + x.id}>{x.ref}</Link>)}</div>}
        </div>
      )}
      <div className="flex flex-wrap items-center justify-between gap-3" onDragOver={(x) => x.preventDefault()} onDrop={(x) => { x.preventDefault(); setFiles([...files, ...Array.from(x.dataTransfer.files)]); }}>
        <div className="min-w-0 text-sm">
          <button type="button" className="inline-flex items-center gap-2 text-slate-600 hover:underline dark:text-slate-300" onClick={() => picker.current?.click()}><Paperclip size={15} aria-hidden /> {l("Đính kèm chứng từ", "Attach documents")}</button>
          <input ref={picker} type="file" hidden multiple accept=".pdf,.jpg,.jpeg,.png" onChange={(x) => { setFiles([...files, ...Array.from(x.target.files ?? [])]); x.target.value = ""; }} />
          {files.map((f, i) => <div key={i} className="mt-1 flex items-center gap-2"><span className="truncate">{f.name}</span><button type="button" aria-label={`${l("Bỏ", "Remove")} ${f.name}`} onClick={() => setFiles(files.filter((_, j) => j !== i))}><X size={14} /></button></div>)}
        </div>
        <span className="flex flex-wrap gap-2">
          {line && !line.paid && <button type="button" className="btn-danger" disabled={pending} onClick={remove}>{l("Xóa dòng", "Delete line")}</button>}
          <button className="btn-primary" disabled={pending}>{pending ? l("Đang lưu…", "Saving…") : line ? l("Lưu", "Save") : l("Lưu & thêm dòng", "Save & add another")}</button>
        </span>
      </div>
    </form>
  );
}
