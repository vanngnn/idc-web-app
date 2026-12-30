"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { ChevronDown, Plus, Search } from "lucide-react";
import { quickCreateCustomer } from "@/actions/agy";
import { tidyRefCode } from "@/lib/refCode";
import type { Option } from "./JobForm";

/**
 * Searchable client dropdown with "+ Thêm khách hàng mới" (create a client inline).
 * Submits the chosen id through a hidden input called `name`.
 */
export function ClientPicker({
  name = "customerId",
  customers: initial,
  value,
  onChange,
  vi,
  required,
  className = "input",
}: {
  name?: string;
  customers: Option[];
  value: string;
  /** `code`: given to a client added here */
  onChange: (id: string, name?: string, code?: string) => void;
  vi: boolean;
  required?: boolean;
  /** look of the closed box */
  className?: string;
}) {
  const [customers, setCustomers] = useState(initial);
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [adding, setAdding] = useState(false);
  const [draft, setDraft] = useState({ name: "", shortName: "", code: "" });
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const close = (e: MouseEvent) => {
      if (box.current && !box.current.contains(e.target as Node)) {
        setOpen(false);
        setAdding(false);
      }
    };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, []);

  const selected = customers.find((c) => c.id === value);
  const shown = useMemo(() => {
    const s = q.trim().toLowerCase();
    return s ? customers.filter((c) => c.name.toLowerCase().includes(s)) : customers;
  }, [q, customers]);

  const save = () =>
    start(async () => {
      setError(null);
      const r = await quickCreateCustomer(draft.name, draft.shortName, draft.code);
      if (r.error || !r.customer) return setError(r.error ?? "Error");
      setCustomers((cs) => [...cs, r.customer!].sort((a, b) => a.name.localeCompare(b.name)));
      onChange(r.customer.id, r.customer.name, r.customer.code);
      setAdding(false);
      setOpen(false);
      setDraft({ name: "", shortName: "", code: "" });
    });

  return (
    <div ref={box} className="relative">
      <input type="hidden" name={name} value={value} />
      <button
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        className={`flex items-center justify-between text-left ${className}`}
        onClick={() => setOpen((o) => !o)}
      >
        <span className={selected ? "" : "text-slate-400"}>
          {selected?.name ?? (vi ? "Chọn khách hàng" : "Choose a client")}
        </span>
        <ChevronDown size={15} className="text-slate-400" />
      </button>
      {required && !value && <span className="sr-only">{vi ? "Bắt buộc" : "Required"}</span>}

      {open && (
        <div className="absolute z-50 mt-1 w-full rounded-lg border border-slate-200 bg-white shadow-lg dark:border-slate-700 dark:bg-slate-900">
          {!adding ? (
            <>
              <div className="flex items-center gap-2 border-b border-slate-200 px-3 py-2 dark:border-slate-700">
                <Search size={14} className="text-slate-400" />
                <input
                  autoFocus
                  value={q}
                  onChange={(e) => setQ(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      if (shown[0]) {
                        onChange(shown[0].id, shown[0].name);
                        setOpen(false);
                      }
                    }
                  }}
                  placeholder={vi ? "Tìm khách hàng…" : "Search clients…"}
                  className="w-full bg-transparent text-sm outline-none"
                />
              </div>
              <ul role="listbox" className="max-h-56 overflow-y-auto py-1 text-sm">
                {shown.map((c) => (
                  <li key={c.id}>
                    <button
                      type="button"
                      role="option"
                      aria-selected={c.id === value}
                      className={`w-full px-3 py-1.5 text-left hover:bg-slate-100 dark:hover:bg-slate-800 ${c.id === value ? "font-semibold text-sky-700 dark:text-sky-400" : ""}`}
                      onClick={() => {
                        onChange(c.id, c.name);
                        setOpen(false);
                        setQ("");
                      }}
                    >
                      {c.name}
                    </button>
                  </li>
                ))}
                {!shown.length && (
                  <li className="px-3 py-2 text-slate-500">{vi ? "Không tìm thấy" : "No match"}</li>
                )}
              </ul>
              <button
                type="button"
                className="flex w-full items-center gap-1 border-t border-slate-200 px-3 py-2 text-left text-sm font-medium text-sky-700 hover:bg-slate-50 dark:border-slate-700 dark:text-sky-400 dark:hover:bg-slate-800"
                onClick={() => {
                  setAdding(true);
                  setDraft((d) => ({ ...d, name: q }));
                }}
              >
                <Plus size={14} /> {vi ? "Thêm khách hàng mới" : "Add new client"}
              </button>
            </>
          ) : (
            <div className="space-y-2 p-3 text-sm">
              <div className="font-semibold">{vi ? "Thêm khách hàng mới" : "Add new client"}</div>
              <input
                autoFocus
                className="input"
                placeholder={vi ? "Tên khách hàng *" : "Client name *"}
                value={draft.name}
                onChange={(e) => setDraft({ ...draft, name: e.target.value })}
              />
              <div className="grid grid-cols-[1fr_90px] gap-2">
                <input
                  className="input"
                  placeholder={vi ? "Tên viết tắt" : "Short name"}
                  value={draft.shortName}
                  onChange={(e) => setDraft({ ...draft, shortName: e.target.value })}
                />
                <input
                  className="input"
                  placeholder={vi ? "Mã (LP)" : "Code (LP)"}
                  maxLength={6}
                  value={draft.code}
                  onChange={(e) => setDraft({ ...draft, code: tidyRefCode(e.target.value) })}
                />
              </div>
              {error && <p className="error">{error}</p>}
              <div className="flex justify-end gap-2">
                <button type="button" className="btn btn-sm" onClick={() => setAdding(false)}>
                  {vi ? "Hủy" : "Cancel"}
                </button>
                <button type="button" className="btn-primary btn-sm" disabled={!draft.name.trim() || pending} onClick={save}>
                  {vi ? "Lưu khách hàng" : "Save client"}
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
