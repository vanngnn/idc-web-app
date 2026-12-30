import { Download, FileCheck } from "lucide-react";

/** Documents kept with a payment or a ledger entry. */
export function LedgerFiles({ vi, files, title }: { vi: boolean; files: { id: string; fileName: string }[]; title: string }) {
  const l = (a: string, b: string) => (vi ? a : b);
  return (
    <div>
      <h2 className="font-medium">{title}</h2>
      {!files.length && <p className="muted">{l("Chưa có chứng từ", "No documents")}</p>}
      {files.map((f) => (
        <div key={f.id} className="flex items-center gap-2 py-1.5 text-sm">
          <FileCheck size={16} aria-hidden className="text-emerald-600" />
          <a className="link min-w-0 flex-1 truncate" href={"/api/ledger-files/" + f.id} target="_blank" rel="noreferrer">{f.fileName}</a>
          <a href={`/api/ledger-files/${f.id}?download=1`} aria-label={`${l("Tải về", "Download")} ${f.fileName}`} title={l("Tải về", "Download")}><Download size={16} /></a>
        </div>
      ))}
    </div>
  );
}
