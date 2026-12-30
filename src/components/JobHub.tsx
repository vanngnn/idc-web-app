import Link from "next/link";
import { balanceOf, tripAccountName } from "@/lib/agy";
import { withRemitted } from "@/lib/paymentsServer";
import { db, t } from "@/db";
import { and, desc, eq, isNull } from "drizzle-orm";
import { canByCode, canEditJobDept, type CurrentUser } from "@/lib/auth";
import { formOptions } from "@/lib/options";
import { translator, type Lang } from "@/lib/i18n";
import { todayIso, fmtDate, fmtDateTime } from "@/lib/format";
import { loadVisibleTasks, byDue } from "@/lib/taskQueries";
import { JobFormButton } from "./JobForm";
import { TaskFormButton } from "./TaskForm";
import { TaskList } from "./TaskList";
import { portfolio, financeAccess, type Job } from "@/lib/portfolio";
import { yearOfCode } from "@/lib/numbering";
import { loadRefCodes } from "@/lib/refCodes";
import { jobContent } from "@/lib/jobContent";
import { JobStatusBadge, ServiceTag } from "./Badges";
import {
  details,
  detailValues,
  codes,
  serviceName,
  slugs,
  services,
  active,
  isDirect,
  label,
  serviceHref,
  hasAgency,
  hasItems,
  itemFields,
  itemsOf,
  type Service,
} from "@/lib/workspace";
import { fmtDay } from "@/lib/dates";
import { AssignClient } from "./AssignClient";
import { findVessel } from "@/lib/fleet";
import { nameKey } from "@/lib/stock";
import { canViewFleet, loadFleet } from "@/lib/fleetServer";
import { AddAgencyButton } from "./AddAgency";
import { RecordStamp } from "./RecordStamp";
import { JobFinance } from "./JobFinance";
import { JobDocuments } from "./JobDocuments";
import { SERVICE_TABS, directTabs, ServiceHeader, VoyageHeader, type ServiceCard } from "./ServiceHeader";
import { DunnagePanel } from "./DunnagePanel";
import { boatStock } from "@/lib/stockServer";
import { deliveriesOf, fulfilment, materialsOf, sortDeliveries } from "@/lib/dunnage";
import { CrewChangePanel } from "./CrewChangePanel";
import { loadFleetUse } from "@/lib/carsServer";
import { INVOICE_FOLDER, hidePersonal, withoutLostFiles } from "@/lib/crew";
import { CrewInvoices } from "./crew/CrewInvoices";
import { crewInvoices, hasTrip, openTrip } from "@/lib/tripServer";
import { isHub, jobPath, ordersOf } from "@/lib/jobPath";
import { TripTab } from "./trip/TripTab";
const money = (n: number, currency: string) => (currency === "USD" ? "USD " + n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : n.toLocaleString("vi-VN") + " ₫");

export async function JobHub({
  u,
  lang,
  j,
  tab: asked = "dashboard",
  sp = {},
  hub = false,
}: {
  u: CurrentUser;
  lang: Lang;
  j: Job;
  tab?: string;
  sp?: Record<string, string | undefined>;
  /** the page of cards of an older voyage, instead of one of its services */
  hub?: boolean;
}) {
  const cc = j.service === "CC",
    dn = j.service === "DN",
    direct = isDirect(j),
    tabs = (direct ? directTabs(j.service as Service) : (SERVICE_TABS[j.service as Service] ?? SERVICE_TABS.AGY)).filter(([k]) => cc || (k !== "trip" && k !== "invoices") || hasTrip(u, j)),
    // flights, transport and hotel used to be tabs of their own; a crew change's costs open from Hóa đơn
    wanted = cc && ["flights", "transport", "hotel"].includes(asked) ? "schedule" : asked,
    tab = tabs.some(([k]) => k === wanted) || (cc && wanted === "finance") ? wanted : tabs[0][0];
  const vi = lang === "vi",
    tr = translator(lang),
    [opts, all, visible, records, calls, fleet, refs] = await Promise.all([
      formOptions(u, lang),
      portfolio(u),
      loadVisibleTasks(u),
      db.select().from(t.records),
      db.select().from(t.agencyCalls).then(withRemitted),
      j.service === "AGY" && canViewFleet(u) ? loadFleet() : null,
      direct ? loadRefCodes() : null,
    ]),
    parent = all.find((x) => x.id === j.masterId),
    // each service keeps its own tasks and history
    ids = [j.id],
    voyage = parent ?? j,
    edit = canEditJobDept(u, j.departmentId);
  const files = cc ? await db.select().from(t.jobFiles).where(and(eq(t.jobFiles.jobId, j.id), isNull(t.jobFiles.deletedAt))) : [];
  const saved = detailValues(j.instructions),
    values = cc ? withoutLostFiles(saved, files.map((f) => f.id)) : saved;
  const listed = hasItems(j.service) ? j.service : null,
    items = listed ? itemsOf(listed, values) : [];
  const tasks = visible
      .filter((x) => x.jobId && ids.includes(x.jobId))
      .sort(byDue),
    done = tasks.filter((x) => x.status === "DONE").length;
  const client = opts.customers.find((x) => x.id === voyage.customerId),
    owner = (id: string | null) =>
      opts.users.find((x) => x.id === id)?.name || tr("c.unassigned");
  const rows = records.filter((r) => r.jobId && ids.includes(r.jobId));
  const historyIds = [
    ...ids,
    ...tasks.map((x) => x.id),
    ...rows
      .filter((r) => financeAccess(u) || r.kind === "document")
      .map((r) => r.id),
  ];
  const call = calls.find((c) => c.ref === j.code);
  if (call) historyIds.push(call.id);
  // the owner written down for this call, or else the one the vessel has now
  const written = call && nameKey(call.vesselName) === nameKey(j.vesselName ?? "") ? call.owner : null;
  const ship = findVessel(fleet?.vessels ?? [], j.vesselName),
    shipOwner = fleet?.owners.find((o) => (written ? nameKey(o.code) === nameKey(written) || nameKey(o.name) === nameKey(written) : o.id === ship?.ownerId)),
    ownerName = written || shipOwner?.code;
  const l = (a: string, b: string) => (vi ? a : b);
  const place: [string, React.ReactNode][] = [
    [tr("f.port"), j.port || voyage.port],
    ["ETA", fmtDate(j.eta ?? voyage.eta)],
    ["ETD", fmtDate(j.etd ?? voyage.etd)],
  ];
  const people: [string, React.ReactNode][] = [
    [l("Người phụ trách", "PIC"), owner(j.assigneeId)],
    [tr("job.customer"), client && <Link className="link" href={"/customers/" + client.id}>{client.name}</Link>],
  ];
  const crewFacts = (): [string, React.ReactNode][] => [
    people[0],
    place[0],
    [l("Cầu cảng", "Terminal"), values.terminal],
    place[1],
    place[2],
    [l("Ngày thay thuyền viên", "Crew change date"), fmtDate(values.date)],
  ];
  const delivered = dn ? sortDeliveries(deliveriesOf(values)).filter((x) => x.status === "done") : [];
  const dunnageFacts = (): [string, React.ReactNode][] => [
    ...people,
    [tr("f.port"), j.port || voyage.port],
    [l("Cầu cảng / phao", "Terminal / buoy"), values.terminal || delivered.at(-1)?.buoy],
    [l("Ngày cấp đầu tiên", "First delivery"), fmtDate(delivered[0]?.date)],
    [l("Số đợt đã cấp", "Deliveries made"), String(delivered.length)],
    [l("Ngày dự kiến giao", "Planned delivery"), fmtDate(values.delivery)],
    [l("Hạn hoàn thành", "Due date"), fmtDate(j.etd)],
  ];
  const agencyFacts = (): [string, React.ReactNode][] => [
    ...people,
    ...(fleet ? [[tr("f.owner"), shipOwner ? <Link key="o" className="link" href={"/owners/" + shipOwner.id}>{ownerName}</Link> : ownerName] as [string, React.ReactNode]] : []),
    ...place,
  ];
  const supply = {
    none: ["Chưa cấp", "Not started", "bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300"],
    partial: ["Đang cấp", "In progress", "bg-orange-100 text-orange-800 dark:bg-orange-950 dark:text-orange-300"],
    full: ["Đã cấp đủ", "Fully delivered", "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300"],
  }[dn ? fulfilment(materialsOf(values)).state : "none"];
  const notes = [values.extra, j.note, ...(cc ? [values.transfer, values.papers] : dn ? [values.purchase] : [])].filter(Boolean).join("\n");
  const editJob = (x: Job) =>
    canEditJobDept(u, x.departmentId) && <JobFormButton {...opts} lang={lang} job={x} master={all.find((p) => p.id === x.masterId)} label={tr("c.edit")} />;
  const master = isHub(voyage, all) ? voyage : null;
  const formality = (v?: string) => (v ? l("Đã hoàn thành", "Done") : l("Chưa hoàn thành", "Not done"));
  const cards: ServiceCard[] = !master
    ? []
    : codes
        .map((c) => ({
          service: c,
          orders: c === "AGY" ? (hasAgency(master) ? [master] : []) : ordersOf(all, master.id, c),
          href: `/jobs/${encodeURIComponent(master.code)}/${slugs[c]}`,
          add: c === "AGY" && active(master) && client && canByCode(u, "AGENCY", "FULL") ? <AddAgencyButton jobId={master.id} vi={vi} /> : null,
          empty: canByCode(u, services[c], "VIEW") ? l("Chưa có", "Not added") : l("Không có quyền xem", "No access"),
        }))
        .filter((c) => c.service === "AGY" || c.orders.length);
  // independent jobs, listed only so the people working on one know about the others
  const sameVessel = j.vesselName && (direct || j.service === "AGY") ? all.filter((x) => x.id !== j.id && x.masterId !== j.id && nameKey(x.vesselName ?? "") === nameKey(j.vesselName!)).sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime()) : [];
  const card = cards.find((c) => c.service === j.service);
  // on an AGY opened only for other services, this part is the voyage's general file
  const title = j.service === "AGY" && !hasAgency(j) ? l("Hồ sơ chung", "General") : serviceName(j.service, lang);
  // the berth is written on the services, not on the AGY itself
  const terminal =
    values.terminal ||
    all
      .filter((x) => x.masterId === voyage.id)
      .map((x) => detailValues(x.instructions).terminal)
      .find(Boolean);
  if (hub)
    return (
      <VoyageHeader
        lang={lang}
        voyage={voyage}
        client={client}
        cards={cards}
        facts={[
          [tr("job.customer"), client?.name],
          [tr("f.port"), voyage.port],
          [l("Cầu cảng", "Terminal"), terminal],
          ["ETA", fmtDate(voyage.eta)],
          ["ETD", fmtDate(voyage.etd)],
          [l("Ngày tạo", "Created"), fmtDay(voyage.createdAt)],
        ]}
        editButton={editJob(voyage)}
      >
        {j.customerId === "pending-client" && <AssignClient jobId={j.id} code={j.code} customers={opts.customers} vi={vi} canEdit={edit} />}
        {!hasAgency(j) && (
          <Link className="link text-sm" href={jobPath(j, all, true)}>
            {l("Hồ sơ chung: công việc và tài liệu của chuyến tàu", "General file: the voyage's tasks and documents")} →
          </Link>
        )}
      </VoyageHeader>
    );
  const read = cc && tab === "invoices" && j.masterId ? await crewInvoices(u, j.masterId) : {};
  const invoices = cc ? null : tab === "invoices" || tab === "trip" || (tab === "dashboard" && hasTrip(u, j)) ? await openTrip(u, j.id) : null;
  return (
    <div className="stack">
      <ServiceHeader
        lang={lang}
        j={j}
        voyage={master ?? undefined}
        vesselHref={ship ? "/vessels/" + ship.id : undefined}
        title={title}
        orders={(j.masterId && card ? card.orders : []).map((x) => ({ code: x.code, href: jobPath(x, all), open: x.id === j.id }))}
        add={null}
        trail={
          direct
            ? [{ name: label(lang, "client-services"), href: "/client-services" }, { name: client?.name ?? "—", href: `/client-services/${encodeURIComponent(refs?.get(j.customerId) ?? j.customerId)}?year=${yearOfCode(j.code) ?? ""}` }]
            : j.service === "AGY" && !master ? [{ name: serviceName("AGY", lang), href: serviceHref("AGY") }] : []
        }
        client={cc ? people[1][1] : undefined}
        facts={cc ? crewFacts() : dn ? dunnageFacts() : j.service === "SPP" ? [...people, ...place] : agencyFacts()}
        notes={j.service === "AGY" ? "" : notes}
        badge={
          <>
            {direct && <ServiceTag service={j.service} />}
            {dn && items.length > 0 && <span className={`pill ${supply[2]}`}>{vi ? supply[0] : supply[1]}</span>}
          </>
        }
        tabs={tabs}
        tab={tab}
        editButton={editJob(j)}
      />
      {dn && (tab === "materials" || tab === "deliveries") && (
        <DunnagePanel lang={lang} jobId={j.id} tab={tab} values={values} canEdit={edit} catalogue={await boatStock()} />
      )}
      {((cc && tab === "crew") || (j.service !== "AGY" && tab === "schedule")) && (
        <CrewChangePanel lang={lang} jobId={j.id} code={j.code} tab={tab} values={edit ? values : hidePersonal(values)} fleet={tab === "schedule" ? await loadFleetUse(u) : { uses: [], repairs: [] }} users={opts.users.map((x) => ({ id: x.id, name: x.name }))} canEdit={edit} cargo={!cc} add={sp.add} />
      )}
      {cc && tab === "invoices" && (
        <CrewInvoices
          vi={vi}
          jobId={j.id}
          canEdit={edit}
          trip={!direct}
          tripHref={parent && hasTrip(u, parent) ? `${jobPath(parent, all, true)}?tab=invoices` : ""}
          files={files
            .filter((f) => f.folder === INVOICE_FOLDER)
            .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime())
            .map((f) => ({ read: read[f.id] ?? null, id: f.id, name: f.fileName, at: fmtDay(f.createdAt), by: f.uploadedById ? owner(f.uploadedById).replace(/ \([^()]*\)$/, "") : "—" }))}
        />
      )}
      {tab === "dashboard" && j.service === "AGY" && (
        <section className="card">
          <h2 className="section-title">{hasAgency(j) ? l("Thông tin đại lý", "Agency details") : l("Thông tin chuyến tàu", "Voyage details")}</h2>
          <dl className="mt-4 grid gap-x-6 gap-y-5 sm:grid-cols-2">
            {[
              [l("Số chuyến", "Voyage no."), values.voyage || (invoices && invoices !== "missing" && invoices.data.voyageNo)],
              [l("Cờ tàu", "Flag"), values.flag || ship?.flag],
              [l("Thủ tục nhập cảnh", "Inward formalities"), formality(values.inward)],
              [l("Thủ tục xuất cảnh", "Outward formalities"), formality(values.outward)],
              [l("Công văn", "Official letter"), values.letter],
              ...(values.clearance ? [[l("Thủ tục cảng", "Port clearance"), values.clearance]] : []),
              ...(values.coord ? [[l("Điều phối", "Coordination"), values.coord]] : []),
              [l("Ghi chú", "Notes"), notes],
            ].map(([k, v]) => (
              <div key={String(k)} className="min-w-0">
                <dt className="muted">{k}</dt>
                <dd className="whitespace-pre-wrap break-words">{v || "—"}</dd>
              </div>
            ))}
          </dl>
        </section>
      )}
      {tab === "dashboard" && (j.service !== "AGY" || (call && canByCode(u, "AGENCY", "VIEW"))) && (
          <section className="card grid gap-5 sm:grid-cols-3">
            {items.length > 0 && (
              <div className="overflow-x-auto sm:col-span-3">
                <table className="table">
                  <thead>
                    <tr>
                      <th>{listed === "SPP" ? (vi ? "Phụ tùng" : "Part") : vi ? "Loại vật tư" : "Material"}</th>
                      {listed === "SPP" && <th>{vi ? "Loại" : "Type"}</th>}
                      <th>{vi ? "Số lượng" : "Quantity"}</th>
                      <th>{vi ? "Nhà cung cấp" : "Supplier"}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {items.map((m, i) => (
                      <tr key={i}>
                        <td>{m.name || "—"}</td>
                        {listed === "SPP" && <td>{m.type || "—"}</td>}
                        <td className="tabular-nums">{`${m.quantity} ${m.quantity && m.unit}`.trim() || "—"}</td>
                        <td>{m.supplier || "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            {(j.service === "AGY" ? [] : details[j.service || ""] || []).map(
              ([key, vn, en, type]) =>
                !(listed && items.length && itemFields(listed).includes(key)) &&
                values[key] && (
                  <div key={key}>
                    <div className="muted">{vi ? vn : en}</div>
                    {type === "date" ? fmtDate(values[key]) : values[key]}
                  </div>
                ),
            )}
            {call && canByCode(u, "AGENCY", "VIEW") && (
              <>
                {[
                  [l("Ngày đến", "Arrived"), fmtDate(call.arrivalDate)],
                  [l("Ngày rời", "Sailed"), fmtDate(call.departureDate)],
                  [l("Hàng hóa", "Cargo"), [call.quantity, call.cargo].filter(Boolean).join(" ")],
                  ["Trip Account", call.tripAccount === null ? l("Chưa có", "None yet") : money(call.tripAccount, call.currency)],
                  [l("Đã nhận", "Received"), money((call.advanceAmount ?? 0) + (call.payment1Amount ?? 0) + (call.payment2Amount ?? 0) + call.remitted, call.currency)],
                  [l("Còn lại", "Balance"), balanceOf(call) === null ? "—" : money(balanceOf(call)!, call.currency)],
                ].map(([k, v]) => (
                  <div key={k}>
                    <div className="muted">{k}</div>
                    <span className="tabular-nums">{v || "—"}</span>
                  </div>
                ))}
                <Link className="link text-sm sm:col-span-3" href={`/agy?year=${call.year}&q=${encodeURIComponent(j.code)}`}>
                  {l("Mở trong danh sách AGY", "Open in the AGY list")} ↗
                </Link>
              </>
            )}
            {!call && !items.length && !(details[j.service || ""] || []).some(([k]) => values[k]) && <p className="muted sm:col-span-3">{l("Chưa có thông tin chi tiết.", "No details yet.")}</p>}
          </section>
      )}
      {tab === tabs[0][0] && sameVessel.length > 0 && (
        <section className="card !p-0">
          <h2 className="section-title px-5 pt-4">{l("Ref khác của tàu này", "Other Refs for this vessel")}</h2>
          <table className="table mt-2">
            <tbody>
              {sameVessel.slice(0, 10).map((x) => (
                <tr key={x.id}>
                  <td className="whitespace-nowrap"><Link className="link font-semibold" href={jobPath(x, all, true)}>{x.code}</Link></td>
                  <td><ServiceTag service={x.service} /></td>
                  <td>{x.customerId === "pending-client" ? "—" : (opts.customers.find((c) => c.id === x.customerId)?.name ?? "—")}</td>
                  <td className="hidden sm:table-cell">{jobContent(x) || [fmtDate(x.eta), fmtDate(x.etd)].filter(Boolean).join(" – ")}</td>
                  <td className="text-right"><JobStatusBadge lang={lang} status={x.status} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
      {tab === "tasks" && (
        <section className="card stack">
          <div className="row">
            {cc ? (
              <h2 className="section-title">{l("Công việc", "Tasks")}</h2>
            ) : (
              <h2>
                {done}/{tasks.length}
              </h2>
            )}
            {edit && (
              <TaskFormButton
                lang={lang}
                options={opts}
                defaults={{ jobId: j.id, departmentId: j.departmentId }}
                label={cc ? l("+ Tạo công việc", "+ New task") : tr("task.add")}
              />
            )}
          </div>
          <TaskList
            lang={lang}
            options={opts}
            today={todayIso()}
            tasks={tasks}
            brief={cc}
          />
        </section>
      )}
      {tab === "finance" && <JobFinance j={j} all={all} u={u} lang={lang} sp={sp} />}
      {!cc && (tab === "trip" || tab === "invoices") && <TripTab lang={lang} o={invoices} show={tab} />}
      {tab === "documents" && (
        <>
          {call?.tripAccountPdf && canByCode(u, "AGENCY", "VIEW") && (
            <a className="link text-sm" href={"/api/trip-accounts/" + call.id} target="_blank">
              📄 {tripAccountName(call)}
            </a>
          )}
          <JobDocuments j={j} u={u} lang={lang} folder={sp.folder} />
        </>
      )}
      {tab === "activity" && (
        <section className="card stack">
          <RecordStamp vi={vi} createdAt={j.createdAt} createdById={j.createdById} updatedAt={j.updatedAt} completedAt={j.completedAt} />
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
