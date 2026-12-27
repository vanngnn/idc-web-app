"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { assignCar } from "@/actions/cars";
import { overnight, type Fleet } from "@/lib/cars";
import { tidyTime, type CrewLine } from "@/lib/crew";
import { fmtDate } from "@/lib/format";
import { Modal } from "../Modal";
import { caption } from "../ServiceFormParts";
import { RED_TEXT, field, type L } from "../stock/kit";
import { CarPicker } from "./CarPicker";

/** "Xếp xe — CC27-006": times and car of one trip; a personal one has no job. */
export function AssignCar({ l, jobId, code, line, car, fleet, onClose }: { l: L; jobId: string; code: string; line: CrewLine; /** car it was dropped on */ car?: string; fleet: Fleet; onClose: () => void }) {
  const router = useRouter();
  const [f, setF] = useState<Record<string, string>>({ ...line.f, vehicle: car ?? line.f.vehicle ?? "" });
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const set = (k: string, v: string) => {
    setError("");
    setF((old) => ({ ...old, [k]: v }));
  };
  const save = async () => {
    if (f.vehicle && !f.end) return setError(l("Nhập giờ dự kiến kết thúc", "Enter the expected end time"));
    setSaving(true);
    const r = await assignCar(jobId, line.id, { vehicle: f.vehicle, time: f.time ?? "", end: f.end ?? "" }).catch((): { ok?: boolean; error?: string } => ({ error: l("Không kết nối được máy chủ. Thử lại.", "Couldn't reach the server. Try again.") }));
    setSaving(false);
    if (!r.ok) return setError(r.error ?? "");
    router.refresh();
    onClose();
  };
  const time = (k: "time" | "end", name: string) => (
    <label className="block min-w-0">
      <span className={caption}>{name}</span>
      <input className={field} inputMode="numeric" autoComplete="off" maxLength={5} placeholder={k === "time" ? "11:00" : "13:00"} value={f[k] ?? ""} onChange={(e) => set(k, e.target.value)} onBlur={() => set(k, tidyTime(f[k] ?? ""))} />
    </label>
  );
  return (
    <Modal hideClose title={l(`Xếp xe — ${code}`, `Assign a car — ${code}`)} subtitle={[fmtDate(f.date), f.from && `${f.from} → ${f.to}`, f.people && l(`${f.people} người`, `${f.people} people`)].filter(Boolean).join(" · ")} onClose={onClose}>
      <form noValidate className="space-y-4" onSubmit={(e) => { e.preventDefault(); if (!saving) void save(); }}>
        <div className="grid grid-cols-2 gap-3">
          {time("time", l("Giờ đón", "Pick-up time"))}
          {time("end", l("Giờ dự kiến kết thúc", "Expected end time"))}
        </div>
        {overnight(f) && <p className="muted">{l("Kết thúc vào ngày hôm sau.", "Ends on the next day.")}</p>}
        <div>
          <span className={caption}>{l("Chọn xe", "Choose a car")}</span>
          <CarPicker l={l} value={f.vehicle} onChange={(v) => set("vehicle", v)} trip={f} id={line.id} fleet={fleet} />
        </div>
        {error && <p role="alert" className={`text-sm ${RED_TEXT}`}>{error}</p>}
        <div className="flex justify-end gap-2 border-t border-slate-200 pt-4 dark:border-slate-700">
          <button type="button" className="btn" disabled={saving} onClick={onClose}>{l("Hủy", "Cancel")}</button>
          <button className="btn-primary" disabled={saving}>{saving ? l("Đang lưu…", "Saving…") : l("Lưu", "Save")}</button>
        </div>
      </form>
    </Modal>
  );
}
