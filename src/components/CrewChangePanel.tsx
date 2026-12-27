"use client";

import type { Fleet } from "@/lib/cars";
import type { Lang } from "@/lib/i18n";
import { CrewList } from "./crew/CrewList";
import { Schedule } from "./crew/Schedule";

/** Thuyền viên and Lịch trình tabs; dunnage and spare parts orders (`cargo`) have only the second. */
export function CrewChangePanel({ lang, jobId, code, tab, values, fleet, users, canEdit, cargo, add }: {
  lang: Lang;
  jobId: string;
  code: string;
  tab: "crew" | "schedule";
  values: Record<string, string>;
  /** what keeps the cars busy; empty outside Lịch trình */
  fleet: Fleet;
  users: { id: string; name: string }[];
  canEdit: boolean;
  cargo?: boolean;
  add?: string;
}) {
  const l = (vi: string, en: string) => (lang === "vi" ? vi : en);
  return tab === "crew" ? <CrewList l={l} jobId={jobId} values={values} canEdit={canEdit} /> : <Schedule l={l} jobId={jobId} code={code} values={values} fleet={fleet} users={users} canEdit={canEdit} cargo={cargo} add={add} />;
}
