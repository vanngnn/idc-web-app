"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { setMatched, setMoveDetails } from "@/actions/books";
import type { AccountChoice } from "@/lib/books";
import type { Cur } from "@/lib/accounts";
import { AccountSelect } from "./BankAccounts";

/** Lets accounting say which account a transaction went through, at what time, and tick it on the statement. */
export function MoveDetails({ vi, id, accounts, cur, accountId, time, matched, fixed }: { vi: boolean; id: string; accounts: AccountChoice[]; cur: Cur; accountId: string; time: string; matched: boolean; /** an internal transfer keeps its accounts */ fixed: boolean }) {
  const l = (a: string, b: string) => (vi ? a : b);
  const router = useRouter();
  const [f, setF] = useState({ accountId, time }),
    [error, setError] = useState(""),
    [pending, go] = useTransition();
  const act = (fn: () => Promise<{ error?: string }>) => go(async () => {
    setError("");
    const r = await fn().catch(() => ({ error: l("Không lưu được, thử lại", "Couldn't save, try again") }));
    if (r.error) return setError(r.error);
    router.refresh();
  });
  const changed = f.accountId !== accountId || f.time !== time;
  return (
    <div className="space-y-3 print:hidden">
      {!fixed && accounts.some((a) => a.currency === cur) && (
        <form className="flex flex-wrap items-end gap-3" onSubmit={(e) => { e.preventDefault(); act(() => setMoveDetails(id, f)); }}>
          <div className="min-w-48 flex-1"><AccountSelect vi={vi} accounts={accounts} cur={cur} value={f.accountId} onChange={(x) => setF({ ...f, accountId: x })} /></div>
          <label className="block"><span className="label">{l("Giờ", "Time")}</span><input type="time" step={1} className="input dark:[color-scheme:dark]" value={f.time} onChange={(e) => setF({ ...f, time: e.target.value })} /></label>
          {changed && <button className="btn" disabled={pending}>{l("Lưu", "Save")}</button>}
        </form>
      )}
      {accountId && !changed && <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="h-4 w-4" checked={matched} disabled={pending} onChange={(e) => act(() => setMatched(id, e.target.checked))} /> {l("Có trên sao kê ngân hàng", "On the bank statement")}</label>}
      {error && <p role="alert" className="error">{error}</p>}
    </div>
  );
}
