import type { AccessLevel } from "@/db/schema";

export type Position = "LEAD" | "DEPUTY" | "STAFF";
export const POSITIONS: Position[] = ["STAFF", "DEPUTY", "LEAD"];
export const POSITION: Record<Position, [string, string]> = {
  LEAD: ["Trưởng nhóm", "Team lead"],
  DEPUTY: ["Phó nhóm", "Deputy lead"],
  STAFF: ["Thành viên", "Member"],
};
/** Short department badges. */
export const DEPT_SHORT: Record<string, string> = { AGENCY: "AGY", CREW: "CC", DUNNAGE: "DN", SPARE: "SPP", ACCOUNTING: "KT", ADMIN: "QT" };

/** What a role and main department give when nothing is customised. Administrators can always open everything. */
export function defaultAccess(role: string, mainDeptId: string, depts: { id: string; code: string }[]): Record<string, AccessLevel> {
  const level = (d: { id: string; code: string }): AccessLevel => {
    if (role === "ADMIN" || d.id === mainDeptId) return "FULL";
    if (role === "ACCOUNTANT") return d.code === "ACCOUNTING" ? "FULL" : d.code === "ADMIN" ? "NONE" : "VIEW";
    if (role === "MANAGER") return ["ACCOUNTING", "ADMIN"].includes(d.code) ? "NONE" : "FULL";
    return "NONE";
  };
  return Object.fromEntries(depts.map((d) => [d.id, level(d)]));
}
