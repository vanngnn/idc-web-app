"use client";

import { useState } from "react";
import { ChevronDown } from "lucide-react";
import { nameKey } from "@/lib/stock";

export type CatalogueItem = { name: string; unit: string };
const OTHER = "\u0000other";

/** Picks a material from the catalogue; "other" switches to typing a name that isn't in it. */
export function MaterialName({ list, value, onChange, className, label, hint, other, autoFocus, required }: { list: CatalogueItem[]; value: string; onChange: (name: string, unit?: string) => void; className: string; label: string; hint: string; other: string; autoFocus?: boolean; required?: boolean }) {
  const known = list.find((m) => nameKey(m.name) === nameKey(value));
  const [typing, setTyping] = useState(false);
  if (!list.length || typing || (value && !known))
    return <input className={className} value={value} aria-label={label} required={required} maxLength={200} autoFocus={autoFocus || typing} placeholder={hint} onChange={(e) => (setTyping(true), onChange(e.target.value))} />;
  return (
    <span className="relative block">
      <select
        className={`${className} appearance-none !pr-8 ${value ? "" : "text-stone-400"}`}
        value={known?.name ?? ""}
        aria-label={label}
        required={required}
        autoFocus={autoFocus}
        onChange={(e) => {
          if (e.target.value === OTHER) {
            setTyping(true);
            onChange("");
          } else onChange(e.target.value, list.find((m) => m.name === e.target.value)?.unit);
        }}
      >
        <option value="">{hint}</option>
        {list.map((m) => (
          <option key={m.name}>{m.name}</option>
        ))}
        <option value={OTHER}>{other}</option>
      </select>
      <ChevronDown size={14} aria-hidden className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-stone-500" />
    </span>
  );
}
