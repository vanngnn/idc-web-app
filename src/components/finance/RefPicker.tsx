"use client";

import { useState } from "react";
import { X } from "lucide-react";
import type { RefChoice } from "@/lib/reportRefs";
import { plainText } from "@/lib/vendorCosts";
import { SearchBox } from "../stock/kit";

/** Any number of Refs, found by number or vessel. */
export function RefPicker({ vi, refs, picked, onChange, one = false }: { vi: boolean; refs: RefChoice[]; /** codes */ picked: string[]; onChange: (codes: string[]) => void; one?: boolean }) {
  const [q, setQ] = useState("");
  const words = plainText(q).split(/\s+/).filter(Boolean),
    found = words.length ? refs.filter((r) => !picked.includes(r.code) && words.every((w) => plainText(`${r.code} ${r.vessel}`).includes(w))).slice(0, 8) : [];
  const add = (code: string) => { onChange(one ? [code] : [...picked, code]); setQ(""); };
  return (
    <div className="space-y-2">
      {picked.length > 0 && <div className="flex flex-wrap gap-2">{picked.map((c) => <span key={c} className="pill inline-flex items-center gap-1 bg-teal-50 text-teal-800 dark:bg-teal-950 dark:text-teal-300">{c}<button type="button" className="p-0.5" aria-label={`${vi ? "Bỏ" : "Remove"} ${c}`} onClick={() => onChange(picked.filter((x) => x !== c))}><X size={13} /></button></span>)}</div>}
      <div className="flex" onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); if (found[0]) add(found[0].code); } }}><SearchBox value={q} onChange={setQ} hint={one ? (vi ? "Tìm Ref hoặc tên tàu…" : "Find a Ref or vessel…") : vi ? "Tìm và chọn một hoặc nhiều Ref…" : "Find and choose one or more Refs…"} /></div>
      {words.length > 0 && (
        <ul className="divide-y divide-slate-200 overflow-hidden rounded-xl border border-slate-200 text-sm dark:divide-slate-700 dark:border-slate-700">
          {found.map((r) => <li key={r.id}><button type="button" className="flex w-full items-center gap-2 px-3 py-2.5 text-left hover:bg-slate-50 dark:hover:bg-slate-800" onClick={() => add(r.code)}><b className="font-medium">{r.code}</b><span className="truncate text-slate-500">{r.vessel}</span></button></li>)}
          {!found.length && <li className="muted px-3 py-2.5">{vi ? "Không tìm thấy Ref" : "No Ref found"}</li>}
        </ul>
      )}
    </div>
  );
}
