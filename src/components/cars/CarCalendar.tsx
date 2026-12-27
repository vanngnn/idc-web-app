"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useState } from "react";
import { ChevronDown, ChevronLeft, ChevronRight, GripVertical, Wrench } from "lucide-react";
import { assignCar, removePersonal } from "@/actions/cars";
import { carLabel, clash, clashText, dayStart, hours, repairDays, sameCar, span, type CarUse, type Fleet } from "@/lib/cars";
import { VEHICLES, type CrewLine } from "@/lib/crew";
import { addDaysIso, fmtDate } from "@/lib/format";
import type { Lang } from "@/lib/i18n";
import { Modal } from "../Modal";
import { ORANGE, RED_TEXT } from "../stock/kit";
import { AddTrip, PersonalFields, type TripRef } from "./AddTrip";
import { AssignCar } from "./AssignCar";
import { Repairs } from "./Repairs";

/** A trip on this page; `job` is empty for a personal one, whose `pic` is the person who booked it. */
export type Trip = { job: string; line: CrewLine; code: string; vessel: string; service: string; href: string; pic: string; by?: string; canEdit: boolean };
type Open = { kind: "add" | "repairs" } | { kind: "assign"; trip: Trip; car?: string } | { kind: "personal"; trip: Trip };

const HOUR = 46;
const PERSONAL = "border-violet-600 bg-violet-100 text-violet-950 dark:border-violet-400 dark:bg-violet-950 dark:text-violet-100";
const TONE: Record<string, string> = {
  CC: "border-sky-700 bg-sky-100 text-sky-950 dark:border-sky-400 dark:bg-sky-950 dark:text-sky-100",
  SPP: "border-amber-600 bg-amber-100 text-amber-950 dark:border-amber-400 dark:bg-amber-950 dark:text-amber-100",
  DN: "border-teal-600 bg-teal-100 text-teal-950 dark:border-teal-400 dark:bg-teal-950 dark:text-teal-100",
};
const HIDDEN = "border-slate-500 bg-slate-300 text-slate-800 dark:bg-slate-600 dark:text-slate-100";
const STRIPES = "bg-[repeating-linear-gradient(45deg,#fed7aa_0_8px,#ffedd5_8px_16px)] text-orange-950 dark:bg-[repeating-linear-gradient(45deg,#7c2d12_0_8px,#431407_8px_16px)] dark:text-orange-100";

export function CarCalendar({ lang, date, today, trips, others, fleet, refs, me, people, planner }: { lang: Lang; date: string; today: string; trips: Trip[]; /** other days with trips that have no car */ others: { date: string; n: number }[]; fleet: Fleet; refs: TripRef[]; me: string; people: { id: string; name: string }[]; planner: boolean }) {
  const vi = lang === "vi",
    l = useCallback((a: string, b: string) => (vi ? a : b), [vi]);
  const router = useRouter();
  const [open, setOpen] = useState<Open | null>(null);
  const [drag, setDrag] = useState<Trip | null>(null);
  const [over, setOver] = useState("");
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const close = useCallback(() => setOpen(null), []);

  const zero = dayStart(date);
  const title = (x: Trip) => (x.job ? x.code : l("Việc cá nhân", "Personal use"));
  const placed = fleet.uses
    .map((use) => ({ use, at: span(use), trip: trips.find((x) => x.line.id === use.id && x.job === use.job) }))
    .filter((x): x is { use: CarUse; at: [number, number]; trip: Trip | undefined } => !!x.at && x.at[0] < zero + 1440 && x.at[1] > zero)
    .sort((a, b) => a.at[0] - b.at[0]);
  const waiting = trips.filter((x) => !x.line.f.vehicle);
  const repairs = fleet.repairs.filter((r) => r.from <= date && date <= r.to);
  const cars = [...VEHICLES];
  for (const c of placed.map((x) => x.use.car)) if (!cars.some((x) => sameCar(x, c))) cars.push(c);
  // 06:00 to 22:00, longer when a trip needs it
  const spans = [...placed.map((x) => x.at), ...waiting.flatMap((x) => span(x.line.f) ?? [])].flat().map((m) => Math.min(Math.max(m - zero, 0), 1440));
  const from = Math.min(6, ...spans.map((m) => Math.floor(m / 60))),
    to = Math.max(22, ...spans.map((m) => Math.ceil(m / 60)));
  const box = ([a, b]: [number, number]) => {
    const top = Math.max(a - zero, from * 60),
      end = Math.min(b - zero, to * 60);
    return { top: ((top - from * 60) / 60) * HOUR, height: Math.max(((end - top) / 60) * HOUR - 2, 20) };
  };

  const assign = async (x: Trip, car: string) => {
    const { f } = x.line;
    if (car && sameCar(car, f.vehicle)) return;
    const hit = car ? clash(car, f, x.line.id, fleet) : null;
    // without its end time nobody knows when the car is free again
    if (car && (!f.end || !f.time)) return setOpen({ kind: "assign", trip: x, car });
    if (hit) return setError(`${title(x)} → ${carLabel(car)}: ${clashText(hit, vi, date)}`);
    setBusy(x.line.id);
    setError("");
    const r = await assignCar(x.job, x.line.id, { vehicle: car, time: f.time ?? "", end: f.end ?? "" }).catch((): { ok?: boolean; error?: string } => ({ error: l("Không kết nối được máy chủ. Thử lại.", "Couldn't reach the server. Try again.") }));
    setBusy("");
    if (r.ok) router.refresh();
    else setError(r.error ?? "");
  };
  const remove = async (x: Trip) => {
    if (!confirm(l("Xóa chuyến cá nhân này?", "Delete this personal trip?"))) return;
    setBusy(x.line.id);
    const r = await removePersonal(x.line.id).catch((): { ok?: boolean; error?: string } => ({ error: l("Không kết nối được máy chủ. Thử lại.", "Couldn't reach the server. Try again.") }));
    setBusy("");
    if (r.ok) router.refresh();
    else setError(r.error ?? "");
  };
  const grab = (x: Trip) => ({
    draggable: x.canEdit && !busy,
    onDragStart: (e: React.DragEvent) => {
      e.dataTransfer.setData("text/plain", x.line.id);
      e.dataTransfer.effectAllowed = "move";
      // changing the page during dragstart itself makes Chrome give up the drag
      setTimeout(() => setDrag(x));
    },
    onDragEnd: () => {
      setDrag(null);
      setOver("");
    },
  });
  const target = (key: string, car: string) => ({
    onDragOver: (e: React.DragEvent) => {
      if (!drag) return;
      e.preventDefault();
      if (over !== key) setOver(key);
    },
    onDrop: (e: React.DragEvent) => {
      e.preventDefault();
      const x = drag;
      setDrag(null);
      setOver("");
      if (x) void assign(x, car);
    },
  });

  const chip = (d: string, text: string) => <Link key={d} href={"/cars?date=" + d} aria-current={d === date ? "date" : undefined} className={d === date ? "chip-active" : "chip"}>{text}</Link>;
  const day = (d: string) => fmtDate(d).slice(0, 5);
  const tag = (x: Trip) => <span className={`rounded-full px-1.5 text-[10px] font-medium ${x.job ? "bg-white/60 dark:bg-white/10" : "bg-violet-200 text-violet-800 dark:bg-violet-900 dark:text-violet-200"}`}>{x.job ? l("Công việc", "Work") : l("Cá nhân", "Personal")}</span>;
  const lines = (x: Trip) =>
    x.job ? (
      <>
        <div className="truncate">{x.vessel}</div>
        <div className="truncate">{x.line.f.from} → {x.line.f.to}</div>
        {x.pic && <div className="truncate">PIC: {x.pic}</div>}
      </>
    ) : (
      <div className="truncate">{l("Người đặt", "Booked by")}: {x.pic || "—"}</div>
    );

  const column = (car: string) => {
    const mine = placed.filter((x) => sameCar(x.use.car, car)),
      repair = repairs.find((r) => sameCar(r.car, car));
    // trips that overlap (older data, or a car since sent to maintenance) stand side by side
    const lanes: number[] = [];
    const laid = mine.map((x) => {
      let lane = lanes.findIndex((end) => end <= x.at[0]);
      if (lane < 0) lane = lanes.length;
      lanes[lane] = x.at[1];
      return { ...x, lane, shared: mine.some((y) => y !== x && y.at[0] < x.at[1] && x.at[0] < y.at[1]) };
    });
    const ghost = drag && span(drag.line.f),
      blocked = drag ? clash(car, drag.line.f, drag.line.id, fleet) : null;
    return (
      <div key={car} {...target("car:" + car, car)} className={`relative rounded-sm ${over === "car:" + car ? "bg-sky-100 dark:bg-slate-700" : "bg-slate-100 dark:bg-slate-800"}`} style={{ height: (to - from) * HOUR, backgroundImage: `repeating-linear-gradient(to bottom, transparent 0 ${HOUR - 1}px, rgb(148 163 184 / .3) ${HOUR - 1}px ${HOUR}px)` }}>
        {repair && <div className={`absolute inset-0 rounded-sm p-2 text-xs font-medium ${STRIPES}`}>{l("Bảo dưỡng", "Maintenance")} {repairDays(repair)}{repair.note && <div className="font-normal">{repair.note}</div>}</div>}
        {laid.map(({ use, at, trip, lane, shared }) => {
          const bad = clash(car, use, use.id, fleet),
            tone = trip ? (trip.job ? TONE[trip.service] : PERSONAL) : HIDDEN;
          return (
            <button
              key={use.job + use.id}
              type="button"
              disabled={!trip?.canEdit}
              {...(trip ? grab(trip) : {})}
              onClick={() => trip && setOpen({ kind: "assign", trip })}
              title={trip ? [hours(use), title(trip), trip.vessel, trip.job && `${trip.line.f.from} → ${trip.line.f.to}`, trip.pic].filter(Boolean).join("\n") : hours(use)}
              className={`absolute flex flex-col overflow-hidden rounded-md border-l-4 px-1.5 py-1 text-left text-[11px] leading-[15px] shadow-sm ${tone} ${trip?.canEdit ? "cursor-grab active:cursor-grabbing" : ""} [&>*]:shrink-0 ${bad ? "outline outline-2 outline-red-500" : ""} ${busy === use.id || drag?.line.id === use.id ? "opacity-50" : ""}`}
              style={{ ...box(at), left: shared ? `calc(${(lane / lanes.length) * 100}% + 2px)` : 2, width: shared ? `calc(${100 / lanes.length}% - 4px)` : "calc(100% - 4px)" }}
            >
              <span className="flex w-full flex-wrap items-center justify-between gap-x-1"><span className="font-medium tabular-nums">{use.date !== date && `${day(use.date)} `}{hours(use)}</span>{trip && at[1] - at[0] > 60 && at[0] >= zero && tag(trip)}</span>
              <b className="truncate text-xs">{trip ? title(trip) : l("Đã xếp xe", "Booked")}</b>
              <span className="w-full min-w-0">{trip && lines(trip)}</span>
              {bad && <span className="font-semibold text-red-700 dark:text-red-300">{l("Trùng lịch", "Clash")}</span>}
              {!use.end && <span className="italic">{l("Chưa có giờ kết thúc, tạm tính 2 giờ", "No end time, taken as 2 hours")}</span>}
            </button>
          );
        })}
        {ghost && !sameCar(car, drag.line.f.vehicle) && (
          <div className={`pointer-events-none absolute inset-x-0.5 rounded-md border-2 border-dashed p-1 text-[11px] font-medium ${blocked ? "border-red-500 bg-red-100/80 text-red-800 dark:bg-red-950/80 dark:text-red-200" : "border-emerald-600 bg-emerald-100/80 text-emerald-900 dark:bg-emerald-950/80 dark:text-emerald-200"}`} style={box(ghost)}>
            {blocked ? ("repair" in blocked ? l("Bảo dưỡng", "Maintenance") : l("Trùng lịch", "Busy")) : l("Còn trống", "Free")}
          </div>
        )}
      </div>
    );
  };

  const grid = { gridTemplateColumns: `44px repeat(${cars.length}, minmax(${cars.length > 4 ? 120 : 112}px, 1fr))` };
  const known = placed.flatMap((x) => (x.trip ? [x.trip] : []));
  const tomorrow = addDaysIso(today, 1);
  const legend = (tone: string, text: string) => <span className="flex items-center gap-1.5"><span aria-hidden className={`h-3 w-3 rounded-sm ${tone}`} />{text}</span>;

  return (
    <div className="stack">
      <div className="row">
        <h1 className="h1">{l("Lịch xe", "Car schedule")}</h1>
        <div className="flex flex-wrap gap-2">
          {planner && <button type="button" className="btn" onClick={() => setOpen({ kind: "repairs" })}><Wrench size={15} aria-hidden /> {l("Bảo dưỡng xe", "Maintenance")}</button>}
          <button type="button" className="btn-primary" onClick={() => setOpen({ kind: "add" })}>+ {l("Thêm chuyến", "Add a trip")}</button>
        </div>
      </div>
      <nav className="flex flex-wrap items-center gap-2" aria-label={l("Ngày", "Day")}>
        {chip(today, `${l("Hôm nay", "Today")} · ${day(today)}`)}
        {chip(tomorrow, `${l("Ngày mai", "Tomorrow")} · ${day(tomorrow)}`)}
        <span className="flex items-center gap-1">
          <Link className="btn !p-2" aria-label={l("Ngày trước", "Previous day")} href={"/cars?date=" + addDaysIso(date, -1)}><ChevronLeft size={16} /></Link>
          <input type="date" className="input !w-auto dark:[color-scheme:dark]" aria-label={l("Chọn ngày", "Choose a day")} defaultValue={date} onChange={(e) => /^20\d\d-/.test(e.target.value) && router.push("/cars?date=" + e.target.value)} />
          <Link className="btn !p-2" aria-label={l("Ngày sau", "Next day")} href={"/cars?date=" + addDaysIso(date, 1)}><ChevronRight size={16} /></Link>
        </span>
      </nav>
      <div className="row text-sm">
        <div className="flex flex-wrap gap-x-4 gap-y-1">
          {legend("border border-slate-300 bg-slate-100 dark:border-slate-600 dark:bg-slate-800", l("Còn trống", "Free"))}
          {legend("bg-sky-600", l("Đã xếp xe", "Booked"))}
          {legend("bg-violet-500", l("Cá nhân", "Personal"))}
          {legend("bg-orange-400", l("Bảo dưỡng", "Maintenance"))}
        </div>
        <span className="muted">{l(`${placed.length} chuyến trong ngày`, `${placed.length} trips this day`)}</span>
      </div>
      {error && <p role="alert" className={`text-sm ${RED_TEXT}`}>{error}</p>}
      <div className="grid gap-4 xl:grid-cols-[1fr_250px]">
        <aside {...target("none", "")} className={`card h-fit space-y-2 !p-3 xl:order-2 ${over === "none" && drag?.line.f.vehicle ? "!border-sky-500" : ""}`}>
          <h2 className="flex items-center justify-between font-semibold">{l("Chưa xếp xe", "No car yet")}<span className={`pill ${waiting.length ? ORANGE : "bg-slate-200 dark:bg-slate-700"}`}>{waiting.length}</span></h2>
          <p className="muted">{waiting.length ? l("Kéo chuyến vào cột xe, hoặc bấm vào để chọn xe.", "Drag a trip onto a car, or click it to choose one.") : l("Mọi chuyến trong ngày đã có xe.", "Every trip this day has a car.")}</p>
          <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-1">
            {waiting.map((x) => (
              <button key={x.job + x.line.id} type="button" disabled={!x.canEdit} {...grab(x)} onClick={() => setOpen({ kind: "assign", trip: x })} className={`flex w-full min-w-0 gap-1 rounded-md border-l-4 p-2 text-left text-xs ${x.job ? TONE[x.service] : PERSONAL} ${x.canEdit ? "cursor-grab active:cursor-grabbing" : ""} ${busy === x.line.id || drag === x ? "opacity-50" : ""}`}>
                {x.canEdit && <GripVertical size={14} aria-hidden className="mt-0.5 shrink-0 opacity-60" />}
                <span className="min-w-0 flex-1">
                  <span className="flex flex-wrap items-center justify-between gap-1"><span className="tabular-nums">{hours(x.line.f)}</span>{tag(x)}</span>
                  <b className="block truncate text-sm">{title(x)}</b>
                  {lines(x)}
                  {x.line.f.people && <div>{x.line.f.people} {l("người", "people")}</div>}
                </span>
              </button>
            ))}
          </div>
          {others.length > 0 && (
            <div className="border-t border-slate-200 pt-2 text-sm dark:border-slate-700">
              <div className="muted">{l("Ngày khác", "Other days")}</div>
              {others.map((o) => <Link key={o.date} className="link block py-0.5" href={"/cars?date=" + o.date}>{fmtDate(o.date)} · {l(`${o.n} chuyến`, `${o.n} ${o.n === 1 ? "trip" : "trips"}`)}</Link>)}
            </div>
          )}
        </aside>
        <section className="card min-w-0 overflow-x-auto !p-3">
          <div className="grid gap-1" style={grid}>
            <span />
            {cars.map((c) => (
              <div key={c} className="rounded-md bg-[#10263e] px-1 py-1.5 text-center text-white dark:bg-[#1d3a5a]">
                <div className="truncate text-sm font-semibold">{carLabel(c)}</div>
                <div className="text-[11px] text-slate-200">{l(`${placed.filter((x) => sameCar(x.use.car, c)).length} chuyến`, `${placed.filter((x) => sameCar(x.use.car, c)).length} trips`)}</div>
              </div>
            ))}
          </div>
          <div className="mt-2 grid gap-1 pb-2" style={grid}>
            <div className="relative" aria-hidden>
              {Array.from({ length: to - from + 1 }, (_, i) => <span key={i} className="muted absolute right-1 -translate-y-1/2 !text-[11px] tabular-nums" style={{ top: i * HOUR }}>{String(from + i).padStart(2, "0")}:00</span>)}
            </div>
            {cars.map(column)}
          </div>
        </section>
      </div>
      {known.length > 0 && (
        <section className="space-y-2">
          <h2 className="section-title">{l("Chi tiết chuyến", "Trip details")}</h2>
          {known.map((x) => {
            const { f } = x.line;
            return (
              <details key={x.job + x.line.id} className="group rounded-xl border border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-900">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-4 py-3">
                  <span className="min-w-0"><span className="block font-medium">{[title(x), x.vessel || x.pic].filter(Boolean).join(" · ")}</span><span className="muted">{hours(f)} · {carLabel(f.vehicle)}</span></span>
                  <ChevronDown size={16} aria-hidden className="shrink-0" />
                </summary>
                <div className="space-y-3 border-t border-slate-200 px-4 py-3 text-sm dark:border-slate-700">
                  <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                    {([
                      [l("Ngày", "Date"), fmtDate(f.date)],
                      ...(x.job ? [[l("Tuyến", "Route"), `${f.from} → ${f.to}`], [l("Số người", "People"), [f.people, f.group].filter(Boolean).join(" ")]] : []),
                      [x.job ? "PIC" : l("Người đặt", "Booked by"), x.pic],
                      ...(f.driver ? [[l("Tài xế", "Driver"), f.driver]] : []),
                      ...(f.note ? [[l("Ghi chú", "Notes"), f.note]] : []),
                    ] as [string, string][]).map(([k, v]) => <div key={k} className="min-w-0"><dt className="muted">{k}</dt><dd className="whitespace-pre-line break-words">{v || "—"}</dd></div>)}
                  </dl>
                  <div className="flex flex-wrap gap-2">
                    {x.canEdit && <button type="button" className="btn btn-sm" onClick={() => setOpen({ kind: "assign", trip: x })}>{l("Đổi xe / giờ", "Change car or time")}</button>}
                    {x.job && <Link className="btn btn-sm" href={x.href + "?tab=schedule"}>{l("Mở lịch trình", "Open itinerary")}</Link>}
                    {!x.job && x.canEdit && <button type="button" className="btn btn-sm" onClick={() => setOpen({ kind: "personal", trip: x })}>{l("Sửa", "Edit")}</button>}
                    {!x.job && x.canEdit && <button type="button" className="btn-danger btn-sm" disabled={!!busy} onClick={() => void remove(x)}>{l("Xóa", "Delete")}</button>}
                  </div>
                </div>
              </details>
            );
          })}
        </section>
      )}
      {open?.kind === "add" && <AddTrip l={l} refs={refs} date={date} me={me} people={people} fleet={fleet} onClose={close} />}
      {open?.kind === "repairs" && <Repairs l={l} repairs={fleet.repairs} date={date} today={today} onClose={close} />}
      {open?.kind === "assign" && <AssignCar l={l} jobId={open.trip.job} code={title(open.trip)} line={open.trip.line} car={open.car} fleet={fleet} onClose={close} />}
      {open?.kind === "personal" && (
        <Modal title={l("Sửa chuyến cá nhân", "Edit personal trip")} onClose={close}>
          <PersonalFields l={l} id={open.trip.line.id} start={{ ...open.trip.line.f, by: open.trip.by ?? "" }} people={people.some((p) => p.id === open.trip.by) ? people : [...people, { id: open.trip.by ?? "", name: open.trip.pic || "—" }]} fleet={fleet} onClose={close} />
        </Modal>
      )}
    </div>
  );
}
