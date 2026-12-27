import { AllocationBoard, type RefCard } from "@/components/AllocationBoard";
import { db, t } from "@/db";
import { canEditJobDept, requireUser } from "@/lib/auth";
import { fmtDate } from "@/lib/format";
import { getT } from "@/lib/i18n-server";
import { jobPath } from "@/lib/jobPath";
import { portfolio } from "@/lib/portfolio";
import { loadVisibleTasks } from "@/lib/taskQueries";
import { runs } from "@/lib/today";
import { active, codes, detailValues, type Service } from "@/lib/workspace";

export const metadata = { title: "Phân công công việc" };

/** Open Refs by the person in charge. A voyage counts only when its own Agency service was requested. */
export default async function AllocationPage() {
  const u = await requireUser(),
    { lang } = await getT(),
    l = (vi: string, en: string) => (lang === "vi" ? vi : en);
  const [jobs, tasks, people] = await Promise.all([portfolio(u), loadVisibleTasks(u), db.select({ id: t.users.id, name: t.users.fullName, active: t.users.active }).from(t.users)]);
  const refs = jobs
    .filter((j) => active(j) && codes.includes(j.service as Service) && runs(j, j.service!))
    .map((j): RefCard & { sort: string } => {
      const v = detailValues(j.instructions),
        [name, date] = j.service === "AGY" ? ["ETD", j.etd] : j.service === "CC" ? [l("Ngày thay TV", "Crew change"), v.date] : [l("Ngày giao", "Delivery"), v.delivery],
        own = tasks.filter((x) => x.jobId === j.id);
      return {
        id: j.id, code: j.code, vessel: j.vesselName || j.title, service: j.service as Service, status: j.status, href: jobPath(j, jobs, j.service === "AGY"),
        date: `${name}: ${date ? fmtDate(date) : "—"}`, sort: date || "9999", done: own.filter((x) => x.status === "DONE").length, total: own.length,
        owner: j.assigneeId ?? "", canEdit: canEditJobDept(u, j.departmentId),
      };
    })
    .sort((a, b) => a.sort.localeCompare(b.sort) || a.code.localeCompare(b.code, undefined, { numeric: true }))
    .map(({ sort: _sort, ...x }) => x);
  // people who left are listed only while something is still in their name
  const staff = people.filter((p) => p.active || refs.some((r) => r.owner === p.id));
  return <AllocationBoard lang={lang} refs={refs} people={staff} />;
}
