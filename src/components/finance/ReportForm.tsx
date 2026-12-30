"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CloudUpload, ScanText, X } from "lucide-react";
import { submitReport } from "@/actions/moneyReports";
import type { RefChoice } from "@/lib/reportRefs";
import { isPdf, type Slip } from "@/lib/reportStatus";
import { RefPicker } from "./RefPicker";
import { Evidence, SlipFields } from "./SlipFields";
import { readSlipFile } from "./readSlipFile";

/** Gửi chứng từ thanh toán: the receipt first, then what could be read from it to check. All its files are one transaction. */
export function ReportForm({ vi, id = "", start, refs, filed = [] }: { vi: boolean; id?: string; start: { slip: Slip; refs: string[]; note: string }; refs: RefChoice[]; /** files already sent */ filed?: { id: string; fileName: string }[] }) {
  const l = (a: string, b: string) => (vi ? a : b);
  const router = useRouter();
  const picker = useRef<HTMLInputElement>(null);
  const [f, setF] = useState(start.slip),
    [chosen, setChosen] = useState(start.refs),
    [note, setNote] = useState(start.note),
    [files, setFiles] = useState<File[]>([]),
    [hash, setHash] = useState(""),
    [agreed, setAgreed] = useState(false),
    [reading, setReading] = useState<"" | "busy" | "done" | "none">(""),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [pending, go] = useTransition();
  // typed by hand, or sent before: a later file never changes these
  const own = useRef(new Set<string>(id ? Object.entries(start.slip).filter(([, v]) => v).map(([k]) => k) : []));
  const put = <K extends keyof Slip>(k: K, v: Slip[K]) => { own.current.add(k); setF((o) => ({ ...o, [k]: v })); setAgreed(false); };
  const shown = useMemo(() => files.map((x) => ({ url: URL.createObjectURL(x), name: x.name, pdf: isPdf(x.name) })), [files]);
  useEffect(() => () => shown.forEach((x) => URL.revokeObjectURL(x.url)), [shown]);

  const add = async (list: FileList | null) => {
    const more = Array.from(list ?? []);
    if (!more.length) return;
    const bad = more.find((x) => !/\.(pdf|jpe?g|png)$/i.test(x.name) || x.size > 20 * 1024 * 1024);
    if (bad) return setError(l(`${bad.name}: chỉ nhận PDF, JPG hoặc PNG dưới 20 MB`, `${bad.name}: only PDF, JPG or PNG under 20 MB`));
    if (files.length + filed.length + more.length > 10) return setError(l("Tối đa 10 tệp cho một giao dịch", "At most 10 files for one transaction"));
    setError("");
    setAgreed(false);
    setFiles((o) => [...o, ...more]);
    setReading("busy");
    let got = false;
    for (const x of more) {
      const r = await readSlipFile(x).catch(() => null);
      if (!r) continue;
      if (r.hash) setHash((h) => h || r.hash);
      const { slip } = r;
      if (slip.amount || slip.payee || slip.payer || slip.date) got = true;
      // only fills what is still empty
      setF((o) => ({ ...o, ...Object.fromEntries(Object.entries(slip).filter(([k, v]) => v && !own.current.has(k) && (k === "currency" ? slip.amount && !o.amount : !o[k as keyof Slip]))) }));
    }
    setReading(got ? "done" : "none");
  };
  const send = () => {
    const fd = new FormData();
    for (const [k, v] of Object.entries(f)) fd.set(k, String(v));
    for (const c of chosen) fd.append("ref", c);
    fd.set("note", note);
    fd.set("hash", hash);
    fd.set("agreed", agreed ? "1" : "");
    for (const x of files) fd.append("files", x);
    setError("");
    go(async () => {
      const r = await submitReport(id, fd).catch(() => ({ error: l("Không gửi được. Kiểm tra mạng rồi thử lại.", "Couldn't send. Check your connection and try again."), id: undefined }));
      if (!r.id) return setError(r.error ?? "");
      setBusy(true); // until the next page opens, so it can't be sent twice
      router.push("/transactions/" + r.id + "?sent=1");
    });
  };
  const some = files.length + filed.length > 0;
  return (
    <form className="space-y-5" onSubmit={(e) => { e.preventDefault(); send(); }}>
      <button type="button" className="block w-full rounded-xl border border-dashed border-slate-300 p-6 text-center hover:bg-slate-50 dark:border-slate-600 dark:hover:bg-slate-800/50" onClick={() => picker.current?.click()} onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); void add(e.dataTransfer.files); }}>
        <CloudUpload size={30} aria-hidden className="mx-auto text-teal-600 dark:text-teal-400" />
        <span className="mt-2 block font-medium">{l("Tải ảnh giao dịch hoặc chứng từ", "Add the transfer's picture or receipt")}</span>
        <span className="muted">{l("PDF, JPG, PNG · Hỗ trợ nhiều tệp", "PDF, JPG, PNG · Several files allowed")}</span>
      </button>
      <input ref={picker} type="file" hidden multiple accept="image/jpeg,image/png,application/pdf" onChange={(e) => { void add(e.target.files); e.target.value = ""; }} />
      {files.length > 0 && <ul className="flex flex-wrap gap-2 text-sm">{files.map((x, i) => <li key={i} className="flex max-w-full items-center gap-1 rounded-lg bg-slate-100 py-1 pl-3 pr-1 dark:bg-slate-800"><span className="truncate">{x.name}</span><button type="button" className="p-1" aria-label={`${l("Bỏ", "Remove")} ${x.name}`} onClick={() => { setFiles(files.filter((_, j) => j !== i)); if (files.length === 1) { setReading(""); setHash(""); } }}><X size={15} /></button></li>)}</ul>}
      {files.length + filed.length > 1 && <p className="muted">{l("Tất cả tệp ở đây được tính là chứng từ của một giao dịch.", "All these files count as evidence of one transaction.")}</p>}
      {reading && <p role="status" className="flex items-center gap-2 text-sm text-teal-700 dark:text-teal-400"><ScanText size={16} aria-hidden /> {reading === "busy" ? l("Đang đọc chứng từ…", "Reading the receipt…") : reading === "done" ? l("Đã điền những gì đọc được. Hãy so lại với chứng từ.", "Filled in what could be read. Check it against the receipt.") : l("Không đọc được chứng từ này. Nhập những gì bạn thấy, phần còn lại để trống cho kế toán.", "This receipt couldn't be read. Enter what you can see and leave the rest for accounting.")}</p>}
      {some && (
        <div className="grid items-start gap-6 md:grid-cols-2">
          <Evidence vi={vi} files={[...filed.map((x) => ({ url: "/api/ledger-files/" + x.id, name: x.fileName, pdf: isPdf(x.fileName) })), ...shown]} />
          <div className="space-y-5">
            <div><h2 className="section-title">{l("Xác nhận thông tin trích xuất", "Check what was read")}</h2><p className="muted">{l("Sửa nếu sai. Thông tin không có trên chứng từ thì để trống.", "Correct what is wrong. Leave empty what the receipt doesn't show.")}</p></div>
            <SlipFields vi={vi} f={f} put={put} />
            <div><span className="label">{l("Ref liên quan (không bắt buộc)", "Related Refs (optional)")}</span><RefPicker vi={vi} refs={refs} picked={chosen} onChange={setChosen} /></div>
            <label className="block"><span className="label">{l("Ghi chú", "Notes")}</span><textarea className="input min-h-20" maxLength={1000} placeholder={l("Thông tin thêm cho kế toán…", "Anything accounting should know…")} value={note} onChange={(e) => setNote(e.target.value)} /></label>
            <label className="flex items-start gap-3 text-sm"><input type="checkbox" required className="mt-0.5 h-5 w-5" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} /> {l("Tôi xác nhận thông tin trên khớp với chứng từ.", "I confirm that the details above match the receipt.")}</label>
          </div>
        </div>
      )}
      {error && <p role="alert" className="error">{error}</p>}
      <div className="flex justify-end gap-2"><Link className="btn" href={id ? "/transactions/" + id : "/transactions?tab=pending"}>{l("Hủy", "Cancel")}</Link><button className="btn-primary" disabled={!some || !agreed || pending || busy || reading === "busy"}>{pending || busy ? l("Đang gửi…", "Sending…") : l("Gửi kế toán", "Send to accounting")}</button></div>
    </form>
  );
}
