import { weekName, weekOf } from "./weekReport";

export type PeriodKind = "week" | "month" | "year" | "custom" | "all";
export type Period = { kind: PeriodKind; /** a day in it */ day: string; /** YYYY-MM-DD, "" = no limit */ from: string; to: string };
type Asked = { p?: string; d?: string; from?: string; to?: string };
const isDay = (v?: string) => /^20\d\d-\d\d-\d\d$/.test(v ?? "") && !Number.isNaN(Date.parse(v!));
const utc = (y: number, m: number, d: number) => new Date(Date.UTC(y, m, d)).toISOString().slice(0, 10);

/** The period asked for in the address; this month when nothing is. */
export function readPeriod(sp: Asked, today: string): Period {
  const kind = (["week", "month", "year", "custom", "all"] as const).find((k) => k === sp.p) ?? "month",
    day = isDay(sp.d) ? sp.d! : today,
    [y, m] = [Number(day.slice(0, 4)), Number(day.slice(5, 7)) - 1];
  if (kind === "all") return { kind, day, from: "", to: "" };
  if (kind === "custom") return { kind, day, from: isDay(sp.from) ? sp.from! : "", to: isDay(sp.to) ? sp.to! : "" };
  if (kind === "year") return { kind, day, from: `${y}-01-01`, to: `${y}-12-31` };
  if (kind === "week") { const w = weekOf(day); return { kind, day, from: w.start, to: w.end }; }
  return { kind, day, from: utc(y, m, 1), to: utc(y, m + 1, 0) };
}
export const inPeriod = (date: string, p: Period) => p.kind === "all" || (!!date && (!p.from || date >= p.from) && (!p.to || date <= p.to));
/** The same length of time before (-1) or after (1). */
export function step(p: Period, by: number): string {
  const [y, m] = [Number(p.day.slice(0, 4)), Number(p.day.slice(5, 7)) - 1];
  if (p.kind === "year") return `${y + by}-01-01`;
  if (p.kind === "week") return new Date(Date.parse(p.from) + by * 7 * 86400_000).toISOString().slice(0, 10);
  return utc(y, m + by, 1);
}
export const periodQuery = (p: Period): Record<string, string> => ({ p: p.kind, ...(p.kind === "custom" ? { from: p.from, to: p.to } : p.kind === "all" ? {} : { d: p.day }) });
export function periodName(p: Period, vi: boolean) {
  if (p.kind === "all") return vi ? "Tất cả thời gian" : "All time";
  if (p.kind === "year") return `${vi ? "Năm" : "Year"} ${p.day.slice(0, 4)}`;
  if (p.kind === "week") return `${weekName(weekOf(p.day), vi)}/${p.to.slice(0, 4)}`;
  if (p.kind === "month") return `${vi ? "Tháng" : "Month"} ${p.day.slice(5, 7)}/${p.day.slice(0, 4)}`;
  const f = (d: string) => (d ? d.split("-").reverse().join("/") : "…");
  return `${f(p.from)} – ${f(p.to)}`;
}
