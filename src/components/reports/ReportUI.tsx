"use client";

import { useState, useTransition } from "react";
import { usePathname, useRouter } from "next/navigation";
import { CalendarDays, Check, ChevronDown, Printer, Undo2, UserRound } from "lucide-react";
import { approveReport, payReport, submitReport } from "@/actions/reports";
import { decideExpense } from "@/actions/finance";
import { vnd } from "@/lib/finance";
import { todayIso } from "@/lib/format";
import { Modal } from "../Modal";

type Choice = { id: string; name: string };

/** Changes one part of the address and keeps the rest. */
export function PickParam({ name, label, value, options, params, icon }: { name: string; label: string; value: string; options: Choice[]; params: Record<string, string>; icon: "person" | "week" }) {
  const router = useRouter(),
    path = usePathname(),
    [pending, start] = useTransition();
  const Icon = icon === "person" ? UserRound : CalendarDays;
  return (
    <span className="relative inline-block min-w-0 max-w-full" aria-busy={pending}>
      <Icon size={16} aria-hidden className="pointer-events-none absolute left-3 top-3 text-slate-500" />
      <select aria-label={label} value={value} onChange={(e) => start(() => router.push(`${path}?${new URLSearchParams({ ...params, [name]: e.target.value })}`, { scroll: false }))} className="input !w-auto max-w-full appearance-none !pl-9 !pr-9">
        {options.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
      </select>
      <ChevronDown size={15} aria-hidden className="pointer-events-none absolute right-3 top-3 text-slate-500 print:hidden" />
    </span>
  );
}

export const PrintReport = ({ vi }: { vi: boolean }) => (
  <button type="button" className="btn" onClick={() => window.print()}><Printer size={15} aria-hidden /> {vi ? "In" : "Print"}</button>
);

const useRun = (vi: boolean) => {
  const router = useRouter(),
    [pending, start] = useTransition(),
    [error, setError] = useState("");
  const run = (f: () => Promise<{ ok?: boolean; error?: string }>, after?: () => void) =>
    start(async () => {
      setError("");
      const r = await f().catch(() => ({ ok: false, error: vi ? "Không lưu được, thử lại" : "Couldn't save, try again" }));
      if (r.error) setError(r.error);
      else after?.();
      router.refresh();
    });
  return { pending, error, run };
};

export function SubmitReport({ vi, week, weekName, ids, total }: { vi: boolean; week: string; weekName: string; ids: string[]; total: number }) {
  const { pending, error, run } = useRun(vi);
  const l = (a: string, b: string) => (vi ? a : b);
  return (
    <div>
      <button type="button" className="btn-primary" disabled={pending} onClick={() => confirm(l(`Gửi báo cáo ${weekName}: ${ids.length} khoản chi, ${vnd(total)}?`, `Send the report for ${weekName}: ${ids.length} expenses, ${vnd(total)}?`)) && run(() => submitReport(week, ids))}>
        {pending ? l("Đang gửi…", "Sending…") : l(`Gửi duyệt (${ids.length})`, `Submit (${ids.length})`)}
      </button>
      {error && <p role="alert" className="error mt-2">{error}</p>}
    </div>
  );
}

export function ApproveReport({ vi, ids, total }: { vi: boolean; ids: string[]; total: number }) {
  const { pending, error, run } = useRun(vi);
  const l = (a: string, b: string) => (vi ? a : b);
  return (
    <div>
      <button type="button" className="btn-primary" disabled={pending} onClick={() => confirm(l(`Duyệt ${ids.length} khoản đang chờ, ${vnd(total)}?`, `Approve the ${ids.length} waiting expenses, ${vnd(total)}?`)) && run(() => approveReport(ids))}>
        <Check size={15} aria-hidden /> {pending ? l("Đang duyệt…", "Approving…") : l(`Duyệt báo cáo (${ids.length})`, `Approve report (${ids.length})`)}
      </button>
      {error && <p role="alert" className="error mt-2">{error}</p>}
    </div>
  );
}

/** Approve, or send back with a reason, a single line. */
export function LineDecision({ vi, id, what }: { vi: boolean; id: string; what: string }) {
  const { pending, error, run } = useRun(vi);
  const [asking, setAsking] = useState(false),
    [note, setNote] = useState("");
  const l = (a: string, b: string) => (vi ? a : b);
  const look = "grid h-7 w-7 place-items-center rounded-md disabled:opacity-50";
  return (
    <span className="mt-1 flex gap-1 print:hidden">
      <button type="button" title={l("Duyệt", "Approve")} aria-label={`${l("Duyệt", "Approve")} ${what}`} disabled={pending} className={`${look} text-emerald-700 hover:bg-emerald-100 dark:text-emerald-400 dark:hover:bg-emerald-950`} onClick={() => run(() => decideExpense(id, "approve"))}><Check size={15} /></button>
      <button type="button" title={l("Trả lại để sửa", "Return for changes")} aria-label={`${l("Trả lại", "Return")} ${what}`} disabled={pending} className={`${look} text-orange-700 hover:bg-orange-100 dark:text-orange-400 dark:hover:bg-orange-950`} onClick={() => setAsking(true)}><Undo2 size={15} /></button>
      {error && !asking && <span role="alert" className="text-xs text-red-600">{error}</span>}
      {asking && (
        <Modal title={l("Trả lại để sửa", "Return for changes")} subtitle={what} onClose={() => !pending && setAsking(false)}>
          <form className="space-y-4 whitespace-normal" onSubmit={(e) => { e.preventDefault(); run(() => decideExpense(id, "return", note), () => setAsking(false)); }}>
            <label className="block">
              <span className="label">{l("Cần sửa gì?", "What needs changing?")}</span>
              <input autoFocus className="input" maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} />
            </label>
            {error && <p role="alert" className="error">{error}</p>}
            <div className="flex justify-end"><button className="btn-primary" disabled={pending || !note.trim()}>{l("Trả lại", "Return")}</button></div>
          </form>
        </Modal>
      )}
    </span>
  );
}

export function PayReport({ vi, who, name, week, weekName, total }: { vi: boolean; who: string; name: string; week: string; weekName: string; total: number }) {
  const { pending, error, run } = useRun(vi);
  const [open, setOpen] = useState(false),
    [paidOn, setPaidOn] = useState(""),
    [method, setMethod] = useState("BANK"),
    [reference, setReference] = useState("");
  const l = (a: string, b: string) => (vi ? a : b);
  return (
    <>
      <button type="button" className="btn-primary" onClick={() => { setPaidOn(todayIso()); setOpen(true); }}>{l("Hoàn ứng", "Reimburse")}</button>
      {open && (
        <Modal title={l("Hoàn ứng nhân viên", "Reimburse employee")} subtitle={`${name} · ${weekName}`} onClose={() => !pending && setOpen(false)}>
          <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); run(() => payReport({ who, week, total, paidOn, method, reference }), () => setOpen(false)); }}>
            <div className="row rounded-xl bg-slate-50 p-4 dark:bg-slate-800"><span className="muted">{l("Số tiền", "Amount")}</span><span className="text-xl font-semibold tabular-nums">{vnd(total)}</span></div>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block"><span className="label">{l("Ngày thanh toán", "Paid on")}</span><input type="date" required className="input" max={todayIso()} value={paidOn} onChange={(e) => setPaidOn(e.target.value)} /></label>
              <label className="block"><span className="label">{l("Hình thức", "Method")}</span><select className="input" value={method} onChange={(e) => setMethod(e.target.value)}><option value="BANK">{l("Chuyển khoản", "Bank transfer")}</option><option value="CASH">{l("Tiền mặt", "Cash")}</option></select></label>
            </div>
            <label className="block"><span className="label">{l("Mã giao dịch / ghi chú", "Transaction ref")}</span><input className="input" maxLength={200} value={reference} onChange={(e) => setReference(e.target.value)} /></label>
            <p className="help">{l("Chỉ ghi nhận khoản đã trả, ứng dụng không tự chuyển tiền.", "This records a payment already made; the app doesn't move any money.")}</p>
            {error && <p role="alert" className="error">{error}</p>}
            <div className="flex justify-end"><button className="btn-primary" disabled={pending}>{pending ? l("Đang lưu…", "Saving…") : l("Ghi nhận thanh toán", "Record payment")}</button></div>
          </form>
        </Modal>
      )}
    </>
  );
}
