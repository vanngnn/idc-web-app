"use client";

import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { periodName, periodQuery, step, type Period, type PeriodKind } from "@/lib/period";

/** Week, month, year, chosen days or everything. `href` is the address without the period. */
export function PeriodNav({ vi, period, today, href }: { vi: boolean; period: Period; today: string; href: string }) {
  const l = (a: string, b: string) => (vi ? a : b);
  const router = useRouter(),
    to = (q: Record<string, string>) => `${href}${href.includes("?") ? "&" : "?"}${new URLSearchParams(q)}`;
  const [own, setOwn] = useState({ from: period.from || today.slice(0, 8) + "01", to: period.to || today });
  const moves = period.kind === "week" || period.kind === "month" || period.kind === "year";
  const choose = (kind: PeriodKind) => router.push(to(kind === "custom" ? { p: kind, ...own } : kind === "all" ? { p: kind } : { p: kind, d: period.kind === "all" || period.kind === "custom" ? today : period.day }), { scroll: false });
  const days = "input !w-auto dark:[color-scheme:dark]";
  return (
    <div className="flex flex-wrap items-center gap-2 print:hidden">
      <select className="input !w-auto" aria-label={l("Khoảng thời gian", "Period")} value={period.kind} onChange={(e) => choose(e.target.value as PeriodKind)}>
        <option value="week">{l("Tuần", "Week")}</option><option value="month">{l("Tháng", "Month")}</option><option value="year">{l("Năm", "Year")}</option><option value="custom">{l("Tùy chọn", "Custom")}</option><option value="all">{l("Tất cả thời gian", "All time")}</option>
      </select>
      {moves && (
        <span className="flex items-center gap-1">
          <Link scroll={false} className="btn !px-2" aria-label={l("Kỳ trước", "Previous")} href={to({ p: period.kind, d: step(period, -1) })}><ChevronLeft size={16} /></Link>
          <span className="px-1 text-sm font-medium tabular-nums">{periodName(period, vi)}</span>
          <Link scroll={false} className="btn !px-2" aria-label={l("Kỳ sau", "Next")} href={to({ p: period.kind, d: step(period, 1) })}><ChevronRight size={16} /></Link>
        </span>
      )}
      {period.kind === "custom" && (
        <form className="flex flex-wrap items-center gap-2" onSubmit={(e) => { e.preventDefault(); router.push(to({ p: "custom", ...own }), { scroll: false }); }}>
          <input type="date" className={days} aria-label={l("Từ ngày", "From")} value={own.from} max={own.to || undefined} onChange={(e) => setOwn({ ...own, from: e.target.value })} />
          <input type="date" className={days} aria-label={l("Đến ngày", "To")} value={own.to} min={own.from || undefined} onChange={(e) => setOwn({ ...own, to: e.target.value })} />
          <button className="btn">{l("Xem", "Show")}</button>
        </form>
      )}
    </div>
  );
}
export { periodQuery };
