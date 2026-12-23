import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { getLang } from "@/lib/i18n-server";
import { listExpenses } from "@/lib/expenseQueries";
import { expenseFormData } from "@/lib/expenseOptions";
import { vnd } from "@/lib/finance";
import { ExpenseTable } from "@/components/ExpenseTable";
import { ExpenseButton } from "@/components/ExpenseForm";

export const metadata = { title: "Chi phí của tôi" };

export default async function MyExpenses() {
  const u = await requireUser();
  const lang = await getLang();
  const vi = lang === "vi";
  const rows = (await listExpenses(u, { mineOnly: true }));
  const sum = (f: (e: (typeof rows)[number]) => boolean) => rows.filter(f).reduce((s, e) => s + e.amountVnd, 0);
  const mineEmp = (e: (typeof rows)[number]) => e.paidBy === "EMPLOYEE" && e.employeeId === u.id;
  const cards: [string, number, string?][] = [
    [vi ? "Đã gửi" : "Submitted", sum((e) => e.status !== "DRAFT")],
    [vi ? "Chờ duyệt" : "Pending approval", sum((e) => e.status === "SUBMITTED")],
    [vi ? "Chờ hoàn ứng" : "Awaiting reimbursement", sum((e) => mineEmp(e) && e.status === "APPROVED" && !e.reimbursementId), "text-amber-700 dark:text-amber-400"],
    [vi ? "Đã hoàn ứng" : "Reimbursed", sum((e) => mineEmp(e) && !!e.reimbursementId), "text-emerald-700 dark:text-emerald-400"],
  ];
  const returned = rows.filter((e) => e.status === "RETURNED");
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="h1">{vi ? "Chi phí của tôi" : "My expenses"}</h1>
          <p className="muted">
            {vi
              ? "Chi phí và biên lai bạn đã nhập, kể cả từ trang hồ sơ."
              : "Expenses and receipts you entered, including from job pages."}{" "}
            <Link className="link" href="/advances">{vi ? "Tạm ứng của tôi →" : "My cash advances →"}</Link>
          </p>
        </div>
        <ExpenseButton lang={lang} data={(await expenseFormData(u, lang))} label={vi ? "+ Chi phí mới" : "+ New expense"} />
      </div>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {cards.map(([k, v, cls]) => (
          <div key={k} className="card !p-4">
            <div className="text-sm text-slate-500">{k}</div>
            <div className={`mt-1 text-xl font-bold tabular-nums ${cls ?? ""}`}>{vnd(v)}</div>
          </div>
        ))}
      </div>
      {returned.length > 0 && (
        <div className="error">
          {vi ? "Kế toán đã trả lại để sửa: " : "Returned by accounting for changes: "}
          {returned.map((e, i) => (
            <span key={e.id}>
              {i > 0 && ", "}
              <Link className="underline" href={`/expenses/${e.id}`}>{e.ref}</Link>
              {e.statusNote && ` (${e.statusNote})`}
            </span>
          ))}
        </div>
      )}
      <div className="card !p-0">
        <ExpenseTable rows={rows} vi={vi} empty={vi ? "Bạn chưa nhập chi phí nào" : "You haven't entered any expenses yet"} />
      </div>
    </div>
  );
}
