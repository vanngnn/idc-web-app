"use client";

import { useEffect, useRef } from "react";
import { CalendarDays, ChevronDown } from "lucide-react";
import { periodName, type Period } from "@/lib/period";
import { PeriodNav } from "./PeriodNav";

/** The period as one button that opens the choices. */
export function PeriodMenu({ vi, period, today, href }: { vi: boolean; period: Period; today: string; href: string }) {
  const box = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const close = (e: Event) => { if (box.current?.open && (e instanceof KeyboardEvent ? e.key === "Escape" : !box.current.contains(e.target as Node))) box.current.open = false; };
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", close);
    return () => { document.removeEventListener("pointerdown", close); document.removeEventListener("keydown", close); };
  }, []);
  return (
    <details ref={box} className="relative print:hidden">
      <summary className="btn cursor-pointer list-none [&::-webkit-details-marker]:hidden"><CalendarDays size={15} aria-hidden /> {periodName(period, vi)} <ChevronDown size={14} aria-hidden /></summary>
      <div className="absolute left-0 z-20 mt-2 w-max max-w-[calc(100vw-4rem)] rounded-xl border border-slate-200 bg-white p-3 shadow-lg dark:border-slate-700 dark:bg-slate-900"><PeriodNav vi={vi} period={period} today={today} href={href} /></div>
    </details>
  );
}
