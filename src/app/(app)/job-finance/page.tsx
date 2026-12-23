import Link from "next/link";
import { redirect } from "next/navigation";
import { db, t } from "@/db";
import { requireUser } from "@/lib/auth";
import { getLang } from "@/lib/i18n-server";
import { portfolio } from "@/lib/portfolio";
import { jobFinance, seesAllFinance } from "@/lib/financeServer";
import { vnd } from "@/lib/finance";
import { fmtDay } from "@/lib/dates";
import { hasAgency } from "@/lib/workspace";

export const metadata = { title: "Tài chính theo hồ sơ" };

export default async function JobFinanceRegister({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const u = await requireUser();
  if (!seesAllFinance(u)) redirect("/my-expenses");
  const vi = (await getLang()) === "vi";
  const q = ((await searchParams).q ?? "").trim().toLowerCase();
  const all = (await portfolio(u));
  const customers = new Map((await db.select().from(t.customers)).map((c) => [c.id, c.shortName]));
  const masters = all
    .filter((j) => j.service === "AGY" && !j.masterId)
    .filter((j) => !q || `${j.code} ${j.vesselName} ${customers.get(j.customerId)}`.toLowerCase().includes(q))
    ;
  const rows = await Promise.all(masters.map(async (j) => ({ j, f: await jobFinance(j, all) })));
  const sum = (k: "revenue" | "expenses" | "profit" | "reimbursable" | "advances" | "pending") =>
    rows.reduce((s, r) => s + r.f.total[k], 0);
  const m = (n: number) => (n ? vnd(n) : "—");
  return (
    <div className="space-y-4">
      <div>
        <h1 className="h1">{vi ? "Tài chính theo hồ sơ" : "Job finance"}</h1>
        <p className="help">
          {vi
            ? "Doanh thu lấy từ hóa đơn khách hàng đã phát hành; chi phí là phần chi phí đã duyệt được phân bổ cho hồ sơ và các dịch vụ của hồ sơ."
            : "Revenue comes from issued client invoices; expenses are the approved costs allocated to the job and its services."}
        </p>
      </div>
      <form className="card">
        <input name="q" defaultValue={q} className="input" placeholder={vi ? "Tìm AGY, tàu, khách hàng…" : "Search AGY, vessel, client…"} />
      </form>
      <div className="card overflow-x-auto !p-0">
        <table className="table">
          <thead>
            <tr>
              <th>AGY REF</th>
              <th>{vi ? "Tàu" : "Vessel"}</th>
              <th>{vi ? "Khách hàng" : "Client"}</th>
              <th>{vi ? "Dịch vụ" : "Services"}</th>
              <th>{vi ? "Ngày tạo" : "Created"}</th>
              <th className="text-right">{vi ? "Doanh thu" : "Revenue"}</th>
              <th className="text-right">{vi ? "Chi phí" : "Expenses"}</th>
              <th className="text-right">{vi ? "Lợi nhuận" : "Profit"}</th>
              <th className="text-right">{vi ? "Biên LN" : "Margin"}</th>
              <th className="text-right">{vi ? "Chờ duyệt" : "Pending"}</th>
              <th className="text-right">{vi ? "Chờ hoàn ứng" : "Reimburse"}</th>
              <th className="text-right">{vi ? "Tạm ứng" : "Advances"}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(({ j, f }) => (
              <tr key={j.id}>
                <td><Link className="link font-semibold" href={`/jobs/${j.id}?tab=finance`}>{j.code}</Link></td>
                <td className="whitespace-nowrap">{j.vesselName}</td>
                <td>{j.customerId === "pending-client" ? "—" : customers.get(j.customerId)}</td>
                <td className="whitespace-nowrap text-xs">{[hasAgency(j) ? "AGY" : null, ...all.filter((c) => c.masterId === j.id).map((c) => c.service)].filter(Boolean).join(" · ")}</td>
                <td className="whitespace-nowrap">{fmtDay(j.createdAt)}</td>
                <td className="text-right tabular-nums">{m(f.total.revenue)}</td>
                <td className="text-right tabular-nums">{m(f.total.expenses)}</td>
                <td className={`text-right font-semibold tabular-nums ${f.total.profit < 0 ? "text-red-600" : ""}`}>{f.total.revenue || f.total.expenses ? vnd(f.total.profit) : "—"}</td>
                <td className="text-right tabular-nums">{f.total.revenue ? `${((f.total.profit * 100) / f.total.revenue).toFixed(1)}%` : vi ? "n/a" : "n/a"}</td>
                <td className="text-right tabular-nums text-slate-500">{m(f.total.pending)}</td>
                <td className="text-right tabular-nums">{m(f.total.reimbursable)}</td>
                <td className="text-right tabular-nums">{m(f.total.advances)}</td>
              </tr>
            ))}
          </tbody>
          <tfoot className="font-semibold">
            <tr className="bg-slate-50 dark:bg-slate-900">
              <td colSpan={5} className="px-3 py-2">{vi ? "Tổng" : "Total"}</td>
              <td className="px-3 py-2 text-right tabular-nums">{vnd(sum("revenue"))}</td>
              <td className="px-3 py-2 text-right tabular-nums">{vnd(sum("expenses"))}</td>
              <td className="px-3 py-2 text-right tabular-nums">{vnd(sum("profit"))}</td>
              <td />
              <td className="px-3 py-2 text-right tabular-nums">{vnd(sum("pending"))}</td>
              <td className="px-3 py-2 text-right tabular-nums">{vnd(sum("reimbursable"))}</td>
              <td className="px-3 py-2 text-right tabular-nums">{vnd(sum("advances"))}</td>
            </tr>
          </tfoot>
        </table>
      </div>
    </div>
  );
}
