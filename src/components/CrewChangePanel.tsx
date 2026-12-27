"use client";

import type { Lang } from "@/lib/i18n";
import { CrewList } from "./crew/CrewList";
import { Schedule } from "./crew/Schedule";

/** Thuyền viên and Lịch trình tabs of a crew change. */
export function CrewChangePanel({ lang, jobId, tab, values, vehicles, users, canEdit }: {
  lang: Lang;
  jobId: string;
  tab: "crew" | "schedule";
  values: Record<string, string>;
  vehicles: string[];
  users: { id: string; name: string }[];
  canEdit: boolean;
}) {
  const l = (vi: string, en: string) => (lang === "vi" ? vi : en);
  return tab === "crew" ? <CrewList l={l} jobId={jobId} values={values} canEdit={canEdit} /> : <Schedule l={l} jobId={jobId} values={values} vehicles={vehicles} users={users} canEdit={canEdit} />;
}
