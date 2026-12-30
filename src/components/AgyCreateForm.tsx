"use client";

import { startTransition, useActionState, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertTriangle } from "lucide-react";
import type { Lang } from "@/lib/i18n";
import { createAgyJob } from "@/actions/agy";
import { ActionForm } from "./ActionForm";
import { ClientPicker } from "./ClientPicker";
import { Modal } from "./Modal";
import { PortInput } from "./ServiceBasics";
import { VesselOwner } from "./fleet/VesselOwner";
import type { Option } from "./JobForm";

/** "Tạo AGY mới": an agency job. */
export function AgyCreateForm({
  lang,
  customers,
  users,
  preview,
  initialClient,
  quote,
  onClose,
}: {
  /** accepted quotation being converted into this job */
  quote?: { id: string; title: string };
  lang: Lang;
  customers: Option[];
  users: Option[];
  preview?: string;
  initialClient?: string;
  onClose: () => void;
}) {
  const vi = lang === "vi";
  const l = (a: string, b: string) => (vi ? a : b);
  const router = useRouter();
  const [state, action, pending] = useActionState(createAgyJob, undefined);
  const [vessel, setVessel] = useState("");
  const [client, setClient] = useState(initialClient && initialClient !== "pending-client" ? initialClient : "");
  const [port, setPort] = useState("");
  const formRef = useRef<HTMLFormElement>(null);

  useEffect(() => {
    if (state?.ok) {
      onClose();
      if (state.id) router.push("/jobs/" + state.id);
    }
  }, [state, onClose, router]);

  const ready = vessel.trim() !== "" && client !== "";

  const section = "space-y-3 border-t border-slate-200 pt-4 dark:border-slate-700";
  const req = <span className="text-red-500"> *</span>;

  return (
    <Modal title={l("Tạo AGY mới", "New Agency Job")} onClose={onClose} wide>
      <ActionForm ref={formRef} action={action} className="space-y-4">
        {quote && <input type="hidden" name="quoteId" value={quote.id} />}
        {quote && (
          <p className="notice">
            {l("Từ báo giá", "From quotation")}: {quote.title}
          </p>
        )}
        <div className="flex items-center justify-between rounded-xl bg-slate-50 px-4 py-3 dark:bg-slate-800">
          <div>
            <div className="text-xs text-slate-500">{l("Mã hồ sơ (tự động)", "Job reference (automatic)")}</div>
            <div className="text-lg font-semibold text-sky-700 dark:text-sky-400">{preview ?? "AGY…"}</div>
          </div>
          <span className="pill bg-sky-100 text-sky-800 dark:bg-sky-950 dark:text-sky-300">{l("Mới mở", "Open")}</span>
        </div>

        <div className="space-y-3">
          <h3 className="font-semibold">{l("Thông tin chung", "General information")}</h3>
          <VesselOwner l={l} value={vessel} onChange={setVessel} />
          <div className="grid gap-3 md:grid-cols-2">
            <div>
              <label className="label">{l("Khách hàng", "Client")}{req}</label>
              <ClientPicker customers={customers} value={client} onChange={setClient} vi={vi} required />
            </div>
            <div>
              <label className="label" htmlFor="job-port">{l("Cảng", "Port")}</label>
              <PortInput className="input" value={port} onChange={setPort} />
            </div>
            <div>
              <label className="label" htmlFor="agy-eta">{l("Ngày đến (ETA)", "Arrival (ETA)")}</label>
              <input id="agy-eta" name="eta" type="date" className="input" />
            </div>
            <div>
              <label className="label" htmlFor="agy-etd">{l("Ngày rời (ETD)", "Departure (ETD)")}</label>
              <input id="agy-etd" name="etd" type="date" className="input" />
            </div>
          </div>
        </div>

        <div className={section}>
          <h3 className="font-semibold">{l("Phân công", "Assignment")}</h3>
          <div>
            <label className="label" htmlFor="agy-owner">{l("Người phụ trách", "Assigned employee")}</label>
            <select id="agy-owner" name="assigneeId" className="input" defaultValue="">
              <option value="">{l("Chưa chỉ định", "Unassigned")}</option>
              {users.map((u) => (
                <option key={u.id} value={u.id}>{u.name}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="label" htmlFor="agy-note">{l("Ghi chú", "Notes")}</label>
            <textarea id="agy-note" name="note" rows={3} className="input" placeholder={l("Nhập ghi chú bổ sung…", "Add any notes…")} />
          </div>
        </div>

        {state?.error && <p className="error">{state.error}</p>}
        {state?.duplicate && (
          <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
            <div className="flex items-center gap-2 font-semibold">
              <AlertTriangle size={16} />
              {l("Có thể trùng hồ sơ", "Possible duplicate")}
            </div>
            <p className="mt-1">
              {l("Tàu", "Vessel")} <b>{state.duplicate.vessel}</b> {l("đã có hồ sơ đang mở", "already has an open job")}{" "}
              <b>{state.duplicate.code}</b>
              {state.duplicate.client && ` · ${state.duplicate.client}`}
              {state.duplicate.eta && ` · ETA ${state.duplicate.eta.split("-").reverse().join("/")}`}.{" "}
              {l(
                "Nếu đây là cùng chuyến tàu, hãy mở hồ sơ đó.",
                "If this is the same vessel visit, open that job.",
              )}
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              <Link href={"/jobs/" + state.duplicate.id} className="btn-primary btn-sm" onClick={onClose}>
                {l("Mở", "Open")} {state.duplicate.code}
              </Link>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => {
                  if (!formRef.current) return;
                  const fd = new FormData(formRef.current);
                  fd.set("allowDuplicate", "1");
                  startTransition(() => action(fd));
                }}
              >
                {l("Đây là chuyến khác — vẫn tạo mới", "Different visit — create anyway")}
              </button>
            </div>
          </div>
        )}

        <div className="flex items-center justify-between border-t border-slate-200 pt-4 dark:border-slate-700">
          <span className="muted">
            {l("Thay thuyền viên, chèn lót, phụ tùng: tạo ở Dịch vụ khách hàng.", "Crew change, dunnage and spare parts are created in Client services.")}
          </span>
          <div className="flex gap-2">
            <button type="button" className="btn" onClick={onClose}>
              {l("Hủy", "Cancel")}
            </button>
            <button className="btn-primary" disabled={!ready || pending} title={ready ? undefined : l("Điền tên tàu và khách hàng", "Enter the vessel and client")}>
              {l("Tạo hồ sơ", "Create job")}
            </button>
          </div>
        </div>
      </ActionForm>
    </Modal>
  );
}
