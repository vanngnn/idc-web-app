"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, BriefcaseBusiness, User } from "lucide-react";
import { savePersonal } from "@/actions/cars";
import { overnight, type Fleet } from "@/lib/cars";
import { tidyTime } from "@/lib/crew";
import { Modal } from "../Modal";
import { DatePick, caption } from "../ServiceFormParts";
import { Pick, RED_TEXT, field, type L } from "../stock/kit";
import { CarPicker } from "./CarPicker";

export type TripRef = { id: string; code: string; vessel: string; href: string };
type Person = { id: string; name: string };

/** "Thêm chuyến": work goes on to the Ref's own Thêm lịch trình form, personal use is booked here. */
export function AddTrip({ l, refs, date, me, people, fleet, onClose }: { l: L; refs: TripRef[]; date: string; me: string; people: Person[]; fleet: Fleet; onClose: () => void }) {
  const router = useRouter();
  const [purpose, setPurpose] = useState<"work" | "personal">("work");
  const [ref, setRef] = useState("");
  const [going, setGoing] = useState(false);
  const chosen = refs.find((r) => r.id === ref);
  const card = (k: typeof purpose, Icon: typeof User, name: string, about: string) => (
    <button type="button" role="radio" aria-checked={purpose === k} onClick={() => setPurpose(k)} className={`rounded-xl border p-4 text-left ${purpose === k ? "border-sky-600 bg-sky-50 dark:border-sky-500 dark:bg-sky-950" : "border-slate-200 hover:border-sky-400 dark:border-slate-700"}`}>
      <Icon size={22} strokeWidth={1.75} aria-hidden />
      <span className="mt-2 block font-semibold">{name}</span>
      <span className="muted block">{about}</span>
    </button>
  );
  return (
    <Modal title={l("Thêm chuyến", "Add a trip")} onClose={onClose}>
      <div className="space-y-4">
        <div>
          <span className={caption}>{l("Mục đích sử dụng xe", "What the car is for")}</span>
          <div role="radiogroup" className="grid grid-cols-2 gap-3">
            {card("work", BriefcaseBusiness, l("Công việc", "Work"), l("Chuyến xe phục vụ hồ sơ nghiệp vụ", "A trip for one of the jobs"))}
            {card("personal", User, l("Cá nhân", "Personal"), l("Sử dụng xe ngoài công việc theo Ref", "Use that isn't for a Ref"))}
          </div>
        </div>
        {purpose === "work" ? (
          <>
            <div>
              <span className={caption}>{l("Chọn Ref", "Choose a Ref")} *</span>
              <Pick label={l("Chọn Ref", "Choose a Ref")} value={ref} onChange={setRef}>
                <option value="">{refs.length ? l("Chọn Ref", "Choose a Ref") : l("Không có Ref nào đang mở", "No open Refs")}</option>
                {refs.map((r) => <option key={r.id} value={r.id}>{r.code} · {r.vessel}</option>)}
              </Pick>
            </div>
            <div className="border-t border-slate-200 pt-4 dark:border-slate-700">
              <button type="button" className="btn-primary w-full" disabled={!chosen || going} onClick={() => { setGoing(true); router.push(`${chosen!.href}?tab=schedule&add=${date}`); }}>
                {going ? l("Đang mở…", "Opening…") : l("Tiếp tục", "Continue")} <ArrowRight size={16} aria-hidden />
              </button>
            </div>
          </>
        ) : (
          <PersonalFields l={l} id="" start={{ date, by: me }} people={people} fleet={fleet} onClose={onClose} />
        )}
      </div>
    </Modal>
  );
}

/** Fields of a personal trip. `people` are those it may be booked for. */
export function PersonalFields({ l, id, start, people, fleet, onClose }: { l: L; id: string; start: Record<string, string>; people: Person[]; fleet: Fleet; onClose: () => void }) {
  const router = useRouter();
  const [f, setF] = useState(start);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const set = (k: string, v: string) => {
    setError("");
    setF((old) => ({ ...old, [k]: v }));
  };
  const save = async () => {
    const missing = !f.date ? l("ngày", "the date") : !f.time ? l("giờ đi", "the start time") : !f.end ? l("giờ dự kiến kết thúc", "the expected end time") : "";
    if (missing) return setError(l("Nhập ", "Enter ") + missing);
    setSaving(true);
    const r = await savePersonal(id, f).catch((): { ok?: boolean; error?: string } => ({ error: l("Không kết nối được máy chủ. Thử lại.", "Couldn't reach the server. Try again.") }));
    setSaving(false);
    if (!r.ok) return setError(r.error ?? "");
    router.refresh();
    onClose();
  };
  const time = (k: "time" | "end", name: string) => (
    <label className="block min-w-0">
      <span className={caption}>{name} *</span>
      <input className={field} inputMode="numeric" autoComplete="off" maxLength={5} placeholder={k === "time" ? "13:00" : "15:00"} value={f[k] ?? ""} onChange={(e) => set(k, e.target.value)} onBlur={() => set(k, tidyTime(f[k] ?? ""))} />
    </label>
  );
  return (
    <form noValidate className="space-y-4" onSubmit={(e) => { e.preventDefault(); if (!saving) void save(); }}>
      <div className="grid grid-cols-2 gap-3">
        <div className="max-sm:col-span-2">
          <span className={caption}>{l("Người đặt", "Booked by")}</span>
          <Pick label={l("Người đặt", "Booked by")} value={f.by} onChange={(v) => set("by", v)}>
            {people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </Pick>
        </div>
        <div className="max-sm:col-span-2"><DatePick name="" label={l("Ngày", "Date") + " *"} placeholder={l("Chọn ngày", "Choose a date")} value={f.date ?? ""} onChange={(v) => set("date", v)} /></div>
        {time("time", l("Giờ đi", "Start time"))}
        {time("end", l("Giờ dự kiến kết thúc", "Expected end time"))}
      </div>
      {overnight(f) && <p className="muted">{l("Kết thúc vào ngày hôm sau.", "Ends on the next day.")}</p>}
      <label className="block">
        <span className={caption}>{l("Ghi chú (không bắt buộc)", "Notes (optional)")}</span>
        <input className={field} maxLength={200} value={f.note ?? ""} onChange={(e) => set("note", e.target.value)} />
      </label>
      <div>
        <span className={caption}>{l("Chọn xe", "Choose a car")}</span>
        <CarPicker l={l} value={f.vehicle ?? ""} onChange={(v) => set("vehicle", v)} trip={f} id={id} fleet={fleet} />
      </div>
      {error && <p role="alert" className={`text-sm ${RED_TEXT}`}>{error}</p>}
      <button className="btn-primary w-full" disabled={saving}>{saving ? l("Đang lưu…", "Saving…") : l("Lưu", "Save")}</button>
    </form>
  );
}
