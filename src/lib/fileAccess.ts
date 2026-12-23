import "server-only";
import type { CurrentUser } from "./auth";
import { canByCode, canViewOtherServices } from "./auth";
import { areaOf } from "./folders";

/** Only the AGY and OTHER SERVICES trees are browsable, each with its own permission. */
export function canBrowse(user: CurrentUser, rel: string) {
  if (rel.split(/[\\/]/).includes("..")) return false;
  const area = areaOf(rel);
  if (area === "agy") return canByCode(user, "AGENCY", "VIEW");
  if (area === "customers") return canViewOtherServices(user);
  return false;
}
