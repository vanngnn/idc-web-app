"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Trash2 } from "lucide-react";
import { addRepair, removeRepair } from "@/actions/cars";
import { carLabel, repairDays, type Repair } from "@/lib/cars";
import { VEHICLES } from "@/lib/crew";
import { Modal } from "../Modal";
import { DatePick, caption } from "../ServiceFormParts";
import { Pick, RED_TEXT, field, type L } from "../stock/kit";

/** "Bảo dưỡng xe": days a car can't be used. */
export function Repairs({ l, repairs, date, today, onClose }: { l: L; repairs: Repair[]; date: string; today: string; onClose: () => void }) {
  const router = useRouter();
  const [f, setF] = useState({ car: "", from: date, to: date, note: "" });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const run = async (go: () => Promise<{ ok?: boolean; error?: string }>, done: () => void) => {
    setBusy(true);
    setError("");
    const r = await go().catch((): { ok?: boolean; error?: string } => ({ error: l("Không kết nối được máy chủ. Thử lại.", "Couldn't reach the server. Try again.") }));
    setBusy(false);
    if (!r.ok) return setError(r.error ?? "");
    router.refresh();
    done();
  };
  const list = repairs.filter((r) => r.to >= today).sort((a, b) => a.from.localeCompare(b.from));
  return (
    <Modal title={l("Bảo dưỡng xe", "Car maintenance")} onClose={onClose}>
      <form noValidate className="space-y-4" onSubmit={(e) => { e.preventDefault(); if (!busy) void run(() => addRepair(f), onClose); }}>
        <div>
          <span className={caption}>{l("Xe", "Car")} *</span>
          <Pick label={l("Xe", "Car")} value={f.car} onChange={(car) => setF({ ...f, car })}>
            <option value="">{l("Chọn xe", "Choose a car")}</option>
            {VEHICLES.map((c) => <option key={c} value={c}>{carLabel(c)}</option>)}
          </Pick>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <DatePick name="" label={l("Từ ngày", "From")} placeholder={l("Chọn ngày", "Choose a date")} value={f.from} onChange={(from) => setF({ ...f, from, to: f.to < from ? from : f.to })} />
          <DatePick name="" label={l("Đến hết ngày", "Until")} placeholder={l("Chọn ngày", "Choose a date")} value={f.to} min={f.from} onChange={(to) => setF({ ...f, to })} />
        </div>
        <label className="block"><span className={caption}>{l("Ghi chú (không bắt buộc)", "Notes (optional)")}</span><input className={field} maxLength={200} value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} /></label>
        {error && <p role="alert" className={`text-sm ${RED_TEXT}`}>{error}</p>}
        <button className="btn-primary w-full" disabled={busy}>{busy ? l("Đang lưu…", "Saving…") : l("Lưu", "Save")}</button>
      </form>
      {list.length > 0 && (
        <ul className="mt-4 divide-y divide-slate-200 border-t border-slate-200 text-sm dark:divide-slate-700 dark:border-slate-700">
          {list.map((r) => (
            <li key={r.id} className="flex items-center justify-between gap-3 py-2">
              <span className="min-w-0 break-words"><b>{carLabel(r.car)}</b> · {repairDays(r)}{r.note && ` · ${r.note}`}</span>
              <button type="button" disabled={busy} className={`rounded p-1.5 ${RED_TEXT}`} aria-label={l(`Xóa bảo dưỡng ${carLabel(r.car)} ${repairDays(r)}`, `Delete maintenance of ${carLabel(r.car)} ${repairDays(r)}`)} onClick={() => confirm(l("Xóa lịch bảo dưỡng này?", "Delete this maintenance?")) && void run(() => removeRepair(r.id), () => {})}><Trash2 size={16} /></button>
            </li>
          ))}
        </ul>
      )}
    </Modal>
  );
}
