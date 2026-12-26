"use client";

import { useCallback, useState } from "react";
import { BedDouble, Car, Pencil, PlaneLanding, PlaneTakeoff } from "lucide-react";
import type { Lang } from "@/lib/i18n";
import { fmtDate } from "@/lib/format";
import { crewCount, crewLines, crewSum, type CrewKind, type CrewLine } from "@/lib/crew";
import { CrewLineForm, person, type CrewEdit } from "./CrewLineForm";

export type CrewTab = "crew" | "flights" | "transport" | "hotel";
type L = (vi: string, en: string) => string;

const ON = "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300";
const OFF = "bg-orange-100 text-orange-800 dark:bg-orange-950 dark:text-orange-300";

/** Thuyền viên, Chuyến bay, Đưa đón and Khách sạn tabs of a crew change. */
export function CrewChangePanel({
  lang,
  jobId,
  tab,
  values,
  vehicles,
  canEdit,
}: {
  lang: Lang;
  jobId: string;
  tab: CrewTab;
  values: Record<string, string>;
  /** vehicles already used on crew changes, offered in the trip form */
  vehicles: string[];
  canEdit: boolean;
}) {
  const l: L = (vi, en) => (lang === "vi" ? vi : en);
  const [edit, setEdit] = useState<CrewEdit | null>(null);
  const close = useCallback(() => setEdit(null), []);
  const on = crewLines("crewOn", values),
    off = crewLines("crewOff", values);

  const add = (kind: CrewKind, text: string, label = text, start?: "checkout") =>
    canEdit && (
      <button type="button" className="btn btn-sm !px-3 !py-1.5" aria-label={label} onClick={() => setEdit({ kind, line: null, checkout: !!start })}>
        + {text}
      </button>
    );
  const pencil = (kind: CrewKind, line: CrewLine, name: string) =>
    canEdit && (
      <button
        type="button"
        className="rounded-md p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
        aria-label={`${l("Sửa", "Edit")} ${name}`}
        onClick={() => setEdit({ kind, line })}
      >
        <Pencil size={15} />
      </button>
    );
  const assigned = (x: CrewLine) => {
    const people = [...on, ...off].filter((c) => x.crew.includes(c.id));
    const total = Number(x.f.people) || crewSum(people);
    if (!total) return l("Chưa nhập số người", "Number of people not set");
    return `${total} ${l("người", total === 1 ? "person" : "people")}${people.length ? `: ${people.map(person).join(", ")}` : ""}`;
  };

  const signers = (kind: "crewOn" | "crewOff", title: string, tone: string, lines: CrewLine[]) => {
    const total = crewCount(kind, values),
      missing = total - crewSum(lines);
    return (
      <section className="card">
        <div className="row mb-3">
          <h2 className="section-title flex items-center gap-2">
            {title}
            <span className={`pill ${tone}`}>
              {total} {l("người", "crew")}
            </span>
          </h2>
          {add(kind, l("Thêm", "Add"), `${l("Thêm", "Add")} · ${title}`)}
        </div>
        {lines.length > 0 && (
          <table className="table">
            <thead>
              <tr>
                <th className="w-24">{l("Số lượng", "Qty")}</th>
                <th>{l("Quốc tịch", "Nationality")}</th>
                <th>{l("Chức danh", "Rank")}</th>
                {canEdit && <th className="w-12" />}
              </tr>
            </thead>
            <tbody>
              {lines.map((x) => (
                <tr key={x.id}>
                  <td className="tabular-nums">{x.f.qty}</td>
                  <td>{x.f.nationality}</td>
                  <td>{x.f.rank || "—"}</td>
                  {canEdit && <td className="!py-1 text-right">{pencil(kind, x, person(x))}</td>}
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {missing > 0 ? (
          <p className="muted mt-3">
            {l(`Còn ${missing} người chưa nhập quốc tịch, chức danh.`, `${missing} still without nationality and rank.`)}
          </p>
        ) : (
          !lines.length && <p className="muted">{l("Chưa có thuyền viên.", "No crew yet.")}</p>
        )}
      </section>
    );
  };

  const list = (
    kind: "flights" | "trips" | "hotels",
    title: string,
    button: string,
    empty: string,
    show: (x: CrewLine) => { icon: React.ReactNode; name: string; when: string; more: string; badge?: React.ReactNode },
  ) => {
    const when = (x: CrewLine) => (x.f.date || x.f.checkIn || x.f.checkOut || "") + (x.f.time || "");
    const lines = crewLines(kind, values).sort((a, b) => when(a).localeCompare(when(b)));
    return (
      <section className="card">
        <div className="row">
          <h2 className="section-title">{title}</h2>
          <div className="flex gap-2">
            {kind === "hotels" && add("hotels", l("Trả phòng", "Check-out"), undefined, "checkout")}
            {add(kind, button)}
          </div>
        </div>
        {!lines.length && <p className="muted mt-3">{empty}</p>}
        <ul className="divide-y divide-slate-100 dark:divide-slate-800">
          {lines.map((x) => {
            const s = show(x);
            return (
              <li key={x.id} className="flex items-start gap-3 py-4 last:pb-0">
                <span className="mt-0.5 text-slate-500">{s.icon}</span>
                <div className="min-w-0 flex-1 space-y-1 text-sm">
                  <div className="break-words text-base font-semibold">{s.name}</div>
                  <div className="tabular-nums text-slate-600 dark:text-slate-300">{s.when}</div>
                  {s.more && <div className="break-words text-slate-600 dark:text-slate-300">{s.more}</div>}
                  <div className="muted">{assigned(x)}</div>
                </div>
                {s.badge}
                {pencil(kind, x, s.name)}
              </li>
            );
          })}
        </ul>
      </section>
    );
  };
  const time = (x: CrewLine) => [fmtDate(x.f.date), x.f.time].filter(Boolean).join(" · ");
  const join = (...parts: string[]) => parts.filter(Boolean).join(" · ");

  return (
    <>
      {tab === "crew" && (
        <>
          {signers("crewOn", "ON SIGNERS", ON, on)}
          {signers("crewOff", "OFF SIGNERS", OFF, off)}
        </>
      )}
      {tab === "flights" &&
        list("flights", l("Chuyến bay", "Flights"), l("Thêm chuyến bay", "Add flight"), l("Chưa có chuyến bay.", "No flights yet."), (x) => ({
          icon: x.f.dir === "off" ? <PlaneTakeoff size={20} /> : <PlaneLanding size={20} />,
          name: x.f.number,
          when: time(x),
          more: join(x.f.airport, x.f.vendor, x.f.note),
          badge: (
            <span className={`pill mt-1 ${x.f.dir === "off" ? OFF : ON}`}>
              {x.f.dir === "off" ? "OFF" : "ON"}
            </span>
          ),
        }))}
      {tab === "transport" &&
        list("trips", l("Đưa đón", "Transportation"), l("Thêm chuyến xe", "Add trip"), l("Chưa có chuyến xe.", "No trips assigned."), (x) => ({
          icon: <Car size={20} />,
          name: `${x.f.from} → ${x.f.to}`,
          when: time(x),
          more: join(x.f.vehicle, x.f.vendor, x.f.note),
        }))}
      {tab === "hotel" &&
        list("hotels", l("Khách sạn", "Accommodation"), l("Thêm khách sạn", "Add hotel"), l("Chưa có đặt phòng khách sạn.", "No hotel bookings recorded."), (x) => ({
          icon: <BedDouble size={20} />,
          name: x.f.name,
          when: [
            x.f.checkIn && `${l("Nhận phòng", "Check-in")} ${fmtDate(x.f.checkIn)}`,
            x.f.checkOut && `${l("Trả phòng", "Check-out")} ${[fmtDate(x.f.checkOut), x.f.outTime].filter(Boolean).join(" ")}`,
          ]
            .filter(Boolean)
            .join(" → "),
          more: join(x.f.rooms && `${x.f.rooms} ${l("phòng", "rooms")}`, x.f.note),
        }))}
      {edit && <CrewLineForm l={l} jobId={jobId} edit={edit} on={on} off={off} hotels={crewLines("hotels", values)} vehicles={vehicles} onClose={close} />}
    </>
  );
}
