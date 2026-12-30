import { translator, type Lang } from "@/lib/i18n";

const JOB: Record<string, string> = {
  OPEN: "bg-sky-100 text-sky-800 dark:bg-sky-950 dark:text-sky-300",
  IN_PROGRESS:
    "bg-orange-100 text-orange-800 dark:bg-orange-950 dark:text-orange-300",
  DONE: "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300",
  CANCELLED:
    "bg-slate-200 text-slate-600 dark:bg-slate-800 dark:text-slate-400",
};
const SERVICE: Record<string, string> = {
  AGY: "bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300",
  CC: "bg-sky-100 text-sky-800 dark:bg-sky-950 dark:text-sky-300",
  DN: "bg-orange-100 text-orange-800 dark:bg-orange-950 dark:text-orange-300",
  SPP: "bg-violet-100 text-violet-800 dark:bg-violet-950 dark:text-violet-300",
};
/** CC, DN, SPP… next to a Ref. */
export const ServiceTag = ({ service }: { service: string | null }) => <span className={`pill ${SERVICE[service ?? ""] ?? SERVICE.AGY}`}>{service || "—"}</span>;
export const TASK: Record<string, string> = {
  TODO: "bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300",
  IN_PROGRESS:
    "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300",
  REVIEW:
    "bg-violet-100 text-violet-800 dark:bg-violet-950 dark:text-violet-300",
  DONE: "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300",
};

export function JobStatusBadge({
  status,
  lang,
}: {
  status: string;
  lang: Lang;
}) {
  const t = translator(lang);
  return (
    <span className={`pill ${JOB[status] ?? ""}`}>
      {t(`js.${status}` as "js.OPEN")}
    </span>
  );
}

export function TaskStatusBadge({
  status,
  lang,
}: {
  status: string;
  lang: Lang;
}) {
  const t = translator(lang);
  return (
    <span className={`pill ${TASK[status] ?? ""}`}>
      {t(`ts.${status}` as "ts.TODO")}
    </span>
  );
}
