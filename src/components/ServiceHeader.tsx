import Link from "next/link";
import type { Lang } from "@/lib/i18n";
import { serviceHref, serviceName } from "@/lib/workspace";
import type { Job } from "@/lib/portfolio";
import { JobStatusBadge } from "./Badges";

type Tab = readonly [key: string, vi: string, en: string];
export const CREW_TABS: readonly Tab[] = [
  ["crew", "Thuyền viên", "Crew"],
  ["flights", "Chuyến bay", "Flights"],
  ["transport", "Đưa đón", "Transport"],
  ["hotel", "Khách sạn", "Hotel"],
  ["documents", "Tài liệu", "Documents"],
  ["finance", "Tài chính", "Finance"],
];
export const DUNNAGE_TABS: readonly Tab[] = [
  ["materials", "Vật tư", "Materials"],
  ["deliveries", "Cấp hàng", "Deliveries"],
  ["documents", "Tài liệu", "Documents"],
  ["finance", "Tài chính", "Finance"],
];

/** Top of a crew change or dunnage page: ship, client and voyage details, then the tabs. */
export function ServiceHeader({
  lang,
  j,
  parent,
  client,
  facts,
  notes,
  badge,
  tabs,
  tab,
  tasks,
  editButton,
}: {
  lang: Lang;
  j: Job;
  parent?: Job;
  client?: { id: string; name: string };
  facts: [string, React.ReactNode][];
  notes: string;
  /** shown next to the edit button */
  badge?: React.ReactNode;
  tabs: readonly Tab[];
  tab: string;
  tasks: string;
  editButton: React.ReactNode;
}) {
  const l = (vi: string, en: string) => (lang === "vi" ? vi : en);
  const service = j.service ?? "";
  return (
    <>
      <div className="muted">
        <Link className="link" href={serviceHref(service)}>
          {serviceName(service, lang)}
        </Link>{" "}
        / {j.code}
      </div>
      <div className="row !items-start">
        <div className="min-w-0">
          <h1 className="h1 break-words">{j.vesselName || j.title}</h1>
          <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
            <span>{j.code}</span>
            {client && (
              <>
                <span aria-hidden>·</span>
                <Link className="link" href={"/customers/" + client.id}>
                  {client.name}
                </Link>
              </>
            )}
            {parent && (
              <>
                <span aria-hidden>·</span>
                <Link className="link" href={"/jobs/" + parent.id}>
                  {l("AGY gốc", "Master AGY")} {parent.code}
                </Link>
              </>
            )}
            <JobStatusBadge status={j.status} lang={lang} />
          </div>
        </div>
        <div className="flex items-center gap-3">
          {badge}
          {editButton}
        </div>
      </div>
      <dl className="grid grid-cols-2 gap-x-6 gap-y-4 border-b border-slate-200 pb-5 sm:grid-cols-3 dark:border-slate-800">
        {facts.map(([k, v]) => (
          <div key={k} className="min-w-0">
            <dt className="muted">{k}</dt>
            <dd className="break-words font-semibold">{v || "—"}</dd>
          </div>
        ))}
        {notes && (
          <div className="col-span-2 sm:col-span-3">
            <dt className="muted">{l("Ghi chú", "Notes")}</dt>
            <dd className="whitespace-pre-wrap break-words text-sm">{notes}</dd>
          </div>
        )}
      </dl>
      <nav className="row" aria-label={serviceName(service, lang)}>
        <div className="flex flex-wrap gap-1">
          {tabs.map(([k, vi, en]) => (
            <Link
              key={k}
              href={"?tab=" + k}
              aria-current={tab === k ? "page" : undefined}
              className={`rounded-full px-4 py-2 text-sm font-medium ${tab === k ? "bg-brand text-white dark:bg-slate-100 dark:text-slate-900" : "text-slate-600 hover:bg-slate-200/70 dark:text-slate-300 dark:hover:bg-slate-800"}`}
            >
              {l(vi, en)}
            </Link>
          ))}
        </div>
        <div className="flex gap-4 text-sm">
          {[
            ["tasks", `${l("Công việc", "Tasks")} ${tasks}`],
            ["activity", l("Hoạt động", "Activity")],
          ].map(([k, name]) => (
            <Link key={k} href={"?tab=" + k} aria-current={tab === k ? "page" : undefined} className={tab === k ? "font-semibold" : "link"}>
              {name}
            </Link>
          ))}
        </div>
      </nav>
    </>
  );
}
