import Link from "next/link";
import type { CurrentUser } from "@/lib/auth";
import type { Lang } from "@/lib/i18n";
import { listExpenses, type ExpenseRow } from "@/lib/expenseQueries";
import { seesAllFinance } from "@/lib/financeServer";
import { fmtDate } from "@/lib/format";
import { fmtDay } from "@/lib/dates";
import { vnd } from "@/lib/finance";
import { nameKey } from "@/lib/stock";
import { vendorLabel } from "@/lib/vendors";
import { vendorFinder } from "@/lib/vendorServer";
import { VendorName } from "./VendorInput";

/** Approved "supplier" expenses by supplier: still to pay (Phải trả), or already paid (Giao dịch). */
export async function SupplierBills({ u, lang, paid, jobIds }: { u: CurrentUser; lang: Lang; paid: boolean; /** only expenses charged to these jobs */ jobIds?: string[] }) {
  if (!seesAllFinance(u)) return null;
  const l = (vi: string, en: string) => (lang === "vi" ? vi : en);
  const find = await vendorFinder(u);
  const groups = new Map<string, { name: string; id?: string; rows: ExpenseRow[] }>();
  for (const e of await listExpenses(u, { jobIds })) {
    if (e.paidBy !== "SUPPLIER" || e.status !== "APPROVED" || !!e.supplierPaidAt !== paid) continue;
    const v = find(e.merchant);
    const key = v?.id ?? nameKey(e.merchant ?? "");
    const g = groups.get(key) ?? { name: v ? vendorLabel(v) : e.merchant || l("Chưa ghi nhà cung cấp", "No supplier given"), id: v?.id, rows: [] };
    g.rows.push(e);
    groups.set(key, g);
  }
  if (!groups.size) return null;
  const sum = (rows: ExpenseRow[]) => rows.reduce((n, e) => n + e.amountVnd, 0);
  const list = [...groups.values()].sort((a, b) => sum(b.rows) - sum(a.rows));
  return (
    <section className="card">
      <div className="row">
        <h2 className="section-title">{paid ? l("Đã trả nhà cung cấp", "Paid to suppliers") : l("Chi phí chưa trả nhà cung cấp", "Unpaid supplier expenses")}</h2>
        <strong className="tabular-nums">{vnd(list.reduce((n, g) => n + sum(g.rows), 0))}</strong>
      </div>
      {list.map((g) => (
        <details key={g.id ?? g.name} className="border-t border-slate-100 py-3 dark:border-slate-800">
          <summary className="cursor-pointer">
            <span className="inline-flex w-[calc(100%-1.5rem)] justify-between gap-3">
              <span>
                <VendorName name={g.name} id={g.id} /> <span className="muted">({g.rows.length})</span>
              </span>
              <span className="tabular-nums">{vnd(sum(g.rows))}</span>
            </span>
          </summary>
          <ul className="mt-2 space-y-1 pl-4 text-sm">
            {g.rows.map((e) => (
              <li key={e.id} className="row">
                <span>
                  <Link className="link" href={"/expenses/" + e.id}>
                    {e.ref}
                  </Link>{" "}
                  · {fmtDate(e.expenseDate)} · {e.title}
                  {e.invoiceNo && ` · ${e.invoiceNo}`}
                  {e.supplierPaidAt && ` · ${l("trả ngày", "paid")} ${fmtDay(e.supplierPaidAt)}`}
                </span>
                <span className="flex items-center gap-3 tabular-nums">
                  {vnd(e.amountVnd)}
                </span>
              </li>
            ))}
          </ul>
        </details>
      ))}
    </section>
  );
}
