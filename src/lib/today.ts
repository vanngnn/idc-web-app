import { tripLines } from "./crew";
import { deliveriesOf } from "./dunnage";
import { detailValues, hasAgency } from "./workspace";

type Row = { id: string; service: string | null; masterId: string | null; status: string; port: string | null; eta: string | null; etd: string | null; instructions: string | null };
export type Today<T> = { job: T; time: string; what: string };

/** Everything planned for one day: arrivals, trips and deliveries, by time; entries without a time come last. */
export function planOf<T extends Row>(jobs: T[], day: string, vi: boolean): Today<T>[] {
  const out: Today<T>[] = [];
  for (const job of jobs) {
    if (job.status === "CANCELLED") continue;
    const v = detailValues(job.instructions);
    const add = (date: string | null | undefined, time: string | undefined, what: string, about?: string | null) => date === day && out.push({ job, time: time || "", what: [what, about].filter(Boolean).join(" · ") });
    const l = (a: string, b: string) => (vi ? a : b);
    if (job.service === "AGY" && !job.masterId) {
      add(job.eta, "", l("Tàu đến (ETA)", "Vessel arrives (ETA)"), job.port);
      add(job.etd, "", l("Tàu rời (ETD)", "Vessel sails (ETD)"), job.port);
    }
    if (job.service === "CC") {
      add(v.date, "", l("Thay thuyền viên", "Crew change"), v.terminal);
    }
    for (const { f } of tripLines(v)) add(f.date, f.time, job.service === "CC" ? l("Đưa đón", "Transport") : l("Xe chở hàng", "Goods transport"), `${f.from} → ${f.to}`);
    if (job.service === "DN") {
      const list = deliveriesOf(v);
      for (const d of list) add(d.date, d.time, d.status === "done" ? l("Đã cấp vật tư", "Materials delivered") : l("Cấp vật tư", "Material delivery"), d.buoy);
      if (!list.length) add(v.delivery, "", l("Cấp vật tư", "Material delivery"), v.terminal);
    }
    if (job.service === "SPP") add(v.delivery, "", l("Giao phụ tùng", "Spare parts delivery"), v.parts);
  }
  return out.sort((a, b) => (a.time || "99").localeCompare(b.time || "99"));
}
/** Is this service of a job under way? A voyage only counts as Agency when that service was requested. */
export const runs = (j: Row, service: string) => (service === "AGY" ? hasAgency(j) : j.service === service);
