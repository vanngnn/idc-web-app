"use client";

import { useActionState, useEffect, useId, useState } from "react";
import { useRouter } from "next/navigation";
import type { Lang } from "@/lib/i18n";
import { saveJob } from "@/actions/jobs";
import { fleetOptions } from "@/actions/fleet";
import { findVessel, type FleetOptions } from "@/lib/fleet";
import { fmtDate } from "@/lib/format";
import { suggestRefCode, tidyRefCode, type RefCustomer } from "@/lib/refCode";
import { serviceName, type DirectService } from "@/lib/workspace";
import { ActionForm } from "./ActionForm";
import { ClientPicker } from "./ClientPicker";
import { Modal } from "./Modal";
import { PortInput } from "./ServiceBasics";
import { DatePick, Select, ServiceCreated, caption, control, focus } from "./ServiceFormParts";
import type { Option } from "./JobForm";

type Props = { lang: Lang; customers: RefCustomer[]; users: Option[]; /** the ones this person may create */ services: DirectService[]; /** chosen beforehand */ customerId?: string; service?: DirectService };

/** "+ Thêm hồ sơ": a crew change, dunnage or spare parts job ordered by a customer. Every order gets its own Ref. */
export function AddJob({ className = "btn-primary", ...props }: Props & { className?: string }) {
  const [open, setOpen] = useState(false);
  if (!props.services.length) return null;
  return (
    <>
      <button type="button" className={className} onClick={() => setOpen(true)}>{props.lang === "vi" ? "+ Thêm hồ sơ" : "+ New job"}</button>
      {open && <NewJob {...props} onClose={() => setOpen(false)} />}
    </>
  );
}

/** Only what is known when the order comes in; crew, materials and the rest are filled in on the job itself. */
function NewJob({ lang, customers, users, services, customerId = "", service: first, onClose }: Props & { onClose: () => void }) {
  const l = (vi: string, en: string) => (lang === "vi" ? vi : en);
  const router = useRouter(),
    vessels = useId();
  const [state, action, pending] = useActionState(saveJob, undefined);
  const [client, setClient] = useState({ id: customerId, name: "", code: "" }),
    [letters, setLetters] = useState(customers.find((c) => c.id === customerId)?.code ?? ""),
    [service, setService] = useState<DirectService>(first && services.includes(first) ? first : services[0]),
    [vessel, setVessel] = useState(""),
    [port, setPort] = useState(""),
    [day, setDay] = useState(""),
    [person, setPerson] = useState("");
  const [fleet, setFleet] = useState<FleetOptions | null>(null);
  useEffect(() => {
    let on = true;
    // without the list the name is simply typed
    fleetOptions().then(
      (x) => on && setFleet(x),
      () => {},
    );
    return () => {
      on = false;
    };
  }, []);

  const chosen = customers.find((c) => c.id === client.id);
  const year = customers[0]?.next.match(/(\d{2})-\d+$/)?.[1] ?? "";
  // the server gives the final number; this is the next free one
  const ref = !client.id || !letters ? "" : chosen && (chosen.saved || chosen.code === letters) ? chosen.next : `${letters}${year}-001`;

  if (state?.ok && state.id)
    return (
      <ServiceCreated
        lang={lang}
        title={l("Đã tạo hồ sơ dịch vụ", "Service job created")}
        id={state.id}
        code={state.code ?? ref}
        saved={`${chosen?.name ?? client.name} · ${vessel.trim().toUpperCase()}`}
        facts={[
          [l("Dịch vụ", "Service"), serviceName(service, lang)],
          [l("Ngày thực hiện", "Service date"), fmtDate(day) || "—"],
          [l("Người phụ trách", "In charge"), users.find((x) => x.id === person)?.name.replace(/ \([^()]*\)$/, "") ?? "—"],
        ]}
        onClose={() => {
          onClose();
          router.refresh();
        }}
      />
    );

  const star = <span className="text-red-500"> *</span>;
  return (
    <Modal title={l("Thêm hồ sơ dịch vụ", "New service job")} onClose={onClose} hideClose wide>
      <ActionForm action={action} className="space-y-4">
        <div className="grid items-start gap-4 sm:grid-cols-2">
          <div>
            <span className={caption}>{l("Khách hàng", "Client")}{star}</span>
            <ClientPicker
              className={`${control} ${focus} px-4`}
              customers={customers.map((c) => ({ id: c.id, name: c.code !== c.name ? `${c.name} (${c.code})` : c.name }))}
              value={client.id}
              vi={lang === "vi"}
              required
              onChange={(id, name = "", code = "") => {
                setClient({ id, name, code });
                setLetters(code || (customers.find((x) => x.id === id)?.code ?? suggestRefCode(name, new Set(customers.map((x) => x.code)))));
              }}
            />
          </div>
          <div>
            <span className={caption}>{l("Ref tự động", "Automatic Ref")}</span>
            <output className="flex h-10 items-center rounded-lg bg-slate-100 px-4 font-medium tabular-nums text-sky-700 dark:bg-black dark:text-sky-400">{ref || "—"}</output>
            {client.id && !chosen?.saved && !client.code ? (
              <label className="mt-2 flex flex-wrap items-center gap-2 text-sm">
                {l("Mã khách hàng", "Client code")}
                <input name="refCode" value={letters} maxLength={6} onChange={(e) => setLetters(tidyRefCode(e.target.value))} className={`${control} ${focus} !h-8 !w-24 px-3 uppercase`} />
                <span className="help !mt-0 basis-full">{l("Kiểm tra kỹ: mã được giữ cố định sau hồ sơ đầu tiên.", "Check it: the code is fixed after the first job.")}</span>
              </label>
            ) : (
              <input type="hidden" name="refCode" value={letters} />
            )}
          </div>
          <label className="block">
            <span className={caption}>{l("Tên tàu", "Vessel")}{star}</span>
            <input name="vesselName" required list={vessels} autoComplete="off" value={vessel} onChange={(e) => setVessel(e.target.value)} placeholder={l("Tìm hoặc thêm tàu", "Find or add a vessel")} className={`${control} ${focus} px-4 uppercase placeholder:normal-case`} />
            <datalist id={vessels}>{fleet?.vessels.map((v) => <option key={v.id} value={v.name} />)}</datalist>
            {fleet && vessel.trim() && !findVessel(fleet.vessels, vessel) && <span className="help block">{l("Tàu mới, sẽ được thêm vào danh mục tàu.", "New vessel, it will be added to the vessel list.")}</span>}
          </label>
          <Select name="service" label={<>{l("Dịch vụ", "Service")}{star}</>} value={service} onChange={(v) => setService(v as DirectService)}>
            {services.map((s) => <option key={s} value={s}>{s} — {serviceName(s, lang)}</option>)}
          </Select>
          <label className="block">
            <span className={caption}>{l("Cảng", "Port")}</span>
            <PortInput className={`${control} ${focus} px-4`} placeholder={l("Chọn cảng", "Choose a port")} value={port} onChange={setPort} />
          </label>
          {/* the day of the work itself, apart from the day the job is entered */}
          <DatePick name={service === "CC" ? "date" : "delivery"} label={l("Ngày thực hiện", "Service date")} placeholder={l("Chọn ngày", "Choose a date")} value={day} onChange={setDay} />
        </div>
        <Select name="assigneeId" label={l("Người phụ trách", "Person in charge")} value={person} onChange={setPerson}>
          <option value="">{l("Chọn nhân viên", "Choose a person")}</option>
          {users.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
        </Select>
        <label className="block">
          <span className={caption}>{l("Nội dung", "Details")}</span>
          <textarea name="extra" rows={3} placeholder={l("Nhập nội dung yêu cầu…", "What was ordered…")} className={`w-full rounded-lg border border-stone-300 bg-white px-4 py-3 text-sm dark:border-slate-700 dark:bg-slate-900 ${focus}`} />
        </label>
        {state?.error && <p className="error" role="alert">{state.error}</p>}
        <div className="flex justify-end gap-2 border-t border-stone-200 pt-5 dark:border-slate-700">
          <button type="button" className="btn px-4 py-2.5" onClick={onClose}>{l("Hủy", "Cancel")}</button>
          <button className="btn-primary px-4 py-2.5" disabled={pending || !client.id || !vessel.trim()}>{pending ? l("Đang lưu…", "Saving…") : l("Tạo hồ sơ", "Create job")}</button>
        </div>
      </ActionForm>
    </Modal>
  );
}
