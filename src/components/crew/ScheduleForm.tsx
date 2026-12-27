"use client";

import { useCallback, useState } from "react";
import { useRouter } from "next/navigation";
import { saveCrewTrip } from "@/actions/crew";
import { TRIP_FIELDS, cleanTrip, tidyTime, type CrewLine, type TripField } from "@/lib/crew";
import { Modal } from "../Modal";
import { DatePick, caption, focus } from "../ServiceFormParts";
import { Pick, RED_TEXT, field, type L } from "../stock/kit";
import { VendorInput } from "../VendorInput";

/** "Thêm lịch trình"; with `line` it edits that trip. */
export function ScheduleForm({ l, jobId, line, vehicles, users, onClose }: { l: L; jobId: string; line: CrewLine | null; vehicles: string[]; users: { id: string; name: string }[]; onClose: () => void }) {
  const router = useRouter();
  const [f, setF] = useState<Record<string, string>>(line?.f ?? {});
  const [typing, setTyping] = useState(false);
  const [changed, setChanged] = useState(false);
  const [bad, setBad] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const leave = useCallback(() => {
    if (!saving && (!changed || confirm(l("Bỏ các thông tin chưa lưu?", "Discard what you haven't saved?")))) onClose();
  }, [saving, changed, l, onClose]);
  const set = (key: string, v: string) => {
    setChanged(true);
    setBad("");
    setF((old) => ({ ...old, [key]: v }));
  };

  const save = async () => {
    const clean = cleanTrip((key) => f[key] ?? "");
    if ("bad" in clean) {
      const name = l(clean.bad.vi, clean.bad.en).replace(/ \(.*\)$/, "").toLowerCase();
      setBad(clean.bad.key);
      return setError(f[clean.bad.key]?.trim() ? l(`Kiểm tra lại ${name}`, `Check ${name}`) : l(`Nhập ${name}`, `Enter ${name}`));
    }
    setSaving(true);
    setError("");
    const r = await saveCrewTrip(jobId, line?.id ?? "", f).catch((): { ok?: boolean; error?: string } => ({ error: l("Không kết nối được máy chủ. Thử lại.", "Couldn't reach the server. Try again.") }));
    setSaving(false);
    if (!r.ok) return setError(r.error ?? "");
    router.refresh();
    onClose();
  };

  const input = (x: TripField) => {
    const v = f[x.key] ?? "",
      hint = x.hint && l(...x.hint),
      name = l(x.vi, x.en),
      look = `${field} ${bad === x.key ? "!border-red-500" : ""}`;
    if (x.type === "vendor") return <VendorInput l={l} name={x.key} className={look} aria-invalid={bad === x.key} value={v} placeholder={hint} onChange={(n) => set(x.key, n)} />;
    if (x.type === "note") return <textarea rows={3} className={`w-full rounded-2xl border border-stone-300 bg-white px-4 py-2 text-sm dark:border-slate-700 dark:bg-slate-900 ${focus}`} maxLength={1000} placeholder={hint} value={v} onChange={(e) => set(x.key, e.target.value)} />;
    if (x.type === "pic")
      return (
        <Pick label={name} value={v} onChange={(n) => set(x.key, n)}>
          <option value="">{l("Chưa phân công", "Not assigned")}</option>
          {v && !users.some((u) => u.id === v) && <option value={v}>{l("Nhân viên cũ", "Former staff")}</option>}
          {users.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
        </Pick>
      );
    if (x.type === "vehicle")
      return (
        <div className="space-y-2">
          <Pick
            label={name}
            value={typing ? "+" : v}
            onChange={(n) => {
              setTyping(n === "+");
              set(x.key, n === "+" ? "" : n);
            }}
          >
            <option value="">{l("Chưa xếp xe", "No vehicle yet")}</option>
            {[...new Set([...vehicles, ...(v && !typing ? [v] : [])])].map((c) => <option key={c}>{c}</option>)}
            <option value="+">{l("Nhập xe khác…", "Enter another vehicle…")}</option>
          </Pick>
          {typing && <input autoFocus className={look} value={v} aria-label={l("Xe khác", "Another vehicle")} placeholder={l("Biển số hoặc loại xe", "Plate or type")} maxLength={200} onChange={(e) => set(x.key, e.target.value)} />}
        </div>
      );
    return (
      <input
        className={look}
        aria-invalid={bad === x.key}
        list={x.type === "group" ? "crew-groups" : undefined}
        inputMode={x.type === "number" || x.type === "time" ? "numeric" : undefined}
        placeholder={hint}
        maxLength={200}
        autoComplete="off"
        value={v}
        onChange={(e) => set(x.key, x.type === "number" ? e.target.value.replace(/\D/g, "").slice(0, 3) : e.target.value)}
        onBlur={x.type === "time" ? () => tidyTime(v) !== v && set(x.key, tidyTime(v)) : undefined}
      />
    );
  };

  return (
    <Modal wide hideClose title={line ? l("Sửa lịch trình", "Edit trip") : l("Thêm lịch trình", "Add trip")} onClose={leave}>
      <form
        noValidate
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (!saving) void save();
        }}
      >
        <div className="grid gap-3 sm:grid-cols-2">
          {TRIP_FIELDS
            .filter((x) => !x.old || line?.f[x.key])
            .map((x) => {
              const name = l(x.vi, x.en) + (x.required ? " *" : "");
              const wide = x.wide ? "sm:col-span-2" : "";
              if (x.type === "date")
                return (
                  <div key={x.key} className={bad === x.key ? "rounded-3xl [&_label>span:last-child]:!border-red-500" : ""}>
                    <DatePick name="" label={name} placeholder={l("Chọn ngày", "Choose a date")} value={f[x.key] ?? ""} onChange={(n) => set(x.key, n)} />
                  </div>
                );
              if (x.type === "vehicle" || x.type === "pic") return <div key={x.key}><span className={caption}>{name}</span>{input(x)}</div>;
              return <label key={x.key} className={`block min-w-0 ${wide}`}><span className={caption}>{name}</span>{input(x)}</label>;
            })}
        </div>
        <datalist id="crew-groups">
          {["ON", "OFF", "ON NN", "ON VN", "OFF NN", "OFF VN", "Supt"].map((x) => <option key={x} value={x} />)}
        </datalist>
        {error && <p role="alert" className={`text-sm ${RED_TEXT}`}>{error}</p>}
        <div className="flex justify-end gap-2 border-t border-slate-200 pt-4 dark:border-slate-700">
          <button type="button" className="btn" disabled={saving} onClick={leave}>{l("Hủy", "Cancel")}</button>
          <button className="btn-primary" disabled={saving}>{saving ? l("Đang lưu…", "Saving…") : l("Lưu", "Save")}</button>
        </div>
      </form>
    </Modal>
  );
}
