"use client";

import { useState } from "react";
import { cash, tidy, type Cur, type Debt } from "@/lib/accounts";
import { fmtDate } from "@/lib/format";
import { ServiceTag } from "../Badges";
import { readAmount, writeAmount } from "./amount";
import { num } from "./look";

export type Picked = Record<string, number>;
export const pickedTotal = (p: Picked, cur: Cur) => tidy(Object.values(p).reduce((n, x) => n + x, 0), cur);
export const pickedRows = (p: Picked) => Object.entries(p).map(([key, amount]) => ({ key, amount }));

/** An amount box that keeps what is being typed, such as "12." */
export function AmountInput({ value, cur, onChange, label, className = "" }: { value: number; cur: Cur; onChange: (n: number) => void; label: string; className?: string }) {
  const [text, setText] = useState<string | null>(null);
  return <input className={`input text-right tabular-nums ${className}`} inputMode="decimal" aria-label={label} value={text ?? writeAmount(value, cur)} onChange={(e) => { setText(e.target.value); onChange(readAmount(e.target.value, cur)); }} onBlur={() => setText(null)} />;
}

/** Ticks the Refs a payment settles. A ticked Ref is settled in full, or as far as `max` goes, unless a smaller amount is typed. */
export function DebtPicker({ vi, cur, side, debts, picked, onChange, max }: { vi: boolean; cur: Cur; side: "IN" | "OUT"; debts: Debt[]; picked: Picked; onChange: (p: Picked) => void; max?: number }) {
  const l = (a: string, b: string) => (vi ? a : b);
  if (!debts.length) return <p className="muted py-4">{side === "IN" ? l("Khách hàng này không còn Ref nào chưa thu.", "This client has no unpaid Refs.") : l("Vendor này không còn khoản nào chưa trả.", "Nothing is owed to this vendor.")}</p>;
  const toggle = (d: Debt, on: boolean) => {
    const next = { ...picked };
    if (!on) delete next[d.key];
    else {
      const room = max === undefined ? Infinity : Math.max(0, tidy(max - pickedTotal(picked, cur), cur));
      next[d.key] = d.noTa ? (Number.isFinite(room) ? room : 0) : Math.min(d.left, room);
    }
    onChange(next);
  };
  return (
    <div className="overflow-x-auto">
      <table className="table">
        <thead><tr><th className="w-8" /><th>{l("Ref / Tàu", "Ref / Vessel")}</th>{side === "IN" && <th>{l("Dịch vụ", "Service")}</th>}<th className="!text-right">{side === "IN" ? l("Còn phải thu", "Still owed") : l("Còn phải trả", "Still to pay")}</th><th className="!text-right">{l("Lần này", "This time")}</th></tr></thead>
        <tbody>
          {debts.map((d) => {
            const on = d.key in picked;
            return (
              <tr key={d.key}>
                <td><input type="checkbox" className="h-4 w-4" checked={on} aria-label={`${d.ref} ${d.sub}`} onChange={(e) => toggle(d, e.target.checked)} /></td>
                <td><span className="font-medium">{d.ref}</span><div className="text-xs text-slate-500">{[fmtDate(d.date), d.sub].filter(Boolean).join(" · ")}</div></td>
                {side === "IN" && <td><ServiceTag service={d.service} /></td>}
                <td className={num}>{d.noTa ? <span className="text-slate-500">{l("Chưa có Trip Account", "No Trip Account yet")}</span> : cash(d.left, cur)}</td>
                <td className="text-right">{on && <AmountInput className="!w-32" cur={cur} value={picked[d.key]} label={`${l("Số tiền cho", "Amount for")} ${d.ref} ${d.sub}`} onChange={(n) => onChange({ ...picked, [d.key]: d.noTa ? n : Math.min(n, d.left) })} />}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

/** Debt before, this payment, debt after. */
export function BeforeAfter({ vi, side, cur, before, amount }: { vi: boolean; side: "IN" | "OUT"; cur: Cur; before: number; amount: number }) {
  const l = (a: string, b: string) => (vi ? a : b),
    after = tidy(before - amount, cur);
  return (
    <dl className="space-y-3 rounded-xl bg-slate-50 p-4 dark:bg-slate-950">
      <div className="row"><dt>{l("Công nợ trước thanh toán", "Owed before")}</dt><dd className="tabular-nums">{cash(before, cur)}</dd></div>
      <div className="row"><dt>{side === "IN" ? l("Số tiền nhận", "Received") : l("Thanh toán lần này", "This payment")}</dt><dd className="font-semibold tabular-nums text-emerald-700 dark:text-emerald-400">−{cash(amount, cur)}</dd></div>
      <div className="row border-t border-slate-200 pt-3 font-semibold dark:border-slate-700"><dt>{after < 0 ? l("Dư sau thanh toán", "Credit after") : l("Công nợ còn lại", "Still owed")}</dt><dd className={`text-lg font-bold tabular-nums ${after > 0 ? "text-orange-600 dark:text-orange-400" : "text-emerald-700 dark:text-emerald-400"}`}>{cash(Math.abs(after), cur)}</dd></div>
    </dl>
  );
}
