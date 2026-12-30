"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { TriangleAlert } from "lucide-react";
import { attachReport, keepReport } from "@/actions/moneyReports";
import { cash } from "@/lib/accounts";
import { fmtDate } from "@/lib/format";
import type { Slip, Twin } from "@/lib/reportStatus";

/** Phát hiện giao dịch có thể bị trùng: what is already there beside what was sent now. Accounting decides. */
export function TwinBox({ vi, id, sender, slip, twins }: { vi: boolean; id: string; sender: string; slip: Slip; twins: Twin[] }) {
  const l = (a: string, b: string) => (vi ? a : b);
  const router = useRouter();
  const [at, setAt] = useState(0),
    [error, setError] = useState(""),
    [pending, go] = useTransition();
  const x = twins[Math.min(at, twins.length - 1)];
  const act = (fn: () => Promise<{ error?: string }>, done: () => void) => {
    setError("");
    go(async () => {
      const r = await fn().catch(() => ({ error: l("Không lưu được, thử lại", "Couldn't save, try again") }));
      if (r.error) return setError(r.error);
      done();
    });
  };
  const line = (...parts: (string | false)[]) => parts.filter(Boolean).join(" · ") || "—";
  const card = (title: string, head: React.ReactNode, s: Pick<Slip, "amount" | "currency" | "date" | "time" | "bankRef">, bank: string) => (
    <div className="min-w-0 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-700 dark:bg-slate-900">
      <div className="muted">{title}</div>
      <div className="mt-1 break-words font-semibold">{head}</div>
      <div className="mt-1 text-lg font-bold tabular-nums">{s.amount ? cash(s.amount, s.currency) : "—"}</div>
      <div className="muted break-words">{line(fmtDate(s.date), s.time.slice(0, 5), bank, s.bankRef && "#" + s.bankRef)}</div>
    </div>
  );
  return (
    <section className="space-y-4 rounded-2xl border border-orange-300 bg-orange-50 p-4 dark:border-orange-900 dark:bg-orange-950/40">
      <h2 className="section-title flex items-center gap-2 text-orange-800 dark:text-orange-300"><TriangleAlert size={18} aria-hidden /> {l("Phát hiện giao dịch có thể bị trùng", "This may be a duplicate")}</h2>
      {twins.length > 1 && <div className="flex flex-wrap gap-2">{twins.map((y, i) => <button key={y.key} type="button" aria-pressed={x === y} className={x === y ? "chip-active" : "chip"} onClick={() => setAt(i)}>{y.code} · {y.who}</button>)}</div>}
      <div className="grid gap-3 sm:grid-cols-2">
        {card(x.key.startsWith("sub:") ? l("Chứng từ đã gửi trước", "Sent earlier") : l("Giao dịch đã có", "Already recorded"), <><Link className="link" href={x.href} target="_blank">{x.code}</Link> · {x.who}</>, x, x.bank)}
        {card(l("Chứng từ mới", "New receipt"), sender, slip, slip.payerBank)}
      </div>
      <p className="text-sm">{l("Giống nhau", "What matches")}: {x.reasons.join(", ")}.</p>
      {error && <p role="alert" className="error">{error}</p>}
      <div className="flex flex-wrap justify-end gap-2">
        <button type="button" className="btn" disabled={pending} onClick={() => act(() => keepReport(id), () => router.refresh())}>{l("Không trùng", "Not a duplicate")}</button>
        <button type="button" className="btn-primary" disabled={pending} onClick={() => confirm(l(`Gắn chứng từ này vào ${x.code}? Công nợ không thay đổi.`, `Add this receipt to ${x.code}? No balance changes.`)) && act(() => attachReport(id, x.key), () => router.push("/transactions?tab=pending"))}>{l("Gắn vào giao dịch đã có", "Add to the existing transaction")}</button>
      </div>
    </section>
  );
}
