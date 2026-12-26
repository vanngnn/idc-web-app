import Link from "next/link";
import { Paperclip } from "lucide-react";
import { EXPENSE_STATUS, categoryName, paidByShort, paymentState, vnd } from "@/lib/finance";
import type { ExpenseRow } from "@/lib/expenseQueries";
import { fmtDate } from "@/lib/format";

export function StatusPill({ status, vi }: { status: string; vi: boolean }) {
  const s = EXPENSE_STATUS[status];
  return <span className={`pill whitespace-nowrap ${s?.[2] ?? ""}`}>{s ? (vi ? s[0] : s[1]) : status}</span>;
}

/** Where an expense is charged: one job ref, "3 hồ sơ AGY", or overhead. */
export function chargedTo(e: ExpenseRow, vi: boolean) {
  if (e.overhead) return vi ? "Chi phí chung công ty" : "Company overhead";
  const masters = new Set(e.lines.map((x) => x.masterId));
  if (e.lines.length === 1) return e.lines[0].serviceCode ?? e.lines[0].masterCode;
  if (masters.size > 1) return vi ? `${masters.size} hồ sơ AGY` : `${masters.size} AGY jobs`;
  return `${e.lines[0].masterCode} · ${e.lines.length} ${vi ? "dịch vụ" : "services"}`;
}

export function ExpenseTable({
  rows,
  vi,
  empty,
  /** on a job page show only the share charged to the matching allocation lines */
  shareOf,
  flags,
}: {
  rows: ExpenseRow[];
  vi: boolean;
  empty: string;
  shareOf?: (line: { masterId: string; serviceJobId: string | null }) => boolean;
  flags?: Map<string, number>;
}) {
  if (!rows.length) return <p className="muted py-8 text-center">{empty}</p>;
  return (
    <div className="overflow-x-auto">
      <table className="table">
        <thead>
          <tr>
            <th>{vi ? "Mã" : "Ref"}</th>
            <th>{vi ? "Nội dung" : "Description"}</th>
            <th>{vi ? "Ngày chi" : "Date"}</th>
            <th>{vi ? "Hồ sơ" : "Charged to"}</th>
            <th>{vi ? "Người chi" : "Employee"}</th>
            <th>{vi ? "Nguồn" : "Paid by"}</th>
            <th className="text-right">{shareOf ? (vi ? "Phân bổ" : "Share") : vi ? "Số tiền" : "Amount"}</th>
            <th>{vi ? "Duyệt" : "Approval"}</th>
            <th>{vi ? "Thanh toán" : "Payment"}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((e) => {
            const share = shareOf ? e.lines.filter(shareOf).reduce((s, x) => s + x.amountVnd, 0) : e.amountVnd;
            const [pay, payCls] = paymentState(e, vi);
            const dup = flags?.get(e.id);
            return (
              <tr key={e.id}>
                <td className="whitespace-nowrap">
                  <Link className="link font-semibold" href={`/expenses/${e.id}`}>{e.ref}</Link>
                  {dup ? <span className="pill ml-1 bg-red-100 text-red-700 dark:bg-red-950 dark:text-red-300" title={vi ? "Có thể trùng" : "Possible duplicate"}>⚠ {dup}</span> : null}
                </td>
                <td>
                  {e.title}
                  <div className="flex items-center gap-2 text-xs text-slate-500">
                    {[categoryName(e.category, vi), e.merchant].filter(Boolean).join(" · ")}
                    {e.files > 0 && (
                      <span className="flex items-center gap-0.5"><Paperclip size={11} />{e.files}</span>
                    )}
                    {e.files === 0 && <span className="text-amber-600">{vi ? "thiếu biên lai" : "no receipt"}</span>}
                  </div>
                </td>
                <td className="whitespace-nowrap">{fmtDate(e.expenseDate)}</td>
                <td className="whitespace-nowrap">{chargedTo(e, vi)}</td>
                <td>{e.employee ?? "—"}</td>
                <td>{paidByShort(e.paidBy, vi)}</td>
                <td className="whitespace-nowrap text-right tabular-nums">
                  {vnd(share)}
                  {shareOf && share !== e.amountVnd && <div className="text-xs text-slate-500">/ {vnd(e.amountVnd)}</div>}
                  {e.currency !== "VND" && <div className="text-xs text-slate-500">{e.amount} {e.currency}</div>}
                </td>
                <td><StatusPill status={e.status} vi={vi} /></td>
                <td className={`whitespace-nowrap text-sm ${payCls}`}>{pay}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
