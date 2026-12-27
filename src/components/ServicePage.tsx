import { jobPath } from "@/lib/jobPath";
import Link from "next/link";
import { LayoutGrid, Rows3 } from "lucide-react";
import { requireUser, canByCode } from "@/lib/auth";
import { getT } from "@/lib/i18n-server";
import { fmtDate, todayIso } from "@/lib/format";
import { tripTodo } from "@/lib/tripTodo";
import { formOptions } from "@/lib/options";
import { portfolio, type Job } from "@/lib/portfolio";
import { loadVisibleTasks } from "@/lib/taskQueries";
import {
  active,
  detailValues,
  itemsOf,
  type Item,
  type ItemService,
  label,
  serviceHref,
  serviceName,
  services,
  hasAgency,
  agencyCreatedAt,
  type Service,
} from "@/lib/workspace";
import { JobStatusBadge } from "./Badges";
import { CreatedFilters, FilterButtons, FilterField, filterGrid } from "./CreatedFilters";
import { createdIn, fmtDay, parseSort, sortByCreated } from "@/lib/dates";

export type ServiceFilters = Record<string, string | undefined>;

type Ctx = {
  all: Job[];
  customer: (id: string) => string;
  user: (id: string | null) => string;
  taskCount: (jobId: string) => number;
  vi: boolean;
};

type Column = {
  head: [string, string];
  cell: (j: Job, v: Record<string, string>, c: Ctx) => React.ReactNode;
  className?: string;
};

type FilterDef =
  | { key: string; kind: "text"; label: [string, string] }
  | { key: string; kind: "month"; label: [string, string] }
  | { key: string; kind: "select"; label: [string, string]; options: (jobs: Job[], c: Ctx) => { id: string; name: string }[] };

type Config = {
  subtitle: [string, string];
  empty: [string, string];
  columns: Column[];
  filters: FilterDef[];
  /** value of a filter key for a job (used by text/month/select filters) */
  value: (key: string, j: Job, v: Record<string, string>) => string | string[] | null | undefined;
};

const ref: Column = {
  head: ["REF", "REF"],
  cell: (j, _v, c) => (
    <Link className="link whitespace-nowrap font-semibold" href={jobPath(j, c.all, true)}>
      {j.code}
    </Link>
  ),
};
const masterCol: Column = {
  head: ["AGY gốc", "Master AGY"],
  cell: (j, _v, c) => {
    const m = c.all.find((x) => x.id === j.masterId);
    return m ? (
      <Link className="link whitespace-nowrap" href={jobPath(m, c.all)}>
        {m.code}
      </Link>
    ) : (
      "—"
    );
  },
};
const vessel: Column = { head: ["Tàu", "Vessel"], cell: (j) => <span className="whitespace-nowrap font-medium">{j.vesselName || "—"}</span> };
const client: Column = { head: ["Khách hàng", "Client"], cell: (j, _v, c) => c.customer(j.customerId) };
const tasksCol: Column = { head: ["Task", "Tasks"], cell: (j, _v, c) => c.taskCount(j.id), className: "text-right tabular-nums" };
const detail = (key: string, head: [string, string], date = false): Column => ({
  head,
  cell: (_j, v) => (date ? fmtDate(v[key]) : v[key]) || "—",
  className: date ? "whitespace-nowrap" : undefined,
});
const person = (head: [string, string]): Column => ({ head, cell: (j, _v, c) => c.user(j.assigneeId) });

// ----- filter option builders -----
const yearOpts = (jobs: Job[]) =>
  [...new Set(jobs.map((j) => j.code.match(/(\d{2})-\d+$/)?.[1]).filter(Boolean))]
    .sort()
    .reverse()
    .map((yy) => ({ id: "20" + yy, name: "20" + yy }));
const masterOpts = (jobs: Job[], c: Ctx) =>
  [...new Set(jobs.map((j) => j.masterId).filter(Boolean))]
    .map((id) => c.all.find((x) => x.id === id))
    .filter((m): m is Job => !!m)
    .sort((a, b) => b.code.localeCompare(a.code))
    .map((m) => ({ id: m.id, name: `${m.code} — ${m.vesselName || m.title}` }));
const clientOpts = (jobs: Job[], c: Ctx) =>
  [...new Set(jobs.map((j) => j.customerId))]
    .map((id) => ({ id, name: c.customer(id) }))
    .sort((a, b) => a.name.localeCompare(b.name));
const userOpts = (jobs: Job[], c: Ctx) =>
  [...new Set(jobs.map((j) => j.assigneeId).filter((x): x is string => !!x))]
    .map((id) => ({ id, name: c.user(id) }))
    .sort((a, b) => a.name.localeCompare(b.name));
/** Values of one column across every line of the DN / SPP item lists. */
const itemValues = (service: ItemService, key: keyof Item, v: Record<string, string>) =>
  itemsOf(service, v).map((x) => x[key]).filter(Boolean);
const itemOpts = (service: ItemService, key: keyof Item) => (jobs: Job[]) =>
  [...new Set(jobs.flatMap((j) => itemValues(service, key, detailValues(j.instructions))))]
    .sort((a, b) => a.localeCompare(b))
    .map((x) => ({ id: x, name: x }));

const common = {
  year: { key: "year", kind: "select", label: ["Năm", "Year"], options: yearOpts } as FilterDef,
  master: { key: "master", kind: "select", label: ["AGY gốc", "Master AGY"], options: masterOpts } as FilterDef,
  client: { key: "client", kind: "select", label: ["Khách hàng", "Client"], options: clientOpts } as FilterDef,
  vessel: { key: "vessel", kind: "text", label: ["Tàu", "Vessel"] } as FilterDef,
};

const baseValue = (key: string, j: Job) =>
  ({
    year: "20" + (j.code.match(/(\d{2})-\d+$/)?.[1] ?? ""),
    master: j.masterId,
    client: j.customerId,
    vessel: j.vesselName,
    person: j.assigneeId,
    status: j.status,
  })[key];

const CONFIG: Record<Service, Config> = {
  AGY: {
    subtitle: ["Quản lý hồ sơ đại lý tàu", "Manage agency jobs"],
    empty: ["Chưa có hồ sơ đại lý tàu nào", "No agency jobs yet"],
    columns: [
      { ...ref, head: ["AGY REF", "AGY REF"] },
      vessel,
      client,
      { head: ["Cảng", "Port"], cell: (j) => j.port || "—" },
      { head: ["ETA", "ETA"], cell: (j) => fmtDate(j.eta) || "—", className: "whitespace-nowrap" },
      { head: ["ETD", "ETD"], cell: (j) => fmtDate(j.etd) || "—", className: "whitespace-nowrap" },
      person(["Đại lý phụ trách", "Agent"]),
      {
        head: ["Dịch vụ liên kết", "Linked Services"],
        cell: (j, _v, c) => {
          const kids = c.all.filter((x) => x.masterId === j.id);
          return kids.length ? (
            <div className="flex flex-wrap gap-1">
              {kids.map((k) => (
                <Link key={k.id} href={jobPath(k, c.all)} title={k.code} className="pill bg-sky-100 text-sky-900 dark:bg-sky-950 dark:text-sky-200">
                  {k.service}
                </Link>
              ))}
            </div>
          ) : (
            "—"
          );
        },
      },
      tasksCol,
    ],
    filters: [
      common.year,
      common.client,
      common.vessel,
      { key: "port", kind: "text", label: ["Cảng", "Port"] },
      { key: "arrival", kind: "month", label: ["Tháng đến", "Arrival month"] },
      { key: "departure", kind: "month", label: ["Tháng rời", "Departure month"] },
      { key: "person", kind: "select", label: ["Đại lý phụ trách", "Agent"], options: userOpts },
    ],
    value: (key, j) => ({ port: j.port, arrival: j.eta, departure: j.etd })[key] ?? baseValue(key, j),
  },
  CC: {
    subtitle: ["Quản lý hồ sơ thay thuyền viên", "Manage crew change records"],
    empty: ["Chưa có hồ sơ thay thuyền viên nào", "No crew change records yet"],
    columns: [
      { ...ref, head: ["CC REF", "CC REF"] },
      masterCol,
      vessel,
      client,
      { ...detail("on", ["Lên tàu", "Crew On"]), className: "text-right tabular-nums" },
      { ...detail("off", ["Rời tàu", "Crew Off"]), className: "text-right tabular-nums" },
      {
        head: ["Ngày thay thuyền viên", "Crew Change Date"],
        cell: (j, v) => fmtDate(v.date || j.eta) || "—",
        className: "whitespace-nowrap",
      },
      person(["Điều phối", "Coordinator"]),
      tasksCol,
    ],
    filters: [
      common.year,
      common.master,
      common.client,
      common.vessel,
      { key: "date", kind: "month", label: ["Tháng thay thuyền viên", "Crew change month"] },
      { key: "person", kind: "select", label: ["Điều phối", "Coordinator"], options: userOpts },
    ],
    value: (key, j, v) => (key === "date" ? v.date || j.eta : baseValue(key, j)),
  },
  DN: {
    subtitle: ["Quản lý hồ sơ chèn lót", "Manage dunnage service records"],
    empty: ["Chưa có hồ sơ chèn lót nào", "No dunnage records yet"],
    columns: [
      { ...ref, head: ["DN REF", "DN REF"] },
      masterCol,
      vessel,
      client,
      detail("material", ["Vật liệu", "Material"]),
      detail("quantity", ["Khối lượng", "Quantity"]),
      detail("supplier", ["Nhà cung cấp", "Supplier"]),
      detail("delivery", ["Ngày giao", "Delivery Date"], true),
      person(["Phụ trách", "Assignee"]),
      tasksCol,
    ],
    filters: [
      common.year,
      common.master,
      common.client,
      { key: "material", kind: "select", label: ["Loại vật liệu", "Material type"], options: itemOpts("DN", "name") },
      { key: "supplier", kind: "select", label: ["Nhà cung cấp", "Supplier"], options: itemOpts("DN", "supplier") },
      { key: "delivery", kind: "month", label: ["Tháng giao", "Delivery month"] },
      { key: "person", kind: "select", label: ["Phụ trách", "Assignee"], options: userOpts },
    ],
    value: (key, j, v) => 
      key === "material"
        ? itemValues("DN", "name", v)
        : key === "supplier"
          ? itemValues("DN", "supplier", v)
          : key === "delivery"
            ? v.delivery
            : baseValue(key, j),
  },
  SPP: {
    subtitle: ["Quản lý hồ sơ phụ tùng", "Manage spare parts records"],
    empty: ["Chưa có hồ sơ phụ tùng nào", "No spare parts records yet"],
    columns: [
      { ...ref, head: ["SPP REF", "SPP REF"] },
      masterCol,
      vessel,
      client,
      detail("parts", ["Mô tả phụ tùng", "Part Description"]),
      detail("quantity", ["Số lượng", "Quantity"]),
      detail("vendor", ["Nhà cung cấp", "Supplier"]),
      detail("delivery", ["Ngày giao", "Delivery Date"], true),
      person(["Phụ trách", "Assignee"]),
      tasksCol,
    ],
    filters: [
      common.year,
      common.master,
      common.client,
      { key: "partType", kind: "select", label: ["Loại phụ tùng", "Part type"], options: itemOpts("SPP", "type") },
      { key: "vendor", kind: "select", label: ["Nhà cung cấp", "Supplier"], options: itemOpts("SPP", "supplier") },
      { key: "delivery", kind: "month", label: ["Tháng giao", "Delivery month"] },
      { key: "person", kind: "select", label: ["Phụ trách", "Assignee"], options: userOpts },
    ],
    value: (key, j, v) => 
      key === "partType"
        ? itemValues("SPP", "type", v)
        : key === "vendor"
          ? itemValues("SPP", "supplier", v)
          : key === "delivery"
            ? v.delivery
            : baseValue(key, j),
  },
};

/** Dedicated page for one service (Agency, Crew Change, Dunnage or Spare Parts). */
export async function ServicePage({ service, sp }: { service: Service; sp: ServiceFilters }) {
  const u = await requireUser();
  const { lang, t } = await getT();
  const vi = lang === "vi";
  const l = (pair: [string, string]) => (vi ? pair[0] : pair[1]);
  let cfg = CONFIG[service];

  if (!canByCode(u, services[service], "VIEW")) return <p className="error">{t("c.noPermission")}</p>;

  const [opts, all, tasks] = await Promise.all([
    formOptions(u, lang),
    portfolio(u),
    loadVisibleTasks(u),
  ]);
  const ctx: Ctx = {
    all,
    vi,
    customer: (id) =>
      id === "pending-client"
        ? vi
          ? "Chưa gán khách"
          : "No client yet"
        : opts.customers.find((c) => c.id === id)?.name || "—",
    user: (id) => (id ? opts.users.find((x) => x.id === id)?.name.split(" (")[0] : null) || "—",
    taskCount: (id) => tasks.filter((x) => x.jobId === id).length,
  };

  // Agency lists master jobs where the Agency service was requested; the others list their own records.
  const mine = service === "AGY" ? all.filter(hasAgency) : all.filter((j) => j.service === service);
  const q = sp.q?.trim().toLowerCase() || "";
  const filters: FilterDef[] = [...cfg.filters, { key: "status", kind: "select", label: ["Trạng thái", "Status"], options: () => [] }];

  // each record's own creation time (the Agency service's, if it was added after the master)
  const createdOf = (j: Job) => (service === "AGY" ? agencyCreatedAt(j) : j.createdAt);
  // reached from "Cần xử lý" on the overview: only the jobs whose Trip Account needs work
  const todo = service === "AGY" && (sp.todo === "trip" || sp.todo === "invoices") ? sp.todo : "";
  const work = todo ? await tripTodo(u, all, todayIso()) : null;
  if (work)
    cfg = {
      ...cfg,
      columns: [
        cfg.columns[0],
        {
          head: ["Cần xử lý", "To do"],
          cell: (j) => (
            <Link className="link whitespace-nowrap" href={jobPath(j, all, true) + "?tab=invoices"}>
              {todo === "trip" ? (vi ? "Lập Trip Account" : "Prepare Trip Account") : vi ? `${work.check.get(j.id)} hóa đơn` : `${work.check.get(j.id)} to check`}
            </Link>
          ),
        },
        ...cfg.columns.slice(1),
      ],
    };
  const matched = mine.filter((j) => {
    if (work && !(todo === "trip" ? work.none.has(j.id) : work.check.has(j.id))) return false;
    const v = detailValues(j.instructions);
    if (q) {
      const master = all.find((m) => m.id === j.masterId)?.code;
      const hay = [j.code, j.title, j.vesselName, j.port, master, ...Object.values(v)].join(" ").toLowerCase();
      if (!hay.includes(q)) return false;
    }
    for (const f of filters) {
      const want = sp[f.key]?.trim();
      if (!want) continue;
      if (f.key === "status") {
        if (want === "active" ? !active(j) : j.status !== want) return false;
        continue;
      }
      const value = cfg.value(f.key, j, v);
      if (Array.isArray(value)) {
        if (!value.includes(want)) return false;
        continue;
      }
      const have = String(value ?? "");
      if (f.kind === "text" && !have.toLowerCase().includes(want.toLowerCase())) return false;
      if (f.kind === "month" && !have.startsWith(want)) return false;
      if (f.kind === "select" && have !== want) return false;
    }
    return true;
  });
  const rows = sortByCreated(
    matched.filter((j) => createdIn(createdOf(j), sp.from, sp.to)),
    parseSort(sp.sort),
    createdOf,
  );

  const stats: [string, number][] = [
    [vi ? "Tổng số hồ sơ" : "Total records", mine.length],
    [t("js.OPEN"), mine.filter((j) => j.status === "OPEN").length],
    [t("js.IN_PROGRESS"), mine.filter((j) => j.status === "IN_PROGRESS").length],
    [t("js.DONE"), mine.filter((j) => j.status === "DONE").length],
  ];

  const base = serviceHref(service);
  const filtered = Object.entries(sp).some(([k, v]) => v && k !== "tab" && k !== "view");
  const cards = service === "AGY" && sp.view === "cards";
  const viewHref = (v: string) => {
    const p = new URLSearchParams(Object.entries(sp).filter(([k, x]) => x && k !== "view") as [string, string][]);
    if (v === "cards") p.set("view", "cards");
    const qs = p.toString();
    return base + (qs ? "?" + qs : "");
  };

  return (
    <div className="space-y-5">
      <nav className="text-sm text-slate-500" aria-label="Breadcrumb">
        <Link href="/jobs" className="hover:underline">{label(lang, "operations")}</Link>
        {" / "}
        <Link href="/services" className="hover:underline">{label(lang, "services")}</Link>
        {" / "}
        <span className="text-slate-700 dark:text-slate-300">{serviceName(service, lang)}</span>
      </nav>

      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="h1">{serviceName(service, lang)}</h1>
          <p className="muted">{l(cfg.subtitle)}</p>
          <p className="mt-1 text-xs text-slate-500">
            {vi ? "Hồ sơ mới được tạo tại " : "New jobs are created in "}
            <Link href="/jobs" className="link">{label(lang, "jobs")}</Link>
            {vi
              ? " (+ Tạo AGY). Dịch vụ bổ sung được thêm từ hồ sơ AGY gốc."
              : " (+ Tạo AGY). Extra services are added from the master AGY job."}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {service === "AGY" && canByCode(u, "AGENCY", "VIEW") && (
            <Link className="btn" href="/agy">
              {vi ? "Sổ Trip Account" : "Trip Account ledger"}
            </Link>
          )}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {stats.map(([name, n]) => (
          <div key={name} className="card !p-4">
            <div className="text-sm text-slate-500">{name}</div>
            <div className="mt-1 text-2xl font-bold tabular-nums">{n}</div>
          </div>
        ))}
      </div>

      <form method="get" className="card space-y-3">
        {cards && <input type="hidden" name="view" value="cards" />}
        {todo && (
          <>
            <input type="hidden" name="todo" value={todo} />
            <p className="notice">
              {todo === "trip"
                ? vi ? "Đang xem: tàu đã rời hoặc hồ sơ đã xong nhưng chưa lập Trip Account." : "Showing: vessel sailed or job done, but no Trip Account yet."
                : vi ? "Đang xem: hồ sơ có hóa đơn cần kiểm tra." : "Showing: jobs with invoices to check."}{" "}
              <Link className="link" href={base}>{vi ? "Xem tất cả" : "Show all"}</Link>
            </p>
          </>
        )}
        <input
          name="q"
          defaultValue={sp.q}
          className="input"
          aria-label={vi ? "Tìm kiếm" : "Search"}
          placeholder={
            vi
              ? `Tìm ${service} ref${service === "AGY" ? "" : ", AGY ref"}, tàu…`
              : `Search ${service} ref${service === "AGY" ? "" : ", AGY ref"}, vessel…`
          }
        />
        <div className={filterGrid}>
          {filters.map((f) => {
            const name = l(f.label);
            if (f.kind === "text")
              return (
                <FilterField key={f.key} label={name}>
                  <input name={f.key} defaultValue={sp[f.key]} className="input" placeholder={vi ? "Tất cả" : "Any"} />
                </FilterField>
              );
            if (f.kind === "month")
              return (
                <FilterField key={f.key} label={name}>
                  <input type="month" name={f.key} defaultValue={sp[f.key]} className="input" />
                </FilterField>
              );
            const options =
              f.key === "status"
                ? [
                    { id: "active", name: vi ? "Đang mở" : "Active" },
                    ...(["OPEN", "IN_PROGRESS", "DONE", "CANCELLED"] as const).map((x) => ({ id: x, name: t(`js.${x}`) })),
                  ]
                : f.options(mine, ctx);
            return (
              <FilterField key={f.key} label={name}>
                <select name={f.key} defaultValue={sp[f.key] ?? ""} className="input">
                  <option value="">{vi ? "Tất cả" : "All"}</option>
                  {options.map((o) => (
                    <option key={o.id} value={o.id}>{o.name}</option>
                  ))}
                </select>
              </FilterField>
            );
          })}
          <CreatedFilters vi={vi} from={sp.from} to={sp.to} sort={sp.sort} />
          <FilterButtons
            vi={vi}
            filterLabel={t("c.filter")}
            resetHref={filtered ? (cards ? base + "?view=cards" : base) : undefined}
          />
        </div>
      </form>

      {service === "AGY" && (
        <div className="flex justify-end">
          <div className="inline-flex overflow-hidden rounded-lg border border-slate-300 text-sm dark:border-slate-700">
            <Link href={viewHref("table")} className={`flex items-center gap-1 px-3 py-1.5 ${cards ? "" : "bg-slate-900 text-white dark:bg-slate-700"}`}>
              <Rows3 size={14} /> {vi ? "Bảng" : "Table"}
            </Link>
            <Link href={viewHref("cards")} className={`flex items-center gap-1 px-3 py-1.5 ${cards ? "bg-slate-900 text-white dark:bg-slate-700" : ""}`}>
              <LayoutGrid size={14} /> {vi ? "Thẻ" : "Cards"}
            </Link>
          </div>
        </div>
      )}

      {cards ? (
        <>
          <div className="grid gap-4 md:grid-cols-2 2xl:grid-cols-3">
            {rows.map((j) => (
              <AgyCard key={j.id} j={j} ctx={ctx} lang={lang} tasks={tasks} />
            ))}
          </div>
          {!rows.length && (
            <p className="card muted p-10 text-center">
              {mine.length ? (vi ? "Không có hồ sơ khớp bộ lọc" : "No records match these filters") : l(cfg.empty)}
            </p>
          )}
          <p className="text-sm text-slate-500">
            {rows.length} {vi ? "hồ sơ" : rows.length === 1 ? "record" : "records"}
          </p>
        </>
      ) : (
      <div className="card overflow-x-auto !p-0">
          <table className="table">
            <thead>
              <tr>
                {cfg.columns.map((c) => (
                  <th key={c.head[1]} className={c.className?.includes("text-right") ? "text-right" : ""}>{l(c.head)}</th>
                ))}
                <th>{vi ? "Ngày tạo" : "Date created"}</th>
              <th>{vi ? "Trạng thái" : "Status"}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((j) => {
                const v = detailValues(j.instructions);
                return (
                  <tr key={j.id}>
                    {cfg.columns.map((c) => (
                      <td key={c.head[1]} className={c.className}>{c.cell(j, v, ctx)}</td>
                    ))}
                    <td className="whitespace-nowrap tabular-nums">{fmtDay(createdOf(j))}</td>
                  <td><JobStatusBadge lang={lang} status={j.status} /></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {!rows.length && (
            <p className="muted p-10 text-center">
              {mine.length ? (vi ? "Không có hồ sơ khớp bộ lọc" : "No records match these filters") : l(cfg.empty)}
            </p>
          )}
          <p className="border-t border-slate-200 px-4 py-3 text-sm text-slate-500 dark:border-slate-800">
            {rows.length} {vi ? "hồ sơ" : rows.length === 1 ? "record" : "records"}
            {rows.length !== mine.length && ` / ${mine.length}`}
          </p>
        </div>
      )}
    </div>
  );
}

const PILL: Record<string, string> = {
  CC: "bg-sky-100 text-sky-800 dark:bg-sky-950 dark:text-sky-300",
  DN: "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300",
  SPP: "bg-orange-100 text-orange-800 dark:bg-orange-950 dark:text-orange-300",
};

/** Populated AGY record card: vessel, client, ETA/ETD, linked services, agent, task progress. */
function AgyCard({
  j,
  ctx,
  lang,
  tasks,
}: {
  j: Job;
  ctx: Ctx;
  lang: "vi" | "en";
  tasks: { jobId: string | null; status: string }[];
}) {
  const vi = lang === "vi";
  const kids = ctx.all.filter((x) => x.masterId === j.id);
  const ids = [j.id, ...kids.map((k) => k.id)];
  const mine = tasks.filter((x) => x.jobId && ids.includes(x.jobId));
  const done = mine.filter((x) => x.status === "DONE").length;
  const pct = mine.length ? Math.round((done * 100) / mine.length) : 0;
  const agent = ctx.user(j.assigneeId);
  const initials = agent === "—" ? "?" : agent.split(/\s+/).map((w) => w[0]).slice(-2).join("").toUpperCase();
  const noClient = j.customerId === "pending-client";
  return (
    <article className="card flex flex-col gap-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <Link href={jobPath(j, ctx.all, true)} className="link text-sm font-semibold">{j.code}</Link>
          <h3 className="mt-0.5 truncate text-lg font-bold">{j.vesselName || j.title}</h3>
          <p className={`text-sm ${noClient ? "font-medium text-amber-600" : "text-slate-500"}`}>
            {[ctx.customer(j.customerId), j.port].filter((x) => x && x !== "—").join(" · ")}
          </p>
        </div>
        <JobStatusBadge lang={lang} status={j.status} />
      </div>
      <div className="grid grid-cols-2 gap-3 border-t border-slate-200 pt-3 dark:border-slate-700">
        <div>
          <div className="text-xs text-slate-500">ETA</div>
          <div className="font-semibold">{fmtDate(j.eta) || "—"}</div>
        </div>
        <div>
          <div className="text-xs text-slate-500">ETD</div>
          <div className="font-semibold">{fmtDate(j.etd) || "—"}</div>
        </div>
      </div>
      <div>
        <div className="mb-1 text-xs text-slate-500">{vi ? "Dịch vụ liên kết" : "Linked services"}</div>
        <div className="flex flex-wrap gap-1">
          {kids.length
            ? kids.map((k) => (
                <Link key={k.id} href={jobPath(k, ctx.all)} className={`pill ${PILL[k.service || ""] ?? "bg-slate-100"}`}>
                  {k.code}
                </Link>
              ))
            : <span className="text-sm text-slate-400">—</span>}
        </div>
      </div>
      <div className="mt-auto flex items-end justify-between gap-3">
        <div className="flex items-center gap-2">
          <span className="grid h-9 w-9 place-items-center rounded-full bg-slate-200 text-sm font-semibold text-slate-700 dark:bg-slate-700 dark:text-slate-200">
            {initials}
          </span>
          <div className="leading-tight">
            <div className="text-sm font-semibold">{agent === "—" ? (vi ? "Chưa chỉ định" : "Unassigned") : agent}</div>
            <div className="text-xs text-slate-500">{vi ? "Đại lý phụ trách" : "Agent"}</div>
          </div>
        </div>
        <div className="w-32 text-right">
          <div className="text-xs text-slate-500">Tasks · {done}/{mine.length}</div>
          <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700">
            <div className="h-full bg-emerald-500" style={{ width: pct + "%" }} />
          </div>
        </div>
      </div>
    </article>
  );
}
