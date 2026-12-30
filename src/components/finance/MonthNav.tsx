"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { nextMonth } from "@/lib/clientLedger";

/** ← Tháng 12/2026 → and "Tất cả". `href` is the address without the month. */
export function MonthNav({ vi, month, href }: { vi: boolean; month: string; href: string }) {
  const router = useRouter(),
    to = (m: string) => `${href}${href.includes("?") ? "&" : "?"}month=${m}`;
  return (
    <span className="flex flex-wrap items-center gap-2">
      {month && <Link scroll={false} className="btn" href={to(nextMonth(month, -1))} aria-label={vi ? "Tháng trước" : "Previous month"}>←</Link>}
      <input key={month} type="month" className="input !w-auto dark:[color-scheme:dark]" aria-label={vi ? "Tháng" : "Month"} defaultValue={month} onChange={(e) => /^20\d\d-\d\d$/.test(e.target.value) && router.push(to(e.target.value), { scroll: false })} />
      {month && <Link scroll={false} className="btn" href={to(nextMonth(month))} aria-label={vi ? "Tháng sau" : "Next month"}>→</Link>}
      <Link scroll={false} className={month ? "btn" : "btn-primary"} href={to("all")}>{vi ? "Tất cả" : "All"}</Link>
    </span>
  );
}
