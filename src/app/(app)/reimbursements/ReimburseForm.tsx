"use client";

import { Fragment, useActionState, useState } from "react";
import { ActionForm } from "@/components/ActionForm";
import { payReimbursements } from "@/actions/finance";
import { vnd } from "@/lib/finance";
import { todayIso } from "@/lib/format";

type Due = { id: string; name: string; count: number; amount: number; refs: { id: string; ref: string; title: string; amount: number }[] };

/** Pick employees, then record one transfer each (a batch when several are paid together). */
export function ReimburseForm({ due, vi }: { due: Due[]; vi: boolean }) {
  const l = (a: string, b: string) => (vi ? a : b);
  const [picked, setPicked] = useState<string[]>([]);
  const [open, setOpen] = useState<string | null>(null);
  const [state, action, pending] = useActionState(payReimbursements, undefined);
  const total = due.filter((d) => picked.includes(d.id)).reduce((s, d) => s + d.amount, 0);
  if (!due.length) return <p className="muted py-8 text-center">{l("Không có khoản hoàn ứng nào đang chờ 🎉", "No reimbursements outstanding 🎉")}</p>;
  return (
    <ActionForm action={action} className="space-y-4">
      <table className="table">
        <thead>
          <tr>
            <th className="w-10">
              <input
                type="checkbox"
                aria-label={l("Chọn tất cả", "Select all")}
                checked={picked.length === due.length}
                onChange={(e) => setPicked(e.target.checked ? due.map((d) => d.id) : [])}
              />
            </th>
            <th>{l("Nhân viên", "Employee")}</th>
            <th className="text-right">{l("Số chi phí", "Expenses")}</th>
            <th className="text-right">{l("Phải trả", "Payable")}</th>
          </tr>
        </thead>
        <tbody>
          {due.map((d) => (
            <Fragment key={d.id}>
              <tr>
                <td>
                  <input
                    type="checkbox"
                    name="employee"
                    value={d.id}
                    checked={picked.includes(d.id)}
                    onChange={(e) => setPicked((p) => (e.target.checked ? [...p, d.id] : p.filter((x) => x !== d.id)))}
                  />
                </td>
                <td>
                  <button type="button" className="link" onClick={() => setOpen(open === d.id ? null : d.id)}>{d.name}</button>
                </td>
                <td className="text-right tabular-nums">{d.count}</td>
                <td className="text-right font-semibold tabular-nums">{vnd(d.amount)}</td>
              </tr>
              {open === d.id &&
                d.refs.map((r) => (
                  <tr key={r.id} className="bg-slate-50 text-sm dark:bg-slate-900">
                    <td />
                    <td colSpan={2}>
                      <a className="link" href={`/expenses/${r.id}`}>{r.ref}</a> · {r.title}
                    </td>
                    <td className="text-right tabular-nums">{vnd(r.amount)}</td>
                  </tr>
                ))}
            </Fragment>
          ))}
        </tbody>
      </table>
      <div className="grid items-end gap-3 rounded-xl bg-slate-50 p-4 dark:bg-slate-800 md:grid-cols-[1fr_1fr_1fr_1.2fr_auto]">
        <div>
          <div className="text-xs text-slate-500">{l("Đã chọn", "Selected")}</div>
          <div className="font-semibold">{picked.length} · {vnd(total)}</div>
        </div>
        <label className="text-xs text-slate-500">
          {l("Ngày thanh toán", "Paid on")}
          <input type="date" name="paidOn" defaultValue={todayIso()} className="input mt-1" />
        </label>
        <label className="text-xs text-slate-500">
          {l("Hình thức", "Method")}
          <select name="method" className="input mt-1">
            <option value="BANK">{l("Chuyển khoản", "Bank transfer")}</option>
            <option value="CASH">{l("Tiền mặt", "Cash")}</option>
          </select>
        </label>
        <label className="text-xs text-slate-500">
          {l("Mã giao dịch / ghi chú", "Transaction ref")}
          <input name="reference" className="input mt-1" />
        </label>
        <button className="btn-primary h-10" disabled={!picked.length || pending}>
          {l("Ghi nhận thanh toán", "Record payment")}
        </button>
      </div>
      {state?.error && <p className="error">{state.error}</p>}
      {state?.ok && <p className="notice">{state.message}</p>}
    </ActionForm>
  );
}
