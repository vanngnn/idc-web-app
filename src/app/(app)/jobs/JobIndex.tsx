import { jobPath } from "@/lib/jobPath";
import Link from "next/link";
import { redirect } from "next/navigation";
import { requireUser, canByCode } from "@/lib/auth";
import { getT } from "@/lib/i18n-server";
import { fmtDate } from "@/lib/format";
import { formOptions } from "@/lib/options";
import { JobFormButton } from "@/components/JobForm";
import { AddJob } from "@/components/AddJob";
import { JobStatusBadge, ServiceTag } from "@/components/Badges";
import { refCustomers } from "@/lib/refCodes";
import { portfolio } from "@/lib/portfolio";
import {
  active,
  serviceName,
  codes,
  label,
  hasAgency,
  isDirect,
  DIRECT,
  type Service,
  services,
} from "@/lib/workspace";
import { nextJobCode } from "@/lib/numbering";
import { loadVisibleTasks } from "@/lib/taskQueries";
import { createdIn, fmtDay, parseSort, sortByCreated } from "@/lib/dates";
import { CreatedFilters, FilterButtons, FilterField, filterGrid } from "@/components/CreatedFilters";
export type Filters = Record<string, string | undefined>;
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<Filters>;
}) {
  return <JobIndex sp={await searchParams} />;
}
export async function JobIndex({ sp }: { sp: Filters }) {
  // All Jobs is the only page with a service-category filter; each service has its own page.
  const service = codes.includes(sp.service as Service)
    ? (sp.service as Service)
    : undefined;
  const u = await requireUser(),
    { lang, t } = await getT(),
    vi = lang === "vi",
    [opts, all, tasks, refs] = await Promise.all([
      formOptions(u, lang),
      portfolio(u),
      loadVisibleTasks(u),
      refCustomers(),
    ]);
  const ref = all.find((j) => j.code === sp.ref);
  if (ref) redirect(jobPath(ref, all));
  const q = sp.q?.trim().toLowerCase() || "";
  const listed = all
    // agency jobs and customers' own jobs; older services filed under an AGY show on its row
    .filter((j) => !j.masterId)
    .filter(
      (j) =>
        !service ||
        (service === "AGY"
          ? hasAgency(j)
          : j.service === service || all.some((c) => c.masterId === j.id && c.service === service)),
    )
    .filter(
      (j) =>
        (!sp.customer || j.customerId === sp.customer) &&
        (!sp.dept || j.departmentId === sp.dept) &&
        (!sp.status ||
          (sp.status === "active" ? active(j) : j.status === sp.status)) &&
        (!sp.owner || j.assigneeId === sp.owner) &&
        (!sp.year || j.code.includes(sp.year.slice(-2) + "-")) &&
        (!q ||
          [
            j.code,
            j.title,
            j.vesselName,
            j.port,
            all.find((p) => p.id === j.masterId)?.code,
            ...all.filter((c) => c.masterId === j.id).map((c) => c.code),
          ]
            .join(" ")
            .toLowerCase()
            .includes(q)),
    );
  const jobs = sortByCreated(
    listed.filter((j) => createdIn(j.createdAt, sp.from, sp.to)),
    parseSort(sp.sort),
    (j) => j.createdAt,
  );
  return (
    <div className="stack">
      <div className="row">
        <h1 className="h1">
          {label(lang, "jobs")}{" "}
          <span className="muted">{jobs.length}</span>
        </h1>
        <div className="flex flex-wrap gap-2">
        <AddJob lang={lang} customers={refs} customerId={sp.customer && refs.some((c) => c.id === sp.customer) ? sp.customer : ""} users={opts.users} services={DIRECT.filter((c) => canByCode(u, services[c], "FULL"))} />
        {canByCode(u, "AGENCY", "FULL") && (
          <JobFormButton
            {...opts}
            job={null}
            lang={lang}
            initialClient={sp.customer}
            label={vi ? "+ Tạo AGY" : "+ New AGY"}
            preview={(await nextJobCode("AGY"))}
            className="btn"
          />
        )}
        </div>
      </div>
      <form className="card space-y-3">
        <input
          className="input"
          placeholder={t("job.searchPh")}
          aria-label={vi ? "Tìm kiếm" : "Search"}
          name="q"
          defaultValue={q}
        />
        <div className={filterGrid}>
          <FilterField label={vi ? "Năm" : "Year"}>
            <input
              name="year"
              type="number"
              className="input"
              placeholder={vi ? "Tất cả" : "All"}
              min="2001"
              max="2099"
              defaultValue={sp.year}
            />
          </FilterField>
          <FilterField label={vi ? "Dịch vụ" : "Service"}>
            <select className="input" name="service" defaultValue={service ?? ""}>
              <option value="">{vi ? "Tất cả dịch vụ" : "All services"}</option>
              {codes.map((c) => (
                <option key={c} value={c}>
                  {serviceName(c, lang)} · {c}
                </option>
              ))}
            </select>
          </FilterField>
          <FilterField label={t("job.customer")}>
            <select className="input" name="customer" defaultValue={sp.customer ?? ""}>
              <option value="">{vi ? "Tất cả khách hàng" : "All clients"}</option>
              {opts.customers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </FilterField>
          <FilterField label={t("job.assignee")}>
            <select className="input" name="owner" defaultValue={sp.owner ?? ""}>
              <option value="">{vi ? "Tất cả" : "Anyone"}</option>
              {opts.users.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </FilterField>
          <FilterField label={t("job.status")}>
            <select className="input" name="status" defaultValue={sp.status ?? ""}>
              <option value="">{vi ? "Tất cả trạng thái" : "All statuses"}</option>
              <option value="active">{vi ? "Đang mở" : "Active"}</option>
              {(["OPEN", "IN_PROGRESS", "DONE", "CANCELLED"] as const).map((s) => (
                <option key={s} value={s}>
                  {t(`js.${s}`)}
                </option>
              ))}
            </select>
          </FilterField>
          <CreatedFilters vi={vi} from={sp.from} to={sp.to} sort={sp.sort} />
          <FilterButtons
            vi={vi}
            filterLabel={t("c.filter")}
            resetHref={Object.values(sp).some(Boolean) ? "/jobs" : undefined}
          />
        </div>
      </form>
      <div className="card overflow-auto !p-0">
        <table className="table">
          <thead>
            <tr>
              {[
                "REF",
                t("job.name"),
                label(lang, "services"),
                t("job.customer"),
                vi ? "Ngày tạo" : "Date created",
                t("job.assignee"),
                t("task.due"),
                t("job.tasks"),
                t("job.status"),
              ].map((k) => (
                <th key={k}>{k}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {jobs.map((j) => {
              const parent = all.find((p) => p.id === j.masterId),
                family = [j, ...all.filter((c) => c.masterId === j.id)];
              return (
                <tr key={j.id}>
                  <td>
                    <Link
                      className="link whitespace-nowrap font-semibold"
                      href={jobPath(j, all)}
                    >
                      {j.code}
                    </Link>
                  </td>
                  <td>
                    {j.title}
                    <div className="muted">
                      {[j.vesselName !== j.title && j.vesselName, j.port]
                        .filter(Boolean)
                        .join(" · ")}
                    </div>
                  </td>
                  <td>
                    {parent ? (
                      <Link
                        className="link whitespace-nowrap"
                        href={jobPath(parent, all)}
                      >
                        {parent.code}
                      </Link>
                    ) : (
                      family
                        .filter((c) => c.id !== j.id || isDirect(c) || hasAgency(j))
                        .map((c) => (
                        <Link
                          className="mr-1"
                          key={c.id}
                          href={jobPath(c, all, true)}
                          title={c.code}
                        >
                          <ServiceTag service={c.service} />
                        </Link>
                      ))
                    )}
                  </td>
                  <td>
                    {opts.customers.find((c) => c.id === j.customerId)?.name ||
                      (vi ? "Chưa gán khách" : "No client yet")}
                  </td>
                  <td className="whitespace-nowrap tabular-nums">
                    {fmtDay(j.createdAt)}
                  </td>
                  <td>
                    {opts.users.find((x) => x.id === j.assigneeId)?.name || "—"}
                  </td>
                  <td>{fmtDate(j.etd) || "—"}</td>
                  <td>
                    {
                      tasks.filter((x) => family.some((c) => c.id === x.jobId))
                        .length
                    }
                  </td>
                  <td>
                    <JobStatusBadge lang={lang} status={j.status} />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {!jobs.length && (
          <p className="muted p-8 text-center">{t("dash.noJobs")}</p>
        )}
      </div>
    </div>
  );
}
