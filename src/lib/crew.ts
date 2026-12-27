/**
 * Crew change (CC) lists: on/off-signers and trips.
 * They live as JSON inside the job's detail values, like the dunnage and spare parts lists.
 */
export type CrewKind = "crewOn" | "crewOff" | "trips";
/** Lists that name crew lines. Flights and hotels are no longer shown; jobs from before may still hold them. */
const LINKED = ["flights", "trips", "hotels"] as const;
/** `crew` holds the ids of the crew lines assigned to a trip, on entries made before trips had "who". */
export type CrewLine = { id: string; crew: string[]; f: Record<string, string> };
export type TripField = { key: string; vi: string; en: string; type?: "number" | "date" | "time" | "group" | "vehicle" | "pic" | "vendor" | "note"; required?: boolean; hint?: [string, string]; /** takes the full width of the form */ wide?: boolean; /** no longer asked for: shown only on entries that already have it */ old?: boolean };

export const TRIP_FIELDS: TripField[] = [
  { key: "date", vi: "Ngày", en: "Date", type: "date", required: true },
  { key: "people", vi: "Số người", en: "People", type: "number", required: true, hint: ["2", "2"] },
  { key: "time", vi: "Giờ đón", en: "Pick-up time", type: "time", required: true, hint: ["08:00", "08:00"] },
  { key: "end", vi: "Giờ dự kiến kết thúc", en: "Expected end time", type: "time", required: true, hint: ["10:00", "10:00"] },
  { key: "from", vi: "Từ (From)", en: "From", required: true, hint: ["Địa điểm đón", "Pick-up place"] },
  { key: "to", vi: "Đến (To)", en: "To", required: true, hint: ["Địa điểm đến", "Destination"] },
  { key: "group", vi: "Đối tượng", en: "Who", type: "group", hint: ["ON, OFF, Supt...", "ON, OFF, Supt..."] },
  { key: "pic", vi: "PIC", en: "PIC", type: "pic" },
  { key: "driver", vi: "Tài xế (không bắt buộc)", en: "Driver (optional)", wide: true, hint: ["Tên tài xế", "Driver's name"] },
  { key: "vehicle", vi: "Chọn xe", en: "Vehicle", type: "vehicle", wide: true },
  { key: "vendor", vi: "Nhà xe", en: "Transport supplier", type: "vendor", wide: true, old: true },
  { key: "note", vi: "Ghi chú", en: "Notes", type: "note", wide: true, hint: ["Số chuyến bay, giờ bay, giờ checkout, hành lý...", "Flight number, flight time, check-out time, luggage..."] },
];
/** The company's own cars, one of each. Others (hired) are typed on the trip. */
export const VEHICLES = ["4 chỗ", "7 chỗ", "24 chỗ", "VAN"];
/** "Xe 7 chỗ", as it was saved before, is the same as "7 chỗ". */
export const vehicleName = (v = "") => v.replace(/^Xe (?=(\d+ chỗ|VAN)$)/i, "");

/** "2000", "9:30" or "9h30" as "20:00", "09:30"; anything else unchanged. */
export function tidyTime(v: string) {
  const m = v.trim().match(/^(\d{1,2})[:h.]?(\d{2})$/i);
  return m ? `${m[1].padStart(2, "0")}:${m[2]}` : v.trim();
}

const isCrew = (kind: CrewKind) => kind === "crewOn" || kind === "crewOff";

export function crewLines(kind: CrewKind | (typeof LINKED)[number], values: Record<string, string>): CrewLine[] {
  try {
    const list: unknown = JSON.parse(values[kind] || "[]");
    if (!Array.isArray(list)) return [];
    return list
      .filter((x) => typeof x?.id === "string" && x.f && typeof x.f === "object")
      .map((x) => ({ id: x.id, crew: Array.isArray(x.crew) ? x.crew.map(String) : [], f: x.f }));
  } catch {
    return [];
  }
}

export const crewSum = (lines: CrewLine[]) => lines.reduce((n, x) => n + (Number(x.f.qty) || 0), 0);

/** Trips by date and time. Older entries had ticked crew lines instead of "who" and a number of people. */
export function tripLines(values: Record<string, string>): CrewLine[] {
  const on = crewLines("crewOn", values),
    off = crewLines("crewOff", values);
  const when = ({ f }: CrewLine) => (f.date || "9999") + (f.time || "99");
  return crewLines("trips", values)
    .map((x) => {
      const f: Record<string, string> = { ...x.f, vehicle: vehicleName(x.f.vehicle) },
        a = crewSum(on.filter((c) => x.crew.includes(c.id))),
        b = crewSum(off.filter((c) => x.crew.includes(c.id)));
      if (f.group === undefined) {
        f.group = a && !b ? "ON" : b && !a ? "OFF" : a && b ? "ON + OFF" : "";
        f.people ||= a + b ? String(a + b) : "";
      }
      return { ...x, f };
    })
    .sort((a, b) => when(a).localeCompare(when(b)));
}

/** People joining or leaving: the planned number, or the list's total once it is higher. */
export const crewCount = (kind: "crewOn" | "crewOff", values: Record<string, string>) =>
  Math.max(Number(values[kind === "crewOn" ? "on" : "off"]) || 0, crewSum(crewLines(kind, values)));

/** Checks a submitted trip. Returns the cleaned fields, or the first field that is wrong. `times` checks only the date and times; goods (`cargo`) need no number of people. */
export function cleanTrip(get: (key: string) => string, times = false, cargo = false): { f: Record<string, string> } | { bad: TripField } {
  const f: Record<string, string> = {};
  for (const x of TRIP_FIELDS) {
    if (times && x.type !== "date" && x.type !== "time") continue;
    let v = get(x.key).trim().slice(0, x.key === "note" ? 1000 : 200);
    if (x.type === "group") v = v.replace(/\b(on|off|nn|vn)\b/gi, (w) => w.toUpperCase());
    if (x.type === "time") v = tidyTime(v);
    if (x.key === "people" && /^0+$/.test(v)) v = "";
    const wrong =
      (!v && x.required && !(cargo && x.key === "people")) ||
      (x.key === "end" && v === f.time) ||
      (v &&
        ((x.type === "number" && !/^[1-9]\d{0,2}$/.test(v)) ||
          (x.type === "date" && (!/^\d{4}-\d\d-\d\d$/.test(v) || Number.isNaN(Date.parse(v)))) ||
          (x.type === "time" && !/^([01]\d|2[0-3]):[0-5]\d$/.test(v))));
    if (wrong) return { bad: x };
    if (x.type === "vehicle") v = vehicleName(v);
    if (v || !x.old) f[x.key] = v;
  }
  return { f };
}

/** Detail values with one line added, replaced (same id) or, when `line` is null, removed. */
export function withCrewLine(values: Record<string, string>, kind: CrewKind, id: string, line: CrewLine | null) {
  const before = crewLines(kind, values);
  const after = !line
    ? before.filter((x) => x.id !== id)
    : before.some((x) => x.id === id)
      ? before.map((x) => (x.id === id ? line : x))
      : [...before, line];
  const next = { ...values, [kind]: JSON.stringify(after) };
  if (isCrew(kind)) {
    // People still without details stay in the planned number; otherwise it follows the list.
    const key = kind === "crewOn" ? "on" : "off",
      planned = Number(values[key]) || 0;
    next[key] = String(planned > crewSum(before) ? Math.max(planned, crewSum(after)) : crewSum(after));
    if (!line)
      for (const k of LINKED)
        if (values[k]) next[k] = JSON.stringify(crewLines(k, values).map((x) => ({ ...x, crew: x.crew.filter((c) => c !== id) })));
  }
  return next;
}

// ───────── one crew member ─────────

/** Rank options, grouped so they are easier to find. */
export const RANKS: [string, string[]][] = [
  ["Deck Officers", ["Master", "C/O", "2/O", "3/O"]],
  ["Engine Officers", ["C/E", "1. AE", "2. AE", "3. AE", "ETO"]],
  ["Deck Ratings", ["BSN", "AB-1", "AB-2", "AB-3", "OS-1", "OS-2"]],
  ["Engine Ratings", ["OLR-1", "OLR-2", "OLR-3"]],
  ["Other Crew", ["E/CDT", "C/Ck", "MSM", "Supernumerary"]],
];
/** Folder of the crew change's documents that holds the passports. */
export const PASSPORT_FOLDER = "passports";
/** Files of the Hóa đơn tab; not one of the document folders. */
export const INVOICE_FOLDER = "invoices";
/** Crew change folders with passport details: only for people who can edit the job. */
export const PRIVATE_FOLDERS = [PASSPORT_FOLDER, "crewlists"];
export const PERSON_KEYS = ["name", "sex", "dob", "nationality", "rank", "passport", "issued", "expires", "birthPlace", "file", "page"] as const;
export type PersonKey = (typeof PERSON_KEYS)[number];
export type SignerKind = "crewOn" | "crewOff";

const isDay = (v: string) => /^\d{4}-\d\d-\d\d$/.test(v) && !Number.isNaN(Date.parse(v));
/** Checks one person. Returns the cleaned fields, or what is wrong. */
export function cleanPerson(get: (key: PersonKey) => string): { f: Record<string, string> } | { bad: PersonKey; text: [vi: string, en: string] } {
  const f: Record<string, string> = { qty: "1" };
  for (const k of PERSON_KEYS) f[k] = get(k).replace(/\s+/g, " ").trim().slice(0, k === "birthPlace" || k === "name" ? 120 : 40);
  for (const k of ["name", "nationality", "passport"]) f[k] = f[k].toUpperCase();
  f.passport = f.passport.replace(/[^A-Z0-9]/g, "");
  if (f.sex !== "M" && f.sex !== "F") f.sex = "";
  if (!/^[1-9]\d?$/.test(f.page) || !f.file) f.page = "";
  if (!f.name) return { bad: "name", text: ["Nhập họ và tên", "Enter the full name"] };
  const today = new Date(Date.now() + 14 * 36e5).toISOString().slice(0, 10);
  if (f.dob && (!isDay(f.dob) || f.dob > today)) return { bad: "dob", text: ["Kiểm tra lại ngày sinh", "Check the date of birth"] };
  if (f.issued && (!isDay(f.issued) || f.issued > today || (f.dob && f.issued < f.dob))) return { bad: "issued", text: ["Kiểm tra lại ngày cấp", "Check the date of issue"] };
  if (f.expires && (!isDay(f.expires) || (f.issued && f.expires <= f.issued))) return { bad: "expires", text: ["Kiểm tra lại ngày hết hạn", "Check the date of expiry"] };
  return { f };
}

/**
 * Detail values with one person saved. Someone new takes a place that was only planned: the line named by
 * `slot`, or one with the same nationality and rank. Its trips are kept.
 */
export function withPerson(values: Record<string, string>, kind: SignerKind, id: string, f: Record<string, string>, slot = "") {
  const lines = crewLines(kind, values);
  if (lines.some((x) => x.id === id && x.f.name)) return withCrewLine(values, kind, id, { id, crew: [], f });
  const open = lines.filter((x) => !x.f.name);
  const place = open.find((x) => x.id === slot) ?? open.find((x) => x.f.nationality === f.nationality && (!x.f.rank || !f.rank || x.f.rank.toUpperCase() === f.rank.toUpperCase()));
  const line: CrewLine = { id, crew: [], f: { ...f, rank: f.rank || place?.f.rank || "" } };
  if (!place) return withCrewLine(values, kind, id, line);
  const left = (Number(place.f.qty) || 1) - 1;
  const next = { ...values, [kind]: JSON.stringify([...lines.flatMap((x) => (x !== place ? [x] : left ? [{ ...x, f: { ...x.f, qty: String(left) } }] : [])), line]) };
  for (const k of LINKED)
    if (values[k]) next[k] = JSON.stringify(crewLines(k, values).map((x) => (x.crew.includes(place.id) ? { ...x, crew: [...x.crew.filter((c) => left || c !== place.id), id] } : x)));
  return next;
}
/** Detail values with one person, or one of the places still open in a line, taken out. */
export function withoutPerson(values: Record<string, string>, kind: SignerKind, id: string) {
  const line = crewLines(kind, values).find((x) => x.id === id),
    left = (Number(line?.f.qty) || 1) - 1;
  return withCrewLine(values, kind, id, line && left ? { ...line, f: { ...line.f, qty: String(left) } } : null);
}

/** What someone who can't edit the job may see: no birth or passport details, only whether there is a passport. */
export function hidePersonal(values: Record<string, string>) {
  const next = { ...values };
  for (const k of ["crewOn", "crewOff"] as const)
    if (values[k])
      next[k] = JSON.stringify(crewLines(k, values).map((x) => ({ ...x, f: { ...x.f, dob: "", sex: "", issued: "", expires: "", birthPlace: "", passport: x.f.passport ? "•" : "", file: x.f.file ? "•" : "", page: "" } })));
  return next;
}
/** Links to passport files that have since been removed from the documents are dropped. */
export function withoutLostFiles(values: Record<string, string>, ids: string[]) {
  const next = { ...values };
  for (const k of ["crewOn", "crewOff"] as const)
    if (values[k]) next[k] = JSON.stringify(crewLines(k, values).map((x) => (x.f.file && !ids.includes(x.f.file) ? { ...x, f: { ...x.f, file: "", page: "" } } : x)));
  return next;
}
