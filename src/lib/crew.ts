/**
 * Crew change (CC) lists: on/off-signers, flights, trips and hotels.
 * They live as JSON inside the job's detail values, like the dunnage and spare parts lists.
 */
export const CREW_KINDS = ["crewOn", "crewOff", "flights", "trips", "hotels"] as const;
export type CrewKind = (typeof CREW_KINDS)[number];
/** `crew` holds the ids of the crew lines assigned to a flight, trip or hotel. */
export type CrewLine = { id: string; crew: string[]; f: Record<string, string> };
export type CrewField = {
  key: string;
  vi: string;
  en: string;
  type?: "number" | "date" | "time" | "dir" | "vehicle" | "vendor" | "note";
  required?: boolean;
  hint?: [string, string];
  /** width in the form, out of 6 */
  span?: 2 | 6;
};

const PEOPLE: CrewField = { key: "people", vi: "Số người", en: "People", type: "number", hint: ["0", "0"] };
const NOTE: CrewField = { key: "note", vi: "Ghi chú", en: "Notes", type: "note", span: 6, hint: ["Không bắt buộc", "Optional"] };
const SIGNERS: CrewField[] = [
  { key: "qty", vi: "Số lượng", en: "Qty", type: "number", required: true, span: 2 },
  { key: "nationality", vi: "Quốc tịch", en: "Nationality", required: true, span: 2, hint: ["IND, PHL…", "IND, PHL…"] },
  { key: "rank", vi: "Chức danh", en: "Rank", span: 2, hint: ["ETO, 2E…", "ETO, 2E…"] },
];

export const CREW_FIELDS: Record<CrewKind, CrewField[]> = {
  crewOn: SIGNERS,
  crewOff: SIGNERS,
  flights: [
    { key: "number", vi: "Số hiệu chuyến bay", en: "Flight number", required: true, hint: ["AI2388", "AI2388"] },
    { key: "dir", vi: "Loại", en: "Type", type: "dir", required: true },
    { key: "date", vi: "Ngày", en: "Date", type: "date", required: true },
    { key: "time", vi: "Giờ", en: "Time", type: "time" },
    PEOPLE,
    { key: "airport", vi: "Sân bay", en: "Airport", hint: ["SGN", "SGN"] },
    { key: "vendor", vi: "Hãng / đại lý vé", en: "Airline / ticket agent", type: "vendor", span: 6, hint: ["Không bắt buộc", "Optional"] },
    NOTE,
  ],
  trips: [
    { key: "date", vi: "Ngày", en: "Date", type: "date", required: true, span: 2 },
    { key: "time", vi: "Giờ", en: "Time", type: "time", span: 2 },
    { ...PEOPLE, span: 2 },
    { key: "from", vi: "Điểm đón", en: "Pick-up", required: true, span: 6, hint: ["Nhập điểm đón", "Enter pick-up point"] },
    { key: "to", vi: "Điểm đến", en: "Drop-off", required: true, span: 6, hint: ["Nhập điểm đến", "Enter drop-off point"] },
    { key: "vehicle", vi: "Xe", en: "Vehicle", type: "vehicle", span: 6 },
    { key: "vendor", vi: "Nhà xe", en: "Transport supplier", type: "vendor", span: 6, hint: ["Không bắt buộc", "Optional"] },
    NOTE,
  ],
  hotels: [
    { key: "name", vi: "Khách sạn", en: "Hotel", type: "vendor", required: true, span: 6, hint: ["Nhập tên khách sạn", "Enter hotel name"] },
    { key: "checkIn", vi: "Ngày nhận phòng", en: "Check-in", type: "date" },
    { key: "rooms", vi: "Số phòng", en: "Rooms", type: "number", hint: ["0", "0"] },
    { key: "checkOut", vi: "Ngày trả phòng", en: "Check-out", type: "date", span: 2 },
    { key: "outTime", vi: "Giờ trả phòng", en: "Check-out time", type: "time", span: 2 },
    { ...PEOPLE, span: 2 },
    NOTE,
  ],
};
/** The hotel fields asked for when only a check-out is being recorded. */
export const CHECKOUT_KEYS = ["name", "checkOut", "outTime", "people", "note"];

/** "2000", "9:30" or "9h30" as "20:00", "09:30"; anything else unchanged. */
export function tidyTime(v: string) {
  const m = v.trim().match(/^(\d{1,2})[:h.]?(\d{2})$/i);
  return m ? `${m[1].padStart(2, "0")}:${m[2]}` : v.trim();
}

const isCrew = (kind: CrewKind) => kind === "crewOn" || kind === "crewOff";

export function crewLines(kind: CrewKind, values: Record<string, string>): CrewLine[] {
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

/** People joining or leaving: the planned number, or the list's total once it is higher. */
export const crewCount = (kind: "crewOn" | "crewOff", values: Record<string, string>) =>
  Math.max(Number(values[kind === "crewOn" ? "on" : "off"]) || 0, crewSum(crewLines(kind, values)));

/** Checks a submitted line. Returns the cleaned fields, or the first field that is wrong. */
export function cleanCrewLine(kind: CrewKind, get: (key: string) => string): { f: Record<string, string> } | { bad: CrewField } {
  const f: Record<string, string> = {};
  for (const x of CREW_FIELDS[kind]) {
    let v = get(x.key).trim().slice(0, x.key === "note" ? 1000 : 200);
    if (["number", "airport", "nationality", "rank"].includes(x.key)) v = v.toUpperCase();
    if (x.type === "time") v = tidyTime(v);
    if (x.key === "people" && /^0+$/.test(v)) v = "";
    const wrong =
      (!v && x.required) ||
      (v &&
        ((x.type === "number" && !/^[1-9]\d{0,2}$/.test(v)) ||
          (x.type === "date" && (!/^\d{4}-\d\d-\d\d$/.test(v) || Number.isNaN(Date.parse(v)))) ||
          (x.type === "time" && !/^([01]\d|2[0-3]):[0-5]\d$/.test(v)) ||
          (x.type === "dir" && v !== "on" && v !== "off") ||
          (x.key === "checkOut" && v < f.checkIn))) ||
      // a hotel entry needs at least one of its dates
      (x.key === "checkIn" && !v && !get("checkOut").trim());
    if (wrong) return { bad: x };
    f[x.key] = v;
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
      for (const k of ["flights", "trips", "hotels"] as const)
        if (values[k]) next[k] = JSON.stringify(crewLines(k, values).map((x) => ({ ...x, crew: x.crew.filter((c) => c !== id) })));
  }
  return next;
}
