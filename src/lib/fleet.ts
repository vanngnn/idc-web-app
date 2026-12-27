/** Ship owner and vessel helpers shared by server and client. */
import { nameKey } from "./stock";

export const cleanVessel = (s: string) => s.normalize("NFC").trim().replace(/\s+/g, " ").toUpperCase();

type Named = { name: string; aliases: string | null };
/** A vessel by its name, or else by a name it had before. */
export function findVessel<T extends Named>(list: T[], text: string | null | undefined): T | undefined {
  const k = nameKey(text ?? "");
  if (!k) return undefined;
  return list.find((v) => nameKey(v.name) === k) ?? list.find((v) => (v.aliases ?? "").split("\n").some((a) => nameKey(a) === k));
}

export type FleetOption = { id: string; name: string; aliases: string | null; ownerId: string | null };
export type OwnerOption = { id: string; code: string; name: string };
export type FleetOptions = { vessels: FleetOption[]; owners: OwnerOption[] };

export const ownerText = (o: { code: string; name: string }) => (nameKey(o.code) === nameKey(o.name) ? o.name : `${o.code} · ${o.name}`);
