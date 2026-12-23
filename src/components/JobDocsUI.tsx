"use client";

import { useActionState, useEffect, useRef, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Trash2, Upload } from "lucide-react";
import { ActionForm } from "./ActionForm";
import { deleteJobFile, uploadJobFiles } from "@/actions/finance";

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
