"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { REF_STATE, accountHref, cash, perCurrency, refHref, type RefDebt, type RefState } from "@/lib/accounts";
import { fmtDate } from "@/lib/format";
import { plainText } from "@/lib/vendorCosts";
import { ServiceTag } from "../Badges";
import { Pick, SearchBox } from "../stock/kit";
import { Cards } from "./Cards";
import { good, num, owed } from "./look";

const EMPTY = { type: "", q: "", client: "", service: "", state: "", cur: "", from: "", to: "", by: "" };
type Filter = typeof EMPTY;
type Free = { accountId: string; client: string; currency: string; amount: number };

/** Every Ref with something charged or received, across all clients. */
export function ReceivableList({ vi, rows, free, start }: { vi: boolean; rows: RefDebt[]; free: Free[]; start: Partial<Filter> }) {
  const l = (a: string, b: string) => (vi ? a : b);
  const [f, setF] = useState<Filter>({ ...EMPTY, ...Object.fromEntries(Object.entries(start).filter(([k, v]) => k in EMPTY && typeof v === "string")) });
  const change = (p: Partial<Filter>) => {
    const next = { ...f, ...p };
    setF(next);
    // kept in the address, so going back from a Ref shows the same list
    const q = new URLSearchParams(Object.entries(next).filter(([, v]) => v));
    history.replaceState(null, "", "/receivable" + (q.size ? "?" + q : ""));
  };
  const clients = useMemo(() => [...new Map(rows.map((r) => [r.accountId, r])).values()].sort((a, b) => a.client.localeCompare(b.client, "vi")), [rows]);
  const services = useMemo(() => [...new Set(["AGY", "CC", "DN", "SPP", ...rows.map((r) => r.service || "OTHER")])], [rows]);
  const words = plainText(f.q).split(/\s+/).filter(Boolean);
  const list = rows.filter(
    (r) =>
      (!f.type || (f.type === "agency") === r.agency) &&
      (!f.client || r.accountId === f.client) &&
      (!f.service || (r.service || "OTHER") === f.service) &&
      // an overdue Ref is unpaid or part paid as well
      (!f.state || r.state === f.state || (r.state === "OVERDUE" && f.state === (r.paid > 0 ? "PART" : "UNPAID"))) &&
      (!f.cur || r.currency === f.cur) &&
      (!f.from || r.date >= f.from) &&
      (!f.to || r.date <= f.to) &&
      words.every((w) => plainText([r.ref, r.vessel, r.client, r.clientName].join(" ")).includes(w)),
  );
  // money without a Ref only makes sense while no filter asks about the Ref itself
  const loose = f.type || f.service || f.state || f.from || f.to || f.q ? [] : free.filter((x) => (!f.client || x.accountId === f.client) && (!f.cur || x.currency === f.cur));
  const left = perCurrency(list, (r) => Math.max(0, r.left), vi),
    over = list.filter((r) => r.left < 0);
  const byClient = [...list.reduce((m, r) => m.set(r.accountId + r.currency, [...(m.get(r.accountId + r.currency) ?? []), r]), new Map<string, RefDebt[]>()).values()]
    .map((x) => ({ r: x[0], open: x.filter((y) => y.left > 0).length, total: x.reduce((n, y) => n + y.total, 0), paid: x.reduce((n, y) => n + y.paid, 0), left: x.reduce((n, y) => n + y.left, 0) }))
    .sort((a, b) => a.r.client.localeCompare(b.r.client, "vi") || a.r.currency.localeCompare(b.r.currency));
  const tab = (key: "type" | "by", value: string, name: string) => (
    <button key={value} type="button" aria-pressed={f[key] === value} onClick={() => change({ [key]: value })} className={`whitespace-nowrap rounded-full px-4 py-2 text-sm ${f[key] === value ? "bg-[#10263e] font-medium text-white dark:bg-slate-100 dark:text-slate-900" : "text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"}`}>{name}</button>
  );
  const leftCell = (n: number, c: string) => <td className={`${num} font-medium ${n > 0 ? owed.OUT : good}`}>{n < 0 ? `${l("Dư", "Credit")} ${cash(-n, c)}` : cash(n, c)}</td>;
  const some = Object.entries(f).some(([k, v]) => v && k !== "by");
  return (
    <div className="space-y-4">
      <div className="flex gap-1 overflow-x-auto">{tab("type", "", l("Tất cả", "All"))}{tab("type", "agency", l("Đại lý tàu", "Agency"))}{tab("type", "direct", l("Dịch vụ khách hàng", "Client services"))}</div>
      <Cards items={[[l("Tổng phát sinh", "Total charged"), perCurrency(list, (r) => r.total, vi)], [l("Đã thu", "Received"), perCurrency(list, (r) => r.paid, vi), good], [l("Còn phải thu", "Outstanding"), left, owed.OUT]]} />
      {(over.length > 0 || loose.length > 0) && <p className="muted">{l("Khách trả trước, chưa trừ vào các số trên:", "Paid in advance, not taken off the figures above:")} <b className="tabular-nums">{perCurrency([...over.map((r) => ({ currency: r.currency as string, amount: -r.left })), ...loose], (x) => x.amount, vi)}</b></p>}
      <div className="space-y-2">
        <div className="flex"><SearchBox value={f.q} onChange={(q) => change({ q })} hint={l("Tìm Ref, tên tàu, khách hàng…", "Find a Ref, vessel, client…")} /></div>
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
          <Pick label={l("Khách hàng", "Client")} value={f.client} onChange={(client) => change({ client })}><option value="">{l("Tất cả khách hàng", "All clients")}</option>{clients.map((c) => <option key={c.accountId} value={c.accountId}>{c.client}</option>)}</Pick>
          <Pick label={l("Dịch vụ", "Service")} value={f.service} onChange={(service) => change({ service })}><option value="">{l("Tất cả dịch vụ", "All services")}</option>{services.map((s) => <option key={s} value={s}>{s === "OTHER" ? l("Khác", "Other") : s}</option>)}</Pick>
          <Pick label={l("Trạng thái", "Status")} value={f.state} onChange={(state) => change({ state })}><option value="">{l("Tất cả trạng thái", "All statuses")}</option>{(["UNPAID", "PART", "PAID", "OVERDUE", "ADVANCE"] as RefState[]).map((s) => <option key={s} value={s}>{REF_STATE[s][vi ? 0 : 1]}</option>)}</Pick>
          <Pick label={l("Tiền tệ", "Currency")} value={f.cur} onChange={(cur) => change({ cur })}><option value="">{l("Mọi loại tiền", "All currencies")}</option><option>VND</option><option>USD</option></Pick>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span className="muted">{l("Ngày phát hành", "Issued")}</span>
          <input type="date" aria-label={l("Từ ngày", "From")} className="input !w-auto dark:[color-scheme:dark]" value={f.from} onChange={(e) => change({ from: e.target.value })} />
          <span aria-hidden>–</span>
          <input type="date" aria-label={l("Đến ngày", "To")} className="input !w-auto dark:[color-scheme:dark]" value={f.to} onChange={(e) => change({ to: e.target.value })} />
          {some && <button type="button" className="btn btn-sm" onClick={() => change({ ...EMPTY, by: f.by })}>{l("Đặt lại", "Reset")}</button>}
        </div>
      </div>
      <section className="card !p-0">
        <div className="row flex-wrap px-4 py-3">
          <div className="flex gap-1">{tab("by", "", l("Theo Ref", "By Ref"))}{tab("by", "client", l("Theo khách hàng", "By client"))}</div>
          <span className="muted">{f.by ? l(`${byClient.length} khách hàng`, `${byClient.length} clients`) : l(`${list.length} hồ sơ`, `${list.length} jobs`)}</span>
        </div>
        {!list.length ? (
          <p className="muted py-8 text-center">{rows.length ? l("Không tìm thấy hồ sơ nào", "Nothing found") : l("Chưa có khoản phải thu nào", "Nothing to collect yet")}</p>
        ) : (
          <div className="overflow-x-auto">
            {f.by ? (
              <table className="table">
                <thead><tr><th>{l("Khách hàng", "Client")}</th>{[l("Ref còn nợ", "Refs owing"), l("Phải thu", "Charged"), l("Đã thu", "Received"), l("Còn lại", "Left")].map((h) => <th key={h} className="!text-right">{h}</th>)}</tr></thead>
                <tbody>
                  {byClient.map((x) => (
                    <tr key={x.r.accountId + x.r.currency}>
                      <td><Link className="link font-medium" href={accountHref({ id: x.r.accountId, currency: x.r.currency })}>{x.r.client}</Link>{x.r.clientName !== x.r.client && <div className="text-xs text-slate-500">{x.r.clientName}</div>}</td>
                      <td className={num}>{x.open}</td><td className={num}>{cash(x.total, x.r.currency)}</td><td className={num}>{cash(x.paid, x.r.currency)}</td>{leftCell(x.left, x.r.currency)}
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <table className="table">
                <thead><tr><th>{l("Ref / Tàu", "Ref / Vessel")}</th><th>{l("Khách hàng", "Client")}</th><th>{l("Dịch vụ", "Service")}</th>{[l("Phải thu", "Charged"), l("Đã thu", "Received"), l("Còn lại", "Left")].map((h) => <th key={h} className="!text-right">{h}</th>)}<th>{l("Trạng thái", "Status")}</th></tr></thead>
                <tbody>
                  {list.map((r) => {
                    const s = REF_STATE[r.state];
                    return (
                      <tr key={r.id}>
                        <td className="whitespace-nowrap"><Link className="link font-medium" href={refHref(r.ref, r.currency)}>{r.ref}</Link><div>{r.vessel}</div><div className="text-xs text-slate-500">{fmtDate(r.date)} · {r.doc}</div></td>
                        <td><Link className="hover:underline" href={accountHref({ id: r.accountId, currency: r.currency })}>{r.client}</Link></td>
                        <td><ServiceTag service={r.service || l("Khác", "Other")} /></td>
                        <td className={num}>{r.total ? cash(r.total, r.currency) : "—"}</td>
                        <td className={num}>{cash(r.paid, r.currency)}</td>
                        {leftCell(r.left, r.currency)}
                        <td><span className={`pill whitespace-nowrap ${s[2]}`}>{s[vi ? 0 : 1]}</span></td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>
        )}
        <div className="row border-t border-slate-200 px-4 py-4 dark:border-slate-700"><b>{l(`Tổng cộng (${list.length} Ref)`, `Total (${list.length} Refs)`)}</b><b className="text-lg tabular-nums">{left}</b></div>
      </section>
    </div>
  );
}
