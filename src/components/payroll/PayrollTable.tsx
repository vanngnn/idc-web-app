"use client";

import Link from "next/link";
import { useState } from "react";
import { plain, stateOf, totals, type PayrollRow } from "@/lib/payroll";
import { plainText } from "@/lib/vendorCosts";
import { num } from "../finance/look";
import { SearchBox } from "../stock/kit";

export const leftTone = (n: number) => (n < 0 ? "text-red-600 dark:text-red-400" : "");

export function PayrollTable({ vi, rows, month }: { vi: boolean; rows: PayrollRow[]; month: string }) {
  const l = (a: string, b: string) => (vi ? a : b);
  const [q, setQ] = useState(""),
    [show, setShow] = useState("");
  const words = plainText(q).split(/\s+/).filter(Boolean),
    found = rows.filter((r) => words.every((w) => plainText(r.name).includes(w))),
    list = found.filter((r) => !show || stateOf(r) === show),
    sum = totals(list);
  return (
    <div className="space-y-4">
      <SearchBox value={q} onChange={setQ} hint={l("Tìm nhân viên…", "Find an employee…")} />
      <div className="flex flex-wrap gap-2">
        {([["", l("Tất cả", "All")], ["DUE", l("Còn phải trả", "Still to pay")], ["BACK", l("Cần quyết toán", "To settle")]] as const).map(([k, name]) => (
          <button key={k} type="button" aria-pressed={show === k} onClick={() => setShow(k)} className={`rounded-full px-4 py-2 text-sm ${show === k ? "bg-slate-200 font-medium dark:bg-slate-800" : "text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"}`}>{name} · {found.filter((r) => !k || stateOf(r) === k).length}</button>
        ))}
      </div>
      <div className="overflow-x-auto">
        <table className="table [&_td]:!px-2 [&_th]:!whitespace-normal [&_th]:!px-2 [&_th]:align-bottom">
          <thead><tr><th>{l("Nhân viên", "Employee")}</th>{[l("Lương + thưởng", "Salary + bonus"), "CTP", l("Chi phí", "Expenses"), l("Tổng được nhận", "Entitled to"), l("Tạm ứng*", "Advance*"), l("Đã thanh toán", "Paid"), l("Còn lại", "Left")].map((h) => <th key={h} className="!text-right">{h}</th>)}</tr></thead>
          <tbody>
            {list.map((r) => (
              <tr key={r.id}>
                <td className="min-w-32"><Link className="link font-medium" href={`/payroll/${r.id}?month=${month}`}>{r.name}</Link>{!r.listed && <div className="text-xs text-slate-500">{l("Chưa có lương trong kỳ", "No salary this month")}</div>}{r.waiting > 0 && <div className="text-xs text-amber-700 dark:text-amber-400">{l("Chờ duyệt", "Pending")} {plain(r.waiting)}</div>}</td>
                {[r.salary + r.bonus, r.ctp, r.cost, r.gross, r.advance, r.paid].map((n, i) => <td key={i} className={num}>{plain(n)}</td>)}
                <td className={`${num} font-semibold ${leftTone(r.left)}`}>{r.left.toLocaleString("vi-VN")}</td>
              </tr>
            ))}
            {!list.length && <tr><td colSpan={8} className="muted !py-6 text-center">{rows.length ? l("Không tìm thấy", "Nothing found") : l("Chưa có dữ liệu. Mở Thiết lập kỳ lương để chọn nhân viên và nhập lương.", "Nothing yet. Open the payroll settings to choose employees and enter salaries.")}</td></tr>}
          </tbody>
          {list.length > 0 && <tfoot><tr className="font-semibold"><td>{l("Tổng", "Total")}</td>{[sum.pay, sum.ctp, sum.cost, sum.gross, sum.advance, sum.paid].map((n, i) => <td key={i} className={num}>{plain(n)}</td>)}<td className={`${num} ${leftTone(sum.left)}`}>{sum.left.toLocaleString("vi-VN")}</td></tr></tfoot>}
        </table>
      </div>
      <p className="muted">{l("Đơn vị: VND. CTP và chi phí lấy từ báo cáo tuần đã duyệt. Số âm là đã trả nhiều hơn số được nhận, cần quyết toán lại.", "In VND. CTP and expenses come from approved weekly reports. A negative figure means more was paid than due and has to be settled.")}<br />{l("* Chỉ trừ phần tạm ứng đã quyết toán bằng chi phí được duyệt.", "* Only the part of an advance already accounted for by approved expenses is taken off.")}</p>
    </div>
  );
}
