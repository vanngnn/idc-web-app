/** Supplier directory helpers shared by server and client. */
import { nameKey } from "./stock";

export const VENDOR_GROUPS: [value: string, en: string][] = [
  ["Vật tư Dunnage", "Dunnage materials"],
  ["Dịch vụ đò", "Boat services"],
  ["Khách sạn", "Hotels"],
  ["Vận chuyển", "Transport"],
  ["Vé máy bay", "Flights"],
  ["Phụ tùng & thiết bị", "Parts & equipment"],
  ["Tiện ích", "Utilities"],
  ["Khác", "Other"],
];
export const groupLabel = (g: string | null, vi: boolean) => (!g ? (vi ? "Chưa phân loại" : "No group") : vi ? g : (VENDOR_GROUPS.find((x) => x[0] === g)?.[1] ?? g));

type Named = { code?: string; name: string; shortName: string | null; aliases: string | null };
/** The name other modules show and store. */
export const vendorLabel = (v: Named) => v.shortName || v.name;
export const vendorNamesOf = (v: Named) => [v.name, v.shortName ?? "", ...(v.aliases ?? "").split("\n")].map(nameKey).filter(Boolean);
export function findVendor<T extends Named>(list: T[], text: string | null | undefined): T | undefined {
  const k = nameKey(text ?? "");
  // a code only counts when no vendor goes by that name
  return k ? (list.find((v) => vendorNamesOf(v).includes(k)) ?? list.find((v) => nameKey(v.code ?? "") === k)) : undefined;
}

export type Contact = { id: string; name: string; role: string; phone: string; email: string };
export function contactsOf(json: string | null): Contact[] {
  try {
    const list: unknown = JSON.parse(json || "[]");
    return Array.isArray(list) ? list.filter((x) => typeof x?.id === "string" && typeof x.name === "string") : [];
  } catch {
    return [];
  }
}

type Price = { price: number; validFrom: string; createdAt: Date | string };
const newest = (a: Price, b: Price) => b.validFrom.localeCompare(a.validFrom) || +new Date(b.createdAt) - +new Date(a.createdAt);
export const byNewest = <T extends Price>(list: T[]) => [...list].sort(newest);
/** The price in force on a day; the one entered last wins when two start on the same day. */
export const priceOn = <T extends Price>(list: T[], day: string): T | undefined => byNewest(list).find((x) => x.validFrom <= day);
