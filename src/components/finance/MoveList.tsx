"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Download, SlidersHorizontal } from "lucide-react";
import { cash, type Cur } from "@/lib/accounts";
import { fmtDate } from "@/lib/format";
import { MOVE_DIR, MOVE_TYPE, NO_FILTER, filterMoves, moveHref, moveTotal, type Move, type MoveDir, type MoveType } from "@/lib/moveFilter";
import { serviceName } from "@/lib/workspace";
import { Pick, SearchBox } from "../stock/kit";
import { Cards } from "./Cards";
import { good, num, owed } from "./look";
import { signed, tone } from "./moveLook";

/** Sổ giao dịch: the confirmed movements of one period in one currency. */
export function MoveList({ vi, rows, cur, accounts, query, first }: { vi: boolean; rows: Move[]; cur: Cur; accounts: { id: string; name: string }[]; /** period and currency, for the Excel file */ query: Record<string, string>; /** an account chosen in the address */ first?: string }) {
  const l = (a: string, b: string) => (vi ? a : b),
    n = vi ? 0 : 1;
  const router = useRouter();
  const [f, setF] = useState({ ...NO_FILTER, account: first ?? "" }),
    [more, setMore] = useState(false);
  const set = (k: keyof typeof f) => (v: string) => setF({ ...f, [k]: v });
  // the totals follow every filter, so they always add up to the list
  const list = filterMoves(rows, f),
    came = moveTotal(list, "in"),
    went = moveTotal(list, "out");
  const people = new Map(rows.flatMap((r) => r.people.map((p) => [p.id, p.name] as const))),
    group = (k: string) => [...people].filter(([id]) => id.startsWith(k)).sort((a, b) => a[1].localeCompare(b[1], "vi")),
    services = [...new Set(rows.flatMap((r) => r.services))].sort(),
    refs = [...new Set(rows.flatMap((r) => r.refs))].sort();
  const hidden = [f.dir, f.ref, f.service, f.match].filter(Boolean).length,
    any = Object.values(f).some(Boolean);
  const wide = "min-w-0 flex-1 basis-52";
  return (
    <div className="space-y-4">
      <Cards items={[[l("Tổng thu", "Money in"), cash(came, cur), good], [l("Tổng chi", "Money out"), cash(went, cur), owed.IN], [l("Thu – Chi", "In – Out"), cash(came - went, cur)]]} />
      <div className="flex"><SearchBox value={f.q} onChange={set("q")} hint={l("Tìm mã giao dịch, Ref, đối tượng…", "Find a transaction, Ref, party…")} /></div>
      <div className="flex flex-wrap items-center gap-2">
        <Pick className={wide} label={l("Loại giao dịch", "Type")} value={f.type} onChange={set("type")}><option value="">{l("Tất cả loại giao dịch", "All types")}</option>{(Object.keys(MOVE_TYPE) as MoveType[]).map((k) => <option key={k} value={k}>{MOVE_TYPE[k][n]}</option>)}</Pick>
        <Pick className={wide} label={l("Tài khoản", "Account")} value={f.account} onChange={set("account")}><option value="">{l("Tất cả tài khoản", "All accounts")}</option>{accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}<option value="none">{l("Chưa xác định tài khoản", "Account not set")}</option></Pick>
        <Pick className={wide} label={l("Đối tượng", "Party")} value={f.who} onChange={set("who")}>
          <option value="">{l("Tất cả đối tượng", "Everyone")}</option>
          {([["c:", l("Khách hàng", "Clients")], ["v:", "Vendor"], ["e:", l("Nhân viên", "Employees")]] as const).map(([k, name]) => group(k).length > 0 && <optgroup key={k} label={name}>{group(k).map(([id, x]) => <option key={id} value={id}>{x}</option>)}</optgroup>)}
        </Pick>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className="btn" aria-expanded={more} onClick={() => setMore(!more)}><SlidersHorizontal size={15} aria-hidden /> {l("Bộ lọc khác", "More filters")}{hidden > 0 && ` (${hidden})`}</button>
        {any && <button type="button" className="link text-sm" onClick={() => setF(NO_FILTER)}>{l("Xóa bộ lọc", "Clear filters")}</button>}
        <a className="btn sm:ml-auto" href={`/api/finance-export?${new URLSearchParams({ what: "transactions", ...query, ...f })}`}><Download size={15} aria-hidden /> {l("Xuất Excel", "Export Excel")}</a>
      </div>
      {more && (
        <div className="grid gap-3 rounded-xl border border-slate-200 p-3 dark:border-slate-700 sm:grid-cols-4">
          <Pick label={l("Thu hay chi", "In or out")} value={f.dir} onChange={set("dir")}><option value="">{l("Thu và chi", "In and out")}</option>{(Object.keys(MOVE_DIR) as MoveDir[]).map((k) => <option key={k} value={k}>{MOVE_DIR[k][n]}</option>)}</Pick>
          <Pick label={l("Dịch vụ", "Service")} value={f.service} onChange={set("service")}><option value="">{l("Tất cả dịch vụ", "All services")}</option>{services.map((s) => <option key={s} value={s}>{serviceName(s, vi ? "vi" : "en")}</option>)}</Pick>
          <Pick label={l("Đối soát ngân hàng", "Bank matching")} value={f.match} onChange={set("match")}><option value="">{l("Đối soát: tất cả", "Matching: all")}</option><option value="yes">{l("Đã khớp", "Matched")}</option><option value="no">{l("Chưa đối soát", "Not matched")}</option></Pick>
          <div><input className="input" list="move-refs" aria-label="Ref" placeholder="Ref" value={f.ref} onChange={(e) => set("ref")(e.target.value)} /><datalist id="move-refs">{refs.map((r) => <option key={r} value={r} />)}</datalist></div>
        </div>
      )}
      <div className="card !p-0">
        {!list.length ? <p className="muted py-8 text-center">{rows.length ? l("Không tìm thấy giao dịch nào", "Nothing found") : l("Không có giao dịch nào trong thời gian này", "No transactions in this period")}</p> : (
          <div className="overflow-x-auto">
            <table className="table">
              <thead><tr><th>{l("Ngày / Mã GD", "Date / No.")}</th><th>{l("Đối tượng", "Party")}</th><th>{l("Loại giao dịch", "Type")}</th><th className="!text-right">{l("Số tiền", "Amount")}</th></tr></thead>
              <tbody>
                {list.map((x) => (
                  <tr key={x.key} className="cursor-pointer" onClick={(e) => !(e.target as HTMLElement).closest("a") && router.push(moveHref(x))}>
                    <td className="whitespace-nowrap" title={[fmtDate(x.date), x.time].filter(Boolean).join(" ")}>{(query.p === "all" || query.p === "custom" ? fmtDate(x.date) : fmtDate(x.date).slice(0, 5)) || "—"} · <Link className="link font-medium" href={moveHref(x)}>{x.code || l("Xem", "Open")}</Link>{x.time && <div className="text-xs text-slate-500">{x.time.slice(0, 5)}</div>}</td>
                    <td><span className="font-medium">{x.who}</span>{x.ref && <div className="max-w-[17rem] truncate text-xs text-slate-500" title={x.refs.join(", ")}>{x.ref}</div>}</td>
                    <td>{MOVE_TYPE[x.type][n]}<div className="text-xs text-slate-500">{[x.account || (!x.bank && x.method), x.matched && l("Đã khớp", "Matched")].filter(Boolean).join(" · ")}</div></td>
                    <td className={`${num} font-semibold ${tone(x.dir)}`}>{signed(x)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
