/** Company cars: which trips and maintenance days keep each one busy. Shared by the server's check and the screens. */
import { tidyTime, tripLines, vehicleName } from "./crew";
import { detailValues } from "./workspace";

/** Services whose orders can have trips. */
export const TRIP_SERVICES = ["CC", "DN", "SPP"];
type When = { date?: string; time?: string; end?: string };
/** A trip that has a car. `code` is empty when this user may not see the job. */
export type CarUse = { job: string; id: string; code: string; car: string; date: string; time: string; end: string; personal?: boolean };
/** Private use of a company car, booked by (or for) `by`. */
export type Personal = { id: string; by: string; f: Record<string, string> };
/** Whole days a car is off the road, both ends included. */
export type Repair = { id: string; car: string; from: string; to: string; note: string };
export type Fleet = { uses: CarUse[]; repairs: Repair[] };

/** Trips saved before the end time was asked for are taken to last this long. */
const GUESS = 120;
const DAY = 1440;
const minutes = (v = "") => {
  const m = tidyTime(v).match(/^([01]\d|2[0-3]):([0-5]\d)$/);
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
};
/** Midnight of a date, in minutes. */
export const dayStart = (date = "") => (/^\d{4}-\d\d-\d\d$/.test(date) ? Date.parse(date) / 60000 : NaN);
/** Start and end in minutes, or null while date or time is missing. An end before the start is on the next day. */
export function span(f: When): [number, number] | null {
  const day = dayStart(f.date),
    a = minutes(f.time),
    b = minutes(f.end);
  if (Number.isNaN(day) || a === null) return null;
  return [day + a, day + (b === null ? a + GUESS : b <= a ? b + DAY : b)];
}
export const overnight = (f: When) => (minutes(f.end) ?? DAY) < (minutes(f.time) ?? 0);
export const hours = (f: When) => (f.time || "?") + "–" + (f.end ? f.end + (overnight(f) ? " (+1)" : "") : "?");

const key = (car = "") => vehicleName(car.trim()).toLowerCase();
export const sameCar = (a?: string, b?: string) => !!a && key(a) === key(b);
/** "Xe 7 chỗ", "Xe VAN"; a plate number stays as typed. */
export const carLabel = (car: string) => (/^(\d+ chỗ|van)$/i.test(vehicleName(car)) ? "Xe " + vehicleName(car) : car);

export type Clash = { use: CarUse } | { repair: Repair };
/** What already keeps the car busy at that time, if anything. `me` is the trip being planned. */
export function clash(car: string, f: When, me: string, { uses, repairs }: Fleet): Clash | null {
  const at = span(f);
  if (!at || !car) return null;
  const meets = (x: [number, number] | null) => !!x && x[0] < at[1] && at[0] < x[1];
  const repair = repairs.find((r) => sameCar(r.car, car) && meets([dayStart(r.from), dayStart(r.to) + DAY]));
  if (repair) return { repair };
  const use = uses.find((x) => x.id !== me && sameCar(x.car, car) && meets(span(x)));
  return use ? { use } : null;
}
const short = (d: string) => d.slice(8, 10) + "/" + d.slice(5, 7);
export const repairDays = (r: Repair) => (r.from === r.to ? short(r.from) : `${short(r.from)}–${short(r.to)}`);
export function clashText(x: Clash, vi: boolean, date = "") {
  if ("repair" in x) return `${vi ? "Bảo dưỡng" : "Maintenance"} ${repairDays(x.repair)}${x.repair.note ? " · " + x.repair.note : ""}`;
  return `${vi ? "Đã xếp" : "Booked"}${x.use.personal ? (vi ? " việc cá nhân" : " for personal use") : x.use.code ? " " + x.use.code : ""} · ${x.use.date === date ? "" : short(x.use.date) + " "}${hours(x.use)}`;
}

/** Every trip with a car, of jobs that weren't cancelled. */
export function usesOf(jobs: { id: string; code: string; status: string; instructions: string | null }[], sees: (id: string) => boolean): CarUse[] {
  return jobs
    .filter((j) => j.status !== "CANCELLED")
    .flatMap((j) => tripLines(detailValues(j.instructions)).filter((x) => x.f.vehicle).map((x) => ({ job: j.id, id: x.id, code: sees(j.id) ? j.code : "", car: x.f.vehicle, date: x.f.date ?? "", time: x.f.time ?? "", end: x.f.end ?? "" })));
}
export const personalUses = (list: Personal[]): CarUse[] =>
  list.filter((x) => x.f.vehicle).map((x) => ({ job: "", id: x.id, code: "", car: x.f.vehicle, date: x.f.date ?? "", time: x.f.time ?? "", end: x.f.end ?? "", personal: true }));
