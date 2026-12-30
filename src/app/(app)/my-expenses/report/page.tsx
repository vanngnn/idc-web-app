import { requireUser } from "@/lib/auth";
import { getLang } from "@/lib/i18n-server";
import { pickWeek } from "@/lib/weekReportServer";
import { StaffReport } from "@/components/reports/StaffReport";

export const metadata = { title: "Báo cáo tuần" };

/** An employee's own week: everything entered day by day and not sent yet is already in it. */
export default async function Page({ searchParams }: { searchParams: Promise<{ week?: string; sort?: string }> }) {
  const u = await requireUser(),
    lang = await getLang(),
    sp = await searchParams;
  return <StaffReport u={u} lang={lang} mode="mine" person={{ id: u.id, name: u.fullName }} people={[]} week={pickWeek(sp.week)} sort={sp.sort ?? ""} crumbs={[[lang === "vi" ? "Chi phí của tôi" : "My expenses", "/my-expenses"]]} />;
}
