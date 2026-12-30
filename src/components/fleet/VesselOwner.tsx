"use client";

import { useEffect, useId, useState } from "react";
import { CircleCheck } from "lucide-react";
import { findVessel, ownerText, type FleetOptions } from "@/lib/fleet";
import { fleetOptions } from "@/actions/fleet";
import { Pick, type L } from "../stock/kit";

/** Vessel name with suggestions from the list, and the owner that goes with it. */
export function VesselOwner({ l, value, onChange, autoFocus = true }: { l: L; value: string; onChange: (v: string) => void; autoFocus?: boolean }) {
  const list = useId();
  const [fleet, setFleet] = useState<FleetOptions | null>(null);
  const [ownerId, setOwnerId] = useState("");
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
  const known = findVessel(fleet?.vessels ?? [], value);
  const owner = known && fleet?.owners.find((o) => o.id === known.ownerId);
  return (
    <div className="space-y-3">
      <div>
        <label className="label" htmlFor="agy-vessel">
          {l("Tên tàu", "Vessel name")}
          <span className="text-red-500"> *</span>
        </label>
        <input
          id="agy-vessel"
          name="vesselName"
          className="input uppercase placeholder:normal-case"
          placeholder={fleet ? l("Chọn hoặc nhập tên tàu", "Choose or type a vessel") : l("Nhập tên tàu", "Enter vessel name")}
          list={list}
          autoComplete="off"
          value={value}
          onChange={(e) => {
            // an owner picked for one vessel must not follow to the next
            setOwnerId("");
            onChange(e.target.value);
          }}
          autoFocus={autoFocus}
        />
        <datalist id={list}>
          {fleet?.vessels.map((v) => (
            <option key={v.id} value={v.name}>
              {fleet.owners.find((o) => o.id === v.ownerId)?.code}
            </option>
          ))}
        </datalist>
        {fleet && value.trim() && !known && <p className="help">{l("Tàu mới, sẽ được thêm vào danh mục tàu.", "New vessel, it will be added to the vessel list.")}</p>}
      </div>
      {fleet && value.trim() && (
        <div>
          <div className="label">{l("Chủ tàu", "Owner")}</div>
          {owner ? (
            <div role="status" className="flex items-start justify-between gap-3 rounded-xl bg-slate-50 px-4 py-3 dark:bg-slate-800">
              <div className="min-w-0">
                <div className="break-words font-medium">{ownerText(owner)}</div>
                <div className="text-xs text-slate-500">{l("Tự động điền từ danh mục tàu", "Filled in from the vessel list")}</div>
              </div>
              <CircleCheck size={18} aria-hidden className="shrink-0 text-emerald-600 dark:text-emerald-400" />
            </div>
          ) : fleet.owners.length ? (
            <>
              <input type="hidden" name="ownerId" value={ownerId} />
              <Pick label={l("Chủ tàu", "Owner")} value={ownerId} onChange={setOwnerId}>
                <option value="">{l("Chọn chủ tàu", "Choose an owner")}</option>
                {fleet.owners.map((o) => (
                  <option key={o.id} value={o.id}>
                    {ownerText(o)}
                  </option>
                ))}
              </Pick>
              <p className="help">{l("Tàu chưa có chủ tàu. Chọn một lần, các hồ sơ sau sẽ tự động điền.", "This vessel has no owner yet. Choose once and later jobs fill it in.")}</p>
            </>
          ) : (
            <p className="muted">{l("Chưa có chủ tàu nào trong danh mục.", "No owners in the list yet.")}</p>
          )}
        </div>
      )}
    </div>
  );
}
