import { notFound } from "next/navigation";
import Link from "next/link";
import { db, t } from "@/db";
import {
  requireUser,
  canByCode,
  canViewOtherServices,
  canEditJobDept,
} from "@/lib/auth";
import { getT } from "@/lib/i18n-server";
import { portfolio, financeAccess, approver } from "@/lib/portfolio";
import {
  active,
  label,
  financePages,
  codes,
  serviceName,
  services,
  serviceHref,
} from "@/lib/workspace";
import { loadVisibleTasks, byDue } from "@/lib/taskQueries";
import { formOptions } from "@/lib/options";
import { todayIso, addDaysIso, fmtDate } from "@/lib/format";
import { TaskFormButton } from "@/components/TaskForm";
import { JobFormButton } from "@/components/JobForm";
import { TaskList } from "@/components/TaskList";
import { Ledger } from "@/components/Ledger";
import { Month } from "@/components/Month";
import { saveStaff } from "@/actions/staff";

export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ module: string }>;
  searchParams: Promise<Record<string, string>>;
}) {
  const { module: k } = await params,
    sp = await searchParams,
    u = await requireUser(),
    { lang, t: tr } = await getT(),
    vi = lang === "vi",
    name = (key: string) => label(lang, key);
  const sales = ["quotes", "inquiries"].includes(k),
    finance = financePages.includes(k),
    clients = canViewOtherServices(u);
  if (
    (sales && !clients) ||
    (finance && !financeAccess(u)) ||
    (![
      "services",
      "notifications",
      "tasks",
      "allocation",
      "employees",
      "workload",
      "search",
      "calendar",
      "schedule",
      "documents",
    ].includes(k) &&
      !sales &&
      !finance)
  )
    notFound();
  const q = sp.q?.trim().toLowerCase() || "",
    today = todayIso(),
    until = addDaysIso(today, 3),
    [opts, jobs, tasks, records, people, access] = await Promise.all([
      formOptions(u, lang),
      portfolio(u),
      loadVisibleTasks(u),
      db.select().from(t.records),
      db.select().from(t.staff),
      db.select().from(t.departmentAccess),
    ]);
  tasks.sort(byDue);
  const rows = records.filter((r) => (r.jobId ? jobs.some((j) => j.id === r.jobId) : clients));
  const match = (...parts: unknown[]) =>
    parts.join(" ").toLowerCase().includes(q);
  const found = jobs.filter((j) =>
    match(
      j.code,
      j.title,
      j.vesselName,
      j.port,
      j.note,
      opts.customers.find((c) => c.id === j.customerId)?.name,
    ),
  );
  const filtered = tasks.filter(
    (x) =>
      match(
        x.title,
        x.description,
        opts.users.find((a) => a.id === x.assigneeId)?.name,
        opts.jobs.find((a) => a.id === x.jobId)?.name,
      ) &&
      (!sp.id || x.id === sp.id) &&
      (!sp.owner || x.assigneeId === sp.owner) &&
      (!sp.dept || x.departmentId === sp.dept) &&
      (!sp.state ||
        x.status === sp.state ||
        (sp.state === "open" && x.status !== "DONE") ||
        (sp.state === "late" &&
          x.status !== "DONE" &&
          x.dueDate &&
          x.dueDate < today) ||
        (sp.state === "free" && !x.assigneeId && x.status !== "DONE")) &&
      (k !== "notifications" ||
        (x.assigneeId === u.id &&
          x.status !== "DONE" &&
          x.dueDate &&
          x.dueDate <= until)),
  );
  const month = /^20\d\d-(0[1-9]|1[012])$/.test(sp.month)
    ? sp.month
    : today.slice(0, 7);
  return (
    <div className="stack">
      <div className="row">
        <h1 className="h1">{name(k)}</h1>
        {["tasks", "calendar", "allocation"].includes(k) && (
          <TaskFormButton lang={lang} options={opts} label={tr("task.add")} />
        )}
      </div>
      {["tasks", "allocation", "search", "documents"].includes(k) && (
        <form className="flex flex-wrap gap-2">
          <input
            className="input max-w-xs"
            name="q"
            placeholder={tr("c.search")}
            defaultValue={q}
          />
          {["tasks", "allocation"].includes(k) && (
            <>
              <select
                className="input w-auto"
                defaultValue={sp.state}
                name="state"
              >
                <option value="">{tr("job.status")}</option>
                <option value="open">{vi ? "Chưa xong" : "Pending"}</option>
                <option value="late">{tr("task.overdue")}</option>
                <option value="free">{tr("c.unassigned")}</option>
                {(["TODO", "IN_PROGRESS", "REVIEW", "DONE"] as const).map(
                  (s) => (
                    <option key={s} value={s}>
                      {tr(`ts.${s}`)}
                    </option>
                  ),
                )}
              </select>
              <select
                className="input w-auto"
                name="dept"
                defaultValue={sp.dept}
              >
                <option value="">{tr("job.dept")}</option>
                {opts.departments.map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.name}
                  </option>
                ))}
              </select>
            </>
          )}
          <button className="btn">{tr("c.filter")}</button>
        </form>
      )}
      {(finance || sales || k === "documents") && (
        <Ledger
          jobs={jobs}
          rows={
            finance
              ? rows
              : rows.filter((r) =>
                  match(
                    r.title,
                    r.note,
                    jobs.find((j) => j.id === r.jobId)?.code,
                  ),
                )
          }
          lang={lang}
          u={u}
          page={k}
        />
      )}
      {k === "services" && (
        <div className="grid gap-4 sm:grid-cols-2">
          {codes
            .filter((c) => canByCode(u, services[c], "VIEW"))
            .map((c) => (
              <Link
                key={c}
                className="card row hover:border-sky-500"
                href={serviceHref(c)}
              >
                <span>
                  {serviceName(c, lang)} · {c}
                </span>
                <b>
                  {jobs.filter((j) => j.service === c && active(j)).length} ↗
                </b>
              </Link>
            ))}
        </div>
      )}
      {["schedule", "calendar"].includes(k) && (
        <Month
          month={month}
          vi={vi}
          items={
            k === "calendar"
              ? tasks.map((x) => ({
                  title: x.title,
                  date: x.dueDate,
                  href: "/tasks?id=" + x.id,
                }))
              : jobs.filter(active).flatMap((j) =>
                  [j.eta, j.etd].map((date, i) => ({
                    title: j.code + " · " + (i ? "ETD" : "ETA") + " " + j.title,
                    date,
                    href: "/jobs/" + j.id,
                  })),
                )
          }
        />
      )}
      {["search", "allocation"].includes(k) && (
        <section className="card stack">
          <h2 className="section-title">
            {name("jobs")} · {found.length}
          </h2>
          {found.map((j) => (
            <div key={j.id} className="row text-sm">
              <Link className="link" href={"/jobs/" + j.id}>
                {j.code} · {j.title}
              </Link>
              {opts.users.find((x) => x.id === j.assigneeId)?.name ||
                tr("c.unassigned")}
              {k === "allocation" && canEditJobDept(u, j.departmentId) && (
                <JobFormButton
                  {...opts}
                  lang={lang}
                  job={j}
                  master={jobs.find((p) => p.id === j.masterId)}
                  label={tr("c.edit")}
                  className="btn btn-sm"
                />
              )}
            </div>
          ))}
        </section>
      )}
      {k === "search" && (
        <section className="card stack">
          {clients &&
            (await db
                                    .select()
                                    .from(t.customers))
              .filter(
                (c) =>
                  !c.hidden &&
                  match(c.code, c.name, c.shortName, c.address, c.contact),
              )
              .map((c) => (
                <Link
                  key={c.id}
                  className="link block"
                  href={"/customers/" + c.id}
                >
                  {c.name}
                </Link>
              ))}
          {opts.users
            .filter((a) => match(a.name))
            .map((a) => (
              <Link key={a.id} href="/employees" className="link block">
                {a.name}
              </Link>
            ))}
          {rows
            .filter(
              (r) =>
                match(r.title, r.note) &&
                (r.kind === "document" ||
                  (["quote", "inquiry"].includes(r.kind)
                    ? clients
                    : financeAccess(u))),
            )
            .map((r) => (
              <Link
                className="link block"
                key={r.id}
                href={
                  (
                    {
                      document: "/documents",
                      quote: "/quotes",
                      inquiry: "/inquiries",
                    } as Record<string, string>
                  )[r.kind] || "/finance"
                }
              >
                {r.title}
              </Link>
            ))}
        </section>
      )}
      {["search", "allocation", "tasks", "notifications"].includes(k) && (
        <section className="card stack">
          <h2 className="section-title">
            {name("tasks")} · {filtered.length}
          </h2>
          <TaskList lang={lang} tasks={filtered} today={today} options={opts} />
        </section>
      )}
      {["workload", "employees"].includes(k) && (
        <div className="grid gap-4 xl:grid-cols-2">
          {opts.users.map((a) => {
            const profile = people.find((p) => p.id === a.id),
              cap = profile?.capacity ?? 10,
              assigned = tasks.filter(
                (x) => x.assigneeId === a.id && x.status !== "DONE",
              ),
              late = assigned.filter(
                (x) => x.dueDate && x.dueDate < today,
              ).length;
            return (
              <section className="card stack" key={a.id}>
                <div className="row">
                  <b>{a.name}</b>
                  <span className="muted">
                    {profile?.away && profile.away >= today
                      ? (vi ? "Vắng đến " : "Away until ") +
                        fmtDate(profile.away)
                      : vi
                        ? "Có mặt"
                        : "Available"}
                  </span>
                </div>
                <p className="muted">
                  {opts.departments
                    .filter((d) =>
                      access.some(
                        (r) =>
                          r.userId === a.id &&
                          r.level !== "NONE" &&
                          r.departmentId === d.id,
                      ),
                    )
                    .map((d) => d.name)
                    .join(" · ")}{" "}
                  {profile?.responsibility}{" "}
                  {profile?.manager &&
                    " → " +
                      opts.users.find((x) => x.id === profile.manager)?.name}
                </p>
                <div className="row text-sm">
                  <Link
                    className="link"
                    href={"/tasks?state=open&owner=" + a.id}
                  >
                    {tr("job.tasks")} · {assigned.length}/{cap}
                  </Link>
                  <span>
                    {tr("job.title")} ·{" "}
                    {
                      jobs.filter((j) => active(j) && j.assigneeId === a.id)
                        .length
                    }
                  </span>
                  <span className={late ? "text-rose-600" : ""}>
                    {tr("task.overdue")} · {late}
                  </span>
                </div>
                <progress
                  className="w-full accent-sky-600"
                  max={cap}
                  value={assigned.length}
                />
                {k === "employees" && approver(u) && (
                  <details>
                    <summary className="link cursor-pointer">
                      {tr("c.edit")}
                    </summary>
                    <form
                      action={saveStaff}
                      className="grid gap-2 pt-2 sm:grid-cols-2"
                    >
                      <input type="hidden" name="id" value={a.id} />
                      <input
                        className="input"
                        name="responsibility"
                        placeholder={vi ? "Trách nhiệm" : "Responsibilities"}
                        defaultValue={profile?.responsibility || ""}
                      />
                      <select
                        className="input"
                        name="manager"
                        defaultValue={profile?.manager || ""}
                      >
                        <option value="">
                          {vi ? "Báo cáo cho" : "Reports to"}
                        </option>
                        {opts.users
                          .filter((x) => x.id !== a.id)
                          .map((x) => (
                            <option key={x.id} value={x.id}>
                              {x.name}
                            </option>
                          ))}
                      </select>
                      <label>
                        {vi ? "Số nhiệm vụ tối đa" : "Task capacity"}
                        <input
                          name="capacity"
                          type="number"
                          min="1"
                          className="input"
                          defaultValue={cap}
                        />
                      </label>
                      <label>
                        {vi ? "Vắng đến" : "Away until"}
                        <input
                          className="input"
                          name="away"
                          type="date"
                          defaultValue={profile?.away || ""}
                        />
                      </label>
                      <button className="btn">{tr("c.save")}</button>
                    </form>
                  </details>
                )}
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}
