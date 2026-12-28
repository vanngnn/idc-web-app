import { redirect } from "next/navigation";
import { db, t } from "@/db";
import { requireUser } from "@/lib/auth";
import { getLang } from "@/lib/i18n-server";
import { seesAllFinance } from "@/lib/financeServer";
import { vnd } from "@/lib/finance";
import { loadProfit, type ProfitFilter } from "@/lib/register";
import { profitRows } from "@/lib/profitRows";
import { codes, serviceName } from "@/lib/workspace";
import { FilterButtons, FilterField, filterGrid } from "@/components/CreatedFilters";
import { Cards } from "@/components/finance/Cards";
import { ProfitTable } from "@/components/finance/ProfitTable";
import { good, owed } from "@/components/finance/kit";

export const metadata = { title: "Lợi nhuận theo việc" };

export default async function Profitability({ searchParams }: { searchParams: Promise<ProfitFilter> }) {
  const u = await requireUser();
  if (!seesAllFinance(u)) redirect("/dashboard");
  const lang = await getLang(),
    vi = lang === "vi",
    l = (a: string, b: string) => (vi ? a : b);
  const sp = await searchParams;
  const [data, customers] = await Promise.all([loadProfit(u, vi, sp), db.select({ id: t.customers.id, name: t.customers.shortName }).from(t.customers)]);
  const { rows, total } = profitRows(data, lang);
  const diff = total.revenue - total.cost;
  const query = new URLSearchParams(Object.entries(sp).filter(([, v]) => v) as [string, string][]);
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="h1">{l("Lợi nhuận theo việc", "Job profitability")}</h1>
          <p className="muted">{l("Khoản thu gồm Trip Account và hóa đơn đã phát hành; chi phí là các khoản đã duyệt và vật tư đã cấp.", "Revenue is Trip Accounts and issued invoices; cost is approved expenses and materials supplied.")}</p>
        </div>
        <a className="btn" href={`/api/finance-export?what=profit&${query}`}>{l("Xuất Excel", "Export to Excel")}</a>
      </div>
      <Cards items={[[l("Tổng khoản thu", "Total revenue"), vnd(total.revenue)], [l("Tổng chi phí", "Total cost"), vnd(total.cost)], [l("Chênh lệch thu – chi", "Difference"), vnd(diff), diff < 0 ? owed.IN : good]]} />
      <form className={`card ${filterGrid}`}>
        <FilterField label={l("Ref / Tàu", "Job / Vessel")}><input name="q" defaultValue={sp.q} className="input" /></FilterField>
        <FilterField label={l("Thời gian từ", "From")}><input type="date" name="from" defaultValue={sp.from} className="input dark:[color-scheme:dark]" /></FilterField>
        <FilterField label={l("Đến", "To")}><input type="date" name="to" defaultValue={sp.to} className="input dark:[color-scheme:dark]" /></FilterField>
        <FilterField label={l("Khách hàng", "Client")}>
          <select name="customer" defaultValue={sp.customer ?? ""} className="input">
            <option value="">{l("Tất cả", "All")}</option>
            {customers.filter((c) => c.id !== "pending-client").sort((a, b) => a.name.localeCompare(b.name)).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </FilterField>
        <FilterField label={l("Dịch vụ", "Service")}>
          <select name="service" defaultValue={sp.service ?? ""} className="input">
            <option value="">{l("Tất cả", "All")}</option>
            {codes.map((c) => <option key={c} value={c}>{serviceName(c, lang)}</option>)}
          </select>
        </FilterField>
        <FilterButtons vi={vi} filterLabel={l("Lọc", "Filter")} resetHref={query.size ? "/profitability" : undefined} />
      </form>
      <div className="card !p-0"><ProfitTable rows={rows} total={total} vi={vi} /></div>
      <p className="muted">{l("Bấm vào mã AGY để xem từng dịch vụ.", "Click an AGY job to see each service.")}</p>
    </div>
  );
}
