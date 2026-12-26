import { VendorName } from "@/components/VendorInput";
import { vendorFinder } from "@/lib/vendorServer";
import Link from "next/link";
import { redirect } from "next/navigation";
import { desc } from "drizzle-orm";
import { Paperclip } from "lucide-react";
import { db, t } from "@/db";
import { requireUser } from "@/lib/auth";
import { getLang } from "@/lib/i18n-server";
import { seesAllFinance } from "@/lib/financeServer";
import { listExpenses } from "@/lib/expenseQueries";
import { vnd } from "@/lib/finance";
import { fmtDate } from "@/lib/format";
import { fmtStamp } from "@/lib/dates";
import { chargedTo, StatusPill } from "@/components/ExpenseTable";

export const metadata = { title: "Chứng từ & Biên lai" };

export default async function Receipts({ searchParams }: { searchParams: Promise<{ q?: string; missing?: string }> }) {
  const u = await requireUser();
  if (!seesAllFinance(u)) redirect("/my-expenses");
  const vi = (await getLang()) === "vi";
  const sp = await searchParams;
  const q = (sp.q ?? "").trim().toLowerCase();
  const expenses = new Map((await listExpenses(u)).filter((e) => e.status !== "DRAFT").map((e) => [e.id, e]));
  const users = new Map((await db.select({ id: t.users.id, n: t.users.fullName }).from(t.users)).map((x) => [x.id, x.n]));
  const files = (await db.select().from(t.expenseFiles).orderBy(desc(t.expenseFiles.createdAt)));
  // same file attached to more than one expense = reused receipt
  const uses = new Map<string, number>();
  for (const f of files) if (expenses.has(f.expenseId)) uses.set(f.sha256, (uses.get(f.sha256) ?? 0) + 1);
  const rows = files
    .filter((f) => expenses.has(f.expenseId))
    .map((f) => ({ f, e: expenses.get(f.expenseId)! }))
    .filter(
      ({ f, e }) =>
        !q ||
        [f.fileName, e.ref, e.title, e.merchant, e.invoiceNo, e.employee, ...e.lines.flatMap((x) => [x.masterCode, x.serviceCode])]
          .join(" ")
          .toLowerCase()
          .includes(q),
    );
  const find = await vendorFinder(u);
  const missing = [...expenses.values()].filter((e) => !e.files);
  return (
    <div className="space-y-4">
      <div>
        <h1 className="h1">{vi ? "Chứng từ & Biên lai" : "Receipts & documents"}</h1>
        <p className="muted">
          {rows.length} {vi ? "tệp" : "files"}
          {missing.length > 0 && (
            <Link href="/receipts?missing=1" className="ml-2 text-amber-600 underline">
              {missing.length} {vi ? "chi phí thiếu biên lai" : "expenses without a receipt"}
            </Link>
          )}
        </p>
      </div>
      <form className="card">
        <input name="q" defaultValue={sp.q} className="input" placeholder={vi ? "Tìm tên tệp, mã chi phí, AGY, nhân viên, nhà cung cấp, số hóa đơn…" : "Search file, expense ref, AGY, employee, supplier, invoice no…"} />
      </form>
      {sp.missing === "1" ? (
        <div className="card space-y-1 text-sm">
          <h2 className="section-title mb-2">{vi ? "Chi phí thiếu biên lai" : "Expenses without a receipt"}</h2>
          {missing.map((e) => (
            <div key={e.id} className="flex justify-between">
              <span><Link className="link" href={`/expenses/${e.id}`}>{e.ref}</Link> · {e.title} · {e.employee ?? "—"}</span>
              <span className="tabular-nums">{vnd(e.amountVnd)}</span>
            </div>
          ))}
        </div>
      ) : (
        <div className="card overflow-x-auto !p-0">
          <table className="table">
            <thead>
              <tr>
                <th>{vi ? "Tệp" : "File"}</th>
                <th>{vi ? "Chi phí" : "Expense"}</th>
                <th>{vi ? "Hồ sơ" : "Charged to"}</th>
                <th>{vi ? "Ngày chi" : "Date"}</th>
                <th>{vi ? "Người tải lên" : "Uploaded by"}</th>
                <th className="text-right">{vi ? "Số tiền" : "Amount"}</th>
                <th>{vi ? "Duyệt" : "Approval"}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(({ f, e }) => (
                <tr key={f.id}>
                  <td>
                    <a className="link flex items-center gap-1" href={`/api/receipts/${f.id}`} target="_blank" rel="noreferrer">
                      <Paperclip size={13} /> {f.fileName}
                    </a>
                    {(uses.get(f.sha256) ?? 0) > 1 && (
                      <span className="pill mt-1 bg-red-100 text-red-700 dark:bg-red-950 dark:text-red-300">
                        ⚠ {vi ? `cùng tệp dùng cho ${uses.get(f.sha256)} chi phí` : `same file on ${uses.get(f.sha256)} expenses`}
                      </span>
                    )}
                  </td>
                  <td><Link className="link" href={`/expenses/${e.id}`}>{e.ref}</Link><div className="text-xs text-slate-500">{e.title}</div>{e.merchant && <div className="text-xs"><VendorName name={e.merchant} id={find(e.merchant)?.id} /></div>}</td>
                  <td className="whitespace-nowrap">{chargedTo(e, vi)}</td>
                  <td className="whitespace-nowrap">{fmtDate(e.expenseDate)}</td>
                  <td className="whitespace-nowrap text-sm">{f.uploadedById ? users.get(f.uploadedById) : "—"}<div className="text-xs text-slate-500">{fmtStamp(f.createdAt)}</div></td>
                  <td className="text-right tabular-nums">{vnd(e.amountVnd)}</td>
                  <td><StatusPill status={e.status} vi={vi} /></td>
                </tr>
              ))}
            </tbody>
          </table>
          {!rows.length && <p className="muted p-8 text-center">{vi ? "Chưa có biên lai nào" : "No receipts yet"}</p>}
        </div>
      )}
    </div>
  );
}
