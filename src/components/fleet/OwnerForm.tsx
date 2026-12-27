"use client";

import { useCallback, useId, useState } from "react";
import { useRouter } from "next/navigation";
import { Ship, X } from "lucide-react";
import { cleanVessel, findVessel } from "@/lib/fleet";
import type { Owner, Vessel } from "@/lib/fleetServer";
import { saveOwner } from "@/actions/fleet";
import { Modal } from "../Modal";
import { caption } from "../ServiceFormParts";
import { useSaveForm } from "../useSaveForm";
import { field, type L } from "../stock/kit";
import { FormEnd, useValues } from "./FormParts";

/** Adds an owner together with its vessels; editing changes the owner's own details. */
export function OwnerForm({ l, o, vessels, onClose }: { l: L; o: Owner | null; vessels: Vessel[]; onClose: () => void }) {
  const router = useRouter();
  const save = useCallback(
    async (prev: Awaited<ReturnType<typeof saveOwner>> | undefined, fd: FormData) => {
      const r = await saveOwner(prev, fd);
      if (r.ok && fd.get("remove")) router.push("/owners");
      else if (r.ok && !fd.get("id") && r.id) router.push("/owners/" + r.id);
      return r;
    },
    [router],
  );
  const f = useSaveForm(l, save, onClose);
  const [x, set] = useValues({ code: o && o.code !== o.name ? o.code : "", name: o?.name ?? "", taxCode: o?.taxCode ?? "", address: o?.address ?? "", pic: o?.pic ?? "", phone: o?.phone ?? "", email: o?.email ?? "" }, f.touch);
  const [ships, setShips] = useState<string[]>([]);
  const [picking, setPicking] = useState(false);
  const [ship, setShip] = useState("");
  const [problem, setProblem] = useState("");
  const list = useId();

  /** Ships with the typed one added, or null when it can't be. */
  const withTyped = () => {
    const known = findVessel(vessels, ship),
      name = known?.name ?? cleanVessel(ship);
    if (known?.ownerId) {
      setProblem(l(`${known.name} đã có chủ tàu khác.`, `${known.name} already has another owner.`));
      return null;
    }
    setProblem("");
    const next = !name || ships.includes(name) ? ships : [...ships, name];
    setShips(next);
    setShip("");
    f.touch();
    return next;
  };
  const input = (k: keyof typeof x, name: string, hint = "", half = false, extra: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <label className={half ? "" : "sm:col-span-2"}>
      <span className={caption}>{name}</span>
      <input className={field} maxLength={200} value={x[k]} placeholder={hint} onChange={(e) => set(k, e.target.value)} {...extra} />
    </label>
  );
  return (
    <Modal title={o ? l("Sửa chủ tàu", "Edit owner") : l("Thêm chủ tàu", "Add owner")} hideClose wide onClose={f.leave}>
      <form
        className="grid gap-3 sm:grid-cols-2"
        onSubmit={(e) => {
          e.preventDefault();
          const all = withTyped();
          if (!all) return;
          const fd = new FormData();
          fd.set("id", o?.id ?? "");
          for (const [k, v] of Object.entries(x)) fd.set(k, v);
          for (const s of all) fd.append("vessels", s);
          f.send(fd);
        }}
      >
        {input("code", l("Mã chủ tàu", "Owner code"), l("Mã / Tên viết tắt", "Code / short name"), true, { maxLength: 60, autoFocus: true })}
        {input("taxCode", l("Mã số thuế", "Tax code"), l("MST", "Tax code"), true, { maxLength: 30 })}
        {input("name", l("Tên chủ tàu", "Owner name") + " *", l("Tên công ty", "Company name"))}
        {input("address", l("Địa chỉ", "Address"), "", false, { maxLength: 500 })}
        {input("pic", "PIC", "", true)}
        {input("phone", l("SĐT", "Phone"), "", true, { type: "tel", maxLength: 60 })}
        {input("email", "Email", "", false, { inputMode: "email" })}
        {!o && (
          <div className="space-y-3 border-t border-slate-200 pt-4 sm:col-span-2 dark:border-slate-700">
            <div className="row">
              <h3 className="font-semibold">{l("Danh sách tàu", "Vessels")}</h3>
              {!picking && (
                <button type="button" className="btn !rounded-full px-4" onClick={() => setPicking(true)}>
                  + {l("Thêm tàu", "Add vessel")}
                </button>
              )}
            </div>
            {ships.length > 0 && (
              <ul className="flex flex-wrap gap-2">
                {ships.map((s) => (
                  <li key={s} className="flex items-center gap-1.5 rounded-full border border-slate-200 py-1 pl-3 pr-1.5 text-sm dark:border-slate-700">
                    <Ship size={14} aria-hidden /> {s}
                    {!findVessel(vessels, s) && <span className="text-xs text-slate-500">{l("mới", "new")}</span>}
                    <button type="button" aria-label={l(`Bỏ ${s}`, `Remove ${s}`)} className="rounded-full p-1 hover:bg-slate-100 dark:hover:bg-slate-800" onClick={() => setShips(ships.filter((y) => y !== s))}>
                      <X size={13} />
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {picking && (
              <div className="flex gap-2">
                <input
                  className={`${field} uppercase placeholder:normal-case`}
                  list={list}
                  autoFocus
                  maxLength={200}
                  autoComplete="off"
                  aria-label={l("Tên tàu", "Vessel name")}
                  placeholder={l("Chọn hoặc nhập tên tàu", "Choose or type a vessel")}
                  value={ship}
                  onChange={(e) => (setProblem(""), f.touch(), setShip(e.target.value))}
                  onKeyDown={(e) => {
                    if (e.key !== "Enter") return;
                    e.preventDefault();
                    withTyped();
                  }}
                />
                <datalist id={list}>
                  {vessels
                    .filter((v) => !v.ownerId && !ships.includes(v.name))
                    .map((v) => (
                      <option key={v.id} value={v.name} />
                    ))}
                </datalist>
                <button type="button" className="btn shrink-0 !rounded-full px-4" disabled={!ship.trim()} onClick={withTyped}>
                  {l("Thêm", "Add")}
                </button>
              </div>
            )}
            {problem ? (
              <p className="error" role="alert">
                {problem}
              </p>
            ) : (
              <p className="muted">{l("Chọn tàu có sẵn hoặc tạo tàu mới.", "Choose an existing vessel or type a new one.")}</p>
            )}
          </div>
        )}
        <FormEnd l={l} f={f} remove={o && !vessels.some((v) => v.ownerId === o.id) ? { id: o.id, ask: l(`Xóa chủ tàu ${o.code}?`, `Delete owner ${o.code}?`) } : undefined} />
      </form>
    </Modal>
  );
}
