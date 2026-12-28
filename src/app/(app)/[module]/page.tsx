import { notFound, redirect } from "next/navigation";
import Link from "next/link";
import { db, t } from "@/db";
import {
  requireUser,
  canByCode,
  canViewOtherServices,
} from "@/lib/auth";
import { getT } from "@/lib/i18n-server";
import { portfolio, financeAccess, approver } from "@/lib/portfolio";
import {
  active,
  label,
  codes,
  serviceName,
  services,
  serviceHref,
} from "@/lib/workspace";
import { loadVisibleTasks, byDue } from "@/lib/taskQueries";
import { formOptions } from "@/lib/options";
import { runs } from "@/lib/today";
import { todayIso, addDaysIso, fmtDate } from "@/lib/format";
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
  const clients = canViewOtherServices(u);
  // the old task pages are now views of one page
  if (k === "my-tasks") redirect("/tasks" + (sp.done ? "?who=mine&state=any" : ""));
  if (k === "board") redirect(`/tasks?view=board&who=${sp.who === "me" ? "mine" : "all"}${sp.dept ? "&dept=" + encodeURIComponent(sp.dept) : ""}`);
  if (k === "calendar") redirect("/tasks?view=calendar&who=all");
  if (
    ![
      "services",
      "notifications",
      "employees",
      "workload",
      "search",
      "schedule",
      "documents",
    ].includes(k)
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
      </div>
      {["search", "documents"].includes(k) && (
        <form className="flex flex-wrap gap-2">
          <input
            className="input max-w-xs"
            name="q"
            placeholder={tr("c.search")}
            defaultValue={q}
          />
          <button className="btn">{tr("c.filter")}</button>
        </form>
      )}
      {k === "documents" && (
        <Ledger
          jobs={jobs}
          rows={
            rows.filter((r) =>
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
                  {jobs.filter((j) => runs(j, c) && active(j)).length} ↗
                </b>
              </Link>
            ))}
        </div>
      )}
      {k === "schedule" && (
        <Month
          month={month}
          vi={vi}
          items={
            jobs.filter(active).flatMap((j) =>
                  [j.eta, j.etd].map((date, i) => ({
                    title: j.code + " · " + (i ? "ETD" : "ETA") + " " + j.title,
                    date,
                    href: "/jobs/" + j.id,
                  })),
                )
          }
        />
      )}
      {k === "search" && (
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
                !["quote", "inquiry"].includes(r.kind) &&
                (r.kind === "document" || (r.jobId && financeAccess(u))),
            )
            .map((r) => (
              <Link
                className="link block"
                key={r.id}
                href={
                  r.kind === "document"
                    ? "/documents"
                    : ({ invoice: "/receivable", expense: "/payable" } as Record<string, string>)[r.kind] ?? "/transactions"
                }
              >
                {r.title}
              </Link>
            ))}
        </section>
      )}
      {["search", "notifications"].includes(k) && (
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
                        {vi ? "Số công việc tối đa" : "Task capacity"}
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
