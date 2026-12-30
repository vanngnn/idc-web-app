import Link from "next/link";
import { ArrowDownWideNarrow } from "lucide-react";
import { canByCode, requireUser } from "@/lib/auth";
import { fmtDay, fmtStamp } from "@/lib/dates";
import { getT } from "@/lib/i18n-server";
import { jobContent } from "@/lib/jobContent";
import { jobPath } from "@/lib/jobPath";
import { yearOfCode } from "@/lib/numbering";
import { formOptions } from "@/lib/options";
import { portfolio } from "@/lib/portfolio";
import { refCustomers, refYear } from "@/lib/refCodes";
import { DIRECT, isDirectService, label, serviceName, services } from "@/lib/workspace";
import { AddJob } from "@/components/AddJob";
import { JobStatusBadge, ServiceTag } from "@/components/Badges";
import { Filters } from "./Filters";

export const metadata = { title: "Dịch vụ khách hàng" };

const STATUSES = ["OPEN", "IN_PROGRESS", "DONE", "CANCELLED"] as const;
const plain = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/gi, "d").toLowerCase();

/** Every crew change, dunnage and spare parts job of all customers, newest first. */
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const u = await requireUser();
  const { lang, t } = await getT();
  const vi = lang === "vi",
    l = (a: string, b: string) => (vi ? a : b);
  const visible = DIRECT.filter((s) => canByCode(u, services[s], "VIEW"));
  if (!visible.length) return <p className="error">{t("c.noPermission")}</p>;
  const [opts, all, customers, now, sp] = await Promise.all([formOptions(u, lang), portfolio(u), refCustomers(), refYear(), searchParams]);

  // Each customer has its own numbers, so the Ref says nothing about age: the order is the moment of creation
  // (portfolio() gives it, newest first). Editing a job or filtering the list doesn't change it.
  const jobs = all.filter((j) => isDirectService(j.service)),
    yearOf = (code: string) => yearOfCode(code) ?? now;
  const year = /^20\d\d$/.test(sp.year ?? "") ? Number(sp.year) : now,
    years = [...new Set([now, year, ...jobs.map((j) => yearOf(j.code))])].sort((a, b) => b - a),
    inYear = jobs.filter((j) => yearOf(j.code) === year);
  const client = (id: string) => {
    const c = customers.find((x) => x.id === id);
    return { name: c?.name ?? "—", short: c?.code || (c?.name ?? "—"), key: c?.saved ? c.code : id };
  };
  const service = visible.find((s) => s === sp.service),
    status = STATUSES.find((s) => s === sp.status),
    q = plain((sp.q ?? "").trim());
  const rows = inYear.filter(
    (j) =>
      (!service || j.service === service) &&
      (!status || j.status === status) &&
      (!sp.customer || j.customerId === sp.customer) &&
      (!q || plain([j.code, j.vesselName, client(j.customerId).name].join(" ")).includes(q)),
  );
  const params = Object.fromEntries(
    Object.entries({ q: sp.q?.trim(), customer: sp.customer, status, service, year: year === now ? undefined : String(year) }).filter((x): x is [string, string] => !!x[1]),
  );
  const href = (patch: Record<string, string>) => {
    const p = new URLSearchParams(Object.entries({ ...params, ...patch }).filter(([, v]) => v)).toString();
    return "/client-services" + (p ? "?" + p : "");
  };
  const stats = [
    { status: "", name: l("Tổng hồ sơ", "Total jobs"), tone: "" },
    { status: "OPEN", name: t("js.OPEN"), tone: "text-sky-700 dark:text-sky-400" },
    { status: "IN_PROGRESS", name: t("js.IN_PROGRESS"), tone: "text-orange-600 dark:text-orange-400" },
    { status: "DONE", name: t("js.DONE"), tone: "text-emerald-700 dark:text-emerald-400" },
  ];
  // the given name is enough, unless two people share it
  const full = (id: string | null) => opts.users.find((x) => x.id === id)?.name.replace(/ \([^()]*\)$/, "") ?? "",
    given = (name: string) => name.split(/\s+/).at(-1) ?? "";
  const pic = (id: string | null) => {
    const name = full(id);
    return opts.users.filter((x) => given(full(x.id)) === given(name)).length > 1 ? name : given(name);
  };
  return (
    <div className="stack">
      <div className="row">
        <h1 className="h1">{label(lang, "client-services")}</h1>
        <AddJob lang={lang} customers={customers} users={opts.users} customerId={params.customer} service={service} services={DIRECT.filter((s) => canByCode(u, services[s], "FULL"))} />
      </div>
      <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
        {stats.map((x) => (
          <Link key={x.status} href={href({ status: x.status })} scroll={false} className="rounded-lg border border-slate-200 bg-white p-3 hover:border-sky-400 dark:border-slate-700 dark:bg-slate-900">
            <div className="text-sm text-slate-600 dark:text-slate-300">{x.name}</div>
            <div className={`mt-1 text-2xl font-semibold tabular-nums ${x.tone}`}>{x.status ? inYear.filter((j) => j.status === x.status).length : inYear.length}</div>
          </Link>
        ))}
      </div>
      <div className="space-y-3">
        <Filters
          vi={vi}
          params={params}
          customers={customers.filter((c) => jobs.some((j) => j.customerId === c.id)).map((c) => ({ id: c.id, name: c.code && c.code !== c.name ? `${c.name} (${c.code})` : c.name }))}
          statuses={STATUSES.map((s) => ({ id: s, name: t(`js.${s}`) }))}
        />
        <nav className="flex flex-wrap gap-1" aria-label={l("Năm của Ref", "Ref year")}>
          {years.map((y) => (
            <Link key={y} href={href({ year: y === now ? "" : String(y) })} scroll={false} aria-current={y === year ? "page" : undefined} className={`pill ${y === year ? "bg-slate-200 text-slate-800 dark:bg-slate-700 dark:text-slate-100" : "text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"}`}>
              {l(`Ref năm ${y}`, `${y} Refs`)}
            </Link>
          ))}
        </nav>
        <nav className="flex flex-wrap gap-1 border-b border-slate-200 pb-4 dark:border-slate-700" aria-label={l("Dịch vụ", "Service")}>
          {[{ id: "", name: l("Tất cả", "All") }, ...visible.map((s) => ({ id: s as string, name: serviceName(s, "en") }))].map((x) => (
            <Link key={x.id} href={href({ service: x.id })} scroll={false} aria-current={(service ?? "") === x.id ? "page" : undefined} className={`rounded-full px-4 py-1.5 text-sm font-medium ${(service ?? "") === x.id ? "bg-slate-200 text-slate-900 dark:bg-slate-700 dark:text-white" : "text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"}`}>
              {x.name}
            </Link>
          ))}
        </nav>
      </div>
      <div className="row text-sm text-slate-600 dark:text-slate-300">
        <span>{l(`${rows.length} hồ sơ`, `${rows.length} ${rows.length === 1 ? "job" : "jobs"}`)}</span>
        <span className="flex items-center gap-1" title={l("Theo ngày giờ tạo hồ sơ", "By date and time created")}><ArrowDownWideNarrow size={15} aria-hidden /> {l("Mới nhất trước", "Newest first")}</span>
      </div>
      <div className="card overflow-x-auto !p-0">
        {rows.length ? (
          <table className="table">
            <thead>
              <tr>
                <th>{l("Ref / Tên tàu", "Ref / Vessel")}</th>
                <th>{l("Khách hàng", "Client")}</th>
                <th>{l("Dịch vụ", "Service")}</th>
                <th>{l("Nội dung", "Details")}</th>
                <th>PIC</th>
                <th>{l("Trạng thái", "Status")}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((j) => {
                const c = client(j.customerId);
                return (
                  <tr key={j.id} className="align-top">
                    <td>
                      <Link className="link whitespace-nowrap font-medium" href={jobPath(j, all)}>{j.code}</Link>
                      <div>{j.vesselName || "—"}</div>
                      <div className="text-xs text-slate-500 dark:text-slate-400" title={l("Ngày tạo: ", "Created: ") + fmtStamp(j.createdAt)}>{fmtDay(j.createdAt).slice(0, 5)}</div>
                    </td>
                    <td><Link className="hover:underline" title={c.name} href={`/client-services/${encodeURIComponent(c.key)}?year=${year}`}>{c.short}</Link></td>
                    <td><ServiceTag service={j.service} /></td>
                    <td><span className="line-clamp-2 max-w-xs break-words">{jobContent(j) || "—"}</span></td>
                    <td title={full(j.assigneeId)}>{pic(j.assigneeId) || "—"}</td>
                    <td className="whitespace-nowrap"><JobStatusBadge lang={lang} status={j.status} /></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        ) : (
          <p className="muted py-10 text-center">{inYear.length ? l("Không có hồ sơ khớp bộ lọc", "No jobs match these filters") : l("Chưa có hồ sơ nào. Bấm “+ Thêm hồ sơ” để bắt đầu.", "No jobs yet. Start with “+ New job”.")}</p>
        )}
      </div>
    </div>
  );
}
