import Link from "next/link";
import { agyVoyageRel, voyageFolderName } from "@/lib/folders";
import { db, t } from "@/db";
import { desc } from "drizzle-orm";
import { canByCode, canEditJobDept, type CurrentUser } from "@/lib/auth";
import { formOptions } from "@/lib/options";
import { translator, type Lang } from "@/lib/i18n";
import { todayIso, fmtDate, fmtDateTime } from "@/lib/format";
import { loadVisibleTasks, byDue } from "@/lib/taskQueries";
import { JobFormButton } from "./JobForm";
import { JobStatusBadge } from "./Badges";
import { TaskFormButton } from "./TaskForm";
import { TaskList } from "./TaskList";
import { portfolio, financeAccess, type Job } from "@/lib/portfolio";
import { nextJobCode, yearOfCode } from "@/lib/numbering";
import {
  details,
  detailValues,
  codes,
  label,
  serviceName,
  services,
  active,
  hasAgency,
} from "@/lib/workspace";
import { Ledger } from "./Ledger";
import { AssignClient } from "./AssignClient";
import { AddAgencyButton } from "./AddAgency";
import { RecordStamp } from "./RecordStamp";
import { JobFinance } from "./JobFinance";
import { JobDocuments } from "./JobDocuments";
export async function JobHub({
  u,
  lang,
  j,
  tab = "dashboard",
  sp = {},
}: {
  u: CurrentUser;
  lang: Lang;
  j: Job;
  tab?: string;
  sp?: Record<string, string | undefined>;
}) {
  const vi = lang === "vi",
    tr = translator(lang),
    opts = (await formOptions(u, lang)),
    all = (await portfolio(u)),
    parent = all.find((x) => x.id === j.masterId),
    family = [j, ...all.filter((x) => x.masterId === j.id)],
    ids = family.map((x) => x.id),
    edit = canEditJobDept(u, j.departmentId);
  const values = detailValues(j.instructions);
  const previews = new Map(
    await Promise.all(
      codes
        .filter((c) => c !== "AGY")
        .map(async (c) => [c, await nextJobCode(c, yearOfCode(j.code))] as const),
    ),
  );
  const tasks = (await loadVisibleTasks(u))
      .filter((x) => x.jobId && ids.includes(x.jobId))
      .sort(byDue),
    done = tasks.filter((x) => x.status === "DONE").length;
  const pct = tasks.length
    ? Math.round((done * 100) / tasks.length)
    : j.status === "DONE"
      ? 100
      : 0;
  const client = opts.customers.find((x) => x.id === j.customerId),
    owner = (id: string | null) =>
      opts.users.find((x) => x.id === id)?.name || tr("c.unassigned");
  const tabs = [
    "dashboard",
    "tasks",
    "team",
    "finance",
    "documents",
    "activity",
  ];
  const rows = (await db
      .select()
      .from(t.records))
    .filter((r) => r.jobId && ids.includes(r.jobId));
  const historyIds = [
    ...ids,
    ...tasks.map((x) => x.id),
    ...rows
      .filter((r) => financeAccess(u) || r.kind === "document")
      .map((r) => r.id),
  ];
  const call = (await db
      .select()
      .from(t.agencyCalls))
    .find((c) => c.ref === j.code);
  if (call) historyIds.push(call.id);
  return (
    <div className="stack">
      <div className="muted">
        {label(lang, "operations")} /{" "}
        <Link className="link" href="/jobs">
          {label(lang, "jobs")}
        </Link>{" "}
        /{" "}
        {parent && (
          <Link className="link" href={"/jobs/" + parent.id}>
            {parent.code} /{" "}
          </Link>
        )}
        {j.code}
      </div>
      <div className="row">
        <div>
          <h1 className="h1">{j.title}</h1>
          <div className="mt-1 text-sm">
            {j.code} · {serviceName(j.service, lang)}{" "}
            <JobStatusBadge status={j.status} lang={lang} />
          </div>
          <div className="mt-2">
            <RecordStamp
              vi={vi}
              createdAt={j.createdAt}
              createdById={j.createdById}
              updatedAt={j.updatedAt}
              completedAt={j.completedAt}
            />
          </div>
        </div>
        {edit && (
          <JobFormButton
            {...opts}
            lang={lang}
            job={j}
            master={parent}
            label={tr("c.edit")}
          />
        )}
      </div>
      {j.service === "AGY" && !j.masterId && j.customerId === "pending-client" && (
        <AssignClient
          jobId={j.id}
          code={j.code}
          customers={opts.customers}
          vi={vi}
          canEdit={edit}
        />
      )}
      <nav className="flex flex-wrap gap-1 border-b border-slate-300">
        {tabs.map((k) => (
          <Link
            className={`border-b-2 px-3 py-2 text-sm ${tab === k ? "border-sky-500 font-semibold text-sky-600" : "border-transparent"}`}
            key={k}
            href={"?tab=" + k}
          >
            {k === "tasks"
              ? tr("job.tasks")
              : k === "team"
                ? vi
                  ? "Nhân sự"
                  : "Team"
                : k === "finance"
                  ? vi
                    ? "Tài chính"
                    : "Finance"
                  : label(lang, k)}
          </Link>
        ))}
      </nav>
      {tab === "dashboard" && (
        <>
          <section className="card grid gap-5 sm:grid-cols-3">
            {[
              [
                tr("job.customer"),
                client ? (
                  <Link
                    key="client"
                    className="link"
                    href={"/customers/" + client.id}
                  >
                    {client.name}
                  </Link>
                ) : (
                  tr("c.unassigned")
                ),
              ],
              [tr("f.vessel"), j.vesselName],
              [tr("job.assignee"), owner(j.assigneeId)],
              [tr("f.port"), j.port],
              [tr("job.eta"), fmtDate(j.eta)],
              [tr("job.etd"), fmtDate(j.etd)],
            ].map(([k, v], i) => (
              <div key={i}>
                <div className="muted mb-1">{k}</div>
                {v || "—"}
              </div>
            ))}
            <div className="sm:col-span-3">
              <div className="row mb-2 text-sm">
                {vi ? "Tiến độ" : "Job progress"} · {done}/{tasks.length}
                <b>{pct}%</b>
              </div>
              <div className="h-2 overflow-hidden rounded-full bg-slate-200">
                <div
                  className="h-full bg-teal-500"
                  style={{ width: pct + "%" }}
                />
              </div>
            </div>
            {(details[j.service || ""] || []).map(
              ([key, vn, en, type]) =>
                values[key] && (
                  <div key={key}>
                    <div className="muted">{vi ? vn : en}</div>
                    {type === "date" ? fmtDate(values[key]) : values[key]}
                  </div>
                ),
            )}
            <p className="whitespace-pre-wrap sm:col-span-3">
              {[values.extra, j.note].filter(Boolean).join("\n")}
            </p>
            {call && (
              <Link
                className="link"
                href={`/agy?year=${call.year}&q=${encodeURIComponent(j.code)}`}
              >
                {serviceName("AGY", lang)} · {j.code} ↗
              </Link>
            )}
          </section>
          {j.masterId ? (
            <section className="card stack">
              <h2 className="section-title">{vi ? "Hồ sơ AGY gốc" : "Master AGY job"}</h2>
              {parent ? (
                <div className="row text-sm">
                  <Link className="link font-semibold" href={"/jobs/" + parent.id}>
                    {parent.code} · {parent.vesselName || parent.title}
                  </Link>
                  <JobStatusBadge lang={lang} status={parent.status} />
                </div>
              ) : (
                <p className="muted">—</p>
              )}
              <p className="text-xs text-slate-500">
                {vi
                  ? "Khách hàng, tàu và cảng lấy theo hồ sơ AGY gốc. Dịch vụ bổ sung được thêm từ hồ sơ gốc."
                  : "Client, vessel and port come from the master AGY job. Extra services are added there."}
              </p>
            </section>
          ) : (
            <section className="card stack">
              <h2 className="section-title">{vi ? "Dịch vụ liên kết" : "Linked services"}</h2>
              {(() => {
                const ready = active(j) && !!client;
                const empty = (
                  <span className="flex items-center gap-2 text-slate-400">
                    {vi ? "Chưa có dịch vụ" : "No service yet"}
                    <span className="pill bg-slate-100 text-slate-500 dark:bg-slate-800">{vi ? "Chưa thêm" : "Not added"}</span>
                  </span>
                );
                return codes.map((c) => {
                  const orders =
                    c === "AGY" ? (hasAgency(j) ? [j] : []) : all.filter((x) => x.masterId === j.id && x.service === c);
                  const canAdd = ready && canByCode(u, services[c], "FULL") && (c !== "AGY" || orders.length === 0);
                  return (
                    <div key={c} className="border-t border-slate-200 pt-3 text-sm dark:border-slate-700">
                      <div className="row">
                        <span className="font-semibold">
                          {serviceName(c, lang)} <span className="text-xs font-normal text-slate-500">· {c}</span>
                        </span>
                        {canAdd &&
                          (c === "AGY" ? (
                            <AddAgencyButton jobId={j.id} vi={vi} />
                          ) : (
                            <JobFormButton
                              {...opts}
                              lang={lang}
                              job={null}
                              master={j}
                              service={c}
                              preview={previews.get(c) ?? ""}
                              heading={(vi ? "Thêm " : "Add ") + serviceName(c, lang) + " · " + j.code}
                              label={orders.length ? (vi ? "+ Thêm đơn mới" : "+ Add another") : vi ? "+ Thêm" : "+ Add"}
                              className="btn btn-sm"
                            />
                          ))}
                      </div>
                      <div className="mt-2 space-y-1">
                        {orders.length
                          ? orders.map((x) => (
                              <div key={x.id} className="row">
                                <Link className="link" href={"/jobs/" + x.id}>
                                  {x.code}
                                  {x.id !== j.id && ` · ${x.title}`}
                                </Link>
                                <span className="flex items-center gap-3">
                                  <span className="text-slate-500">{owner(x.assigneeId)}</span>
                                  <JobStatusBadge lang={lang} status={x.status} />
                                </span>
                              </div>
                            ))
                          : empty}
                      </div>
                    </div>
                  );
                });
              })()}
            </section>
          )}
        </>
      )}
      {tab === "tasks" && (
        <section className="card stack">
          <div className="row">
            <h2>
              {done}/{tasks.length}
            </h2>
            {edit && (
              <TaskFormButton
                lang={lang}
                options={opts}
                defaults={{ jobId: j.id, departmentId: j.departmentId }}
                label={tr("task.add")}
              />
            )}
          </div>
          <TaskList
            lang={lang}
            options={opts}
            today={todayIso()}
            tasks={tasks}
          />
        </section>
      )}
      {tab === "team" && (
        <section className="card stack">
          {family.map((x) => (
            <div className="row" key={x.id}>
              <Link className="link" href={"/jobs/" + x.id}>
                {x.code}
              </Link>
              {owner(x.assigneeId)}
              {canEditJobDept(u, x.departmentId) && (
                <JobFormButton
                  {...opts}
                  lang={lang}
                  job={x}
                  master={all.find((p) => p.id === x.masterId)}
                  label={tr("c.edit")}
                />
              )}
            </div>
          ))}
          {tasks.map((x) => (
            <p key={x.id}>
              {x.title} · {owner(x.assigneeId)}
            </p>
          ))}
        </section>
      )}
      {tab === "finance" && <JobFinance j={j} all={all} u={u} lang={lang} sp={sp} />}
      {tab === "documents" && (
        <>
          {call && (
            <Link
              className="link text-sm"
              href={
                "/files?path=" +
                encodeURIComponent(
                  agyVoyageRel(
                    call.year,
                    call.folderName ??
                      voyageFolderName(call.ref, call.vesselName),
                  ),
                )
              }
            >
              {call.ref} · OneDrive ↗
            </Link>
          )}
          <JobDocuments j={j} u={u} lang={lang} folder={sp.folder} />
        </>
      )}
      {tab === "activity" && (
        <section className="card stack">
          {(await db
                              .select()
                              .from(t.auditLogs)
                              .orderBy(desc(t.auditLogs.createdAt)))
            .filter((x) => x.entityId && historyIds.includes(x.entityId))
            .map((x) => (
              <div key={x.id} className="text-sm">
                <span className="muted">
                  {fmtDateTime(x.createdAt)} · {owner(x.actorId)}
                </span>{" "}
                · {x.action} · {x.detail}
              </div>
            ))}
        </section>
      )}
    </div>
  );
}
