"use client";

import { startTransition, useActionState, useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ChevronDown, Plus, Trash2 } from "lucide-react";
import { fmtDate } from "@/lib/format";
import { CHECKOUT_KEYS, CREW_FIELDS, cleanCrewLine, crewSum, tidyTime, type CrewKind, type CrewLine } from "@/lib/crew";
import { saveCrewLines } from "@/actions/crew";
import { VendorInput } from "./VendorInput";
import { Modal } from "./Modal";
import { DatePick, caption, control, focus } from "./ServiceFormParts";

type L = (vi: string, en: string) => string;
/** `line` null adds a new entry; `checkout` opens the form on the hotel check-out tab. */
export type CrewEdit = { kind: CrewKind; line: CrewLine | null; checkout?: boolean };
type Tab = "flights" | "trips" | "checkout";
type Draft = { key: number; id: string; crew: string[]; f: Record<string, string> };

export const person = (x: CrewLine) => [x.f.qty, x.f.nationality, x.f.rank].filter(Boolean).join(" ");

let nextKey = 0;
const draft = (kind: CrewKind, line?: CrewLine | null): Draft => ({
  key: ++nextKey,
  id: line?.id ?? "",
  crew: line?.crew ?? [],
  f: line ? { ...line.f } : kind === "flights" ? { dir: "on" } : kind === "crewOn" || kind === "crewOff" ? { qty: "1" } : {},
});
/** Anything typed into a new entry (its preset type or quantity doesn't count). */
const touched = (d: Draft) => !!d.id || Object.entries(d.f).some(([k, v]) => k !== "dir" && k !== "qty" && v.trim());

/**
 * Adds or edits crew change entries. New flights, trips and check-outs share one "Thêm lịch trình"
 * form: several flights at once, and every tab that was filled in is saved together.
 */
export function CrewLineForm({
  l,
  jobId,
  edit,
  on,
  off,
  hotels,
  vehicles,
  onClose,
}: {
  l: L;
  jobId: string;
  edit: CrewEdit;
  on: CrewLine[];
  off: CrewLine[];
  hotels: CrewLine[];
  vehicles: string[];
  onClose: () => void;
}) {
  const { kind, line } = edit;
  const schedule = !line && (kind === "flights" || kind === "trips" || !!edit.checkout);
  const router = useRouter();
  const [state, action, pending] = useActionState(saveCrewLines, undefined);
  const [tab, setTab] = useState<Tab>(edit.checkout ? "checkout" : kind === "trips" ? "trips" : "flights");
  const [single, setSingle] = useState(() => draft(kind, line));
  const [flights, setFlights] = useState(() => [draft("flights")]);
  const [trip, setTrip] = useState(() => draft("trips"));
  const [checkout, setCheckout] = useState(() => draft("hotels"));
  const [bad, setBad] = useState<{ key: number; field: string; text: string } | null>(null);
  const [changed, setChanged] = useState(false);

  useEffect(() => {
    if (state?.ok) {
      onClose();
      router.refresh();
    }
  }, [state, onClose, router]);
  const leave = useCallback(() => {
    if (!changed || confirm(l("Bỏ các thông tin chưa lưu?", "Discard what you haven't saved?"))) onClose();
  }, [changed, l, onClose]);

  const change = (set: (d: Draft) => void) => (d: Draft) => {
    setChanged(true);
    setBad(null);
    set(d);
  };
  const open = hotels.filter((h) => !h.f.checkOut);

  const save = () => {
    const all: { kind: CrewKind; d: Draft; tab?: Tab; name?: string }[] = schedule
      ? [
          ...flights.map((d, i) => ({ kind: "flights" as const, d, tab: "flights" as const, name: flights.length > 1 ? `${l("Chuyến bay", "Flight")} ${i + 1}` : "" })),
          { kind: "trips", d: trip, tab: "trips" },
          { kind: "hotels", d: checkout, tab: "checkout" },
        ]
      : [{ kind, d: single }];
    let entries = schedule ? all.filter((x) => touched(x.d)) : all;
    // nothing filled in anywhere: point at the first field of the open tab
    if (!entries.length) entries = all.filter((x) => x.tab === tab).slice(0, 1);
    for (const x of entries) {
      const clean = cleanCrewLine(x.kind, (key) => x.d.f[key] ?? "");
      let field = "bad" in clean ? clean.bad : null;
      // the check-out tab always needs its own date, and has no check-in field to point at
      if (x.tab === "checkout" && !x.d.f.checkOut && field?.key !== "name") field = CREW_FIELDS.hotels.find((f) => f.key === "checkOut")!;
      if (field) {
        if (x.tab) setTab(x.tab);
        const where = x.name ? `${x.name}: ` : "";
        const empty = !x.d.f[field.key];
        setBad({
          key: x.d.key,
          field: field.key,
          text: where + (empty ? l(`Nhập ${field.vi.toLowerCase()}`, `Enter ${field.en.toLowerCase()}`) : l(`Kiểm tra lại ${field.vi.toLowerCase()}`, `Check ${field.en.toLowerCase()}`)),
        });
        return;
      }
    }
    const fd = new FormData();
    fd.set("jobId", jobId);
    fd.set("entries", JSON.stringify(entries.map((x) => ({ kind: x.kind, id: x.d.id, crew: x.d.crew, f: x.d.f }))));
    startTransition(() => action(fd));
  };
  const remove = () => {
    if (!line || !confirm(l("Xóa mục này?", "Delete this entry?"))) return;
    const fd = new FormData();
    fd.set("jobId", jobId);
    fd.set("kind", kind);
    fd.set("remove", line.id);
    startTransition(() => action(fd));
  };

  const fields = (k: CrewKind, d: Draft, set: (d: Draft) => void, only?: string[]) => (
    <Fields l={l} kind={k} d={d} onChange={change(set)} only={only} bad={bad?.key === d.key ? bad.field : ""} on={on} off={off} vehicles={vehicles} />
  );
  const names: Record<CrewKind, string> = {
    crewOn: "ON SIGNERS",
    crewOff: "OFF SIGNERS",
    flights: l("chuyến bay", "flight"),
    trips: l("đưa đón", "transport"),
    hotels: l("khách sạn", "hotel"),
  };
  const tabs: [Tab, string, boolean][] = [
    ["flights", l("Chuyến bay", "Flights"), flights.some(touched)],
    ["trips", l("Đưa đón", "Transport"), touched(trip)],
    ["checkout", l("Trả phòng", "Check-out"), touched(checkout)],
  ];

  return (
    <Modal title={schedule ? l("Thêm lịch trình", "Add to schedule") : `${line ? l("Sửa", "Edit") : l("Thêm", "Add")} ${names[kind]}`} onClose={leave} hideClose wide>
      <form
        noValidate
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (!pending) save();
        }}
      >
        {schedule ? (
          <>
            <div role="tablist" className="flex flex-wrap gap-1">
              {tabs.map(([k, name, filled]) => (
                <button
                  key={k}
                  type="button"
                  role="tab"
                  aria-selected={tab === k}
                  onClick={() => setTab(k)}
                  className={`rounded-full px-4 py-2 text-sm font-medium ${tab === k ? "bg-slate-200 text-slate-900 dark:bg-slate-700 dark:text-white" : "text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"}`}
                >
                  {name}
                  {filled && tab !== k && <span title={l("Đã nhập, sẽ được lưu", "Filled in, will be saved")}> •</span>}
                </button>
              ))}
            </div>
            {tab === "flights" && (
              <>
                {flights.map((d, i) => (
                  <section key={d.key} className="rounded-2xl border border-slate-200 p-4 dark:border-slate-700">
                    <div className="mb-3 flex min-h-8 items-center justify-between">
                      <h3 className="font-semibold">
                        {l("Chuyến bay", "Flight")} {i + 1}
                      </h3>
                      {flights.length > 1 && (
                        <button
                          type="button"
                          className="rounded-md p-2 text-slate-400 hover:bg-slate-100 hover:text-red-600 dark:hover:bg-slate-800"
                          aria-label={l(`Bỏ chuyến bay ${i + 1}`, `Remove flight ${i + 1}`)}
                          onClick={() => {
                            setBad(null);
                            setFlights(flights.filter((x) => x.key !== d.key));
                          }}
                        >
                          <Trash2 size={16} />
                        </button>
                      )}
                    </div>
                    {fields("flights", d, (n) => setFlights((xs) => xs.map((x) => (x.key === n.key ? n : x))))}
                  </section>
                ))}
                {flights.length < 20 && (
                  <button type="button" className="btn w-full !rounded-full" onClick={() => setFlights([...flights, draft("flights")])}>
                    <Plus size={16} /> {l("Thêm chuyến bay", "Add flight")}
                  </button>
                )}
              </>
            )}
            {tab === "trips" && fields("trips", trip, setTrip)}
            {tab === "checkout" && (
              <div className="space-y-4">
                {open.length > 0 && (
                  <Pill label={l("Đặt phòng", "Booking")}>
                    <select
                      className={`${control} ${focus} appearance-none pl-4 pr-10`}
                      value={checkout.id}
                      onChange={(e) => change(setCheckout)(draft("hotels", open.find((h) => h.id === e.target.value)))}
                    >
                      <option value="">{l("Khách sạn khác", "Another hotel")}</option>
                      {open.map((h) => (
                        <option key={h.id} value={h.id}>
                          {h.f.name} · {fmtDate(h.f.checkIn)}
                        </option>
                      ))}
                    </select>
                  </Pill>
                )}
                {fields("hotels", checkout, setCheckout, checkout.id ? CHECKOUT_KEYS.filter((k) => k !== "name") : CHECKOUT_KEYS)}
              </div>
            )}
          </>
        ) : (
          fields(kind, single, setSingle)
        )}

        {(bad || state?.error) && (
          <p className="error" role="alert">
            {bad?.text ?? state?.error}
          </p>
        )}
        <div className="flex items-center justify-between gap-2 border-t border-slate-200 pt-4 dark:border-slate-700">
          {line ? (
            <button type="button" className="btn-danger !rounded-full px-4" disabled={pending} onClick={remove}>
              {l("Xóa", "Delete")}
            </button>
          ) : (
            <span />
          )}
          <div className="flex gap-2">
            <button type="button" className="btn !rounded-full px-5" onClick={leave}>
              {l("Hủy", "Cancel")}
            </button>
            <button className="btn-primary !rounded-full px-5" disabled={pending}>
              {pending ? l("Đang lưu…", "Saving…") : l("Lưu", "Save")}
            </button>
          </div>
        </div>
      </form>
    </Modal>
  );
}

function Pill({ label, required, children }: { label: string; required?: boolean; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className={caption}>
        {label}
        {required && <span className="text-red-600"> *</span>}
      </span>
      <span className="relative block">
        {children}
        <ChevronDown size={16} aria-hidden className="pointer-events-none absolute right-4 top-3 text-stone-500" />
      </span>
    </label>
  );
}

function Fields({
  l,
  kind,
  d,
  onChange,
  only,
  bad,
  on,
  off,
  vehicles,
}: {
  l: L;
  kind: CrewKind;
  d: Draft;
  onChange: (d: Draft) => void;
  only?: string[];
  bad: string;
  on: CrewLine[];
  off: CrewLine[];
  vehicles: string[];
}) {
  const [typing, setTyping] = useState(!vehicles.length || (!!d.f.vehicle && !vehicles.includes(d.f.vehicle)));
  const set = (key: string, v: string) => onChange({ ...d, f: { ...d.f, [key]: v } });
  // a flight carries either joining or leaving crew; cars and hotels can take both
  const groups: [string, CrewLine[]][] =
    kind === "crewOn" || kind === "crewOff"
      ? []
      : ([
          ["ON SIGNERS", kind === "flights" && d.f.dir === "off" ? [] : on],
          ["OFF SIGNERS", kind === "flights" && d.f.dir !== "off" ? [] : off],
        ] as [string, CrewLine[]][]).filter(([, x]) => x.length);
  const pick = (id: string, yes: boolean) => {
    const crew = yes ? [...d.crew, id] : d.crew.filter((x) => x !== id);
    const n = crewSum([...on, ...off].filter((x) => crew.includes(x.id)));
    onChange({ ...d, crew, f: { ...d.f, people: n ? String(n) : "" } });
  };

  return (
    <div className="grid grid-cols-6 gap-x-3 gap-y-3">
      {CREW_FIELDS[kind]
        .filter((x) => (only ? only.includes(x.key) : true) && (kind !== "flights" || x.key !== "note" || d.f.note !== undefined))
        .map((x) => {
          const v = d.f[x.key] ?? "",
            name = l(x.vi, x.en),
            hint = x.hint && l(...x.hint),
            red = bad === x.key ? "!border-red-500" : "",
            input = `${control} ${focus} ${red} px-4`;
          const span = x.span === 6 ? "col-span-6" : x.span === 2 ? "col-span-6 sm:col-span-2" : "col-span-6 sm:col-span-3";
          const text = (
            <>
              <span className={caption}>
                {name}
                {x.required && <span className="text-red-600"> *</span>}
              </span>
            </>
          );
          return (
            <div key={x.key} className={span}>
              {x.type === "date" ? (
                <div className={red && "rounded-3xl [&_label>span:last-child]:!border-red-500"}>
                  <DatePick
                    name={x.key}
                    label={name + (x.required ? " *" : "")}
                    placeholder={l("Chọn ngày", "Choose a date")}
                    value={v}
                    min={x.key === "checkOut" ? d.f.checkIn : undefined}
                    onChange={(n) => set(x.key, n)}
                  />
                </div>
              ) : x.type === "dir" ? (
                <Pill label={name}>
                  <select
                    name={x.key}
                    className={`${control} ${focus} appearance-none pl-4 pr-10`}
                    value={v || "on"}
                    // the crew picked so far belong to the other direction
                    onChange={(e) => onChange({ ...d, crew: [], f: { ...d.f, dir: e.target.value, ...(d.crew.length ? { people: "" } : {}) } })}
                  >
                    <option value="on">{l("Đến", "Arrival")}</option>
                    <option value="off">{l("Đi", "Departure")}</option>
                  </select>
                </Pill>
              ) : x.type === "vehicle" ? (
                <div className="space-y-2">
                  {vehicles.length > 0 && (
                    <Pill label={name}>
                      <select
                        className={`${control} ${focus} appearance-none pl-4 pr-10`}
                        value={typing ? "+" : v}
                        onChange={(e) => {
                          setTyping(e.target.value === "+");
                          set("vehicle", e.target.value === "+" ? "" : e.target.value);
                        }}
                      >
                        <option value="">{l("Chưa chọn xe", "No vehicle chosen")}</option>
                        {vehicles.map((c) => (
                          <option key={c}>{c}</option>
                        ))}
                        <option value="+">{l("Nhập xe khác…", "Enter another vehicle…")}</option>
                      </select>
                    </Pill>
                  )}
                  {typing && (
                    <label className="block">
                      <span className={vehicles.length ? "sr-only" : caption}>{name}</span>
                      <input name={x.key} className={input} value={v} placeholder={l("Biển số, loại xe hoặc tài xế", "Plate, type or driver")} onChange={(e) => set(x.key, e.target.value)} />
                    </label>
                  )}
                </div>
              ) : x.type === "vendor" ? (
                <label className="block">
                  {text}
                  <VendorInput l={l} name={x.key} className={input} aria-invalid={!!red} value={v} placeholder={hint} onChange={(n) => set(x.key, n)} />
                </label>
              ) : x.type === "note" ? (
                <label className="block">
                  {text}
                  <textarea
                    name={x.key}
                    rows={2}
                    className={`w-full rounded-2xl border border-stone-300 bg-white px-4 py-2 text-sm dark:border-slate-700 dark:bg-slate-900 ${focus}`}
                    placeholder={hint}
                    value={v}
                    onChange={(e) => set(x.key, e.target.value)}
                  />
                </label>
              ) : (
                <label className="block">
                  {text}
                  <input
                    name={x.key}
                    className={input}
                    aria-invalid={!!red}
                    inputMode={x.type === "number" || x.type === "time" ? "numeric" : undefined}
                    placeholder={x.type === "time" ? "HH:MM" : hint}
                    value={v}
                    onChange={(e) => set(x.key, x.type === "number" ? e.target.value.replace(/\D/g, "").slice(0, 3) : e.target.value)}
                    onBlur={x.type === "time" ? () => tidyTime(v) !== v && set(x.key, tidyTime(v)) : undefined}
                  />
                </label>
              )}
            </div>
          );
        })}
      {groups.length > 0 && (
        <div className="col-span-6 space-y-2">
          <span className={caption}>{l("Chọn thuyền viên (không bắt buộc)", "Choose crew (optional)")}</span>
          {groups.map(([title, lines]) => (
            <fieldset key={title} className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
              <legend className="sr-only">{title}</legend>
              <span className="text-xs text-slate-500" aria-hidden>
                {title}
              </span>
              {lines.map((c) => (
                <label key={c.id} className="flex items-center gap-2">
                  <input type="checkbox" checked={d.crew.includes(c.id)} onChange={(e) => pick(c.id, e.target.checked)} />
                  {person(c)}
                </label>
              ))}
            </fieldset>
          ))}
        </div>
      )}
    </div>
  );
}
