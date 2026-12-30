"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { CloudUpload, Download, Eye, FileText, Trash2 } from "lucide-react";
import { uploadCrewFile } from "@/actions/crew";
import { addCrewInvoice, deleteCrewInvoice } from "@/actions/trip";
import { INVOICE_FOLDER } from "@/lib/crew";
import type { CrewInvoice } from "@/lib/tripServer";
import { GREEN, GREY, ORANGE, RED_TEXT, type L } from "../stock/kit";

const MAX = 25 * 1024 * 1024;

type File_ = { id: string; name: string; at: string; by: string; /** null while it isn't in the Trip Account */ read: CrewInvoice | null };

/** Files of a crew change. Under an AGY they are read and added to the ship's Trip Account; a customer's own job only keeps them. */
export function CrewInvoices({ vi, jobId, files, canEdit, trip, tripHref }: { vi: boolean; jobId: string; files: File_[]; canEdit: boolean; trip: boolean; /** the voyage's own invoice tab, for people who may see it */ tripHref: string }) {
  const l: L = (a, b) => (vi ? a : b);
  const router = useRouter();
  const [over, setOver] = useState(false);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const picker = useRef<HTMLInputElement>(null);
  const lost = l("Không kết nối được máy chủ. Thử lại.", "Couldn't reach the server. Try again.");
  const short = (day: string) => (day.endsWith(String(new Date().getFullYear())) ? day.slice(0, 5) : day);

  const upload = async (list: File[]) => {
    const refused: string[] = [];
    setError("");
    // one bad file doesn't stop the others
    for (const [i, file] of list.entries()) {
      setBusy(l(`Đang tải ${file.name} (${i + 1}/${list.length})…`, `Uploading ${file.name} (${i + 1}/${list.length})…`));
      const fd = new FormData();
      fd.set("file", file);
      if (file.size > MAX) {
        refused.push(l(`${file.name} lớn hơn 25 MB`, `${file.name} is over 25 MB`));
        continue;
      }
      const up: { id?: string; error?: string } = await uploadCrewFile(jobId, INVOICE_FOLDER, fd).catch(() => ({ error: `${file.name}: ${lost}` }));
      if (!up.id) {
        refused.push(up.error ?? lost);
        continue;
      }
      if (!trip) continue;
      setBusy(l(`Đang đọc ${file.name} (${i + 1}/${list.length})…`, `Reading ${file.name} (${i + 1}/${list.length})…`));
      const { error: why, dropped } = await addCrewInvoice(jobId, up.id).catch((): { error?: string; dropped?: boolean } => ({ error: lost }));
      if (why && dropped) refused.push(why);
      else if (why) refused.push(l(`${file.name} đã lưu nhưng chưa đưa vào Trip Account: ${why}`, `${file.name} is saved but not in the Trip Account: ${why}`));
    }
    setBusy("");
    setError(refused.join("\n"));
    router.refresh();
  };
  const add = async (f: File_) => {
    setError("");
    setBusy(l(`Đang đọc ${f.name}…`, `Reading ${f.name}…`));
    const r = await addCrewInvoice(jobId, f.id).catch((): { error?: string } => ({ error: lost }));
    setBusy("");
    setError(r.error ?? "");
    router.refresh();
  };
  const remove = async ({ id, name, read }: File_) => {
    if (!confirm(l(`Xóa ${name}?`, `Delete ${name}?`) + (read ? l("\nSố liệu đọc từ tệp này cũng được xóa khỏi Trip Account, trừ khi Đại lý đã tự tải tệp này lên.", "\nWhat was read from it is removed from the Trip Account too, unless the Agency uploaded the same file itself.") : ""))) return;
    setBusy(l("Đang xóa…", "Deleting…"));
    const r = await deleteCrewInvoice(jobId, id).catch((): { error?: string } => ({ error: lost }));
    setBusy("");
    setError(r.error ?? "");
    router.refresh();
  };

  const icon = "inline-flex rounded p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white";
  return (
    <section className="card space-y-4">
      <div className="row">
        <h2 className="section-title">{trip ? l("Hóa đơn & Chứng từ", "Invoices & receipts") : l("Chứng từ", "Receipts")}</h2>
        {canEdit && <button type="button" className="btn-primary" disabled={!!busy} onClick={() => picker.current?.click()}>+ {l("Tải tệp lên", "Upload files")}</button>}
      </div>
      {canEdit && (
        <div
          className={`rounded-xl border px-4 py-5 text-center ${over ? "border-sky-500 ring-2 ring-sky-200 dark:ring-sky-900" : "border-slate-200 dark:border-slate-700"}`}
          onDragOver={(e) => {
            e.preventDefault();
            setOver(true);
          }}
          onDragLeave={() => setOver(false)}
          onDrop={(e) => {
            e.preventDefault();
            setOver(false);
            if (!busy && e.dataTransfer.files.length) void upload([...e.dataTransfer.files]);
          }}
        >
          <p className="flex items-center justify-center gap-2 font-semibold"><CloudUpload size={20} aria-hidden /> {l("Kéo thả nhiều tệp vào đây", "Drop files here")}</p>
          <p className="muted mt-1">PDF, JPG, PNG</p>
          <input
            ref={picker}
            type="file"
            multiple
            accept="application/pdf,image/png,image/jpeg"
            className="hidden"
            onChange={(e) => {
              const list = [...(e.target.files ?? [])];
              e.target.value = "";
              if (list.length) void upload(list);
            }}
          />
        </div>
      )}
      {busy && <p role="status" className="muted">{busy}</p>}
      {error && <p role="alert" className={`whitespace-pre-line text-sm ${RED_TEXT}`}>{error}</p>}
      {files.length ? (
        <table className="table">
          <thead>
            <tr>
              <th>{l("Tên tệp", "File")}</th>
              {trip && <th className="hidden !text-right sm:table-cell">{l("Số tiền", "Amount")}</th>}
              <th className="hidden sm:table-cell">{l("Ngày tải", "Uploaded")}</th>
              <th className="hidden sm:table-cell">{l("Người tải", "Uploaded by")}</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {files.map((f) => (
              <tr key={f.id}>
                <td>
                  <a className="flex items-start gap-2 hover:underline" href={`/api/job-files/${f.id}`} target="_blank" rel="noreferrer"><FileText size={18} aria-hidden className="shrink-0 text-slate-400" /> <span className="break-all">{f.name}</span></a>
                  <div className="mt-1 space-y-1 text-sm">
                    {f.read?.map((x, i) => (
                      <div key={i} className="muted">
                        {[l(x.vi, x.en), x.voucher && l(`Số ${x.voucher}`, `No. ${x.voucher}`), f.read!.length > 1 && x.amount].filter(Boolean).join(" · ")}
                        {f.read!.length === 1 && x.amount && <span className="block font-medium sm:hidden">{x.amount}</span>}
                        {x.issues.length > 0 && <span className="block">{x.issues.map((t) => l(...t).replace(/\.$/, "")).join(". ")}</span>}
                      </div>
                    ))}
                    {!trip ? null : f.read ? (
                      <span className={`pill ${f.read.some((x) => x.issues.length) ? ORANGE : f.read.length ? GREEN : GREY}`}>
                        {f.read.some((x) => x.issues.length) ? l("Trong Trip Account · cần kiểm tra", "In the Trip Account · to check") : f.read.length ? l("Trong Trip Account", "In the Trip Account") : l("Trip Account bỏ qua", "Left out of the Trip Account")}
                      </span>
                    ) : (
                      <span className="flex flex-wrap items-center gap-2">
                        <span className={`pill ${GREY}`}>{l("Chưa vào Trip Account", "Not in the Trip Account")}</span>
                        {canEdit && <button type="button" className="link" disabled={!!busy} onClick={() => void add(f)}>{l("Đưa vào", "Add it")}</button>}
                      </span>
                    )}
                  </div>
                  <div className="muted sm:hidden">{short(f.at)} · {f.by}</div>
                </td>
                {trip && <td className="hidden whitespace-nowrap text-right tabular-nums sm:table-cell">{f.read?.length === 1 ? f.read[0].amount || "—" : f.read?.length ? l(`${f.read.length} chứng từ`, `${f.read.length} documents`) : "—"}</td>}
                <td className="hidden whitespace-nowrap tabular-nums sm:table-cell">{short(f.at)}</td>
                <td className="hidden sm:table-cell">{f.by}</td>
                <td className="!py-1.5">
                  <div className="flex justify-end">
                    <a className={icon} href={`/api/job-files/${f.id}`} target="_blank" rel="noreferrer" aria-label={l(`Xem ${f.name}`, `View ${f.name}`)}><Eye size={18} /></a>
                    <a className={icon} href={`/api/job-files/${f.id}?download=1`} aria-label={l(`Tải xuống ${f.name}`, `Download ${f.name}`)}><Download size={18} /></a>
                    {canEdit && <button type="button" className={icon} disabled={!!busy} aria-label={l(`Xóa ${f.name}`, `Delete ${f.name}`)} onClick={() => void remove(f)}><Trash2 size={18} /></button>}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <p className="muted py-4 text-center">{trip ? l("Chưa có hóa đơn nào.", "No invoices yet.") : l("Chưa có chứng từ nào.", "No receipts yet.")}</p>
      )}
      {tripHref && files.some((f) => f.read) && <p className="text-sm"><Link className="link" href={tripHref}>{l("Kiểm tra trong Trip Account", "Check in the Trip Account")} →</Link></p>}
      <Link className="link inline-block text-sm" href="?tab=finance">{l("Chi phí và thanh toán của hồ sơ này", "Expenses and payments of this job")} →</Link>
    </section>
  );
}
