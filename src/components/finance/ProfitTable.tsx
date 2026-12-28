"use client";
import Link from "next/link";
import { ChevronDown, ChevronRight } from "lucide-react";
import { useState } from "react";
import { cash } from "@/lib/accounts";
import { vnd } from "@/lib/finance";

export type ProfitRow = { id: string; name: string; sub: string; href?: string; revenue: number; cost: number; pending: number; /** Trip Account in USD without an exchange rate */ noRate?: number; lines: ProfitRow[] };

/** Voyages with their services folded under them. */
export function ProfitTable({ rows, total, vi }: { rows: ProfitRow[]; total: ProfitRow; vi: boolean }) {
  const l = (a: string, b: string) => (vi ? a : b);
  const [open, setOpen] = useState<Set<string>>(new Set());
  const num = "text-right tabular-nums whitespace-nowrap";
  const cells = (x: ProfitRow) => {
    const profit = x.revenue - x.cost;
    return (
      <>
        <td className={num}>
          {vnd(x.revenue)}
          {!!x.noRate && <div className="text-xs font-normal text-amber-700 dark:text-amber-400">+ {cash(x.noRate, "USD", vi)} {l("chưa có tỷ giá", "without a rate")}</div>}
        </td>
        <td className={num}>
          {vnd(x.cost)}
          {x.pending > 0 && <div className="text-xs font-normal text-slate-500">+ {vnd(x.pending)} {l("chờ duyệt", "pending")}</div>}
        </td>
        <td className={`${num} ${profit < 0 ? "text-red-600 dark:text-red-400" : profit > 0 ? "text-emerald-700 dark:text-emerald-400" : ""}`}>{vnd(profit)}</td>
        <td className={num}>{x.revenue ? ((100 * profit) / x.revenue).toLocaleString(vi ? "vi-VN" : "en-US", { maximumFractionDigits: 1 }) + "%" : "—"}</td>
      </>
    );
  };
  const toggle = (id: string) => {
    const next = new Set(open);
    if (!next.delete(id)) next.add(id);
    setOpen(next);
  };
  if (!rows.length) return <p className="muted py-8 text-center">{l("Không có hồ sơ nào", "No jobs")}</p>;
  return (
    <div className="overflow-x-auto">
      <table className="table">
        <thead>
          <tr>
            <th>{l("Ref / Tàu", "Job / Vessel")}</th>
            {[l("Khoản thu", "Revenue"), l("Chi phí", "Cost"), l("Chênh lệch", "Difference"), "%"].map((h) => <th key={h} className="!text-right">{h}</th>)}
          </tr>
        </thead>
        {rows.map((v) => {
          const many = v.lines.length > 1,
            shown = open.has(v.id);
          return (
            <tbody key={v.id}>
              <tr className="font-semibold">
                <td>
                  {many ? (
                    <button type="button" className="flex items-center gap-1" aria-expanded={shown} onClick={() => toggle(v.id)}>
                      {shown ? <ChevronDown size={16} /> : <ChevronRight size={16} />} {v.name}
                    </button>
                  ) : v.href ? <Link className="link" href={v.href}>{v.name}</Link> : v.name}
                  <div className="text-xs font-normal text-slate-500">{v.sub}</div>
                </td>
                {cells(v)}
              </tr>
              {many && shown && v.lines.map((x) => (
                <tr key={x.id} className="text-slate-600 dark:text-slate-300">
                  <td className="!pl-9">
                    {x.href ? <Link className="link" href={x.href}>{x.name}</Link> : x.name}
                    <div className="text-xs text-slate-500">{x.sub}</div>
                  </td>
                  {cells(x)}
                </tr>
              ))}
            </tbody>
          );
        })}
        <tbody>
          <tr className="border-t-2 border-slate-300 font-bold dark:border-slate-600">
            <td>{total.name}</td>
            {cells(total)}
          </tr>
        </tbody>
      </table>
    </div>
  );
}
