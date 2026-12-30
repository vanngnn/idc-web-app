"use client";

import Link from "next/link";
import { useState } from "react";
import { ChevronRight, Download } from "lucide-react";
import { plainText, type VendorBalance } from "@/lib/vendorCosts";
import { SearchBox } from "../stock/kit";
import { good, num, owed } from "../finance/look";

/** Tổng hợp: what is owed to each vendor, whatever the month. */
export function VendorList({ vi, list }: { vi: boolean; list: VendorBalance[] }) {
  const l = (a: string, b: string) => (vi ? a : b);
  const [q, setQ] = useState(""),
    [show, setShow] = useState("");
  const words = plainText(q).split(/\s+/).filter(Boolean);
  const found = list.filter((v) => words.every((w) => plainText(v.name + " " + v.code).includes(w)));
  const groups = { "": found, open: found.filter((v) => !v.settled), paid: found.filter((v) => v.settled) } as Record<string, VendorBalance[]>;
  const rows = groups[show],
    sum = (k: "total" | "paid" | "left") => rows.reduce((n, v) => n + v[k], 0).toLocaleString("vi-VN"),
    money = (n: number) => n.toLocaleString("vi-VN");
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <SearchBox value={q} onChange={setQ} hint={l("Tìm tên hoặc mã Vendor…", "Find a vendor by name or code…")} />
        <a className="btn" href={`/api/finance-export?${new URLSearchParams({ what: "vendors", show, q })}`}><Download size={15} aria-hidden /> {l("Xuất Excel", "Export Excel")}</a>
      </div>
      <div className="flex flex-wrap gap-2">
        {([["", l("Tất cả", "All")], ["open", l("Còn công nợ", "Still owed")], ["paid", l("Đã thanh toán", "Paid")]] as const).map(([k, name]) => (
          <button key={k} type="button" aria-pressed={show === k} className={show === k ? "chip-active" : "chip"} onClick={() => setShow(k)}>{name} ({groups[k].length})</button>
        ))}
      </div>
      <div className="overflow-x-auto">
        <table className="table">
          <thead>
            <tr>
              <th>Vendor</th>
              {[l("Tổng phát sinh", "Total charged"), l("Đã trả", "Paid"), l("Còn phải trả", "Still to pay")].map((h) => <th key={h} className="!text-right">{h}</th>)}
              <th aria-hidden className="w-8" />
            </tr>
          </thead>
          <tbody>
            {rows.map((v) => (
              <tr key={v.id} className="relative hover:bg-slate-50 dark:hover:bg-slate-800/50">
                <td>
                  {/* the link covers the row */}
                  <Link className="font-semibold after:absolute after:inset-0" href={v.href}>{v.name}</Link>
                  {v.code && <div className="text-xs text-slate-500">{v.code}</div>}
                </td>
                <td className={num}>{money(v.total)}</td>
                <td className={num}>{money(v.paid)}</td>
                <td className={`${num} font-semibold ${v.left > 0 ? owed.OUT : good}`}>{money(v.left)}</td>
                <td><ChevronRight size={16} aria-hidden className="text-slate-400" /></td>
              </tr>
            ))}
            {!rows.length && <tr><td colSpan={5} className="muted !py-8 text-center">{list.length ? l("Không tìm thấy vendor nào", "No vendor found") : l("Chưa có khoản phải trả nào", "Nothing to pay yet")}</td></tr>}
          </tbody>
          {rows.length > 1 && <tfoot><tr className="font-semibold"><td>{l("Tổng cộng", "Total")}</td><td className={num}>{sum("total")}</td><td className={num}>{sum("paid")}</td><td className={num}>{sum("left")}</td><td /></tr></tfoot>}
        </table>
      </div>
    </div>
  );
}
