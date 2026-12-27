"use client";

import { useCallback } from "react";
import { useRouter } from "next/navigation";
import { ownerText, type OwnerOption } from "@/lib/fleet";
import type { Vessel } from "@/lib/fleetServer";
import { saveVessel } from "@/actions/fleet";
import { Modal } from "../Modal";
import { caption, focus } from "../ServiceFormParts";
import { useSaveForm } from "../useSaveForm";
import { Pick, field, type L } from "../stock/kit";
import { FormEnd, useValues } from "./FormParts";

type Props = { l: L; v: Vessel | null; owners: OwnerOption[]; /** the owner is already decided */ ownerId?: string; onClose: () => void };

/** The vessel fields, for use inside a dialog. */
export function VesselFields({ l, v, owners, ownerId, onClose }: Props) {
  const router = useRouter();
  const save = useCallback(
    async (prev: Awaited<ReturnType<typeof saveVessel>> | undefined, fd: FormData) => {
      const r = await saveVessel(prev, fd);
      if (r.ok && fd.get("remove")) router.push("/vessels");
      return r;
    },
    [router],
  );
  const f = useSaveForm(l, save, onClose);
  const [x, set] = useValues({ name: v?.name ?? "", imo: v?.imo ?? "", flag: v?.flag ?? "", ownerId: v?.ownerId ?? ownerId ?? "", note: v?.note ?? "" }, f.touch);
  const fixed = owners.find((o) => o.id === ownerId);
  return (
      <form
        className="grid gap-3 sm:grid-cols-2"
        onSubmit={(e) => {
          e.preventDefault();
          f.send({ id: v?.id ?? "", ...x });
        }}
      >
        <label className="sm:col-span-2">
          <span className={caption}>{l("Tên tàu", "Vessel name")} *</span>
          <input className={`${field} uppercase placeholder:normal-case`} autoFocus={!v} maxLength={200} value={x.name} placeholder={l("VD: ADIRA 88", "e.g. ADIRA 88")} onChange={(e) => set("name", e.target.value)} />
        </label>
        <label>
          <span className={caption}>IMO</span>
          <input className={field} inputMode="numeric" maxLength={30} value={x.imo} placeholder={l("Không bắt buộc", "Optional")} onChange={(e) => set("imo", e.target.value)} />
        </label>
        <label>
          <span className={caption}>{l("Cờ tàu", "Flag")}</span>
          <input className={field} maxLength={60} value={x.flag} placeholder={l("Quốc gia", "Country")} onChange={(e) => set("flag", e.target.value)} />
        </label>
        <div className="sm:col-span-2">
          <span className={caption}>{l("Chủ tàu", "Owner")}</span>
          {fixed ? (
            <input className={`${field} opacity-60`} disabled aria-label={l("Chủ tàu", "Owner")} value={ownerText(fixed)} />
          ) : (
            <Pick label={l("Chủ tàu", "Owner")} value={x.ownerId} onChange={(id) => set("ownerId", id)}>
              <option value="">{l("Chọn chủ tàu", "Choose an owner")}</option>
              {owners.map((o) => (
                <option key={o.id} value={o.id}>
                  {ownerText(o)}
                </option>
              ))}
            </Pick>
          )}
        </div>
        <label className="sm:col-span-2">
          <span className={caption}>{l("Ghi chú", "Notes")}</span>
          <textarea rows={3} maxLength={1000} className={`w-full rounded-2xl border border-stone-300 bg-white px-4 py-2 text-sm dark:border-slate-700 dark:bg-slate-900 ${focus}`} value={x.note} onChange={(e) => set("note", e.target.value)} />
        </label>
        <FormEnd l={l} f={f} remove={v ? { id: v.id, ask: l(`Xóa tàu ${v.name} khỏi danh mục?`, `Delete ${v.name} from the list?`) } : undefined} />
      </form>
  );
}

export function VesselForm(props: Props) {
  const { l, v, onClose } = props;
  return (
    <Modal title={v ? l("Sửa tàu", "Edit vessel") : l("Thêm tàu", "Add vessel")} wide onClose={onClose}>
      <VesselFields {...props} />
    </Modal>
  );
}
