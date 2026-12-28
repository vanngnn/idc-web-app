import Link from "next/link";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { getLang } from "@/lib/i18n-server";
import { seesAllFinance } from "@/lib/financeServer";
import { filterCosts, loadCosts, type Filter } from "@/lib/register";
import { vnd } from "@/lib/finance";
import { fmtDate } from "@/lib/format";
import { codes, serviceName } from "@/lib/workspace";
import { StatusPill } from "@/components/ExpenseTable";
import { FilterButtons, FilterField, filterGrid } from "@/components/CreatedFilters";
import { Cards } from "@/components/finance/Cards";
import { Tabs, num } from "@/components/finance/kit";

export const metadata = { title: "Tất cả chi phí" };

export default async function AllExpenses({ searchParams }: { searchParams: Promise<Filter> }) {
  const u = await requireUser();
  if (!seesAllFinance(u)) redirect("/my-expenses");
  const lang = await getLang(),
    vi = lang === "vi",
    l = (a: string, b: string) => (vi ? a : b);
  const sp = await searchParams;
  const rows = filterCosts(await loadCosts(u, vi), sp);
  const counted = rows.filter((c) => c.status === "APPROVED");
  const sum = (list: typeof rows) => list.reduce((n, c) => n + c.amount, 0);
  const waiting = sum(rows.filter((c) => c.status === "SUBMITTED"));
  const query = new URLSearchParams(Object.entries(sp).filter(([, v]) => v) as [string, string][]);
  const tab = (k: string) => {
    const p = new URLSearchParams(query);
    if (k) p.set("tab", k);
    else p.delete("tab");
    return "/expenses" + (p.size ? "?" + p : "");
  };
  const filtered = [...query.keys()].some((k) => k !== "tab");
  const groups = { STAFF: l("Nhân viên", "Staff"), VENDOR: l("Nhà cung cấp", "Supplier"), MATERIAL: l("Vật tư", "Materials"), COMPANY: l("Công ty chi", "Company") };
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <h1 className="h1">{l("Tất cả chi phí", "All expenses")}</h1>
        <a className="btn" href={`/api/finance-export?what=expenses&${query}`}>{l("Xuất Excel", "Export to Excel")}</a>
      </div>
      <Cards
        items={[
          [l("Chi phí theo Ref", "Job costs"), vnd(sum(counted.filter((c) => c.masterId)))],
          [l("Chi phí chung", "Overhead"), vnd(sum(counted.filter((c) => !c.masterId)))],
          [l("Số khoản chi", "Number of expenses"), String(new Set(counted.map((c) => c.of)).size)],
        ]}
      />
      <Tabs at={sp.tab ?? ""} items={[["", l("Tất cả", "All"), tab("")], ["staff", l("Nhân viên", "Staff"), tab("staff")], ["vendor", l("Nhà cung cấp", "Suppliers"), tab("vendor")], ["material", l("Vật tư", "Materials"), tab("material")]]} />
      <form className={`card ${filterGrid}`}>
        {sp.tab && <input type="hidden" name="tab" value={sp.tab} />}
        <FilterField label={l("Từ ngày", "From")}><input type="date" name="from" defaultValue={sp.from} className="input dark:[color-scheme:dark]" /></FilterField>
        <FilterField label={l("Đến ngày", "To")}><input type="date" name="to" defaultValue={sp.to} className="input dark:[color-scheme:dark]" /></FilterField>
        <FilterField label={l("Ref hoặc nội dung", "Job or description")}><input name="q" defaultValue={sp.q} className="input" placeholder="AGY27-009" /></FilterField>
        <FilterField label={l("Dịch vụ", "Service")}>
          <select name="service" defaultValue={sp.service ?? ""} className="input">
            <option value="">{l("Tất cả", "All")}</option>
            {codes.map((c) => <option key={c} value={c}>{serviceName(c, lang)}</option>)}
          </select>
        </FilterField>
        <FilterField label={l("Trạng thái", "Status")}>
          <select name="status" defaultValue={sp.status ?? ""} className="input">
            <option value="">{l("Đã duyệt và chờ duyệt", "Approved and pending")}</option>
            <option value="APPROVED">{l("Đã duyệt", "Approved")}</option>
            <option value="SUBMITTED">{l("Chờ duyệt", "Pending approval")}</option>
            <option value="RETURNED">{l("Trả lại để sửa", "Returned")}</option>
            <option value="REJECTED">{l("Từ chối", "Rejected")}</option>
          </select>
        </FilterField>
        <FilterButtons vi={vi} filterLabel={l("Lọc", "Filter")} resetHref={filtered ? tab("").split("?")[0] + (sp.tab ? "?tab=" + sp.tab : "") : undefined} />
      </form>
      <div className="card !p-0">
        {!rows.length ? (
          <p className="muted py-8 text-center">{l("Chưa có chi phí nào", "No expenses yet")}</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="table">
              <thead>
                <tr>
                  <th>{l("Ngày", "Date")}</th>
                  <th>Ref</th>
                  <th>{l("Nội dung", "Description")}</th>
                  <th>{l("Người chi / NCC", "Paid by / Supplier")}</th>
                  <th className="!text-right">{l("Số tiền", "Amount")}</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((c) => (
                  <tr key={c.key}>
                    <td className="whitespace-nowrap">{fmtDate(c.date) || "—"}</td>
                    <td className="whitespace-nowrap">{c.href ? <Link className="link" href={c.href}>{c.ref}</Link> : c.ref}</td>
                    <td>
                      {c.link ? <Link className="font-medium hover:underline" href={c.link}>{c.what}</Link> : <span className="font-medium">{c.what}</span>}
                      <div className="text-xs text-slate-500">
                        {[groups[c.group], c.sub].filter(Boolean).join(" · ")}
                        {c.noReceipt && <span className="text-amber-700 dark:text-amber-400"> · {l("thiếu biên lai", "no receipt")}</span>}
                      </div>
                    </td>
                    <td>{c.who}</td>
                    <td className={num}>
                      {vnd(c.amount)}
                      {c.status !== "APPROVED" && <div><StatusPill status={c.status} vi={vi} /></div>}
                      {c.unpriced && <div className="text-xs text-amber-700 dark:text-amber-400">{l("có vật tư chưa có giá", "a material has no price")}</div>}
                    </td>
                  </tr>
                ))}
                {(!sp.status || sp.status === "APPROVED") && (
                  <tr className="font-bold">
                    <td colSpan={4}>
                      {l("Tổng cộng", "Total")}
                      {waiting > 0 && <span className="muted font-normal"> · {l(`chưa gồm ${vnd(waiting)} chờ duyệt`, `without ${vnd(waiting)} pending`)}</span>}
                    </td>
                    <td className={num}>{vnd(sum(counted))}</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
