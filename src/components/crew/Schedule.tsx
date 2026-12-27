"use client";

import { useCallback, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowDown } from "lucide-react";
import { removeCrewTrip } from "@/actions/crew";
import { tripLines, type CrewLine } from "@/lib/crew";
import { fmtDate } from "@/lib/format";
import { ORANGE_TEXT, RED_TEXT, type L } from "../stock/kit";
import { carLabel, hours, type Fleet } from "@/lib/cars";
import { AssignCar } from "../cars/AssignCar";
import { RowMenu } from "./RowMenu";
import { ScheduleForm } from "./ScheduleForm";

/** Lịch trình tab: every trip of an order, in order of time. `add` opens the form at once, for that day when it is a date. */
export function Schedule({ l, jobId, code, values, fleet, users, canEdit, cargo, add }: { l: L; jobId: string; code: string; values: Record<string, string>; fleet: Fleet; users: { id: string; name: string }[]; canEdit: boolean; cargo?: boolean; add?: string }) {
  const [open, setOpen] = useState<{ line: CrewLine | null; date?: string } | null>(add && canEdit ? { line: null, date: /^\d{4}-\d\d-\d\d$/.test(add) ? add : "" } : null);
  const [car, setCar] = useState<CrewLine | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const router = useRouter();
  const close = useCallback(() => {
    setOpen(null);
    setCar(null);
    // so that reloading doesn't open the form again
    const at = new URL(location.href);
    if (at.searchParams.has("add")) {
      at.searchParams.delete("add");
      history.replaceState(null, "", at);
    }
  }, []);
  /** 24/12, with the year only when it is more than half a year away */
  const day = (d?: string) => (d ? fmtDate(d).slice(0, Math.abs(Date.parse(d) - Date.now()) < 183 * 864e5 ? 5 : 10) : "—");
  const lines = tripLines(values),
    waiting = lines.filter((x) => !x.f.vehicle).length;

  const remove = async (x: CrewLine, name: string) => {
    if (!confirm(l(`Xóa ${name}?`, `Delete ${name}?`))) return;
    setBusy(true);
    setError("");
    const r = await removeCrewTrip(jobId, x.id).catch((): { ok?: boolean; error?: string } => ({ error: l("Không kết nối được máy chủ. Thử lại.", "Couldn't reach the server. Try again.") }));
    setBusy(false);
    if (r.ok) router.refresh();
    else setError(r.error ?? "");
  };

  return (
    <section className="card">
      <div className="row">
        <h2 className="section-title">{l("Lịch trình", "Itinerary")}</h2>
        <div className="flex flex-wrap gap-2">
          <Link className="btn" href="/cars">{l("Xem Lịch xe", "Car schedule")}</Link>
          {canEdit && <button type="button" className="btn-primary" onClick={() => setOpen({ line: null })}>+ {l("Thêm lịch trình", "Add trip")}</button>}
        </div>
      </div>
      {error && <p role="alert" className={`mt-2 text-sm ${RED_TEXT}`}>{error}</p>}
      {!lines.length ? (
        <p className="muted mt-3">{l("Chưa có chuyến đưa đón.", "No trips yet.")}</p>
      ) : (
        <>
          <table className="table mt-3 max-sm:[&_td]:!px-1.5 max-sm:[&_th]:!px-1.5">
            <thead>
              <tr>
                <th className="max-sm:!whitespace-normal">{l("Ngày / Giờ", "Date / Time")}</th>
                <th>{l("SL", "People")}</th>
                <th>{l("Từ", "From")}<span className="sm:hidden"> / {l("Đến", "To")}</span></th>
                <th className="max-sm:hidden">{l("Đến", "To")}</th>
                <th className="max-sm:!whitespace-normal">{l("PIC / Xe", "PIC / Vehicle")}</th>
                <th className="max-md:hidden">{l("Ghi chú", "Notes")}</th>
                {canEdit && <th className="w-10" />}
              </tr>
            </thead>
            <tbody className="[&_td]:!align-top">
              {lines.map((x) => {
                const { f } = x,
                  name = `${f.from} → ${f.to}`;
                return (
                  <tr key={x.id}>
                    <td className="whitespace-nowrap tabular-nums">{day(f.date)}<div className="font-medium">{f.end ? hours(f) : f.time || "—"}</div></td>
                    <td className="tabular-nums">{[f.people, f.group].filter(Boolean).join(" ") || "—"}</td>
                    <td className="break-words">
                      {f.from}
                      <div className="mt-0.5 flex items-start gap-1.5 sm:hidden"><ArrowDown size={14} aria-label={l("đến", "to")} className="mt-0.5 shrink-0 text-slate-400" /> {f.to}</div>
                      {f.note && <div className="muted mt-0.5 whitespace-pre-line md:hidden">{f.note}</div>}
                    </td>
                    <td className="break-words max-sm:hidden">{f.to}</td>
                    <td>
                      {f.pic ? users.find((u) => u.id === f.pic)?.name.replace(/ \([^()]*\)$/, "") ?? l("Nhân viên cũ", "Former staff") : <span className={ORANGE_TEXT}>{l("Chưa phân công", "Not assigned")}</span>}
                      <div className="muted">{[f.vehicle && carLabel(f.vehicle), f.driver].filter(Boolean).join(" · ") || "—"}</div>
                    </td>
                    <td className="muted whitespace-pre-line break-words max-md:hidden">{f.note || "—"}</td>
                    {canEdit && (
                      <td className="!py-1.5 text-right">
                        <RowMenu
                          label={l(`Thao tác với ${name}`, `Actions for ${name}`)}
                          busy={busy}
                          items={[
                            [l("Xếp xe", "Assign a car"), () => setCar(x)],
                            [l("Sửa", "Edit"), () => setOpen({ line: x })],
                            [l("Xóa", "Delete"), () => void remove(x, name), true],
                          ]}
                        />
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
          <p className="muted mt-3">
            {l(`${lines.length} chuyến đưa đón`, `${lines.length} ${lines.length === 1 ? "trip" : "trips"}`)}
            {waiting > 0 && ` · ${l(`${waiting} chuyến chưa xếp xe`, `${waiting} without a vehicle`)}`}
          </p>
        </>
      )}
      {open && <ScheduleForm key={open.line?.id ?? ""} l={l} jobId={jobId} cargo={cargo} date={open.date} line={open.line} fleet={fleet} users={users} onClose={close} />}
      {car && <AssignCar l={l} jobId={jobId} code={code} line={car} fleet={fleet} onClose={close} />}
    </section>
  );
}
