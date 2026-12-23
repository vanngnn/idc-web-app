/** Creation-date helpers shared by the customer, All Jobs and service lists. */

const pad = (n: number) => String(n).padStart(2, "0");

/** Local calendar day of a timestamp: YYYY-MM-DD */
export const dayOf = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

/** DD/MM/YYYY */
export const fmtDay = (d: Date | null | undefined) =>
  d ? `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}` : "";

/** DD/MM/YYYY HH:mm */
export const fmtStamp = (d: Date | null | undefined) =>
  d ? `${fmtDay(d)} ${pad(d.getHours())}:${pad(d.getMinutes())}` : "";

/** Inclusive created-date range filter (from / to are YYYY-MM-DD, either may be empty). */
export function createdIn(d: Date, from?: string, to?: string) {
  const day = dayOf(d);
  return (!from || day >= from) && (!to || day <= to);
}

export type CreatedSort = "newest" | "oldest" | undefined;
export const parseSort = (v: string | undefined): CreatedSort => (v === "newest" || v === "oldest" ? v : undefined);

/** Sort by creation date when asked; otherwise keep the list's own order. */
export function sortByCreated<T>(rows: T[], sort: CreatedSort, at: (r: T) => Date) {
  if (!sort) return rows;
  const dir = sort === "newest" ? -1 : 1;
  return [...rows].sort((a, b) => dir * (at(a).getTime() - at(b).getTime()));
}
