import Link from "next/link";
import { cash, stillFree, type Account } from "@/lib/accounts";
import { fmtDate } from "@/lib/format";

/** Payments of an account that aren't given to a Ref yet: against the total owed, or in advance of any debt. */
export function FreeMoney({ a, vi, can }: { a: Account; vi: boolean; can: boolean }) {
  const l = (x: string, y: string) => (vi ? x : y);
  return a.paid.filter((p) => stillFree(a, p) > 0).map((p) => (
    <div key={p.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 p-4 dark:border-slate-700">
      <div><span className="pill mr-2 bg-orange-100 text-orange-800 dark:bg-orange-950 dark:text-orange-300">{p.advance !== undefined ? l("Trả trước", "In advance") : l("Chưa phân bổ", "Not allocated")}</span><b className="tabular-nums">{cash(stillFree(a, p), a.currency)}</b><p className="muted">{l("Giao dịch ngày", "Payment of")} {fmtDate(p.date)}{p.reference && ` · ${p.reference}`}{p.advance && ` · ${l("dành cho", "for")} ${p.advance}`}</p></div>
      {can && <Link className="btn print:hidden" href={"/transactions/allocate/" + p.id}>{l("Phân bổ vào Ref", "Give to Refs")}</Link>}
    </div>
  ));
}
