import Link from "next/link";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { getLang } from "@/lib/i18n-server";
import { canApproveFinance, seesAllFinance } from "@/lib/financeServer";
import { portfolio } from "@/lib/portfolio";
import { refDebts } from "@/lib/accounts";
import { loadReceivables } from "@/lib/accountsServer";
import { loadRecords } from "@/lib/paymentsServer";
import { todayIso } from "@/lib/format";
import { Ledger } from "@/components/Ledger";
import { NotReady } from "@/components/finance/kit";
import { ReceivableList } from "@/components/finance/ReceivableList";

export const metadata = { title: "Phải thu" };

export default async function Receivable({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const u = await requireUser();
  if (!seesAllFinance(u)) redirect("/dashboard");
  const lang = await getLang(),
    vi = lang === "vi",
    l = (a: string, b: string) => (vi ? a : b);
  const sp = await searchParams;
  const [{ accounts, ready, partial }, jobs, records] = await Promise.all([loadReceivables(u, vi), portfolio(u), loadRecords()]);
  const ids = new Set(jobs.map((j) => j.id));
  const invoices = records.filter((r) => r.jobId && ids.has(r.jobId));
  const waiting = invoices.filter((r) => r.kind === "invoice" && (r.state === "draft" || r.state === "approved")).length;
  if (sp.tab === "invoices")
    return (
      <div className="space-y-4">
        <div className="muted"><Link className="link" href="/receivable">{l("Phải thu", "Accounts receivable")}</Link> / {l("Hóa đơn", "Invoices")}</div>
        <h1 className="h1">{l("Hóa đơn", "Invoices")}</h1>
        <p className="muted">{l("Tạo, duyệt và phát hành hóa đơn cho khách. Hóa đơn đã phát hành mới tính vào phải thu.", "Create, approve and issue client invoices. Only issued ones count as receivable.")}</p>
        <Ledger jobs={jobs} rows={invoices} lang={lang} u={u} page="receivable" />
      </div>
    );
  const today = todayIso();
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <h1 className="h1">{l("Phải thu", "Accounts receivable")}</h1>
        <div className="flex flex-wrap gap-2">
          <Link className="btn" href="/receivable?tab=invoices">{l("Hóa đơn", "Invoices")}{waiting ? ` (${waiting})` : ""}</Link>
          {canApproveFinance(u) && ready && <Link className="btn-primary" href="/receivable/pay">{l("+ Ghi nhận thanh toán", "+ Record payment")}</Link>}
        </div>
      </div>
      {!ready && <NotReady vi={vi} />}
      {partial && <p className="notice">{l("Bạn không có quyền xem Đại lý tàu nên chưa gồm Trip Account.", "You can't open Agency jobs, so Trip Accounts are not included.")}</p>}
      <ReceivableList vi={vi} start={sp} rows={accounts.flatMap((a) => refDebts(a, today)).sort((x, y) => y.date.localeCompare(x.date) || y.ref.localeCompare(x.ref))} free={accounts.filter((a) => a.free).map((a) => ({ accountId: a.id, client: a.short || a.name, currency: a.currency, amount: a.free! }))} />
    </div>
  );
}
