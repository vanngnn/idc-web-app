import Link from "next/link";
import {
  BriefcaseBusiness,
  Users,
  ListChecks,
  ClockAlert,
  ChartNoAxesCombined,
  Wallet,
  ArrowUpRight,
} from "lucide-react";
import { db, t } from "@/db";
import { getT } from "@/lib/i18n-server";
import { requireUser, canByCode, canViewOtherServices } from "@/lib/auth";
import {
  portfolio,
  financeAccess,
  money,
  totals,
  balance,
} from "@/lib/portfolio";
import { codes, serviceName, services, active, label,
  serviceHref,
} from "@/lib/workspace";
import { todayIso, fmtDate } from "@/lib/format";
import { loadVisibleTasks } from "@/lib/taskQueries";
import { TaskFormButton } from "@/components/TaskForm";
import { formOptions } from "@/lib/options";
import { nextJobCode } from "@/lib/numbering";
export default async function Dashboard() {
  const u = await requireUser(),
    { lang, t: tr } = await getT(),
    l = (vi: string, en: string) => (lang === "vi" ? vi : en),
    [opts, jobs, visible, records] = await Promise.all([
      formOptions(u, lang),
      portfolio(u),
      loadVisibleTasks(u),
      db.select().from(t.records),
    ]);
  const running = jobs.filter(active),
    masters = running.filter((j) => !j.masterId),
    tasks = visible.filter((x) => x.status !== "DONE"),
    today = todayIso(),
    clients = canViewOtherServices(u),
    finance = financeAccess(u);
  const rows = records.filter((r) => !r.jobId || jobs.some((j) => j.id === r.jobId)),
    late = tasks.filter((x) => x.dueDate && x.dueDate < today).length;
  const months = Array.from({ length: 4 }, (_, i) => {
    const now = new Date(),
      d = new Date(now.getFullYear(), now.getMonth() - 3 + i, 1);
    return {
      name: d.toLocaleString(lang === "vi" ? "vi-VN" : "en", {
        month: "short",
      }),
      ...totals(
        rows.filter(
          (r) =>
            r.createdAt.getFullYear() === d.getFullYear() &&
            r.createdAt.getMonth() === d.getMonth(),
        ),
      ),
    };
  });
  const max = Math.max(1, ...months.flatMap((m) => [m.revenue, m.cost]));
  const revenue = l("Doanh thu", "Revenue"),
    cost = label(lang, "expenses");
  const stats = [
    {
      name: l("Công việc đang mở", "Active jobs"),
      n: masters.length,
      href: "/jobs?status=active",
      Icon: BriefcaseBusiness,
    },
    ...(clients
      ? [
          {
            name: l("Khách hàng hiện hoạt", "Active clients"),
            n: opts.customers.length,
            href: "/customers",
            Icon: Users,
          },
        ]
      : []),
    {
      name: l("Nhiệm vụ chưa xong", "Pending tasks"),
      n: tasks.length,
      href: "/tasks?state=open",
      Icon: ListChecks,
    },
    {
      name: l("Nhiệm vụ quá hạn", "Overdue tasks"),
      n: late,
      href: "/tasks?state=late",
      Icon: ClockAlert,
    },
    ...(finance
      ? [
          {
            name: l("Doanh thu tháng", "Monthly revenue"),
            n: money(months[3].revenue),
            href: "",
            Icon: ChartNoAxesCombined,
          },
          {
            name: label(lang, "receivable"),
            n: money(totals(rows).receivable),
            href: "",
            Icon: Wallet,
          },
        ]
      : []),
  ];
  const attention = [
    [tr("task.overdue"), late, "/tasks?state=late"],
    [
      tr("c.unassigned"),
      tasks.filter((x) => !x.assigneeId).length,
      "/tasks?state=free",
    ],
    ...(finance
      ? [
          [
            l("Hóa đơn quá hạn", "Overdue invoices"),
            rows.filter(
              (r) =>
                r.kind === "invoice" &&
                r.state === "issued" &&
                r.date &&
                r.date < today &&
                balance(r, rows) > 0,
            ).length,
            "",
          ],
        ]
      : []),
  ];
  const upcoming = running
    .filter((j) => j.eta && j.eta >= today)
    .sort((a, b) => a.eta!.localeCompare(b.eta!))
    .slice(0, 6);
  return (
    <div className="space-y-5">
      <header className="row">
        <div>
          <h1 className="h1">
            {l("Tổng quan doanh nghiệp", "Business overview")}
          </h1>
          <p className="muted mt-1">Indochina Shipping · {fmtDate(today)}</p>
        </div>
        <div className="flex gap-2">
          <TaskFormButton lang={lang} options={opts} label={tr("task.add")} />
        </div>
      </header>
      <div
        className={`grid grid-cols-2 gap-3 ${stats.length === 6 ? "xl:grid-cols-3" : "xl:grid-cols-4"}`}
      >
        {stats.map(({ name, n, href, Icon }) => {
          const body = (
            <>
              <div className="row muted">
                {name}
                <Icon size={17} />
              </div>
              <div
                className={`mt-2 break-words text-xl font-semibold tracking-tight lg:text-2xl ${Icon === ClockAlert && late ? "text-rose-600" : ""}`}
              >
                {n}
              </div>
            </>
          );
          return href ? (
            <Link
              href={href}
              key={name}
              className="card !p-4 transition hover:border-sky-400"
            >
              {body}
            </Link>
          ) : (
            <div key={name} className="card !p-4">
              {body}
            </div>
          );
        })}
      </div>
      <div className="grid gap-4 xl:grid-cols-2">
        <section className="card stack">
          <h2 className="section-title">
            {l("Dịch vụ đang thực hiện", "Active jobs by service")}
          </h2>
          {codes.map((c, i) => {
            if (!canByCode(u, services[c], "VIEW")) return null;
            const n = running.filter((j) => j.service === c).length;
            return (
              <Link
                key={c}
                href={serviceHref(c) + "?status=active"}
                className="grid grid-cols-[110px_1fr_26px] items-center gap-3 text-sm"
              >
                <span>{serviceName(c, lang)}</span>
                <div className="h-3 rounded bg-slate-100 dark:bg-slate-800">
                  <div
                    className="h-full rounded"
                    style={{
                      background: ["#255884", "#5193bc", "#409886", "#c3934e"][
                        i
                      ],
                      width:
                        (100 * n) /
                          Math.max(
                            1,
                            ...codes.map(
                              (code) =>
                                running.filter((j) => j.service === code)
                                  .length,
                            ),
                          ) +
                        "%",
                    }}
                  />
                </div>
                <b>{n}</b>
              </Link>
            );
          })}
        </section>
        <section className="card stack">
          <h2 className="section-title">
            {l("Cần chú ý", "Requires attention")}
          </h2>
          {attention.map(([name, n, href]) => {
            const body = (
              <>
                {name}
                <span
                  className={`pill ${n ? "bg-amber-100 text-amber-900" : "bg-slate-100 text-slate-600"}`}
                >
                  {n}
                </span>
              </>
            );
            return href ? (
              <Link
                key={name}
                href={String(href)}
                className="row text-sm hover:underline"
              >
                {body}
              </Link>
            ) : (
              <div key={name} className="row text-sm">
                {body}
              </div>
            );
          })}
        </section>
        {finance && (
          <section className="card">
            <h2 className="section-title">
              {l("Doanh thu và chi phí", "Revenue and expenses")}
            </h2>
            <div className="mt-4 grid grid-cols-4 gap-3">
              {months.map((m) => (
                <div key={m.name} className="text-center text-xs">
                  <div className="mb-2 flex h-40 items-end justify-center gap-1 border-b bg-[repeating-linear-gradient(to_top,transparent_0px,transparent_39px,#94a3b833_40px)]">
                    {[m.revenue, m.cost].map((n, i) => (
                      <div
                        key={i}
                        title={
                          m.name + " · " + (i ? cost : revenue) + " " + money(n)
                        }
                        className={`w-1/3 rounded-t ${i ? "bg-teal-600" : "bg-blue-600"}`}
                        style={{ height: (100 * n) / max + "%" }}
                      />
                    ))}
                  </div>
                  {m.name}
                </div>
              ))}
            </div>
            <div className="mt-4 flex justify-center gap-5 text-xs">
              <span className="text-blue-500">● {revenue}</span>
              <span className="text-teal-600">● {cost}</span>
            </div>
          </section>
        )}
        <section className="card stack">
          <Link href="/schedule" className="row section-title">
            {l("Nghiệp vụ sắp tới", "Upcoming operations")}
            <ArrowUpRight size={16} />
          </Link>
          {upcoming.map((j) => (
            <Link key={j.id} className="row text-sm" href={"/jobs/" + j.id}>
              {j.code} · {j.title}
              <span className="muted">{fmtDate(j.eta)}</span>
            </Link>
          ))}
          {!upcoming.length && <p className="muted">{tr("c.empty")}</p>}
        </section>
      </div>
    </div>
  );
}
