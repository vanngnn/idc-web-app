import Link from "next/link";
import { and, eq, isNull } from "drizzle-orm";
import { ChevronRight, FileText, Folder, Lock } from "lucide-react";
import { db, t } from "@/db";
import { canEditJobDept, type CurrentUser } from "@/lib/auth";
import type { Job } from "@/lib/portfolio";
import { OLD_FOLDERS } from "@/lib/docFolders";
import { OWN_FOLDER, jobFolders } from "@/lib/jobFolders";
import { serviceName } from "@/lib/workspace";
import { fmtStamp } from "@/lib/dates";
import { PRIVATE_FOLDERS } from "@/lib/crew";
import { CreateFolder, DeleteFileButton, DeleteFolder, UploadDocuments, UploadToFolder } from "./JobDocsUI";

const size = (n: number) => (n < 1024 * 1024 ? `${Math.ceil(n / 1024)} KB` : `${(n / 1024 / 1024).toFixed(1)} MB`);

/** Tài liệu tab: the job's service-specific folders, then the files in the open folder. */
export async function JobDocuments({ j, u, lang, folder }: { j: Job; u: CurrentUser; lang: "vi" | "en"; folder?: string }) {
  const vi = lang === "vi";
  const folders = await jobFolders(j);
  const files = (await db
      .select()
      .from(t.jobFiles)
      .where(and(eq(t.jobFiles.jobId, j.id), isNull(t.jobFiles.deletedAt))));
  const users = new Map((await db.select({ id: t.users.id, n: t.users.fullName }).from(t.users)).map((x) => [x.id, x.n]));
  const editor = canEditJobDept(u, j.departmentId),
    cc = j.service === "CC";
  const locked = (key: string) => cc && !editor && PRIVATE_FOLDERS.includes(key);
  const open = folders.find((f) => f[0] === folder && !locked(f[0]));

  if (!open)
    return (
      <section className="card !p-0">
        {cc ? (
          <div className="row px-5 pt-4">
            <h2 className="section-title">{vi ? "Tài liệu" : "Documents"}</h2>
            <div className="flex flex-wrap gap-2">
            {editor && <CreateFolder jobId={j.id} vi={vi} />}
            <UploadDocuments jobId={j.id} vi={vi} folders={folders.filter(([key]) => !OLD_FOLDERS.CC.includes(key) && !locked(key)).map(([key, a, b]) => [key, vi ? a : b])} />
            </div>
          </div>
        ) : (
          <div className="row px-5 pt-4">
            <h2 className="section-title">
              {vi ? "Danh mục hồ sơ" : "Document folders"} · {j.service} — {serviceName(j.service, lang)}
            </h2>
            {editor && <CreateFolder jobId={j.id} vi={vi} />}
          </div>
        )}
        <ul className="mt-2">
          {folders.map(([key, a, b]) => {
            const n = files.filter((f) => f.folder === key).length;
            if (!n && OLD_FOLDERS[j.service ?? ""]?.includes(key)) return null;
            if (cc) {
              const body = (
                <>
                  <Folder size={20} aria-hidden className="mt-0.5 shrink-0" />
                  <span className="min-w-0 flex-1">
                    <span className="block font-medium">{vi ? a : b}</span>
                    <span className="muted">{locked(key) ? (vi ? "Chỉ người được sửa hồ sơ mới xem được" : "Only for people who can edit this job") : `${n} ${vi ? "tệp" : n === 1 ? "file" : "files"}`}</span>
                  </span>
                  {locked(key) ? <Lock size={16} aria-hidden className="text-slate-400" /> : <ChevronRight size={18} aria-hidden className="text-slate-400" />}
                </>
              );
              const look = "flex items-start gap-3 border-t border-slate-100 px-5 py-4 dark:border-slate-800";
              return <li key={key}>{locked(key) ? <div className={look}>{body}</div> : <Link href={`?tab=documents&folder=${key}`} className={`${look} hover:bg-slate-50 dark:hover:bg-slate-800/50`}>{body}</Link>}</li>;
            }
            return (
              <li key={key}>
                <Link
                  href={`?tab=documents&folder=${key}`}
                  className="flex items-center gap-3 border-t border-slate-100 px-5 py-3 text-sm hover:bg-slate-50 dark:border-slate-800 dark:hover:bg-slate-800/50"
                >
                  <Folder size={17} className="text-amber-500" />
                  <span className="flex-1">{vi ? a : b}</span>
                  {n > 0 && <span className="pill bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300">{n}</span>}
                  <ChevronRight size={16} className="text-slate-400" />
                </Link>
              </li>
            );
          })}
        </ul>
      </section>
    );

  const inFolder = files.filter((f) => f.folder === open[0]).sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
  return (
    <section className="card space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="text-sm">
          <Link className="link" href="?tab=documents">{cc ? (vi ? "Tài liệu" : "Documents") : vi ? "Danh mục hồ sơ" : "Folders"}</Link>
          <span className="mx-1 text-slate-400">/</span>
          <span className="font-semibold">{vi ? open[1] : open[2]}</span>
        </div>
        <div className="flex flex-wrap gap-2">
          {editor && !inFolder.length && open[0].startsWith(OWN_FOLDER) && <DeleteFolder jobId={j.id} folder={open[0]} vi={vi} />}
          <UploadToFolder jobId={j.id} folder={open[0]} vi={vi} />
        </div>
      </div>
      {inFolder.length ? (
        <table className="table">
          <thead>
            <tr>
              <th>{vi ? "Tên tệp" : "File"}</th>
              <th>{vi ? "Người tải lên" : "Uploaded by"}</th>
              <th>{vi ? "Ngày tải lên" : "Uploaded"}</th>
              <th className="text-right">{vi ? "Dung lượng" : "Size"}</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {inFolder.map((f) => (
              <tr key={f.id}>
                <td>
                  <a className="link flex items-center gap-1" href={`/api/job-files/${f.id}`} target="_blank" rel="noreferrer">
                    <FileText size={14} /> {f.fileName}
                  </a>
                </td>
                <td>{f.uploadedById ? users.get(f.uploadedById) : "—"}</td>
                <td className="whitespace-nowrap">{fmtStamp(f.createdAt)}</td>
                <td className="text-right tabular-nums">{size(f.size)}</td>
                <td className="whitespace-nowrap text-right">
                  <a className="mr-3 text-xs text-slate-500 hover:underline" href={`/api/job-files/${f.id}?download=1`}>⬇</a>
                  {(editor || f.uploadedById === u.id) && <DeleteFileButton id={f.id} vi={vi} />}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <p className="muted py-8 text-center">{vi ? "Thư mục trống — tải tệp lên để bắt đầu." : "This folder is empty — upload files to start."}</p>
      )}
    </section>
  );
}
