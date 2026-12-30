"use client";

import Link from "next/link";
import { Fragment, useEffect, useState } from "react";
import { CalendarDays, Download, Pencil } from "lucide-react";
import { vnd } from "@/lib/finance";
import { fmtDate } from "@/lib/format";
import { serviceName } from "@/lib/workspace";
import { fmtQty } from "@/lib/dunnage";
import { BILL_STATE, costTotals, filterVendorCosts, monthEnd, monthsBack, weekDays, writeFilter, type BillState, type CostFilter, type VendorCost } from "@/lib/vendorCosts";
import { Pick, SearchBox } from "../stock/kit";
import { good, num, owed } from "../finance/look";
import { CostLine } from "./CostLine";
import { MoneyCards } from "./VendorTabs";
import { VendorBillButton, type BillFormData } from "./VendorBillForm";

const STEP = 100;

/** Chi phí Vendor: every cost on its own line with its Ref. */
export function VendorRegister({ vi, rows, start, today, form }: { vi: boolean; rows: VendorCost[]; start: CostFilter; today: string; /** what the add form offers; null for those who may only look */ form: BillFormData | null }) {
  const l = (a: string, b: string) => (vi ? a : b);
  const [f, setF] = useState(start),
    [shown, setShown] = useState(STEP),
    [adding, setAdding] = useState(false),
    [editing, setEditing] = useState("");
  const change = (patch: Partial<CostFilter>) => {
    setF({ ...f, ...patch });
    setShown(STEP);
  };
  // the address follows the filters, so going back from a bill lands on the same list
  const query = writeFilter(f);
  useEffect(() => window.history.replaceState(null, "", "/payable?tab=costs" + (query && "&" + query)), [query]);

  const list = filterVendorCosts(rows, f),
    total = costTotals(list),
    pending = list.filter((r) => r.state === "PENDING").reduce((n, r) => n + r.amount, 0),
    incomplete = list.filter((r) => r.state === "INCOMPLETE").length;
  const vendors = [...new Map(rows.map((r) => [r.vendorId, r.vendorCode ? `${r.vendorCode} · ${r.vendor}` : r.vendor]))].sort((a, b) => a[1].localeCompare(b[1], "vi"));
  const service = (s: string) => (s === "NK" ? l("Nhập kho", "Into stock") : s === "CHUNG" ? l("Chi phí chung", "Company cost") : serviceName(s, vi ? "vi" : "en"));
  const services = [...new Set(rows.map((r) => r.service))].sort();
  const short = (d: string) => fmtDate(d).slice(0, 5);
  const period = !f.from && !f.to ? l("Tất cả thời gian", "All time") : !f.to ? l("Từ ", "From ") + fmtDate(f.from) : !f.from ? l("Đến ", "Until ") + fmtDate(f.to) : `${f.from.slice(0, 4) === f.to.slice(0, 4) ? short(f.from) : fmtDate(f.from)} – ${fmtDate(f.to)}`;
  const month = monthEnd(today),
    [monday, sunday] = weekDays(today);
  const quick: [string, string, string][] = [[l("Tuần này", "This week"), monday, sunday], [l("Tháng này", "This month"), today.slice(0, 8) + "01", month], [l("2 tháng", "2 months"), monthsBack(today, 1) + "-01", month], [l("Năm nay", "This year"), today.slice(0, 4) + "-01-01", month], [l("Tất cả", "All"), "", ""]];
  const money = (n: number) => n.toLocaleString("vi-VN");
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <details className="relative" onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) e.currentTarget.open = false; }}>
          <summary className="btn cursor-pointer list-none [&::-webkit-details-marker]:hidden"><CalendarDays size={15} aria-hidden /> {period}</summary>
          <div tabIndex={-1} className="absolute left-0 z-20 mt-2 w-80 max-w-[85vw] space-y-3 rounded-xl border border-slate-200 bg-white p-4 shadow-lg dark:border-slate-700 dark:bg-slate-900">
            <div className="flex flex-wrap gap-2">
              {quick.map(([name, from, to]) => <button key={name} type="button" className={f.from === from && f.to === to ? "chip-active" : "chip"} onClick={() => change({ from, to })}>{name}</button>)}
            </div>
            <div className="grid grid-cols-2 gap-2">
              {/* a start after the end moves the end along, and the other way round */}
              <label className="text-xs text-slate-500">{l("Từ ngày", "From")}<input type="date" className="input dark:[color-scheme:dark]" value={f.from} onChange={(e) => change({ from: e.target.value, to: f.to && e.target.value > f.to ? e.target.value : f.to })} /></label>
              <label className="text-xs text-slate-500">{l("Đến ngày", "To")}<input type="date" className="input dark:[color-scheme:dark]" value={f.to} onChange={(e) => change({ to: e.target.value, from: e.target.value && e.target.value < f.from ? e.target.value : f.from })} /></label>
            </div>
          </div>
        </details>
        <span className="flex flex-wrap gap-3 sm:ml-auto">
          <a className="btn" href={`/api/finance-export?what=vendor-costs&${query}`}><Download size={15} aria-hidden /> {l("Xuất Excel", "Export Excel")}</a>
          {form && (form.lines ? <button type="button" className="btn-primary" aria-expanded={adding} onClick={() => setAdding(true)}>{l("+ Thêm chi phí", "+ Add cost")}</button> : <VendorBillButton vi={vi} data={form} today={today} />)}
        </span>
      </div>
      {adding && form && <CostLine vi={vi} data={form} today={today} onClose={() => setAdding(false)} more={<VendorBillButton vi={vi} data={form} today={today} className="link text-sm" text={l("Nhập nhiều vật tư một lần", "Several materials at once")} />} />}
      <MoneyCards items={[[l("Tổng chi phí", "Total cost"), total.amount], [l("Đã thanh toán", "Paid"), total.amount - total.left, good], [l("Còn phải trả", "Still to pay"), total.left, owed.OUT]]} />
      <div className="flex flex-wrap items-center gap-3">
        <SearchBox value={f.q} onChange={(q) => change({ q })} hint={l("Tìm Ref, tàu, vendor, nội dung…", "Find a Ref, vessel, vendor, description…")} />
        <Pick className="w-full sm:w-52" label="Vendor" value={f.vendor} onChange={(vendor) => change({ vendor })}>
          <option value="">{l("Tất cả Vendor", "All vendors")}</option>
          {vendors.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
        </Pick>
        <Pick className="w-full sm:w-44" label={l("Dịch vụ", "Service")} value={f.service} onChange={(x) => change({ service: x })}>
          <option value="">{l("Tất cả dịch vụ", "All services")}</option>
          {services.map((s) => <option key={s} value={s}>{service(s)}</option>)}
        </Pick>
        <Pick className="w-full sm:w-44" label={l("Trạng thái", "Status")} value={f.state} onChange={(state) => change({ state })}>
          <option value="">{l("Tất cả trạng thái", "All statuses")}</option>
          {(Object.keys(BILL_STATE) as BillState[]).map((k) => <option key={k} value={k}>{BILL_STATE[k][vi ? 0 : 1]}</option>)}
        </Pick>
      </div>
      <div className="relative overflow-x-auto">
        <table className="table [&_td]:!px-1.5 [&_th]:!whitespace-normal [&_th]:!px-1.5 [&_th]:!tracking-normal">
          <thead>
            <tr>
              <th>{l("Ngày", "Date")}</th>
              <th>{l("Ref / Tàu", "Ref / Vessel")}</th>
              <th>Vendor</th>
              <th>{l("Nội dung", "Description")}</th>
              <th className="!text-right">{l("SL", "Qty")}</th>
              <th>{l("ĐVT", "Unit")}</th>
              <th className="!text-right">{l("Đơn giá", "Unit price")}</th>
              <th className="!text-right">{l("Bốc xếp, xe", "Handling")}</th>
              <th className="!text-right">{l("Số tiền", "Amount")}</th>
              <th>{l("Thanh toán", "Payment")}</th>
              {form?.lines && <th><span className="sr-only">{l("Sửa", "Edit")}</span></th>}
            </tr>
          </thead>
          <tbody>
            {list.slice(0, shown).map((r) => (
              <Fragment key={r.id}>
                <tr>
                  <td className="whitespace-nowrap" title={fmtDate(r.date)}>{short(r.date) || "—"}</td>
                  <td className="min-w-24">
                    {r.jobId ? <Link className="link font-medium" href={"/jobs/" + r.jobId}>{r.ref}</Link> : <span className="font-medium">{r.ref}</span>}
                    <div className="text-xs text-slate-500">{r.vessel || "—"}</div>
                  </td>
                  <td className="min-w-24">
                    <span className="font-medium">{r.vendor}</span>
                    {r.vendorCode && <div className="text-xs text-slate-500">{r.vendorCode}</div>}
                  </td>
                  <td className="min-w-32">
                    {r.state === "INCOMPLETE" && r.edit ? r.what : <Link className="hover:underline" href={r.href}>{r.what}</Link>}
                    {r.doc && !r.doc.startsWith("EXP") && <div className="text-xs text-slate-500">{r.doc}</div>}
                    {r.notes.map((n) => <div key={n} className="text-xs text-amber-700 dark:text-amber-400">{n}</div>)}
                  </td>
                  <td className={num}>{r.qty === null ? "—" : fmtQty(r.qty)}</td>
                  <td className="whitespace-nowrap">{r.unit || "—"}</td>
                  <td className={num}>{r.price === null ? "—" : money(r.price)}</td>
                  <td className={num}>{r.extra ? money(r.extra) : "—"}</td>
                  <td className={`${num} font-semibold`}>{r.amount ? money(r.amount) : "—"}{r.vat > 0 && <div className="text-xs font-normal text-slate-500">{l("gồm VAT", "incl. VAT")} {fmtQty(r.vat)}%</div>}</td>
                  <td className="whitespace-nowrap">
                    <span className={`pill ${BILL_STATE[r.state][2]}`}>{BILL_STATE[r.state][vi ? 0 : 1]}</span>
                    {r.state === "PARTIAL" && <div className="mt-1 text-xs text-slate-500">{l("Còn", "Left")} {money(r.left)}</div>}
                    {r.due && r.state !== "PAID" && <div className={`mt-1 text-xs ${r.due < today ? "font-medium text-red-600 dark:text-red-400" : "text-slate-500"}`}>{r.due < today ? l("Quá hạn", "Overdue") : l("Hạn", "Due")} {short(r.due)}</div>}
                  </td>
                  {form?.lines && <td className="!px-0">{r.edit && <button type="button" className="rounded-md p-2 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800" aria-expanded={editing === r.id} aria-label={`${l("Sửa", "Edit")}: ${r.what}`} title={l("Sửa dòng", "Edit line")} onClick={() => setEditing(editing === r.id ? "" : r.id)}><Pencil size={15} aria-hidden /></button>}</td>}
                </tr>
                {editing === r.id && form && r.edit && <tr className="hover:!bg-transparent"><td colSpan={11} className="!px-0"><div className="sticky left-0 w-[calc(100vw-4.5rem)] lg:w-auto"><CostLine vi={vi} data={form} today={today} line={r} onClose={() => setEditing("")} /></div></td></tr>}
              </Fragment>
            ))}
            {!list.length && <tr><td colSpan={11} className="muted !py-8 text-center">{l("Không có chi phí nào", "No costs here")}</td></tr>}
          </tbody>
          {list.length > 0 && <tfoot><tr className="font-semibold"><td colSpan={8}>{l("Tổng cộng", "Total")}</td><td className={num}>{money(total.amount)}</td><td colSpan={2} /></tr></tfoot>}
        </table>
      </div>
      {list.length > shown && <button type="button" className="btn" onClick={() => setShown(shown + STEP)}>{l(`Xem thêm (${list.length - shown})`, `Show more (${list.length - shown})`)}</button>}
      <p className="muted">{list.length} {l("dòng", "lines")}{incomplete > 0 && " · " + l(`${incomplete} dòng chưa đủ số liệu, chưa tính vào tổng`, `${incomplete} incomplete lines not counted`)}{pending > 0 && " · " + l(`chưa tính ${vnd(pending)} chờ duyệt`, `${vnd(pending)} pending approval not counted`)}</p>
    </div>
  );
}
