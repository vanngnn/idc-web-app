"use client";

import { MoreHorizontal } from "lucide-react";
import { RED_TEXT } from "../stock/kit";

/** "⋯" at the end of a row. */
export function RowMenu({ label, items, busy }: { label: string; items: [text: string, go: () => void, danger?: boolean][]; busy?: boolean }) {
  return (
    <details
      className="relative inline-block text-left"
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) e.currentTarget.open = false;
      }}
    >
      <summary className="cursor-pointer list-none rounded p-1.5 text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800" aria-label={label}>
        <MoreHorizontal size={18} className="!transform-none" />
      </summary>
      <div className="absolute right-0 z-10 mt-1 w-40 rounded-lg border border-slate-200 bg-white py-1 text-sm shadow-lg dark:border-slate-700 dark:bg-slate-900">
        {items.map(([text, go, danger]) => (
          <button
            key={text}
            type="button"
            disabled={busy}
            className={`block w-full px-4 py-2 text-left hover:bg-slate-100 disabled:opacity-50 dark:hover:bg-slate-800 ${danger ? RED_TEXT : ""}`}
            onClick={(e) => {
              e.currentTarget.closest("details")!.open = false;
              go();
            }}
          >
            {text}
          </button>
        ))}
      </div>
    </details>
  );
}
