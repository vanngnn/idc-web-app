"use client";

import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { cash, type Cur } from "@/lib/accounts";
import { REPORT_STATUS, TWIN_TONE } from "@/lib/reportStatus";
import { plainText } from "@/lib/vendorCosts";
import { SearchBox } from "../stock/kit";
import { num } from "./look";

export type QueueRow = { id: string; sent: string; who: string; what: string; refs: string; amount: number; currency: Cur; /** TWIN: waiting, and maybe sent before */ status: keyof typeof REPORT_STATUS | "TWIN"; reply: string };

/** Chờ xác nhận: what people sent, by what still has to happen. */
export function Queue({ vi, rows }: { vi: boolean; rows: QueueRow[] }) {
  const l = (a: string, b: string) => (vi ? a : b);
  const router = useRouter();
  const [show, setShow] = useState<"" | "PENDING" | "MORE" | "TWIN" | "DONE">(""),
    [q, setQ] = useState("");
  const isOpen = (r: QueueRow) => ["PENDING", "MORE", "TWIN"].includes(r.status),
    of = (k: typeof show) => rows.filter((r) => (k === "" ? isOpen(r) : k === "DONE" ? !isOpen(r) : r.status === k));
  const words = plainText(q).split(/\s+/).filter(Boolean),
    digits = q.replace(/\D/g, ""),
    list = of(show).filter((r) => words.every((w) => plainText([r.who, r.what, r.refs].join(" ")).includes(w)) || (digits.length > 2 && String(r.amount).includes(digits)));
  const pill = (r: QueueRow) => (r.status === "TWIN" ? [l("Trùng giao dịch?", "Duplicate?"), TWIN_TONE] : [REPORT_STATUS[r.status][vi ? 0 : 1], REPORT_STATUS[r.status][2]]);
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        {([["", l("Tất cả", "All")], ["PENDING", l("Chờ xác nhận", "To confirm")], ["MORE", l("Cần bổ sung", "More needed")], ["TWIN", l("Trùng giao dịch", "Duplicates")], ["DONE", l("Đã xử lý", "Dealt with")]] as const).map(([k, n]) => <button key={k} type="button" aria-pressed={show === k} className={show === k ? "chip-active" : "chip"} onClick={() => setShow(k)}>{n} <span className="tabular-nums opacity-70">{of(k).length}</span></button>)}
      </div>
      <div className="flex"><SearchBox value={q} onChange={setQ} hint={l("Tìm người gửi, Ref, số tiền…", "Find a sender, Ref, amount…")} /></div>
      <div className="card !p-0">
        {!list.length ? <p className="muted py-8 text-center">{q ? l("Không tìm thấy", "Nothing found") : show === "" ? l("Không có chứng từ nào chờ xử lý", "Nothing is waiting") : l("Không có chứng từ nào", "Nothing here")}</p> : (
          <div className="overflow-x-auto"><table className="table">
            <thead><tr><th>{l("Ngày gửi", "Sent")}</th><th>{l("Người gửi", "Sent by")}</th><th>{l("Nội dung", "Description")}</th><th className="!text-right">{l("Số tiền", "Amount")}</th><th>{l("Trạng thái", "Status")}</th></tr></thead>
            <tbody>{list.map((r) => { const [text, tone] = pill(r); return (
              <tr key={r.id} className="cursor-pointer" onClick={(e) => !(e.target as HTMLElement).closest("a") && router.push("/transactions/" + r.id)}>
                <td className="whitespace-nowrap">{r.sent.slice(0, 5)}<div className="text-xs text-slate-500">{r.sent.slice(11)}</div></td>
                <td><Link className="link font-medium" href={"/transactions/" + r.id}>{r.who}</Link></td>
                <td><div className="max-w-[22rem] truncate" title={r.what}>{r.what || "—"}</div>{r.refs && <div className="text-xs text-slate-500">{r.refs}</div>}{r.reply && <div className="text-xs text-slate-500">{l("Kế toán", "Accounting")}: {r.reply}</div>}</td>
                <td className={`${num} font-medium`}>{r.amount ? cash(r.amount, r.currency) : <span className="font-normal text-slate-500">{l("Chưa có", "Missing")}</span>}</td>
                <td><span className={`pill whitespace-nowrap ${tone}`}>{text}</span></td>
              </tr>
            ); })}</tbody>
          </table></div>
        )}
      </div>
    </div>
  );
}
