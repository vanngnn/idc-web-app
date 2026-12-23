"use client";

import { startTransition, useActionState, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertTriangle, Anchor, CheckSquare, FolderOpen, Package, Square, Users, Wrench, type LucideIcon } from "lucide-react";
import type { Lang } from "@/lib/i18n";
import { createAgyJob } from "@/actions/agy";
import { ActionForm } from "./ActionForm";
import { ClientPicker } from "./ClientPicker";
import { Modal } from "./Modal";
import type { Option } from "./JobForm";

const SERVICES: { code: "AGY" | "CC" | "DN" | "SPP"; vi: string; en: string; Icon: LucideIcon }[] = [
  { code: "AGY", vi: "Đại lý tàu", en: "Agency", Icon: Anchor },
  { code: "CC", vi: "Thay thuyền viên", en: "Crew Change", Icon: Users },
  { code: "DN", vi: "Chèn lót", en: "Dunnage", Icon: Package },
  { code: "SPP", vi: "Phụ tùng", en: "Spare Parts", Icon: Wrench },
];

const PORTS = ["HCM", "Cái Mép", "Vũng Tàu", "Hải Phòng", "Đà Nẵng", "Quy Nhơn", "Nghi Sơn", "Cần Thơ"];

/** "Tạo AGY mới": master AGY job + the linked services requested for it. */
export function AgyCreateForm({
  lang,
  customers,
  users,
  preview,
  initialClient,
  allowed,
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
  /** services the current user may create (others are shown disabled) */
  allowed?: string[];
  onClose: () => void;
}) {
  const vi = lang === "vi";
  const l = (a: string, b: string) => (vi ? a : b);
  const router = useRouter();
  const [state, action, pending] = useActionState(createAgyJob, undefined);
  const [vessel, setVessel] = useState("");
  const [client, setClient] = useState(initialClient && initialClient !== "pending-client" ? initialClient : "");
  const [picked, setPicked] = useState<string[]>(["AGY"]);
  const can = (c: string) => !allowed || allowed.includes(c);
  const formRef = useRef<HTMLFormElement>(null);

  useEffect(() => {
    if (state?.ok) {
      onClose();
      if (state.id) router.push("/jobs/" + state.id);
    }
  }, [state, onClose, router]);

  const toggle = (c: string) => setPicked((p) => (p.includes(c) ? p.filter((x) => x !== c) : [...p, c]));
  const ready = vessel.trim() !== "" && client !== "" && picked.length > 0;
  const children = SERVICES.filter((s) => s.code !== "AGY" && picked.includes(s.code));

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
          <div>
            <label className="label" htmlFor="agy-vessel">{l("Tên tàu", "Vessel name")}{req}</label>
            <input
              id="agy-vessel"
              name="vesselName"
              className="input uppercase"
              placeholder={l("Nhập tên tàu", "Enter vessel name")}
              value={vessel}
              onChange={(e) => setVessel(e.target.value)}
              autoFocus
            />
          </div>
          <div className="grid gap-3 md:grid-cols-2">
            <div>
              <label className="label">{l("Khách hàng", "Client")}{req}</label>
              <ClientPicker customers={customers} value={client} onChange={setClient} vi={vi} required />
            </div>
            <div>
              <label className="label" htmlFor="agy-port">{l("Cảng", "Port")}</label>
              <input id="agy-port" name="port" list="agy-ports" className="input" placeholder={l("Chọn cảng", "Choose a port")} />
              <datalist id="agy-ports">
                {PORTS.map((p) => (
                  <option key={p} value={p} />
                ))}
              </datalist>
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
          <div>
            <h3 className="font-semibold">{l("Dịch vụ yêu cầu", "Requested services")}{req}</h3>
            <p className="muted">{l("Chọn tất cả dịch vụ cần thực hiện cho hồ sơ này.", "Choose every service this job needs.")}</p>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            {SERVICES.map(({ code, vi: nv, en, Icon }) => {
              const on = picked.includes(code);
              const ok = can(code);
              return (
                <label
                  key={code}
                  className={`relative flex cursor-pointer flex-col gap-2 rounded-xl border-2 p-4 transition ${
                    on ? "border-sky-500 bg-sky-50 dark:bg-sky-950/40" : "border-slate-200 hover:border-slate-300 dark:border-slate-700"
                  } ${ok ? "" : "cursor-not-allowed opacity-50"}`}
                >
                  <input
                    type="checkbox"
                    name="services"
                    value={code}
                    checked={on}
                    disabled={!ok}
                    onChange={() => toggle(code)}
                    className="sr-only"
                  />
                  <div className="flex items-center justify-between">
                    <Icon size={18} className={on ? "text-sky-600" : "text-slate-500"} />
                    {on ? <CheckSquare size={16} className="text-sky-600" /> : <Square size={16} className="text-slate-400" />}
                  </div>
                  <div className="font-semibold">{vi ? nv : en}</div>
                  <div className="text-xs text-slate-500">
                    {vi ? en : nv} · {code}
                  </div>
                  {!ok && <div className="text-xs text-slate-500">{l("Không có quyền", "No permission")}</div>}
                </label>
              );
            })}
          </div>
          <div className="rounded-xl bg-slate-50 px-4 py-3 text-sm dark:bg-slate-800">
            <div className="text-xs text-slate-500">{l("Hồ sơ sẽ được tạo", "Records to be created")}</div>
            <div className="mt-1 flex items-center justify-between font-semibold">
              <span className="flex items-center gap-1">
                <FolderOpen size={15} /> {preview ?? "AGY…"}
              </span>
              <span className="pill bg-slate-200 text-xs dark:bg-slate-700">{l("Hồ sơ chính", "Master record")}</span>
            </div>
            {children.map((s) => (
              <div key={s.code} className="mt-1 flex items-center gap-1 pl-5 text-slate-600 dark:text-slate-300">
                ↳ {vi ? s.vi : s.en} · {s.code}…
              </div>
            ))}
            <p className="mt-1 text-xs text-slate-500">
              {l("Mã dịch vụ sẽ được cấp tự động khi tạo hồ sơ.", "Service references are assigned automatically when the job is created.")}
            </p>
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
                "Nếu đây là cùng chuyến tàu, hãy mở hồ sơ đó và thêm dịch vụ từ đó.",
                "If this is the same vessel visit, open that job and add the services there.",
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
            {picked.length} {l("dịch vụ đã chọn", picked.length === 1 ? "service selected" : "services selected")}
          </span>
          <div className="flex gap-2">
            <button type="button" className="btn" onClick={onClose}>
              {l("Hủy", "Cancel")}
            </button>
            <button className="btn-primary" disabled={!ready || pending} title={ready ? undefined : l("Điền tên tàu, khách hàng và chọn ít nhất một dịch vụ", "Enter the vessel and client and pick at least one service")}>
              {l("Tạo hồ sơ", "Create job")}
            </button>
          </div>
        </div>
      </ActionForm>
    </Modal>
  );
}
