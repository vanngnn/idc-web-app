"use client";

import { Eye } from "lucide-react";
import type { AccessLevel } from "@/db/schema";
import { DEPT_SHORT, POSITION, type Position } from "@/lib/people";
import { BLUE, GREEN, GREY, type L } from "@/components/stock/kit";

export type Dept = { id: string; code: string; name: string };
export type Person = {
  id: string;
  username: string;
  fullName: string;
  email: string | null;
  role: string;
  active: boolean;
  lastLogin: string;
  access: Record<string, AccessLevel>;
  deptId: string;
  position: Position;
};

export const levelName = (v: AccessLevel, l: L) => (v === "FULL" ? l("Xem & chỉnh sửa", "View & edit") : v === "VIEW" ? l("Chỉ xem", "View only") : l("Không truy cập", "No access"));
export const levelTone = (v: AccessLevel) => (v === "FULL" ? GREEN : v === "VIEW" ? BLUE : GREY);
/** Administrators can open everything, whatever is stored for them. */
export const levelOf = (u: { role: string; access: Record<string, AccessLevel> }, deptId: string): AccessLevel => (u.role === "ADMIN" ? "FULL" : (u.access[deptId] ?? "NONE"));

/** Compact badges: green edits, blue with an eye only views. */
export function AccessBadges({ l, depts, user }: { l: L; depts: Dept[]; user: { role: string; access: Record<string, AccessLevel> } }) {
  const open = depts.filter((d) => levelOf(user, d.id) !== "NONE");
  if (!open.length) return <span className="muted">{l("Chưa có quyền", "No access yet")}</span>;
  return (
    <span className="flex flex-wrap gap-1">
      {open.map((d) => {
        const v = levelOf(user, d.id);
        const text = `${d.name}: ${levelName(v, l)}`;
        return (
          <span key={d.id} title={text} className={`pill inline-flex items-center gap-1 ${levelTone(v)}`}>
            {v === "VIEW" && <Eye size={12} aria-hidden />}
            <span aria-hidden>{DEPT_SHORT[d.code] ?? d.code}</span>
            <span className="sr-only">{text}</span>
          </span>
        );
      })}
    </span>
  );
}

/** Who approves this person's expenses: the other active leads and deputies of their department, or accounting. */
export function approverText(l: L, depts: Dept[], users: Person[], person: { id?: string; deptId: string }) {
  const names = person.deptId ? users.filter((u) => u.active && u.id !== person.id && u.deptId === person.deptId && u.position !== "STAFF").sort((a, b) => (a.position === b.position ? 0 : a.position === "LEAD" ? -1 : 1)) : [];
  if (!names.length) return l("Kế toán", "Accounting");
  return names.map((u) => `${u.fullName} (${l(...POSITION[u.position])})`).join(", ");
}
