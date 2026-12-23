import Link from "next/link";
import { desc } from "drizzle-orm";
import { db, t } from "@/db";
import { requireUser } from "@/lib/auth";
import { getLang } from "@/lib/i18n-server";
import { portfolio } from "@/lib/portfolio";
import { advanceBalance, canApproveFinance, seesAllFinance } from "@/lib/financeServer";
import { ADVANCE_STATUS, vnd } from "@/lib/finance";
import { fmtDate } from "@/lib/format";
import { fmtDay } from "@/lib/dates";
import { getActiveUsers } from "@/lib/data";
import { RequestAdvanceButton } from "@/components/AdvanceUI";

export const metadata = { title: "Tạm ứng & Quyết toán" };

export default async function Advances() {
  const u = await requireUser();
  const vi = (await getLang()) === "vi";
  const all = seesAllFinance(u);
  const jobs = (await portfolio(u));
  const users = new Map((await db.select({ id: t.users.id, n: t.users.fullName }).from(t.users)).map((x) => [x.id, x.n]));
  const listed = (await db
      .select()
      .from(t.advances)
      .orderBy(desc(t.advances.createdAt)))
    .filter((a) => all || a.employeeId === u.id || a.createdById === u.id);
  const rows = await Promise.all(listed.map(async (a) => ({ ...a, b: await advanceBalance(a) })));
  const outstanding = rows.filter((a) => a.status === "ISSUED").reduce((s, a) => s + Math.max(0, a.b.balance), 0);
  const masters = jobs.filter((j) => j.service === "AGY" && !j.masterId && j.status !== "CANCELLED" && j.status !== "DONE").map((j) => ({ id: j.id, name: `${j.code} · ${j.vesselName}` }));
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="h1">{vi ? "Tạm ứng & Quyết toán" : "Cash advances & settlement"}</h1>
          <p className="muted">
            {vi ? "Tạm ứng chưa quyết toán:" : "Unsettled advances:"} <b>{vnd(outstanding)}</b>
          </p>
          <p className="help">
            {vi
              ? "Tạm ứng không phải chi phí của hồ sơ — chỉ các chi phí thực tế có biên lai mới được tính vào hồ sơ."
              : "An advance is not a job cost — only the documented expenses paid from it are."}
          </p>
        </div>
        <RequestAdvanceButton vi={vi} masters={masters} users={(await getActiveUsers()).map((x) => ({ id: x.id, name: x.fullName }))} accountant={canApproveFinance(u)} meId={u.id} />
      </div>
      <div className="card overflow-x-auto !p-0">
        {rows.length ? (
          <table className="table">
            <thead>
              <tr>
                <th>{vi ? "Mã" : "Ref"}</th>
                <th>{vi ? "Nhân viên" : "Employee"}</th>
                <th>{vi ? "Ngày đề nghị" : "Requested"}</th>
                <th>{vi ? "Ngày chi" : "Issued"}</th>
                <th>AGY</th>
                <th>{vi ? "Mục đích" : "Purpose"}</th>
                <th className="text-right">{vi ? "Tạm ứng" : "Advanced"}</th>
                <th className="text-right">{vi ? "Chi phí đã duyệt" : "Approved expenses"}</th>
                <th className="text-right">{vi ? "Còn lại" : "Remaining"}</th>
                <th>{vi ? "Hạn quyết toán" : "Deadline"}</th>
                <th>{vi ? "Trạng thái" : "Status"}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((a) => {
                const s = ADVANCE_STATUS[a.status];
                const partly = a.status === "ISSUED" && a.b.applied > 0;
                const late = a.status === "ISSUED" && a.deadline && a.deadline < new Date().toISOString().slice(0, 10);
                return (
                  <tr key={a.id}>
                    <td><Link className="link font-semibold" href={`/advances/${a.id}`}>{a.ref}</Link></td>
                    <td>{users.get(a.employeeId)}</td>
                    <td className="whitespace-nowrap">{fmtDay(a.createdAt)}</td>
                    <td className="whitespace-nowrap">{fmtDate(a.issuedOn) || "—"}</td>
                    <td>{a.masterId ? jobs.find((j) => j.id === a.masterId)?.code ?? "—" : "—"}</td>
                    <td>{a.purpose}</td>
                    <td className="text-right tabular-nums">{vnd(a.amountVnd)}</td>
                    <td className="text-right tabular-nums">{vnd(a.b.applied)}</td>
                    <td className="text-right font-semibold tabular-nums">{a.status === "ISSUED" ? vnd(a.b.balance) : "—"}</td>
                    <td className={`whitespace-nowrap ${late ? "font-semibold text-red-600" : ""}`}>{fmtDate(a.deadline) || "—"}</td>
                    <td>
                      <span className={`pill whitespace-nowrap ${s[2]}`}>
                        {partly ? (vi ? "Quyết toán một phần" : "Partly settled") : vi ? s[0] : s[1]}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        ) : (
          <p className="muted p-8 text-center">{vi ? "Chưa có khoản tạm ứng nào" : "No cash advances yet"}</p>
        )}
      </div>
    </div>
  );
}
