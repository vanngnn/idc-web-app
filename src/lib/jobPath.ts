import { hasAgency, serviceBySlug, slugs, type Service } from "./workspace";

type Row = { id: string; code: string; service: string | null; masterId: string | null; instructions?: string | null };
export const isVoyage = (j: Row) => j.service === "AGY" && !j.masterId;
/** Older voyages with services filed under them, or without the Agency service, open on a page of cards; the others are the agency job itself. */
export const isHub = (j: Row, all: Row[]) => isVoyage(j) && (all.some((x) => x.masterId === j.id) || !hasAgency({ ...j, instructions: j.instructions ?? null }));
/** The voyage's orders of one service, oldest Ref first. */
export const ordersOf = <T extends Row>(all: T[], voyageId: string, service: string) => all.filter((x) => x.masterId === voyageId && x.service === service).sort((a, b) => a.code.localeCompare(b.code, undefined, { numeric: true }));

/** /jobs/AGY27-010 and /jobs/LP27-001. An older voyage with services: /jobs/AGY27-009/agency, …/crew-change, with the Ref added for a second order of the same service. */
export function jobPath(j: Row, all: Row[], agency = false): string {
  const base = "/jobs/" + encodeURIComponent(j.code);
  if (isVoyage(j)) return agency && isHub(j, all) ? `${base}/${slugs.AGY}` : base;
  const master = all.find((x) => x.id === j.masterId);
  // the voyage can't be seen by this user: the service stands alone
  if (!master || !isVoyage(master) || !((j.service ?? "") in slugs)) return base;
  const path = `/jobs/${encodeURIComponent(master.code)}/${slugs[j.service as Service]}`;
  return ordersOf(all, master.id, j.service!)[0].id === j.id ? path : `${path}/${encodeURIComponent(j.code)}`;
}

/** The job a /jobs/<ref>/<service>/<order> address stands for. */
export function findOrder<T extends Row>(all: T[], ref: string, slug: string, order?: string): { voyage?: T; job?: T } {
  const voyage = all.find((x) => isVoyage(x) && x.code === decodeURIComponent(ref)),
    service = serviceBySlug(slug);
  if (!voyage || !service) return {};
  if (service === "AGY") return { voyage, job: order ? undefined : voyage };
  const orders = ordersOf(all, voyage.id, service);
  return { voyage, job: order ? orders.find((x) => x.code === decodeURIComponent(order)) : orders[0] };
}

export const withQuery = (path: string, sp: Record<string, string | undefined>) => {
  const q = new URLSearchParams(Object.entries(sp).filter((x): x is [string, string] => typeof x[1] === "string")).toString();
  return q ? `${path}?${q}` : path;
};
