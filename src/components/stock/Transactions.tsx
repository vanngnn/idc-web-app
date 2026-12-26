"use client";

import Link from "next/link";
import { useCallback, useState } from "react";
import type { Lang } from "@/lib/i18n";
import { fmtDate } from "@/lib/format";
import { byDate, nameKey, placeText, type Stock, type StockEntry } from "@/lib/stock";
import { DoneBadge, Pick, SearchBox, TypeBadge, lineText, linesText, type L } from "./kit";
import { SlipForm } from "./SlipForm";

type Tab = "" | "IN" | "OUT" | "MOVE";

export function Transactions({ lang, stock, canEdit, canOpenJobs }: { lang: Lang; stock: Stock; canEdit: boolean; canOpenJobs: boolean }) {
  const vi = lang === "vi";
  const l: L = (a, b) => (vi ? a : b);
  const [tab, setTab] = useState<Tab>("");
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("");
  const [form, setForm] = useState<{ entry: StockEntry | null } | null>(null);
  const close = useCallback(() => setForm(null), []);
  const k = nameKey(q);
  const list = stock.entries
    .filter((e) => !tab || e.type === tab || (tab === "OUT" && e.type === "SHIP"))
    .filter((e) => !status || e.done === (status === "done"))
    .filter((e) => !k || nameKey([e.ref, e.jobCode, e.vessel, e.party, e.orderNo, e.buoy, ...e.lines.map((x) => x.name)].join(" ")).includes(k))
    .sort((a, b) => byDate(b, a));
  const tabs: [Tab, string][] = [
    ["", l("Tất cả", "All")],
    ["IN", l("Nhập", "In")],
    ["OUT", l("Xuất", "Out")],
    ["MOVE", l("Chuyển", "Transfer")],
  ];
  const ref = (e: StockEntry) => {
    if (e.type === "SHIP")
      return canOpenJobs ? (
        <Link className="link font-semibold" href={`/jobs/${e.jobId}?tab=deliveries`}>
          {e.ref}
        </Link>
      ) : (
        <strong>{e.ref}</strong>
      );
    if (e.type === "COUNT")
      return (
        <Link className="link font-semibold" href="/inventory/counts">
          {e.ref}
        </Link>
      );
    return canEdit ? (
      <button type="button" className="link font-semibold" onClick={() => setForm({ entry: e })}>
        {e.ref}
      </button>
    ) : (
      <strong>{e.ref}</strong>
    );
  };
  return (
    <section className="card space-y-4">
      <div className="row">
        <h1 className="h1">{l("Nhập / Xuất / Chuyển", "In / Out / Transfer")}</h1>
        {canEdit && (
          <button type="button" className="btn-primary !rounded-full px-4" onClick={() => setForm({ entry: null })}>
            + {l("Tạo phiếu", "New slip")}
          </button>
        )}
      </div>
      <div className="flex flex-wrap gap-1">
        {tabs.map(([key, name]) => (
          <button
            key={key}
            type="button"
            aria-pressed={tab === key}
            onClick={() => setTab(key)}
            className={`rounded-full px-4 py-2 text-sm font-medium ${tab === key ? "bg-slate-200 text-slate-900 dark:bg-slate-700 dark:text-white" : "text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"}`}
          >
            {name}
          </button>
        ))}
      </div>
      <div className="flex flex-wrap gap-2">
        <SearchBox value={q} onChange={setQ} hint={l("Tìm mã phiếu, Ref, tàu…", "Find a slip, ref or ship…")} />
        <Pick className="w-48" label={l("Trạng thái", "Status")} value={status} onChange={setStatus}>
          <option value="">{l("Mọi trạng thái", "Any status")}</option>
          <option value="planned">{l("Dự kiến", "Planned")}</option>
          <option value="done">{l("Hoàn tất", "Done")}</option>
        </Pick>
      </div>
      <div className="overflow-x-auto">
        <table className="table">
          <thead>
            <tr>
              <th>{l("Mã phiếu / Ngày", "Slip / Date")}</th>
              <th>{l("Loại", "Type")}</th>
              <th>{l("Vật tư", "Materials")}</th>
              <th>{l("Vị trí", "Place")}</th>
              <th>{l("Trạng thái", "Status")}</th>
            </tr>
          </thead>
          <tbody>
            {list.map((e) => (
              <tr key={e.id}>
                <td className="whitespace-nowrap">
                  {ref(e)}
                  <div className="text-xs text-slate-500">{e.date ? fmtDate(e.date) : l("Chưa có ngày", "No date")}</div>
                </td>
                <td>
                  <TypeBadge type={e.type} l={l} />
                </td>
                <td>
                  {e.lines.length === 1 ? lineText(e.lines[0]) : `${e.lines.length} ${l("loại vật tư", "materials")}`}
                  <div className="text-xs text-slate-500">
                    {[e.type === "SHIP" ? `${e.vessel} · ${e.jobCode}` : [e.party, e.orderNo].filter(Boolean).join(" · "), e.lines.length > 1 && e.type !== "COUNT" ? linesText(e) : ""].filter(Boolean).join(" — ")}
                  </div>
                </td>
                <td className="whitespace-nowrap">{placeText(e, vi)}</td>
                <td>
                  <DoneBadge done={e.done} l={l} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {!list.length && <p className="muted">{stock.entries.length ? l("Không tìm thấy phiếu nào.", "Nothing found.") : l("Chưa có phiếu nào.", "No slips yet.")}</p>}
      {form && <SlipForm l={l} vi={vi} stock={stock} entry={form.entry} onClose={close} />}
    </section>
  );
}
