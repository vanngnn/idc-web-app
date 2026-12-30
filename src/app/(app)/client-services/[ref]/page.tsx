import Link from "next/link";
import { notFound } from "next/navigation";
import { canByCode, canViewOtherServices, requireUser } from "@/lib/auth";
import { getT } from "@/lib/i18n-server";
import { jobContent } from "@/lib/jobContent";
import { yearOfCode } from "@/lib/numbering";
import { formOptions } from "@/lib/options";
import { portfolio } from "@/lib/portfolio";
import { jobPath } from "@/lib/jobPath";
import { refCustomers, refYear } from "@/lib/refCodes";
import { DIRECT, isDirectService, label, services } from "@/lib/workspace";
import { AddJob } from "@/components/AddJob";
import { JobStatusBadge, ServiceTag } from "@/components/Badges";

export const metadata = { title: "Dịch vụ khách hàng" };

/** One customer's jobs of a year, whatever the service: LP27-006, LP27-005… */
export default async function Page({ params, searchParams }: { params: Promise<{ ref: string }>; searchParams: Promise<{ year?: string; service?: string }> }) {
  const u = await requireUser();
  const { lang, t } = await getT();
  const l = (vi: string, en: string) => (lang === "vi" ? vi : en);
  const visible = DIRECT.filter((s) => canByCode(u, services[s], "VIEW"));
  if (!visible.length) return <p className="error">{t("c.noPermission")}</p>;
  const [{ ref: asked }, sp, opts, all, customers, now] = await Promise.all([params, searchParams, formOptions(u, lang), portfolio(u), refCustomers(), refYear()]);
  const ref = decodeURIComponent(asked);
  const c = customers.find((x) => (x.saved && x.code === ref.toUpperCase()) || x.id === ref);
  if (!c) notFound();
  // newest first, as portfolio() gives them
  const own = all.filter((j) => j.customerId === c.id && isDirectService(j.service));
  const year = /^20\d\d$/.test(sp.year ?? "") ? Number(sp.year) : now,
    years = [...new Set([now, year, ...own.map((j) => yearOfCode(j.code) ?? now)])].sort((a, b) => b - a);
  const inYear = own.filter((j) => (yearOfCode(j.code) ?? now) === year),
    service = visible.find((s) => s === sp.service),
    rows = inYear.filter((j) => !service || j.service === service);
  const href = (y: number, s?: string) => `/client-services/${encodeURIComponent(ref)}?year=${y}${s ? "&service=" + s : ""}`;
  const chip = (on: boolean) => `rounded-full border px-4 py-1.5 text-sm ${on ? "border-[#10263e] bg-[#10263e] font-medium text-white dark:border-slate-100 dark:bg-slate-100 dark:text-slate-900" : "border-slate-300 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"}`;
  return (
    <div className="stack">
      <nav className="muted" aria-label="Breadcrumb">
        <Link className="link" href="/client-services">{label(lang, "client-services")}</Link> / {c.name}
      </nav>
      <div className="row !items-start">
        <div>
          <h1 className="h1 uppercase">{canViewOtherServices(u) ? <Link className="hover:underline" href={"/customers/" + c.id}>{c.name}</Link> : c.name}</h1>
          <p className="muted">{[c.code, year, l(`${inYear.length} hồ sơ`, `${inYear.length} ${inYear.length === 1 ? "job" : "jobs"}`)].filter(Boolean).join(" · ")}</p>
        </div>
        <AddJob lang={lang} customers={customers} customerId={c.id} service={service} users={opts.users} services={DIRECT.filter((s) => canByCode(u, services[s], "FULL"))} />
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <nav className="flex flex-wrap gap-2" aria-label={l("Dịch vụ", "Service")}>
          <Link href={href(year)} scroll={false} aria-current={service ? undefined : "page"} className={chip(!service)}>{l("Tất cả", "All")}</Link>
          {visible.map((s) => <Link key={s} href={href(year, s)} scroll={false} aria-current={service === s ? "page" : undefined} className={chip(service === s)}>{s}</Link>)}
        </nav>
        {years.length > 1 && (
          <nav className="flex gap-1" aria-label={l("Năm", "Year")}>
            {years.map((y) => <Link key={y} href={href(y, service)} scroll={false} aria-current={y === year ? "page" : undefined} className={y === year ? "chip-active" : "chip"}>{y}</Link>)}
          </nav>
        )}
      </div>
      <div className="card overflow-x-auto !p-0">
        {rows.length ? (
          <table className="table">
            <thead>
              <tr>
                <th>Ref</th>
                <th>{l("Tên tàu", "Vessel")}</th>
                <th>{l("Dịch vụ", "Service")}</th>
                <th>{l("Nội dung", "Details")}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((j) => (
                <tr key={j.id}>
                  <td className="whitespace-nowrap">
                    <Link className="link font-semibold" href={jobPath(j, all)}>{j.code}</Link>
                    {j.status !== "OPEN" && <span className="ml-2"><JobStatusBadge lang={lang} status={j.status} /></span>}
                  </td>
                  <td>{j.vesselName || "—"}</td>
                  <td><ServiceTag service={j.service} /></td>
                  <td>{jobContent(j) || "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p className="muted py-10 text-center">{l("Chưa có hồ sơ nào", "No jobs yet")}</p>
        )}
      </div>
    </div>
  );
}
