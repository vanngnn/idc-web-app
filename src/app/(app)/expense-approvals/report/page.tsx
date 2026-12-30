import { notFound, redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { canApproveFinance } from "@/lib/financeServer";
import { getLang } from "@/lib/i18n-server";
import { teamOf } from "@/lib/peopleServer";
import { pickWeek, weekOverview } from "@/lib/weekReportServer";
import { WeekReports } from "@/components/reports/WeekReports";
import { StaffReport } from "@/components/reports/StaffReport";

export const metadata = { title: "Duyệt báo cáo tuần" };

export default async function Page({ searchParams }: { searchParams: Promise<{ who?: string; week?: string; sort?: string; state?: string }> }) {
  const u = await requireUser(),
    accountant = canApproveFinance(u),
    team = await teamOf(u);
  if (!accountant && !team.size) redirect("/my-expenses");
  const lang = await getLang(),
    sp = await searchParams,
    week = pickWeek(sp.week),
    people = (await weekOverview(week)).filter((p) => accountant || team.has(p.id));
  const vi = lang === "vi";
  if (!sp.who)
    return (
      <section className="card space-y-5">
        <h1 className="h1">{vi ? "Duyệt báo cáo tuần" : "Approve weekly reports"}</h1>
        <WeekReports vi={vi} people={people} week={week} state={sp.state ?? ""} />
      </section>
    );
  const person = people.find((p) => p.id === sp.who);
  if (!person) notFound();
  return <StaffReport u={u} lang={lang} mode="approve" person={person} people={people.map((p) => ({ id: p.id, name: p.name }))} week={week} sort={sp.sort ?? ""} crumbs={[[vi ? "Chi phí chờ duyệt" : "Expense approvals", "/expense-approvals"], [vi ? "Báo cáo tuần" : "Weekly reports", "/expense-approvals/report?week=" + week.key]]} />;
}
