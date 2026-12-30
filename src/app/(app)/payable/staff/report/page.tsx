import { notFound, redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { seesAllFinance } from "@/lib/financeServer";
import { getLang } from "@/lib/i18n-server";
import { pickWeek, weekOverview } from "@/lib/weekReportServer";
import { PayableTabs, StaffReport } from "@/components/reports/StaffReport";
import { WeekReports } from "@/components/reports/WeekReports";

export const metadata = { title: "Báo cáo tuần" };

/** Everyone's reports for a week, or one person's when chosen. */
export default async function Page({ searchParams }: { searchParams: Promise<{ who?: string; week?: string; sort?: string; state?: string }> }) {
  const u = await requireUser();
  if (!seesAllFinance(u)) redirect("/dashboard");
  const lang = await getLang(),
    vi = lang === "vi",
    sp = await searchParams,
    week = pickWeek(sp.week),
    people = await weekOverview(week);
  if (!sp.who)
    return (
      <section className="card space-y-5">
        <div>
          <div className="muted">{vi ? "Tài chính & Kế toán / Phải trả" : "Finance & accounting / Accounts payable"}</div>
          <h1 className="h1 mt-1">{vi ? "Phải trả nhân viên" : "Owed to employees"}</h1>
        </div>
        <PayableTabs vi={vi} at="weeks" week={week.key} />
        <WeekReports vi={vi} people={people} week={week} state={sp.state ?? ""} excel />
      </section>
    );
  const person = people.find((p) => p.id === sp.who);
  if (!person) notFound();
  return <StaffReport u={u} lang={lang} mode="pay" person={person} people={people.map((p) => ({ id: p.id, name: p.name }))} week={week} sort={sp.sort ?? ""} crumbs={[[vi ? "Phải trả nhân viên" : "Owed to employees", "/payable/staff"], [vi ? "Báo cáo tuần" : "Weekly reports", "/payable/staff/report?week=" + week.key]]} />;
}
