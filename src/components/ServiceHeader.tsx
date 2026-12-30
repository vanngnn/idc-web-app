import Link from "next/link";
import { ArrowLeft, Layers, Package, Ship, Users } from "lucide-react";
import type { Lang } from "@/lib/i18n";
import { serviceName, type Service } from "@/lib/workspace";
import type { Job } from "@/lib/portfolio";
import { JobStatusBadge } from "./Badges";

export type Tab = readonly [key: string, vi: string, en: string];
const SHARED: Record<string, Tab> = {
  tasks: ["tasks", "Công việc", "Tasks"],
  finance: ["finance", "Tài chính", "Finance"],
  documents: ["documents", "Tài liệu", "Documents"],
  activity: ["activity", "Hoạt động", "Activity"],
};
const schedule: Tab = ["schedule", "Lịch trình", "Itinerary"];
const { tasks, finance, documents, activity } = SHARED;
/** Tabs of each service page. The first one also shows the service's details. */
export const SERVICE_TABS: Record<Service, readonly Tab[]> = {
  AGY: [["dashboard", "Tổng quan", "Overview"], tasks, ["invoices", "Hóa đơn", "Invoices"], ["trip", "Trip Account", "Trip Account"], documents, activity],
  CC: [["crew", "Thuyền viên", "Crew"], schedule, tasks, ["invoices", "Hóa đơn", "Invoices"], documents, activity],
  DN: [["materials", "Vật tư", "Materials"], ["deliveries", "Cấp hàng", "Deliveries"], schedule, tasks, finance, documents, activity],
  SPP: [["dashboard", "Tổng quan", "Overview"], schedule, tasks, finance, documents, activity],
};
/** A customer's own job is billed by itself: no Trip Account, so a crew change has its finances like the others. */
export const directTabs = (service: Service): readonly Tab[] => (service === "CC" ? [["crew", "Thuyền viên", "Crew"], schedule, tasks, finance, ["invoices", "Chứng từ", "Receipts"], documents, activity] : SERVICE_TABS[service]);
const ICONS: Record<Service, typeof Ship> = { AGY: Ship, CC: Users, DN: Layers, SPP: Package };
const rule = "border-slate-200 dark:border-slate-800";

function Facts({ facts }: { facts: [string, React.ReactNode][] }) {
  return (
    <dl className="grid grid-cols-2 gap-x-6 gap-y-4 sm:grid-cols-3">
      {facts.map(([k, v]) => (
        <div key={k} className="min-w-0">
          <dt className="muted">{k}</dt>
          <dd className="break-words font-semibold">{v || "—"}</dd>
        </div>
      ))}
    </dl>
  );
}

export type ServiceCard = {
  service: Service;
  orders: Job[];
  href: string;
  /** button that adds this service, when it can be added */
  add: React.ReactNode;
  /** why there is nothing to open */
  empty: string;
};

/** The voyage page: the vessel's details, then one card per service. */
export function VoyageHeader({ lang, voyage, client, facts, cards, editButton, children }: {
  lang: Lang;
  voyage: Job;
  client?: { id: string; name: string };
  facts: [string, React.ReactNode][];
  cards: ServiceCard[];
  editButton: React.ReactNode;
  children?: React.ReactNode;
}) {
  const vi = lang === "vi";
  return (
    <div className="stack">
      <div className="muted">
        <Link className="link" href="/jobs">{vi ? "Quản lý nghiệp vụ" : "Operations"}</Link> / {voyage.code}
      </div>
      <div className="row !items-start">
        <div className="min-w-0">
          <h1 className="h1 break-words">{voyage.vesselName || voyage.title}</h1>
          <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
            <span>{voyage.code}</span>
            {client && (
              <>
                <span aria-hidden>·</span>
                <Link className="link" href={"/customers/" + client.id}>{client.name}</Link>
              </>
            )}
            <JobStatusBadge status={voyage.status} lang={lang} />
          </div>
        </div>
        {editButton}
      </div>
      <Facts facts={facts} />
      <nav aria-label={vi ? "Dịch vụ" : "Services"} className={`grid grid-cols-2 gap-3 border-t pt-5 lg:grid-cols-4 ${rule}`}>
        {cards.map(({ service, orders, href, add, empty }) => {
          const Icon = ICONS[service];
          const body = (
            <>
              <Icon size={20} aria-hidden />
              <span className="mt-2 block font-medium">{serviceName(service, lang)}</span>
            </>
          );
          return orders.length ? (
            <Link key={service} href={href} className="block rounded-xl border border-slate-200 bg-white p-4 hover:border-brand dark:border-slate-700 dark:bg-slate-900 dark:hover:border-sky-500">
              {body}
              <span className="mt-1 flex flex-wrap items-center justify-between gap-2 text-sm text-slate-500 dark:text-slate-400">
                <span>
                  {orders[0].code}
                  {orders.length > 1 && ` · +${orders.length - 1}`}
                </span>
                {orders.length === 1 && service !== "AGY" && <JobStatusBadge status={orders[0].status} lang={lang} />}
              </span>
            </Link>
          ) : (
            <div key={service} className="rounded-xl border border-dashed border-slate-300 p-4 text-slate-500 dark:border-slate-700 dark:text-slate-400">
              {body}
              <div className="mt-1 flex flex-wrap items-center justify-between gap-2 text-sm">
                {empty}
                {add}
              </div>
            </div>
          );
        })}
      </nav>
      {children}
    </div>
  );
}

/** Top of a job: where it belongs, vessel, then the tabs. */
export function ServiceHeader({ lang, j, voyage, trail, vesselHref, title, orders, add, facts, notes, badge, client, tabs, tab, editButton }: {
  lang: Lang;
  j: Job;
  /** only for older services filed under an AGY this user can see */
  voyage?: Job;
  /** the lists this job is in */
  trail: { name: string; href: string }[];
  vesselHref?: string;
  title: string;
  /** every order of this service on the voyage */
  orders: { code: string; href: string; open: boolean }[];
  add: React.ReactNode;
  facts: [string, React.ReactNode][];
  notes: string;
  badge?: React.ReactNode;
  /** shown next to the job number instead of the service's name */
  client?: React.ReactNode;
  tabs: readonly Tab[];
  tab: string;
  editButton: React.ReactNode;
}) {
  const l = (vi: string, en: string) => (lang === "vi" ? vi : en);
  const back = voyage && "/jobs/" + encodeURIComponent(voyage.code);
  const name = j.vesselName || voyage?.vesselName || j.title;
  return (
    <>
      <div className="space-y-2">
        <div className="muted">
          <Link className="link" href="/jobs">{l("Quản lý nghiệp vụ", "Operations")}</Link> /{" "}
          {trail.map((x) => (
            <span key={x.href}>
              <Link className="link" href={x.href}>{x.name}</Link> /{" "}
            </span>
          ))}
          {back ? (
            <>
              <Link className="link" href={back}>{voyage.code}</Link> / {title}
            </>
          ) : (
            j.code
          )}
        </div>
        {back && (
          <Link href={back} className="inline-flex items-center gap-2 text-sm text-slate-600 hover:underline dark:text-slate-300">
            <ArrowLeft size={15} aria-hidden /> {l("Quay lại hồ sơ AGY", "Back to the AGY job")}
          </Link>
        )}
      </div>
      <div className="row !items-start">
        <div className="min-w-0">
          <h1 className="h1 break-words">{vesselHref ? <Link className="hover:underline" href={vesselHref}>{name}</Link> : name}</h1>
          <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
            <span>
              {client ? <>{j.code} · {client}</> : `${title} · ${j.code}`}
            </span>
            <JobStatusBadge status={j.status} lang={lang} />
            {badge}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {add}
          {editButton}
        </div>
      </div>
      {orders.length > 1 && (
        <div className="flex flex-wrap gap-1">
          {orders.map((x) => (
            <Link key={x.code} href={`${x.href}?tab=${tab}`} aria-current={x.open ? "page" : undefined} className={x.open ? "chip-active" : "chip"}>
              {x.code}
            </Link>
          ))}
        </div>
      )}
      {tab === tabs[0][0] && (
        <>
          <Facts facts={facts} />
          {notes && (
            <div>
              <div className="muted">{l("Ghi chú", "Notes")}</div>
              <p className="whitespace-pre-wrap break-words text-sm">{notes}</p>
            </div>
          )}
        </>
      )}
      <nav aria-label={title} className={`flex flex-wrap gap-x-6 gap-y-1 border-y py-3 ${rule}`}>
        {tabs.map(([k, vi, en]) => (
          <Link
            key={k}
            href={"?tab=" + k}
            scroll={false}
            aria-current={tab === k ? "page" : undefined}
            className={`border-b-2 py-1 ${tab === k ? "border-sky-600 font-semibold text-sky-700 dark:border-sky-400 dark:text-sky-400" : "border-transparent text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white"}`}
          >
            {l(vi, en)}
          </Link>
        ))}
      </nav>
    </>
  );
}
