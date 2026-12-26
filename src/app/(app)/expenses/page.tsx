import Link from "next/link";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { getLang } from "@/lib/i18n-server";
import { seesAllFinance, duplicatesOf } from "@/lib/financeServer";
import { listExpenses } from "@/lib/expenseQueries";
import { expenseFormData } from "@/lib/expenseOptions";
import { CATEGORY_GROUPS, TEMPLATE_CATEGORIES, EXPENSE_STATUS, vnd } from "@/lib/finance";
import { ExpenseTable } from "@/components/ExpenseTable";
import { ExpenseButton } from "@/components/ExpenseForm";
import { FilterButtons, FilterField, filterGrid } from "@/components/CreatedFilters";

export const metadata = { title: "Tất cả chi phí" };

type SP = Promise<Record<string, string | undefined>>;

const SOURCES = [
  ["", "Tất cả", "All"],
  ["COMPANY", "Công ty", "Company"],
  ["EMPLOYEE", "Nhân viên", "Employee"],
  ["SUPPLIER", "Nhà cung cấp", "Supplier"],
  ["ADVANCE", "Tạm ứng", "Advance"],
] as const;

export default async function AllExpenses({ searchParams }: { searchParams: SP }) {
  const u = await requireUser();
  if (!seesAllFinance(u)) redirect("/my-expenses");
  const lang = await getLang();
  const vi = lang === "vi";
  const sp = await searchParams;
  const q = (sp.q ?? "").trim().toLowerCase();

  const rows = (await listExpenses(u))
    .filter((e) => e.status !== "DRAFT" || e.createdById === u.id)
    .filter((e) => !sp.by || e.paidBy === sp.by)
    .filter((e) => !sp.status || e.status === sp.status)
    .filter((e) => !sp.category || e.category === sp.category)
    .filter((e) => !sp.from || e.expenseDate >= sp.from)
    .filter((e) => !sp.to || e.expenseDate <= sp.to)
    .filter((e) => (sp.overhead === "1" ? e.overhead : true))
    .filter(
      (e) =>
        !q ||
        [e.ref, e.title, e.merchant, e.invoiceNo, e.employee, ...e.lines.flatMap((x) => [x.masterCode, x.serviceCode])]
          .join(" ")
          .toLowerCase()
          .includes(q),
    );
  const flags = new Map(
    await Promise.all(rows.filter((e) => e.status === "SUBMITTED").map(async (e) => [e.id, (await duplicatesOf(e.id)).length] as const)),
  );
  const total = rows.filter((e) => e.status === "APPROVED").reduce((s, e) => s + e.amountVnd, 0);
  const href = (by: string) => {
    const p = new URLSearchParams(Object.entries(sp).filter(([k, v]) => v && k !== "by") as [string, string][]);
    if (by) p.set("by", by);
    return "/expenses" + (p.size ? "?" + p : "");
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="h1">{vi ? "Tất cả chi phí" : "All expenses"}</h1>
          <p className="muted">
            {vi ? "Đã duyệt trong danh sách:" : "Approved in this list:"} <b>{vnd(total)}</b>
          </p>
        </div>
        <ExpenseButton lang={lang} data={(await expenseFormData(u, lang))} />
      </div>
      <div className="flex flex-wrap gap-2">
        {SOURCES.map(([k, a, b]) => (
          <Link key={k} href={href(k)} className={(sp.by ?? "") === k ? "chip-active" : "chip"}>{vi ? a : b}</Link>
        ))}
      </div>
      <form className="card space-y-3">
        {sp.by && <input type="hidden" name="by" value={sp.by} />}
        <input name="q" defaultValue={sp.q} className="input" placeholder={vi ? "Tìm mã chi phí, nội dung, AGY, dịch vụ, nhân viên, nhà cung cấp…" : "Search ref, description, AGY, service, employee, supplier…"} />
        <div className={filterGrid}>
          <FilterField label={vi ? "Trạng thái duyệt" : "Approval"}>
            <select name="status" defaultValue={sp.status ?? ""} className="input">
              <option value="">{vi ? "Tất cả" : "All"}</option>
              {Object.entries(EXPENSE_STATUS).map(([k, [a, b]]) => (
                <option key={k} value={k}>{vi ? a : b}</option>
              ))}
            </select>
          </FilterField>
          <FilterField label={vi ? "Loại chi phí" : "Category"}>
            <select name="category" defaultValue={sp.category ?? ""} className="input">
              <option value="">{vi ? "Tất cả" : "All"}</option>
              {[...CATEGORY_GROUPS.flatMap((g) => g.items), ...Object.entries(TEMPLATE_CATEGORIES).map(([k, n]) => [k, ...n])].map(([k, a, b]) => (
                <option key={k} value={k}>{vi ? a : b}</option>
              ))}
            </select>
          </FilterField>
          <FilterField label={vi ? "Ngày chi từ" : "Date from"}>
            <input type="date" name="from" defaultValue={sp.from} className="input" />
          </FilterField>
          <FilterField label={vi ? "Ngày chi đến" : "Date to"}>
            <input type="date" name="to" defaultValue={sp.to} className="input" />
          </FilterField>
          <FilterButtons vi={vi} filterLabel={vi ? "Lọc" : "Filter"} resetHref={Object.values(sp).some(Boolean) ? "/expenses" : undefined} />
        </div>
      </form>
      <div className="card !p-0">
        <ExpenseTable rows={rows} vi={vi} flags={flags} empty={vi ? "Chưa có chi phí nào" : "No expenses yet"} />
      </div>
    </div>
  );
}
