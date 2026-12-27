"use client";

import { useCallback, useState } from "react";
import type { OwnerOption } from "@/lib/fleet";
import type { Owner, Vessel } from "@/lib/fleetServer";
import { nameKey } from "@/lib/stock";
import { assignVessels } from "@/actions/fleet";
import { Modal } from "../Modal";
import { useSaveForm } from "../useSaveForm";
import { SearchBox, type L } from "../stock/kit";
import { FormEnd } from "./FormParts";
import { OwnerForm } from "./OwnerForm";
import { VesselFields, VesselForm } from "./VesselForm";

const words =
  (vi: boolean): L =>
  (a, b) =>
    vi ? a : b;
const button = "btn-primary !rounded-full px-5";

export function EditOwner({ vi, o, vessels }: { vi: boolean; o: Owner; vessels: Vessel[] }) {
  const l = words(vi);
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);
  return (
    <>
      <button type="button" className={button} onClick={() => setOpen(true)}>
        {l("Sửa", "Edit")}
      </button>
      {open && <OwnerForm l={l} o={o} vessels={vessels} onClose={close} />}
    </>
  );
}

export function EditVessel({ vi, v, owners }: { vi: boolean; v: Vessel; owners: OwnerOption[] }) {
  const l = words(vi);
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);
  return (
    <>
      <button type="button" className={button} onClick={() => setOpen(true)}>
        {l("Sửa", "Edit")}
      </button>
      {open && <VesselForm l={l} v={v} owners={owners} onClose={close} />}
    </>
  );
}

/** "+ Thêm tàu" on an owner's page: a vessel without an owner, or a new one. */
export function AddVessels({ vi, owner, free }: { vi: boolean; owner: OwnerOption; free: Pick<Vessel, "id" | "name" | "imo">[] }) {
  const l = words(vi);
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<"pick" | "new">("pick");
  const close = useCallback(() => setOpen(false), []);
  const tabs = (
    <div className="mb-4 flex gap-1" role="tablist">
      {(
        [
          ["pick", l("Chọn tàu có sẵn", "Existing vessel")],
          ["new", l("Tạo tàu mới", "New vessel")],
        ] as const
      ).map(([k, name]) => (
        <button key={k} type="button" role="tab" aria-selected={mode === k} className={`rounded-full px-4 py-2 text-sm font-medium ${mode === k ? "bg-[#10263e] text-white dark:bg-slate-100 dark:text-slate-900" : "text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"}`} onClick={() => setMode(k)}>
          {name}
        </button>
      ))}
    </div>
  );
  return (
    <>
      <button
        type="button"
        className={button}
        onClick={() => {
          setMode(free.length ? "pick" : "new");
          setOpen(true);
        }}
      >
        + {l("Thêm tàu", "Add vessel")}
      </button>
      {open && (
        <Modal title={l("Thêm tàu", "Add vessel")} subtitle={owner.code} wide onClose={close}>
          {tabs}
          {mode === "pick" ? <Choose l={l} owner={owner} free={free} onClose={close} /> : <VesselFields l={l} v={null} owners={[owner]} ownerId={owner.id} onClose={close} />}
        </Modal>
      )}
    </>
  );
}

function Choose({ l, owner, free, onClose }: { l: L; owner: OwnerOption; free: Pick<Vessel, "id" | "name" | "imo">[]; onClose: () => void }) {
  const f = useSaveForm(l, assignVessels, onClose);
  const [q, setQ] = useState("");
  const [on, setOn] = useState<string[]>([]);
  if (!free.length) return <p className="muted">{l("Mọi tàu trong danh mục đều đã có chủ tàu.", "Every vessel in the list already has an owner.")}</p>;
  const list = free.filter((v) => nameKey(`${v.name} ${v.imo ?? ""}`).includes(nameKey(q)));
  return (
    <form
      className="grid gap-3 sm:grid-cols-2"
      onSubmit={(e) => {
        e.preventDefault();
        const fd = new FormData();
        fd.set("ownerId", owner.id);
        for (const name of on) fd.append("vessels", name);
        f.send(fd);
      }}
    >
      <div className="space-y-2 sm:col-span-2">
        <SearchBox value={q} onChange={setQ} hint={l("Tìm tàu chưa có chủ…", "Find a vessel without an owner…")} />
        <ul className="max-h-72 divide-y divide-slate-100 overflow-y-auto dark:divide-slate-800">
          {list.map((v) => (
            <li key={v.id}>
              <label className="flex cursor-pointer items-center gap-3 px-1 py-2.5">
                <input type="checkbox" className="h-4 w-4" checked={on.includes(v.name)} onChange={(e) => (f.touch(), setOn(e.target.checked ? [...on, v.name] : on.filter((x) => x !== v.name)))} />
                <span className="font-medium">{v.name}</span>
                {v.imo && <span className="muted">IMO {v.imo}</span>}
              </label>
            </li>
          ))}
        </ul>
        {!list.length && <p className="muted">{l("Không tìm thấy tàu nào.", "Nothing found.")}</p>}
        <p className="muted">{l(`Đã chọn ${on.length} tàu`, `${on.length} selected`)}</p>
      </div>
      <FormEnd l={l} f={f} />
    </form>
  );
}
