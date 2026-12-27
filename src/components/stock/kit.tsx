"use client";

import { ChevronDown, Search } from "lucide-react";
import { control, focus } from "../ServiceFormParts";
import type { StockEntry } from "@/lib/stock";
import { fmtQty } from "@/lib/dunnage";

export type L = (vi: string, en: string) => string;
export const field = `${control} ${focus} px-4`;
export const GREEN = "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300";
export const ORANGE = "bg-orange-100 text-orange-800 dark:bg-orange-950 dark:text-orange-300";
export const BLUE = "bg-sky-100 text-sky-800 dark:bg-sky-950 dark:text-sky-300";
export const GREY = "bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300";
export const GREEN_TEXT = "text-emerald-700 dark:text-emerald-400";
export const ORANGE_TEXT = "text-orange-700 dark:text-orange-400";
export const RED_TEXT = "text-red-600 dark:text-red-400";
export const num = "text-right tabular-nums";
export const digits = (v: string) => v.replace(/[^\d.,]/g, "").slice(0, 14);

export function SearchBox({ value, onChange, hint }: { value: string; onChange: (v: string) => void; hint: string }) {
  return (
    <span className="relative block min-w-0 flex-1 basis-56">
      <Search size={15} aria-hidden className="pointer-events-none absolute left-4 top-3 text-slate-400" />
      <input type="search" className={`${control} ${focus} pl-10 pr-4`} value={value} placeholder={hint} aria-label={hint} onChange={(e) => onChange(e.target.value)} />
    </span>
  );
}

export function Pick({ value, onChange, label, children, className = "" }: { value: string; onChange: (v: string) => void; label: string; children: React.ReactNode; className?: string }) {
  return (
    <span className={`relative block ${className}`}>
      <select className={`${control} ${focus} appearance-none pl-4 pr-10`} value={value} aria-label={label} onChange={(e) => onChange(e.target.value)}>
        {children}
      </select>
      <ChevronDown size={16} aria-hidden className="pointer-events-none absolute right-4 top-3 text-stone-500" />
    </span>
  );
}

export function Stat({ name, value, red }: { name: string; value: React.ReactNode; red?: boolean }) {
  return (
    <div className="card !p-4">
      <div className="muted">{name}</div>
      <div className={`mt-1 text-2xl font-semibold tabular-nums ${red ? RED_TEXT : ""}`}>{value}</div>
    </div>
  );
}

const lower = (s: string) => (/^\p{Lu}\p{Ll}/u.test(s) ? s[0].toLowerCase() + s.slice(1) : s);
export const lineText = (x: { qty: number; name: string }) => `${fmtQty(Math.abs(x.qty))} ${lower(x.name)}`;
export const linesText = (e: StockEntry) => e.lines.map(lineText).join(" · ");

export function TypeBadge({ type, l }: { type: StockEntry["type"]; l: L }) {
  const [text, tone] = {
    IN: [l("Nhập", "In"), GREEN],
    OUT: [l("Xuất", "Out"), GREY],
    SHIP: [l("Xuất", "Out"), GREY],
    MOVE: [l("Chuyển", "Transfer"), BLUE],
    COUNT: [l("Kiểm kê", "Count"), GREY],
  }[type];
  return <span className={`pill whitespace-nowrap ${tone}`}>{text}</span>;
}
export const DoneBadge = ({ done, l }: { done: boolean; l: L }) => <span className={`pill whitespace-nowrap ${done ? GREEN : ORANGE}`}>{done ? l("Hoàn tất", "Done") : l("Dự kiến", "Planned")}</span>;
