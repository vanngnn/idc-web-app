import Link from "next/link";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { getLang } from "@/lib/i18n-server";
import { loadReports } from "@/lib/reportsMoney";
import { reportRefs } from "@/lib/reportRefs";
import { NO_SLIP } from "@/lib/reportStatus";
import { ReportForm } from "@/components/finance/ReportForm";

export const metadata = { title: "Gửi chứng từ thanh toán" };

export default async function Page() {
  const u = await requireUser(),
    vi = (await getLang()) === "vi";
  if ((await loadReports()) === null) redirect("/transactions?tab=pending");
  return (
    <section className="card mx-auto max-w-5xl space-y-4">
      <div className="muted"><Link className="link" href="/transactions?tab=pending">{vi ? "Giao dịch" : "Transactions"}</Link> / {vi ? "Gửi chứng từ" : "Send a receipt"}</div>
      <h1 className="h1">{vi ? "Gửi chứng từ thanh toán" : "Send a payment receipt"}</h1>
      <ReportForm vi={vi} refs={await reportRefs(u)} start={{ slip: NO_SLIP, refs: [], note: "" }} />
    </section>
  );
}
