"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle } from "lucide-react";
import { assignClient } from "@/actions/agy";
import { ClientPicker } from "./ClientPicker";
import { Modal } from "./Modal";
import type { Option } from "./JobForm";

/** Warning + "Gán khách hàng" for AGY jobs (usually imported ones) that have no client yet. */
export function AssignClient({
  jobId,
  code,
  customers,
  vi,
  canEdit,
}: {
  jobId: string;
  code: string;
  customers: Option[];
  vi: boolean;
  canEdit: boolean;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [client, setClient] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
      <div className="flex items-center gap-2">
        <AlertTriangle size={18} />
        <div>
          <div className="font-semibold">{vi ? "Chưa gán khách hàng" : "No client assigned"}</div>
          <div className="text-sm">
            {vi
              ? "Cần gán khách hàng trước khi thêm dịch vụ liên kết."
              : "Assign a client before adding linked services."}
          </div>
        </div>
      </div>
      {canEdit && (
        <button className="btn-primary" onClick={() => setOpen(true)}>
          {vi ? "Gán khách hàng" : "Assign client"}
        </button>
      )}
      {open && (
        <Modal title={(vi ? "Gán khách hàng · " : "Assign client · ") + code} onClose={() => setOpen(false)}>
          <div className="space-y-3">
            <ClientPicker customers={customers} value={client} onChange={setClient} vi={vi} required />
            <p className="help">
              {vi
                ? "Các dịch vụ liên kết (CC, DN, SPP) sẽ dùng khách hàng này."
                : "Linked services (CC, DN, SPP) will use this client."}
            </p>
            {error && <p className="error">{error}</p>}
            <div className="flex justify-end gap-2">
              <button className="btn" onClick={() => setOpen(false)}>
                {vi ? "Hủy" : "Cancel"}
              </button>
              <button
                className="btn-primary"
                disabled={!client || pending}
                onClick={() =>
                  start(async () => {
                    const r = await assignClient(jobId, client);
                    if (r.error) return setError(r.error);
                    setOpen(false);
                    router.refresh();
                  })
                }
              >
                {vi ? "Lưu" : "Save"}
              </button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
