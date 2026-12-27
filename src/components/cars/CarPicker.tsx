"use client";

import { useState } from "react";
import { Bus, Car, CircleOff, PenLine } from "lucide-react";
import { carLabel, clash, clashText, sameCar, span, type Fleet } from "@/lib/cars";
import { VEHICLES } from "@/lib/crew";
import { GREEN, ORANGE, field, type L } from "../stock/kit";

const RED = "bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300";
const isBus = (car: string) => (Number(car.match(/^\d+/)?.[0]) || 0) >= 16;

/** "Chọn xe": every car with whether it is free at the trip's time. */
export function CarPicker({ l, value, onChange, trip, id, fleet }: { l: L; value: string; onChange: (car: string) => void; trip: Record<string, string>; /** the trip being planned; its own booking doesn't count */ id: string; fleet: Fleet }) {
  const vi = l("vi", "en") === "vi",
    known = VEHICLES.some((c) => sameCar(c, value));
  const [other, setOther] = useState(!!value && !known);
  // the end time is needed to know when the car is free again
  const timed = !!trip.end && !!span(trip);
  const row = (key: string, on: boolean, busy: string, pill: React.ReactNode, Icon: typeof Car, name: string, go: () => void) => (
    <button key={key} type="button" role="radio" aria-checked={on} disabled={!!busy && !on} onClick={go} className={`flex w-full items-center gap-3 rounded-xl border px-4 py-3 text-left disabled:cursor-not-allowed ${on ? "border-sky-600 bg-sky-50 dark:border-sky-500 dark:bg-sky-950" : "border-slate-200 bg-white enabled:hover:border-sky-400 disabled:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:disabled:bg-slate-800"}`}>
      <Icon size={19} aria-hidden className="shrink-0 text-slate-500 dark:text-slate-400" />
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-medium">{name}</span>
        {busy && <span className="muted block break-words">{busy}</span>}
      </span>
      {pill}
    </button>
  );
  const state = (car: string) => {
    const x = timed ? clash(car, trip, id, fleet) : null;
    return { text: x ? clashText(x, vi, trip.date) : "", pill: !timed ? null : <span className={`pill whitespace-nowrap ${!x ? GREEN : "repair" in x ? ORANGE : RED}`}>{!x ? l("Còn trống", "Free") : "repair" in x ? l("Bảo dưỡng", "Maintenance") : l("Trùng lịch", "Busy")}</span> };
  };
  const typed = other && value ? state(value) : null;
  return (
    <div role="radiogroup" aria-label={l("Chọn xe", "Choose a car")} className="space-y-2">
      {!timed && <p className="muted">{l("Nhập ngày, giờ đón và giờ kết thúc để biết xe nào còn trống.", "Enter the date, pick-up and end time to see which cars are free.")}</p>}
      {VEHICLES.map((c) => {
        const s = state(c);
        return row(c, !other && sameCar(c, value), s.text, s.pill, isBus(c) ? Bus : Car, carLabel(c), () => { setOther(false); onChange(c); });
      })}
      {row("other", other, "", null, PenLine, l("Xe khác (thuê ngoài)", "Another car (hired)"), () => { if (!other) { setOther(true); onChange(""); } })}
      {other && (
        <div className="flex flex-wrap items-center gap-2 pl-4">
          <input className={`${field} !w-auto min-w-0 flex-1`} value={value} aria-label={l("Biển số hoặc loại xe", "Plate or type")} placeholder={l("Biển số hoặc loại xe", "Plate or type")} maxLength={200} onChange={(e) => onChange(e.target.value)} />
          {typed?.pill}
          {typed?.text && <span className="muted w-full">{typed.text}</span>}
        </div>
      )}
      {row("none", !other && !value, "", null, CircleOff, l("Chưa xếp xe", "No car yet"), () => { setOther(false); onChange(""); })}
    </div>
  );
}
