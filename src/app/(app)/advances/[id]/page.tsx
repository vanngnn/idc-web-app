import Link from "next/link";
import { notFound } from "next/navigation";
import { eq } from "drizzle-orm";
import { db, t, first } from "@/db";
import { requireUser } from "@/lib/auth";
import { getLang } from "@/lib/i18n-server";
import { portfolio } from "@/lib/portfolio";
import { advanceBalance, canApproveFinance, seesAllFinance } from "@/lib/financeServer";
import { listExpenses } from "@/lib/expenseQueries";
import { expenseFormData } from "@/lib/expenseOptions";
import { ADVANCE_STATUS, vnd } from "@/lib/finance";
import { fmtDate } from "@/lib/format";
import { fmtStamp } from "@/lib/dates";
import { AdvanceActions } from "@/components/AdvanceUI";
import { ExpenseTable } from "@/components/ExpenseTable";
import { ExpenseButton } from "@/components/ExpenseForm";

export default async function AdvancePage({ params }: { params: Promise<{ id: string }> }) {
  const u = await requireUser();
  const lang = await getLang();
  const vi = lang === "vi";
  const l = (a: string, b: string) => (vi ? a : b);
  const a = (await first(db.select().from(t.advances).where(eq(t.advances.id, (await params).id))));
  if (!a) notFound();
  const owner = a.employeeId === u.id || a.createdById === u.id;
  if (!seesAllFinance(u) && !owner) notFound();
  const b = (await advanceBalance(a));
  const users = new Map((await db.select({ id: t.users.id, n: t.users.fullName }).from(t.users)).map((x) => [x.id, x.n]));
  const master = a.masterId ? (await portfolio(u)).find((j) => j.id === a.masterId) : null;
  const expenses = (await listExpenses(u, seesAllFinance(u) ? {} : { mineOnly: true })).filter((e) => e.advanceId === a.id);
  const s = ADVANCE_STATUS[a.status];

  const calc: [string, number, string?][] = [
    [l("Số tiền tạm ứng", "Amount advanced"), b.issued],
    [l("Chi phí đã duyệt", "Approved expenses"), -b.applied],
    ...(b.pending ? [[l("Chi phí chờ duyệt (chưa tính)", "Pending expenses (not counted yet)"), b.pending, "text-slate-400"] as [string, number, string]] : []),
    ...(a.refundedVnd ? [[l("Nhân viên đã hoàn trả", "Returned by employee"), -a.refundedVnd] as [string, number]] : []),
    ...(a.extraPaidVnd ? [[l("Công ty đã trả thêm", "Extra paid by company"), a.extraPaidVnd] as [string, number]] : []),
  ];

  return (
    <div className="space-y-4">
      <Link className="link text-sm" href="/advances">← {l("Tạm ứng & Quyết toán", "Cash advances")}</Link>
      <div>
        <div className="muted">{a.ref}</div>
        <h1 className="h1">{a.purpose}</h1>
        <div className="mt-1 flex items-center gap-2 text-sm">
          <span className={`pill ${s[2]}`}>{vi ? s[0] : s[1]}</span>
          {users.get(a.employeeId)}
          {master && <> · <Link className="link" href={`/jobs/${master.id}?tab=finance`}>{master.code}</Link></>}
          {a.deadline && <> · {l("Hạn quyết toán", "Settle by")} {fmtDate(a.deadline)}</>}
        </div>
        <p className="mt-1 text-xs text-slate-500">
          {l("Đề nghị", "Requested")}: {fmtStamp(a.createdAt)}
          {a.issuedOn && ` · ${l("Đã chi", "Issued")}: ${fmtDate(a.issuedOn)} (${a.issueMethod === "CASH" ? l("tiền mặt", "cash") : l("chuyển khoản", "bank")}${a.issueReference ? ", " + a.issueReference : ""})`}
          {a.settledOn && ` · ${l("Quyết toán", "Settled")}: ${fmtDate(a.settledOn)}`}
          {a.statusNote && ` · ${a.statusNote}`}
        </p>
      </div>

      <section className="card max-w-xl space-y-1">
        <h2 className="section-title mb-2">{l("Quyết toán tạm ứng", "Advance settlement")}</h2>
        {calc.map(([k, v, cls]) => (
          <div key={k} className={`flex justify-between text-sm ${cls ?? ""}`}>
            <span>{k}</span>
            <span className="tabular-nums">{v < 0 ? "−" : ""}{vnd(Math.abs(v))}</span>
          </div>
        ))}
        <div className="flex justify-between border-t border-slate-200 pt-2 font-semibold dark:border-slate-700">
          <span>
            {a.status === "SETTLED"
              ? l("Đã quyết toán", "Settled")
              : b.balance > 0
                ? l("Nhân viên phải hoàn trả", "Employee must return")
                : b.balance < 0
                  ? l("Công ty phải trả thêm", "Company owes the employee")
                  : l("Còn lại", "Remaining")}
          </span>
          <span className="tabular-nums">{vnd(Math.abs(b.balance))}</span>
        </div>
      </section>

      <AdvanceActions vi={vi} id={a.id} status={a.status} accountant={canApproveFinance(u)} owner={owner} balance={b.balance} pending={b.pending} />

      <section className="card !p-0">
        <div className="flex items-center justify-between px-5 pt-4">
          <h2 className="section-title">{l("Chi phí trừ vào tạm ứng", "Expenses paid from this advance")}</h2>
          {a.status === "ISSUED" && owner && (
            <ExpenseButton lang={lang} data={(await expenseFormData(u, lang))} defaultTargets={a.masterId ? [a.masterId] : []} className="btn btn-sm" />
          )}
        </div>
        <ExpenseTable rows={expenses} vi={vi} empty={l("Chưa có chi phí nào — chọn nguồn “Sử dụng tiền tạm ứng” khi thêm chi phí.", "None yet — choose “Paid from cash advance” when adding an expense.")} />
      </section>
    </div>
  );
}
