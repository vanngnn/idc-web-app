"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { usePathname, useRouter } from "next/navigation";
import { ChevronDown, Search } from "lucide-react";
import { control, focus } from "@/components/ServiceFormParts";

type Choice = { id: string; name: string };

/** Search and two dropdowns of the job list; they apply at once and keep the rest of the address. */
export function Filters({ vi, params, customers, statuses }: { vi: boolean; params: Record<string, string>; customers: Choice[]; statuses: Choice[] }) {
  const router = useRouter(),
    path = usePathname(),
    [q, setQ] = useState(params.q ?? ""),
    [pending, start] = useTransition();
  const now = useRef(params);
  now.current = params;
  const go = (patch: Record<string, string>) => {
    const next = Object.entries({ ...now.current, ...patch }).filter(([, v]) => v);
    start(() => router.replace(`${path}?${new URLSearchParams(next)}`, { scroll: false }));
  };
  const latest = useRef(go);
  latest.current = go;
  useEffect(() => {
    if (q.trim() === (now.current.q ?? "")) return;
    const wait = setTimeout(() => latest.current({ q: q.trim() }), 300);
    return () => clearTimeout(wait);
  }, [q]);
  const pick = (key: string, all: string, list: Choice[]) => (
    <span className="relative block">
      <select aria-label={all} value={params[key] ?? ""} onChange={(e) => go({ [key]: e.target.value })} className={`${control} ${focus} appearance-none pl-4 pr-10`}>
        <option value="">{all}</option>
        {list.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
      </select>
      <ChevronDown size={16} aria-hidden className="pointer-events-none absolute right-4 top-3 text-stone-500" />
    </span>
  );
  const hint = vi ? "Tìm Ref, tên tàu, khách hàng…" : "Search Ref, vessel, client…";
  return (
    <div className="grid gap-2 md:grid-cols-[2fr_1fr_1fr]" aria-busy={pending}>
      <span className="relative block">
        <Search size={16} aria-hidden className="pointer-events-none absolute left-4 top-3 text-stone-500" />
        <input type="search" aria-label={hint} placeholder={hint} value={q} onChange={(e) => setQ(e.target.value)} className={`${control} ${focus} pl-10 pr-4`} />
      </span>
      {pick("customer", vi ? "Tất cả khách hàng" : "All clients", customers)}
      {pick("status", vi ? "Tất cả trạng thái" : "All statuses", statuses)}
    </div>
  );
}
