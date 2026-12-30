"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Check, Copy, SlidersHorizontal } from "lucide-react";
import { cash, type Cur } from "@/lib/accounts";
import { fmtDate } from "@/lib/format";
import { NO_FILTER, filterMoves, moveHref, moveTotal, type Move } from "@/lib/moveFilter";
import { MOVE_GROUP, type MoveGroup } from "@/lib/moveGroups";
import { serviceName } from "@/lib/workspace";
import { Pick, SearchBox } from "../stock/kit";
import { good, num } from "./look";

/** Transactions with employees, vendors or clients in one period. The cards, the totals and the copy follow the filters. */
export function GroupList({ vi, group, rows, cur, accounts, fullDates, children }: { vi: boolean; group: MoveGroup; rows: Move[]; cur: Cur; accounts: { id: string; name: string }[]; /** more than one year can be listed */ fullDates: boolean; /** the period and other buttons */ children: React.ReactNode }) {
  const l = (a: string, b: string) => (vi ? a : b),
    n = vi ? 0 : 1,
    G = MOVE_GROUP[group];
  const router = useRouter();
  const [f, setF] = useState(NO_FILTER),
    [more, setMore] = useState(false),
    [copied, setCopied] = useState<"" | "ok" | "no">("");
  const set = (k: keyof typeof f) => (v: string) => setF({ ...f, [k]: v });
  const list = filterMoves(rows, f),
    came = moveTotal(list, "in"),
    went = moveTotal(list, "out");
  const party = (m: Move) => m.people.find((p) => p.id.startsWith(G.key))?.name ?? m.who,
    kind = (m: Move) => G.kinds.find(([k]) => k === m.type)!,
    date = (m: Move) => (fullDates ? fmtDate(m.date) : fmtDate(m.date).slice(0, 5)) || "—",
    sign = (m: Move) => (m.dir === "in" ? "+" : m.dir === "out" ? "−" : ""),
    plain = (x: number) => (cur === "USD" ? cash(x, cur) : x.toLocaleString("vi-VN"));
  const people = [...new Map(rows.flatMap((r) => r.people.filter((p) => p.id.startsWith(G.key)).map((p) => [p.id, p.name] as const)))].sort((a, b) => a[1].localeCompare(b[1], "vi")),
    services = [...new Set(rows.flatMap((r) => r.services))].sort(),
    hidden = [f.who, f.account, f.service, f.match].filter(Boolean).length;
  const copy = async () => {
    const head = [l("Ngày", "Date"), l("Mã GD", "No."), G.who[n], l("Loại giao dịch", "Type"), G.ref[n], `${l("Số tiền", "Amount")} (${cur})`];
    const clean = (x: string) => x.replace(/[\t\r\n]+/g, " ").replace(/^[=+@-]/, "'$&");
    const text = [head, ...list.map((m) => [fmtDate(m.date), m.code, party(m), kind(m)[1 + n], m.refs.join(", ") || m.mark].map((x) => clean(String(x))).concat((m.dir === "out" ? "-" : "") + m.amount))].map((r) => r.join("\t")).join("\n");
    await navigator.clipboard.writeText(text).then(() => setCopied("ok"), () => setCopied("no"));
    setTimeout(() => setCopied(""), 2500);
  };
  // money the other way within a card, such as salary given back, is taken off
  const cardSum = (types: string[]) => { const own = list.filter((m) => types.includes(m.type)), main = own.some((m) => m.dir === "out") ? "out" : (own[0]?.dir ?? "out"); return { count: own.length, sum: own.reduce((t, m) => t + (m.dir === main ? m.amount : -m.amount), 0) }; };
  const total = (k: string, v: number, tone = "") => <div className="row text-lg"><dt>{k}</dt><dd className={`font-semibold tabular-nums ${tone}`}>{cash(v, cur)}</dd></div>,
    way = group === "staff" ? "" : l(" qua IDC", " through IDC"),
    out = total(l("Tổng chi", "Money out") + way, went),
    into = total(l("Tổng thu", "Money in") + way, came, good);
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        {children}
        <button type="button" className="btn sm:ml-auto" disabled={!list.length} onClick={copy}>{copied === "ok" ? <Check size={15} aria-hidden /> : <Copy size={15} aria-hidden />} <span aria-live="polite">{copied === "ok" ? l("Đã sao chép", "Copied") : copied === "no" ? l("Không sao chép được", "Couldn't copy") : l("Sao chép bảng", "Copy table")}</span></button>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        {G.cards.map((c) => { const { count, sum } = cardSum(c.types); return <div key={c.vi} className="rounded-xl border border-slate-200 p-4 dark:border-slate-700"><div className="muted">{vi ? c.vi : c.en}</div><div className={`mt-1 text-2xl font-bold tabular-nums ${c.good ? good : ""}`}>{cash(sum, cur)}</div><div className="muted mt-1">{c.outside ? l("Không qua tài khoản IDC", "Not through IDC's accounts") : l(`${count} giao dịch`, `${count} transactions`)}</div></div>; })}
      </div>
      <div className="flex"><SearchBox value={f.q} onChange={set("q")} hint={G.hint[n]} /></div>
      <div className="flex flex-wrap items-center gap-2">
        <Pick className="min-w-0 flex-1 basis-60" label={l("Loại giao dịch", "Type")} value={f.type} onChange={set("type")}><option value="">{l("Tất cả loại giao dịch", "All types")}</option>{G.kinds.map((k) => <option key={k[0]} value={k[0]}>{k[1 + n]}</option>)}</Pick>
        <button type="button" className="btn" aria-expanded={more} onClick={() => setMore(!more)}><SlidersHorizontal size={15} aria-hidden /> {l("Bộ lọc khác", "More filters")}{hidden > 0 && ` (${hidden})`}</button>
        {Object.values(f).some(Boolean) && <button type="button" className="link text-sm" onClick={() => setF(NO_FILTER)}>{l("Xóa bộ lọc", "Clear filters")}</button>}
      </div>
      {more && (
        <div className="grid gap-3 rounded-xl border border-slate-200 p-3 dark:border-slate-700 sm:grid-cols-2">
          <Pick label={G.who[n]} value={f.who} onChange={set("who")}><option value="">{G.who[n]}: {l("tất cả", "all")}</option>{people.map(([id, x]) => <option key={id} value={id}>{x}</option>)}</Pick>
          <Pick label={l("Tài khoản", "Account")} value={f.account} onChange={set("account")}><option value="">{l("Tất cả tài khoản", "All accounts")}</option>{accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}<option value="none">{l("Chưa xác định tài khoản", "Account not set")}</option></Pick>
          <Pick label={l("Dịch vụ", "Service")} value={f.service} onChange={set("service")}><option value="">{l("Tất cả dịch vụ", "All services")}</option>{services.map((s) => <option key={s} value={s}>{serviceName(s, vi ? "vi" : "en")}</option>)}</Pick>
          <Pick label={l("Đối soát ngân hàng", "Bank matching")} value={f.match} onChange={set("match")}><option value="">{l("Đối soát: tất cả", "Matching: all")}</option><option value="yes">{l("Đã khớp", "Matched")}</option><option value="no">{l("Chưa đối soát", "Not matched")}</option></Pick>
        </div>
      )}
      {!list.length ? <p className="muted py-8 text-center">{rows.length ? l("Không tìm thấy giao dịch nào", "Nothing found") : l("Không có giao dịch nào trong thời gian này", "No transactions in this period")}</p> : (
        <div className="overflow-x-auto">
          <table className="table">
            <thead><tr><th>{l("Ngày", "Date")}</th><th>{G.who[n]}</th><th>{l("Loại giao dịch", "Type")}</th><th>{G.ref[n]}</th><th className="!text-right">{l("Số tiền", "Amount")}</th></tr></thead>
            <tbody>
              {list.map((m) => { const k = kind(m); return (
                <tr key={m.key} className="cursor-pointer" onClick={(e) => !(e.target as HTMLElement).closest("a") && router.push(moveHref(m) + "?from=" + group)}>
                  <td className="whitespace-nowrap" title={[fmtDate(m.date), m.code].filter(Boolean).join(" · ")}><Link className="hover:underline" aria-label={`${date(m)}, ${m.code || l("xem giao dịch", "open")}`} href={moveHref(m) + "?from=" + group}>{date(m)}</Link></td>
                  <td className="font-medium">{party(m)}</td>
                  <td><span className={`pill whitespace-nowrap ${k[3]}`}>{k[1 + n]}</span></td>
                  <td className="whitespace-nowrap" title={m.refs.join(", ")}>{m.markHref ? <Link className="link" href={m.markHref}>{m.mark}</Link> : m.mark || "—"}</td>
                  <td className={`${num} font-semibold ${m.dir === "in" ? good : m.type === "CLIENT_BACK" ? "text-red-600 dark:text-red-400" : ""}`}>{sign(m)}{plain(m.amount)}</td>
                </tr>
              ); })}
            </tbody>
          </table>
        </div>
      )}
      <dl className="space-y-3 border-t border-slate-200 pt-4 dark:border-slate-700">{group === "clients" ? <>{into}{out}</> : <>{out}{into}</>}</dl>
    </div>
  );
}
