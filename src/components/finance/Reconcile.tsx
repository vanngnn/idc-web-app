"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { setMatched, setMoveDetails } from "@/actions/books";
import { cash, type Cur } from "@/lib/accounts";
import { fmtDate } from "@/lib/format";
import { MOVE_TYPE, moveHref, type Move } from "@/lib/moveFilter";
import { AccountButton, type OwnAccount } from "./BankAccounts";
import { good, num, owed } from "./look";

/** Đối soát ngân hàng: tick each transaction of an account that is on its bank statement. */
export function Reconcile({ vi, can, rows, loose, account, accounts, href }: { vi: boolean; can: boolean; /** of the chosen account and period */ rows: Move[]; /** through a bank, but nobody said which account */ loose: Move[]; account?: OwnAccount; accounts: OwnAccount[]; /** this page with the period, for changing the account */ href: string }) {
  const l = (a: string, b: string) => (vi ? a : b),
    n = vi ? 0 : 1;
  const router = useRouter();
  const [open, setOpen] = useState(false),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(""),
    [pending, go] = useTransition();
  const act = (key: string, fn: () => Promise<{ error?: string }>) => {
    setError("");
    setBusy(key);
    go(async () => {
      const r = await fn().catch(() => ({ error: l("Không lưu được, thử lại", "Couldn't save, try again") }));
      if (r.error) setError(r.error);
      else router.refresh();
    });
  };
  const cur: Cur = account?.currency ?? "VND",
    /** what it does to this account */
    effect = (m: Move) => (m.dir === "in" || (m.dir === "internal" && m.toAccountId === account?.id) ? m.amount : -m.amount),
    sum = (list: Move[]) => list.reduce((t, m) => t + effect(m), 0),
    done = rows.filter((m) => m.matched),
    list = open ? rows.filter((m) => !m.matched) : rows;
  const money = (x: number) => <span className={x < 0 ? owed.IN : good}>{x < 0 ? "−" : "+"}{cash(Math.abs(x), cur)}</span>;
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-2">
        {accounts.map((a) => <Link key={a.id} scroll={false} className={a.id === account?.id ? "chip-active" : "chip"} href={`${href}&account=${a.id}`}>{a.name}{a.last4 && ` ••${a.last4}`}{!a.active && ` (${l("ngừng dùng", "not in use")})`}</Link>)}
        {can && <span className="flex gap-2 sm:ml-auto">{account && <AccountButton key={account.id} vi={vi} account={account} />}<AccountButton vi={vi} /></span>}
      </div>
      {!accounts.length && <p className="muted py-6 text-center">{l("Thêm tài khoản ngân hàng của công ty để bắt đầu đối soát.", "Add the company's bank accounts to start matching.")}</p>}
      {error && <p role="alert" className="error">{error}</p>}
      {account && (
        <>
          <dl className="grid gap-3 sm:grid-cols-3">
            {([[l("Đã khớp", "Matched"), `${done.length}/${rows.length}`, sum(done)], [l("Chưa đối soát", "Not matched"), String(rows.length - done.length), sum(rows.filter((m) => !m.matched))], [l("Tổng biến động", "Total change"), String(rows.length), sum(rows)]] as const).map(([k, c, x]) => <div key={k} className="card !p-4"><dt className="text-sm text-slate-500 dark:text-slate-400">{k} · {c}</dt><dd className="mt-1 text-xl font-bold tabular-nums">{x ? money(x) : cash(0, cur)}</dd></div>)}
          </dl>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="h-4 w-4" checked={open} onChange={(e) => setOpen(e.target.checked)} /> {l("Chỉ hiện giao dịch chưa đối soát", "Only show what isn't matched")}</label>
          <div className="card !p-0">
            {!list.length ? <p className="muted py-8 text-center">{rows.length ? l("Đã khớp hết giao dịch trong thời gian này", "Everything in this period is matched") : l("Tài khoản này không có giao dịch trong thời gian này", "No transactions on this account in this period")}</p> : (
              <div className="overflow-x-auto"><table className="table">
                <thead><tr><th className="w-10">{l("Khớp", "Match")}</th><th>{l("Ngày / Mã GD", "Date / No.")}</th><th>{l("Đối tượng", "Party")}</th><th>{l("Mã ngân hàng", "Bank ref.")}</th><th className="!text-right">{l("Số tiền", "Amount")}</th></tr></thead>
                <tbody>{list.map((m) => (
                  <tr key={m.key}>
                    <td><input type="checkbox" className="h-5 w-5" checked={m.matched} disabled={!can || pending} aria-label={`${l("Có trên sao kê", "On the statement")}: ${m.code || m.who}`} onChange={(e) => act(m.key, () => setMatched(m.key, e.target.checked))} /></td>
                    <td className="whitespace-nowrap">{fmtDate(m.date) || "—"} · <Link className="link font-medium" href={moveHref(m)}>{m.code || l("Xem", "Open")}</Link>{m.time && <div className="text-xs text-slate-500">{m.time.slice(0, 5)}</div>}</td>
                    <td><span className="font-medium">{m.who}</span><div className="text-xs text-slate-500">{MOVE_TYPE[m.type][n]}</div></td>
                    <td>{m.bankRef || "—"}</td>
                    <td className={`${num} font-semibold`}>{money(effect(m))}</td>
                  </tr>
                ))}</tbody>
              </table></div>
            )}
          </div>
        </>
      )}
      {loose.length > 0 && accounts.length > 0 && (
        <div className="card space-y-3">
          <h2 className="section-title">{l(`Chưa xác định tài khoản (${loose.length})`, `Account not set (${loose.length})`)}</h2>
          {loose.map((m) => {
            const own = accounts.filter((a) => a.active && a.currency === m.currency);
            return (
              <div key={m.key} className="flex flex-wrap items-center gap-3 border-t border-slate-200 pt-3 text-sm dark:border-slate-700">
                <span className="min-w-0 flex-1 basis-56">{fmtDate(m.date) || "—"} · <Link className="link font-medium" href={moveHref(m)}>{m.code || l("Xem", "Open")}</Link> · {m.who}<span className="block text-xs text-slate-500">{MOVE_TYPE[m.type][n]}{m.bankRef && ` · ${m.bankRef}`}</span></span>
                <b className="tabular-nums">{m.dir === "in" ? "+" : "−"}{cash(m.amount, m.currency)}</b>
                {can && own.length > 0 && <select className="input !w-48" aria-label={`${l("Tài khoản của", "Account of")} ${m.code || m.who}`} value="" disabled={pending && busy === m.key} onChange={(e) => e.target.value && act(m.key, () => setMoveDetails(m.key, { accountId: e.target.value }))}><option value="">{l("Chọn tài khoản…", "Choose…")}</option>{own.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select>}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
