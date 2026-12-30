import { redirect } from "next/navigation";
import { desc } from "drizzle-orm";
import { db, t } from "@/db";
import { requireUser } from "@/lib/auth";
import { getLang } from "@/lib/i18n-server";
import { canApproveFinance } from "@/lib/financeServer";
import { leftOn, paidParts } from "@/lib/payrollBooks";
import { vnd } from "@/lib/finance";
import { fmtDate } from "@/lib/format";
import { ReimburseForm } from "./ReimburseForm";

export const metadata = { title: "Hoàn ứng nhân viên" };

export default async function Reimbursements() {
  const u = await requireUser();
  if (!canApproveFinance(u)) redirect("/my-expenses");
  const vi = (await getLang()) === "vi";
  const users = new Map((await db.select({ id: t.users.id, n: t.users.fullName }).from(t.users)).map((x) => [x.id, x.n]));
  const parts = await paidParts();
  const open = (await db
      .select()
      .from(t.expenses))
    .filter((e) => e.paidBy === "EMPLOYEE" && e.status === "APPROVED" && !e.reimbursementId && e.employeeId);
  const due = [...new Set(open.map((e) => e.employeeId!))]
    .map((id) => {
      const mine = open.filter((e) => e.employeeId === id);
      return {
        id,
        name: users.get(id) ?? "—",
        count: mine.length,
        amount: mine.reduce((s, e) => s + leftOn(e, parts), 0),
        refs: mine.map((e) => ({ id: e.id, ref: e.ref, title: e.title, amount: leftOn(e, parts) })),
      };
    })
    .sort((a, b) => b.amount - a.amount);
  const history = (await db.select().from(t.reimbursements).orderBy(desc(t.reimbursements.createdAt)).limit(100));
  return (
    <div className="space-y-4">
      <div>
        <h1 className="h1">{vi ? "Hoàn ứng nhân viên" : "Employee reimbursements"}</h1>
        <p className="muted">
          {vi ? "Tổng đang chờ hoàn ứng:" : "Total outstanding:"} <b>{vnd(due.reduce((s, d) => s + d.amount, 0))}</b>
        </p>
        <p className="help">
          {vi
            ? "Mỗi nhân viên được trả một lần cho tất cả chi phí đã duyệt; chọn nhiều nhân viên để ghi nhận một đợt chi. Thanh toán hoàn ứng không tạo thêm chi phí."
            : "Each employee is paid once for all their approved expenses; select several to record one payment batch. Paying does not add another expense."}
        </p>
      </div>
      <div className="card"><ReimburseForm due={due} vi={vi} /></div>
      <section className="card !p-0">
        <h2 className="section-title px-5 pt-4">{vi ? "Đã hoàn ứng" : "Paid reimbursements"}</h2>
        {history.length ? (
          <table className="table">
            <thead>
              <tr>
                <th>{vi ? "Mã" : "Ref"}</th>
                <th>{vi ? "Nhân viên" : "Employee"}</th>
                <th>{vi ? "Ngày" : "Date"}</th>
                <th>{vi ? "Hình thức" : "Method"}</th>
                <th>{vi ? "Mã giao dịch" : "Reference"}</th>
                <th className="text-right">{vi ? "Số tiền" : "Amount"}</th>
              </tr>
            </thead>
            <tbody>
              {history.map((r) => (
                <tr key={r.id}>
                  <td className="font-semibold">{r.ref}{r.batch && <span className="ml-1 text-xs text-slate-500">· {r.batch}</span>}</td>
                  <td>{users.get(r.employeeId)}</td>
                  <td>{fmtDate(r.paidOn)}</td>
                  <td>{r.method === "CASH" ? (vi ? "Tiền mặt" : "Cash") : vi ? "Chuyển khoản" : "Bank"}</td>
                  <td>{r.reference || "—"}</td>
                  <td className="text-right tabular-nums">{vnd(r.amountVnd)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p className="muted p-6 text-center">{vi ? "Chưa có" : "None yet"}</p>
        )}
      </section>
    </div>
  );
}
