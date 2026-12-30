"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { SlidersHorizontal, X } from "lucide-react";
import { closePeriod, savePeriod } from "@/actions/payroll";
import { monthName } from "@/lib/payroll";
import { readAmount, writeAmount } from "../finance/amount";
import { Modal } from "../Modal";

export type SettingsWeek = { key: string; no: number; dates: string; on: boolean; /** name of the other month it belongs to */ taken: string };
export type SettingsPerson = { id: string; name: string; on: boolean; salary: number; bonus: number; /** last month's figures, null when not on that list */ before: { salary: number; bonus: number } | null };

/** Everything that defines a month's payroll, in one window. */
export function PeriodSettings({ vi, month, closed, saved, weeks, payDates, people }: { vi: boolean; month: string; closed: boolean; saved: boolean; weeks: SettingsWeek[]; payDates: string[]; people: SettingsPerson[] }) {
  const l = (a: string, b: string) => (vi ? a : b);
  const router = useRouter();
  const start = () => ({ weeks: weeks.filter((w) => w.on).map((w) => w.key), dates: payDates, people: Object.fromEntries(people.filter((p) => p.on).map((p) => [p.id, { salary: p.salary, bonus: p.bonus }])) as Record<string, { salary: number; bonus: number }> });
  const [open, setOpen] = useState(false),
    [f, setF] = useState(start),
    [error, setError] = useState(""),
    [pending, go] = useTransition();
  const act = (fn: () => Promise<{ error?: string }>, done?: () => void) => go(async () => {
    setError("");
    const r = await fn().catch(() => ({ error: l("Không lưu được, thử lại", "Couldn't save, try again") }));
    if (r.error) return setError(r.error);
    done?.();
    router.refresh();
  });
  const chosen = Object.keys(f.people).length,
    before = people.filter((p) => p.before);
  const setPerson = (id: string, x: { salary: number; bonus: number } | null) => {
    const next = { ...f.people };
    if (x) next[id] = x;
    else delete next[id];
    setF({ ...f, people: next });
  };
  const money = (p: SettingsPerson, k: "salary" | "bonus", name: string) => <input className="input !px-2 text-right tabular-nums" inputMode="numeric" placeholder="0" disabled={closed || !f.people[p.id]} aria-label={`${name} ${p.name}`} value={writeAmount(f.people[p.id]?.[k] ?? 0, "VND")} onChange={(e) => setPerson(p.id, { ...f.people[p.id], [k]: readAmount(e.target.value, "VND") })} />;
  return (
    <>
      <button type="button" className="btn" onClick={() => { setF(start()); setError(""); setOpen(true); }}><SlidersHorizontal size={15} aria-hidden /> {l("Thiết lập kỳ lương", "Payroll settings")}</button>
      {open && (
        <Modal wide title={l("Thiết lập kỳ lương", "Payroll settings")} subtitle={monthName(month, vi)} onClose={() => !pending && setOpen(false)}>
          <form className="space-y-5" onSubmit={(e) => { e.preventDefault(); act(() => savePeriod(month, { weeks: f.weeks, payDates: f.dates.filter(Boolean), people: Object.entries(f.people).map(([id, x]) => ({ id, ...x })) }), () => setOpen(false)); }}>
            {closed && <p className="notice">{l("Kỳ lương đã chốt nên không sửa được lương và tuần chi phí. Vẫn ghi nhận thanh toán được.", "This payroll is closed, so salaries and weeks can't change. Payments can still be recorded.")}</p>}
            <fieldset disabled={closed}>
              <legend className="label">{l("Các tuần chi phí được tính trong kỳ", "Expense weeks settled with this month")}</legend>
              <div className="grid gap-2 sm:grid-cols-2">
                {weeks.map((w) => (
                  <label key={w.key} className={`flex items-center gap-3 rounded-lg border border-slate-200 px-3 py-2.5 dark:border-slate-700 ${w.taken ? "opacity-60" : ""}`}>
                    <input type="checkbox" className="h-4 w-4" disabled={!!w.taken} checked={f.weeks.includes(w.key)} onChange={(e) => setF({ ...f, weeks: e.target.checked ? [...f.weeks, w.key] : f.weeks.filter((k) => k !== w.key) })} />
                    <span><span className="font-medium">{l("Tuần", "Week")} {w.no}</span><span className="block text-xs text-slate-500">{w.dates}{w.taken && ` · ${l("đã tính trong", "belongs to")} ${w.taken}`}</span></span>
                  </label>
                ))}
              </div>
            </fieldset>
            <fieldset disabled={closed} className="border-t border-slate-200 pt-4 dark:border-slate-700">
              <legend className="sr-only">{l("Ngày thanh toán dự kiến", "Planned payment dates")}</legend>
              <div className="label">{l("Ngày thanh toán dự kiến", "Planned payment dates")}</div>
              <div className="space-y-2">
                {f.dates.map((d, i) => (
                  <div key={i} className="flex items-center gap-3">
                    <span className="flex-1 text-sm">{l("Lần", "Payment")} {i + 1}</span>
                    <input type="date" className="input !w-44 dark:[color-scheme:dark]" aria-label={`${l("Lần", "Payment")} ${i + 1}`} value={d} onChange={(e) => setF({ ...f, dates: f.dates.map((x, j) => (j === i ? e.target.value : x)) })} />
                    <button type="button" className="btn !px-2" aria-label={`${l("Bỏ lần", "Remove payment")} ${i + 1}`} onClick={() => setF({ ...f, dates: f.dates.filter((_, j) => j !== i) })}><X size={14} /></button>
                  </div>
                ))}
                {f.dates.length < 6 && !closed && <button type="button" className="link text-sm" onClick={() => setF({ ...f, dates: [...f.dates, ""] })}>{l("+ Thêm ngày", "+ Add a date")}</button>}
              </div>
            </fieldset>
            <div className="border-t border-slate-200 pt-4 dark:border-slate-700">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div><h3 className="font-semibold">{l("Người nhận lương", "Who is paid")} · {chosen}</h3><p className="muted">{l("Nhân viên thuộc kỳ lương, lương và thưởng của tháng (VND)", "Employees on this payroll, with their salary and bonus (VND)")}</p></div>
                {!closed && before.length > 0 && <button type="button" className="btn btn-sm" onClick={() => setF({ ...f, people: { ...Object.fromEntries(before.map((p) => [p.id, { salary: p.before!.salary, bonus: 0 }])), ...f.people } })}>{l("Lấy lương tháng trước", "Copy last month's salaries")}</button>}
              </div>
              <div className="mt-3 max-h-80 overflow-auto">
                <table className="table">
                  <thead><tr><th>{l("Nhân viên", "Employee")}</th><th className="w-36 !text-right">{l("Lương", "Salary")}</th><th className="w-36 !text-right">{l("Thưởng", "Bonus")}</th></tr></thead>
                  <tbody>{people.map((p) => (
                    <tr key={p.id}>
                      <td><label className="flex items-center gap-3"><input type="checkbox" className="h-4 w-4" disabled={closed} checked={!!f.people[p.id]} onChange={(e) => setPerson(p.id, e.target.checked ? { salary: p.salary || p.before?.salary || 0, bonus: p.bonus } : null)} /> {p.name}</label></td>
                      <td>{money(p, "salary", l("Lương", "Salary"))}</td>
                      <td>{money(p, "bonus", l("Thưởng", "Bonus"))}</td>
                    </tr>
                  ))}</tbody>
                </table>
              </div>
            </div>
            {error && <p role="alert" className="error">{error}</p>}
            <div className="flex flex-wrap justify-end gap-2 border-t border-slate-200 pt-4 dark:border-slate-700">
              {closed
                ? <button type="button" className="btn mr-auto" disabled={pending} onClick={() => act(() => closePeriod(month, false), () => setOpen(false))}>{l("Mở lại kỳ lương", "Reopen this payroll")}</button>
                : saved && <button type="button" className="btn mr-auto" disabled={pending} onClick={() => confirm(l(`Chốt lương ${monthName(month, true)}? Lương và tuần chi phí đã lưu sẽ không sửa được cho đến khi mở lại.`, `Close ${monthName(month, false)}? The saved salaries and weeks can't change until it is reopened.`)) && act(() => closePeriod(month, true), () => setOpen(false))}>{l("Chốt kỳ lương", "Close this payroll")}</button>}
              <button type="button" className="btn" disabled={pending} onClick={() => setOpen(false)}>{closed ? l("Đóng", "Close") : l("Hủy", "Cancel")}</button>
              {!closed && <button className="btn-primary" disabled={pending || !f.weeks.length}>{pending ? l("Đang lưu…", "Saving…") : l("Lưu thiết lập", "Save settings")}</button>}
            </div>
          </form>
        </Modal>
      )}
    </>
  );
}
