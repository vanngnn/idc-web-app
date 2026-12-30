"use client";

import { useActionState, useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Trash2, Upload } from "lucide-react";
import { ActionForm } from "./ActionForm";
import { Modal } from "./Modal";
import { Pick, RED_TEXT } from "./stock/kit";
import { deleteJobFile, uploadJobFiles } from "@/actions/finance";
import { createJobFolder, deleteJobFolder } from "@/actions/folders";

export function UploadToFolder({ jobId, folder, vi }: { jobId: string; folder: string; vi: boolean }) {
  const [state, action, pending] = useActionState(uploadJobFiles, undefined);
  const router = useRouter();
  const form = useRef<HTMLFormElement>(null);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (state?.ok) {
      form.current?.reset();
      router.refresh();
    }
  }, [state, router]);
  return (
    <ActionForm ref={form} action={action} className="space-y-2">
      <input type="hidden" name="jobId" value={jobId} />
      <input type="hidden" name="folder" value={folder} />
      <input
        ref={input}
        type="file"
        name="files"
        multiple
        className="hidden"
        onChange={() => form.current?.requestSubmit()}
      />
      <button type="button" className="btn-primary" disabled={pending} onClick={() => input.current?.click()}>
        <Upload size={15} /> {pending ? (vi ? "Đang tải lên…" : "Uploading…") : vi ? "Tải tệp lên" : "Upload files"}
      </button>
      {state?.error && <p className="error">{state.error}</p>}
    </ActionForm>
  );
}

export function DeleteFileButton({ id, vi }: { id: string; vi: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <button
      aria-label={vi ? "Xóa tệp" : "Delete file"}
      className="text-slate-400 hover:text-red-600"
      disabled={pending}
      onClick={() =>
        confirm(vi ? "Xóa tệp này khỏi hồ sơ?" : "Remove this file from the job?") &&
        start(async () => {
          await deleteJobFile(id);
          router.refresh();
        })
      }
    >
      <Trash2 size={15} />
    </button>
  );
}

/** "+ Tải tệp lên" above the folder list: choose the folder, then the files. */
export function UploadDocuments({ jobId, folders, vi }: { jobId: string; folders: [key: string, name: string][]; vi: boolean }) {
  const [open, setOpen] = useState(false);
  const [folder, setFolder] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const router = useRouter();
  const l = (a: string, b: string) => (vi ? a : b);
  const save = async () => {
    if (!folder) return setError(l("Chọn thư mục", "Choose a folder"));
    if (!files.length) return setError(l("Chọn tệp", "Choose files"));
    setError("");
    const failed: File[] = [],
      why: string[] = [];
    // one at a time, so one refused file doesn't stop the others
    for (const [i, file] of files.entries()) {
      setBusy(l(`Đang tải ${i + 1}/${files.length}…`, `Uploading ${i + 1}/${files.length}…`));
      const fd = new FormData();
      fd.set("jobId", jobId);
      fd.set("folder", folder);
      fd.set("files", file);
      const text = file.size > 25e6 ? l("lớn hơn 25 MB", "over 25 MB") : (await uploadJobFiles(undefined, fd).catch(() => ({ error: l("không tải được, thử lại", "couldn't be uploaded, try again") }))).error;
      if (text) {
        failed.push(file);
        why.push(`${file.name}: ${text}`);
      }
    }
    setBusy("");
    router.refresh();
    if (!failed.length) return setOpen(false);
    setFiles(failed);
    setError(why.join("\n"));
  };
  return (
    <>
      <button
        type="button"
        className="btn"
        onClick={() => {
          setFolder("");
          setFiles([]);
          setError("");
          setOpen(true);
        }}
      >
        + {l("Tải tệp lên", "Upload files")}
      </button>
      {open && (
        <Modal title={l("Tải tệp lên", "Upload files")} onClose={() => !busy && setOpen(false)}>
          <div className="space-y-4">
            <Pick label={l("Thư mục", "Folder")} value={folder} onChange={setFolder}>
              <option value="">{l("Chọn thư mục", "Choose a folder")}</option>
              {folders.map(([key, name]) => <option key={key} value={key}>{name}</option>)}
            </Pick>
            <label className="btn w-full cursor-pointer">
              <Upload size={15} aria-hidden /> {l("Chọn tệp", "Choose files")}
              <input type="file" multiple className="sr-only" disabled={!!busy} onChange={(e) => { setFiles([...(e.target.files ?? [])]); e.target.value = ""; }} />
            </label>
            {files.length > 0 && <ul className="space-y-1 text-sm">{files.map((f, i) => <li key={i} className="break-all">{f.name}</li>)}</ul>}
            {error && <p role="alert" className={`whitespace-pre-line text-sm ${RED_TEXT}`}>{error}</p>}
            <div className="flex justify-end">
              <button type="button" className="btn-primary" disabled={!!busy} onClick={() => void save()}>{busy || l("Tải lên", "Upload")}</button>
            </div>
          </div>
        </Modal>
      )}
    </>
  );
}

/** "+ Tạo thư mục": an extra folder for this job. */
export function CreateFolder({ jobId, vi }: { jobId: string; vi: boolean }) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  const router = useRouter();
  const l = (a: string, b: string) => (vi ? a : b);
  const save = () =>
    start(async () => {
      const r = await createJobFolder(jobId, name).catch(() => ({ ok: false, error: l("Không tạo được, thử lại", "Couldn't create it, try again") }));
      if (!r.ok) return setError(r.error ?? "");
      setOpen(false);
      router.refresh();
    });
  return (
    <>
      <button type="button" className="btn" onClick={() => { setName(""); setError(""); setOpen(true); }}>
        + {l("Tạo thư mục", "New folder")}
      </button>
      {open && (
        <Modal title={l("Tạo thư mục", "New folder")} onClose={() => !pending && setOpen(false)}>
          <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); save(); }}>
            <label className="block">
              <span className="label">{l("Tên thư mục", "Folder name")}</span>
              <input autoFocus className="input" maxLength={80} value={name} onChange={(e) => setName(e.target.value)} />
            </label>
            {error && <p role="alert" className={`text-sm ${RED_TEXT}`}>{error}</p>}
            <div className="flex justify-end">
              <button className="btn-primary" disabled={pending || !name.trim()}>{pending ? l("Đang lưu…", "Saving…") : l("Tạo thư mục", "Create folder")}</button>
            </div>
          </form>
        </Modal>
      )}
    </>
  );
}

/** Inside an added folder that holds nothing. */
export function DeleteFolder({ jobId, folder, vi }: { jobId: string; folder: string; vi: boolean }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState("");
  const router = useRouter();
  return (
    <div>
      <button
        type="button"
        className="btn"
        disabled={pending}
        onClick={() =>
          confirm(vi ? "Xóa thư mục trống này?" : "Delete this empty folder?") &&
          start(async () => {
            const r = await deleteJobFolder(jobId, folder).catch(() => ({ ok: false, error: vi ? "Không xóa được, thử lại" : "Couldn't delete it, try again" }));
            if (r.ok) router.push("?tab=documents");
            else setError(r.error ?? "");
          })
        }
      >
        <Trash2 size={15} aria-hidden /> {vi ? "Xóa thư mục" : "Delete folder"}
      </button>
      {error && <p role="alert" className={`mt-1 text-sm ${RED_TEXT}`}>{error}</p>}
    </div>
  );
}
