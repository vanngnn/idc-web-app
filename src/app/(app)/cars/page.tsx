import { CarCalendar, type Trip } from "@/components/cars/CarCalendar";
import { canEditJobDept, requireUser } from "@/lib/auth";
import { TRIP_SERVICES, dayStart } from "@/lib/cars";
import { loadFleetUse, loadPersonal, ownsTrip, plansCars } from "@/lib/carsServer";
import { tripLines } from "@/lib/crew";
import { getActiveUsers } from "@/lib/data";
import { db, t } from "@/db";
import { addDaysIso, todayIso } from "@/lib/format";
import { getT } from "@/lib/i18n-server";
import { jobPath } from "@/lib/jobPath";
import { portfolio } from "@/lib/portfolio";
import { active, detailValues } from "@/lib/workspace";

export const metadata = { title: "Lịch xe" };

/** Lịch xe: one day of every company car, with the trips still waiting for one. */
export default async function CarsPage({ searchParams }: { searchParams: Promise<{ date?: string }> }) {
  const sp = await searchParams,
    u = await requireUser(),
    { lang } = await getT(),
    today = todayIso(),
    date = /^\d{4}-\d\d-\d\d$/.test(sp.date ?? "") && !Number.isNaN(dayStart(sp.date)) ? sp.date! : today,
    before = addDaysIso(date, -1);
  const [jobs, fleet, personal, users, names] = await Promise.all([portfolio(u), loadFleetUse(u), loadPersonal(), getActiveUsers(), db.select({ id: t.users.id, name: t.users.fullName }).from(t.users)]);
  const name = (id?: string | null) => names.find((x) => x.id === id)?.name ?? "";
  const orders = jobs.filter((j) => TRIP_SERVICES.includes(j.service ?? "") && j.status !== "CANCELLED");
  const all: Trip[] = [
    ...orders.flatMap((j) =>
      tripLines(detailValues(j.instructions)).map((line) => ({ job: j.id, line, code: j.code, vessel: j.vesselName || j.title, service: j.service!, href: jobPath(j, jobs), pic: name(line.f.pic || j.assigneeId), canEdit: canEditJobDept(u, j.departmentId) })),
    ),
    ...personal.map((x) => ({ job: "", line: { id: x.id, crew: [], f: x.f }, code: "", vessel: "", service: "", href: "", pic: name(x.by), by: x.by, canEdit: ownsTrip(u, x) })),
  ];
  const planner = plansCars(u),
    waiting = all.filter((x) => !x.line.f.vehicle && (x.line.f.date ?? "") >= today);
  const others = [...new Set(waiting.map((x) => x.line.f.date).filter((d) => d !== date))].sort().map((d) => ({ date: d, n: waiting.filter((x) => x.line.f.date === d).length }));
  return (
    <CarCalendar
      key={date}
      lang={lang}
      date={date}
      today={today}
      // a trip of the evening before may end on this day
      trips={all.filter((x) => x.line.f.date === date || (x.line.f.date === before && x.line.f.vehicle))}
      others={others}
      fleet={fleet}
      refs={orders.filter((j) => active(j) && canEditJobDept(u, j.departmentId)).map((j) => ({ id: j.id, code: j.code, vessel: j.vesselName || j.title, href: jobPath(j, jobs) }))}
      me={u.id}
      people={users.filter((x) => planner || x.id === u.id).map((x) => ({ id: x.id, name: x.fullName }))}
      planner={planner}
    />
  );
}
