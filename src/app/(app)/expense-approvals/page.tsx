import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { getLang } from "@/lib/i18n-server";
import { canApproveFinance, duplicatesOf } from "@/lib/financeServer";
import { inTeam, teamOf } from "@/lib/peopleServer";
import { listExpenses } from "@/lib/expenseQueries";
import { vnd } from "@/lib/finance";
import { loadRates } from "@/lib/sheetServer";
import { RatesButton } from "@/components/sheets/RatesButton";
import { ExpenseTable } from "@/components/ExpenseTable";

export const metadata = { title: "Chi phí chờ duyệt" };

export default async function Approvals() {
  const u = await requireUser();
  const accountant = canApproveFinance(u);
  const team = await teamOf(u);
  if (!accountant && !team.size) redirect("/my-expenses");
  const lang = await getLang();
  const vi = lang === "vi";
  const rows = (await listExpenses(u, { team })).filter((e) => e.status === "SUBMITTED" && (accountant || inTeam(team, u, e)));
  const flags = new Map(await Promise.all(rows.map(async (e) => [e.id, (await duplicatesOf(e.id)).length] as const)));
  const flagged = [...flags.values()].filter(Boolean).length;
  const missing = rows.filter((e) => !e.files).length;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
      <div>
        <h1 className="h1">{vi ? "Chi phí chờ duyệt" : "Expense approvals"}</h1>
        <p className="muted">
          {rows.length} {vi ? "chi phí" : "expenses"} · {vnd(rows.reduce((s, e) => s + e.amountVnd, 0))}
          {flagged > 0 && <span className="ml-2 font-semibold text-red-600">⚠ {flagged} {vi ? "có thể trùng biên lai" : "possible duplicates"}</span>}
          {missing > 0 && <span className="ml-2 text-amber-600">{missing} {vi ? "thiếu biên lai" : "without receipt"}</span>}
        </p>
        <p className="help">{vi ? "Mở từng chi phí để xem biên lai, phân bổ và duyệt / trả lại / từ chối." : "Open each expense to check the receipt and allocation, then approve, return or reject."}</p>
      </div>
        {accountant && <RatesButton vi={vi} rates={await loadRates()} />}
      </div>
      <div className="card !p-0">
        <ExpenseTable rows={rows} vi={vi} flags={flags} empty={vi ? "Không có chi phí nào chờ duyệt 🎉" : "Nothing waiting for approval 🎉"} />
      </div>
    </div>
  );
}
