"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { Image as ImageIcon, ReceiptText } from "lucide-react";
import type { Lang } from "@/lib/i18n";
import { addDaysIso, fmtDate } from "@/lib/format";
import { fmtQty } from "@/lib/dunnage";
import { byDate, entryTitle, forecast, placeText, type Stock, type StockEntry } from "@/lib/stock";
import { Modal } from "../Modal";
import { DatePick } from "../ServiceFormParts";
import { BLUE, GREEN, GREY, ORANGE, RED_TEXT, lineText, linesText, num, type L } from "./kit";
import { SlipForm } from "./SlipForm";

const pill = "btn !rounded-full px-4";

export function Schedule({ lang, stock, today, canEdit, canOpenJobs }: { lang: Lang; stock: Stock; today: string; canEdit: boolean; canOpenJobs: boolean }) {
  const vi = lang === "vi";
  const l: L = (a, b) => (vi ? a : b);
  const tomorrow = addDaysIso(today, 1);
  const [mode, setMode] = useState<"today" | "tomorrow" | "custom">("custom");
  const [range, setRange] = useState({ from: today, to: addDaysIso(today, 7) });
  const [form, setForm] = useState<{ entry: StockEntry | null } | null>(null);
  const [notice, setNotice] = useState(false);
  const close = useCallback(() => setForm(null), []);
  const from = mode === "today" ? today : mode === "tomorrow" ? tomorrow : range.from,
    to = mode === "today" ? today : mode === "tomorrow" ? tomorrow : range.to;
  const list = stock.entries.filter((e) => e.type !== "COUNT" && e.date >= from && e.date <= to).sort(byDate);
  const ships = list.filter((e) => e.type === "SHIP");
  const earlier = stock.entries.filter((e) => !e.done && e.date && e.date < from).sort(byDate);
  const undated = stock.entries.filter((e) => !e.done && !e.date);
  const rows = forecast(stock, to);
  const set = (patch: Partial<typeof range>) => {
    const next = { ...range, ...patch };
    if (!next.from || !next.to) return;
    // moving one end past the other takes the other with it
    if (next.from > next.to) patch.from ? (next.to = next.from) : (next.from = next.to);
    setRange(next);
  };
  const cell = (n: number, tone: string) => <td className={`${num} ${n ? tone : "text-slate-400"}`}>{n ? fmtQty(n) : "—"}</td>;
  const what = (e: StockEntry) => {
    if (e.type === "SHIP") {
      const name = <span className="font-medium">{e.vessel}</span>;
      return (
        <>
          {canOpenJobs ? (
            <Link className="link" href={`/jobs/${e.jobId}?tab=deliveries`}>
              {name}
            </Link>
          ) : (
            name
          )}
          <div className="text-xs text-slate-500">{[e.ref, e.jobCode, e.time].filter(Boolean).join(" · ")}</div>
        </>
      );
    }
    const badge = <span className={`pill whitespace-nowrap ${e.type === "IN" ? GREEN : e.type === "MOVE" ? BLUE : GREY}`}>{e.type === "MOVE" ? l("Chuyển kho", "Transfer") : entryTitle(e, vi)}</span>;
    return (
      <>
        {canEdit ? (
          <button type="button" aria-label={`${l("Sửa", "Edit")} ${e.ref}`} onClick={() => setForm({ entry: e })}>
            {badge}
          </button>
        ) : (
          badge
        )}
        <div className="text-xs text-slate-500">{(e.type === "MOVE" ? [placeText(e, vi), e.ref] : [[e.orderNo, e.party].filter(Boolean).join(" - "), e.ref]).filter(Boolean).join(" · ")}</div>
      </>
    );
  };
  return (
    <section className="card space-y-4">
      <div className="row">
        <h1 className="h1">{l("Lịch cấp vật tư", "Material schedule")}</h1>
        {canEdit && (
          <button type="button" className="btn-primary !rounded-full px-4" onClick={() => setForm({ entry: null })}>
            + {l("Tạo phiếu", "New slip")}
          </button>
        )}
      </div>
      <div className="flex flex-wrap gap-2">
        {(
          [
            ["today", l("Hôm nay", "Today")],
            ["tomorrow", l("Ngày mai", "Tomorrow")],
            ["custom", l("Tùy chỉnh", "Custom")],
          ] as const
        ).map(([k, name]) => (
          <button key={k} type="button" aria-pressed={mode === k} className={mode === k ? "btn-primary !rounded-full px-4" : pill} onClick={() => setMode(k)}>
            {name}
          </button>
        ))}
      </div>
      {mode === "custom" && (
        <div className="grid gap-3 sm:grid-cols-2">
          <DatePick name="from" label={l("Từ ngày", "From")} placeholder="" value={range.from} onChange={(x) => set({ from: x })} />
          <DatePick name="to" label={l("Đến ngày", "To")} placeholder="" value={range.to} onChange={(x) => set({ to: x })} />
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        <button type="button" className={pill} disabled={!list.length} onClick={() => setNotice(true)}>
          <ImageIcon size={15} /> {l("Báo lịch", "Share schedule")}
        </button>
        {ships.length > 0 ? (
          <Link className={pill} href={`/inventory/receipt?from=${from}&to=${to}`}>
            <ReceiptText size={15} /> {l("Làm receipt", "Make receipts")}
          </Link>
        ) : (
          <button type="button" className={pill} disabled>
            <ReceiptText size={15} /> {l("Làm receipt", "Make receipts")}
          </button>
        )}
      </div>
      {undated.length > 0 && (
        <p className="notice">
          {l("Chưa có ngày cấp, nên chưa nằm trong lịch: ", "No date yet, so not on the schedule: ")}
          {undated.map((e, i) => (
            <span key={e.id}>
              {i > 0 && ", "}
              {canOpenJobs ? (
                <Link className="link" href={`/jobs/${e.jobId}?tab=deliveries`}>
                  {e.ref} {e.vessel}
                </Link>
              ) : (
                `${e.ref} ${e.vessel}`
              )}
            </span>
          ))}
        </p>
      )}
      <div className="overflow-x-auto border-t border-slate-200 pt-2 dark:border-slate-700">
        <table className="table">
          <thead>
            <tr>
              <th>{l("Ngày", "Date")}</th>
              <th>{l("Nội dung / Ref", "What / Ref")}</th>
              <th>{l("Vật tư", "Materials")}</th>
              <th>{l("Phao", "Buoy")}</th>
            </tr>
          </thead>
          <tbody>
            {list.map((e) => (
              <tr key={e.id}>
                <td className="whitespace-nowrap">
                  {fmtDate(e.date)}
                  {e.done && <div className="text-xs text-emerald-700 dark:text-emerald-400">{l("Hoàn tất", "Done")}</div>}
                </td>
                <td>{what(e)}</td>
                <td>
                  {e.lines.map((x, i) => (
                    <div key={i} className={i ? "text-xs text-slate-500" : e.type === "IN" ? "text-emerald-700 dark:text-emerald-400" : e.type === "MOVE" ? "text-sky-700 dark:text-sky-400" : ""}>
                      {e.type === "IN" && "+"}
                      {lineText(x)}
                    </div>
                  ))}
                </td>
                <td>{e.type !== "SHIP" ? "—" : e.buoy || <span className={`pill whitespace-nowrap ${ORANGE}`}>{l("Chưa có", "Not set")}</span>}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {!list.length && <p className="muted mt-3">{l("Không có lịch nào trong những ngày này.", "Nothing on these days.")}</p>}
      </div>
      <div className="border-t border-slate-200 pt-4 dark:border-slate-700">
        <h2 className="section-title">{l("Dự kiến tồn đò", "Expected boat stock")}</h2>
        <p className="muted mb-2">
          {l(`Hết ngày ${fmtDate(to)}, tính cả các phiếu dự kiến`, `At the end of ${fmtDate(to)}, with everything planned`)}
          {earlier.length > 0 && ` (${l("gồm cả phiếu dự kiến trước đó", "including earlier planned")}: ${earlier.map((e) => e.ref).join(", ")})`}
        </p>
        <div className="overflow-x-auto">
          <table className="table">
            <thead>
              <tr>
                <th>{l("Vật tư", "Material")}</th>
                <th className="!text-right">{l("Hiện có", "Now")}</th>
                <th className="!text-right">{l("Nhập", "In")}</th>
                <th className="!text-right">{l("Chuyển", "Transfer")}</th>
                <th className="!text-right">{l("Cấp", "Out")}</th>
                <th className="!text-right">{l("Còn lại", "Left")}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.m.id}>
                  <td>{r.m.name}</td>
                  <td className={num}>{fmtQty(r.now)}</td>
                  {cell(r.in, "text-emerald-700 dark:text-emerald-400")}
                  {cell(r.moved, "text-sky-700 dark:text-sky-400")}
                  {cell(r.out, "text-orange-700 dark:text-orange-400")}
                  <td className={`${num} font-semibold ${r.left < 0 ? RED_TEXT : ""}`}>{fmtQty(r.left)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
      {form && <SlipForm l={l} vi={vi} stock={stock} entry={form.entry} onClose={close} />}
      {notice && <ShareSchedule l={l} vi={vi} list={list} from={from} to={to} onClose={() => setNotice(false)} />}
    </section>
  );
}

const days = (from: string, to: string) => (from === to ? fmtDate(from) : `${fmtDate(from)} – ${fmtDate(to)}`);

/** The schedule as a picture to send in a chat, with the same content as text. */
function ShareSchedule({ l, vi, list, from, to, onClose }: { l: L; vi: boolean; list: StockEntry[]; from: string; to: string; onClose: () => void }) {
  const [src, setSrc] = useState("");
  const title = `${l("LỊCH CẤP VẬT TƯ", "MATERIAL SCHEDULE")} ${days(from, to)}`;
  const heading = (e: StockEntry) => (e.type === "SHIP" ? e.vessel : entryTitle(e, vi));
  const text = [title, ...list.map((e) => `${fmtDate(e.date)}${e.time ? " " + e.time : ""} · ${heading(e)} (${e.ref}): ${linesText(e)}${e.type === "SHIP" ? ` · ${l("Phao", "Buoy")}: ${e.buoy || l("chưa có", "not set")}` : ""}`)].join("\n");
  useEffect(() => {
    setSrc(draw(title, [l("Ngày", "Date"), l("Nội dung / Ref", "What / Ref"), l("Vật tư", "Materials"), l("Phao", "Buoy")], list.map((e) => [
      [fmtDate(e.date), e.time],
      [heading(e), [e.ref, e.jobCode].filter(Boolean).join(" · ")],
      e.lines.map(lineText),
      [e.type === "SHIP" ? e.buoy || l("Chưa có", "Not set") : "—"],
    ])));
    // drawn once: the list can't change while this is open
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <Modal title={l("Báo lịch", "Share schedule")} wide onClose={onClose}>
      <div className="space-y-4">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {src && <img src={src} alt={title} className="w-full rounded-lg border border-slate-200 dark:border-slate-700" />}
        <textarea readOnly rows={5} aria-label={l("Nội dung dạng chữ", "As text")} className="w-full rounded-2xl border border-stone-300 bg-white px-4 py-2 text-sm dark:border-slate-700 dark:bg-slate-900" value={text} onFocus={(e) => e.target.select()} />
        <div className="flex justify-end">
          <a className="btn-primary !rounded-full px-5" href={src || undefined} download={`lich-cap-vat-tu-${from}.png`}>
            {l("Tải ảnh", "Download image")}
          </a>
        </div>
      </div>
    </Modal>
  );
}

function draw(title: string, head: string[], rows: string[][][]): string {
  const W = 900,
    pad = 28,
    line = 22,
    xs = [pad, 150, 480, 730],
    widths = [115, 315, 235, 142];
  const canvas = document.createElement("canvas"),
    c = canvas.getContext("2d");
  if (!c) return "";
  const font = (bold: boolean) => (c.font = `${bold ? "600 " : ""}15px system-ui, sans-serif`);
  const wrap = (s: string, width: number) => {
    const out: string[] = [];
    let cur = "";
    for (const word of s.split(" ")) {
      const next = cur ? cur + " " + word : word;
      if (cur && c.measureText(next).width > width) {
        out.push(cur);
        cur = word;
      } else cur = next;
    }
    return cur ? [...out, cur] : out;
  };
  font(true);
  const cells = rows.map((r) => r.map((parts, i) => parts.flatMap((s) => wrap(s, widths[i]))));
  const heights = cells.map((r) => Math.max(...r.map((x) => x.length)) * line + 20);
  const H = 112 + heights.reduce((a, b) => a + b, 0) + 16;
  canvas.width = W * 2;
  canvas.height = H * 2;
  c.scale(2, 2);
  c.fillStyle = "#ffffff";
  c.fillRect(0, 0, W, H);
  c.fillStyle = "#10263e";
  c.fillRect(0, 0, W, 64);
  c.fillStyle = "#ffffff";
  c.font = "600 20px system-ui, sans-serif";
  c.fillText(title, pad, 39);
  font(true);
  c.fillStyle = "#64748b";
  head.forEach((s, i) => c.fillText(s, xs[i], 94));
  let y = 112;
  cells.forEach((r, n) => {
    c.fillStyle = "#e2e8f0";
    c.fillRect(pad, y - 4, W - pad * 2, 1);
    r.forEach((lines, i) =>
      lines.forEach((s, k) => {
        font(i === 1 && k === 0);
        c.fillStyle = k && i < 2 ? "#64748b" : "#0f172a";
        c.fillText(s, xs[i], y + 20 + k * line);
      }),
    );
    y += heights[n];
  });
  return canvas.toDataURL("image/png");
}
