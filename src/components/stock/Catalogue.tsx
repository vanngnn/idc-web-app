"use client";

import { useCallback, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import type { Lang } from "@/lib/i18n";
import { ITEM_UNITS } from "@/lib/workspace";
import { inputQty } from "@/lib/dunnage";
import { GROUPS, STARTER, type StockMaterial } from "@/lib/stock";
import { addStarterMaterials, saveCatalogueItem } from "@/actions/stock";
import { VendorInput } from "../VendorInput";
import { Modal } from "../Modal";
import { caption, focus } from "../ServiceFormParts";
import { useSaveForm } from "../useSaveForm";
import { GREEN, GREY, Pick, digits, field, type L } from "./kit";

const groupName = (g: string, vi: boolean) => {
  const x = GROUPS.find((y) => y[0] === g);
  return x ? (vi ? x[1] : x[2]) : g;
};

export function Catalogue({ lang, materials, canEdit }: { lang: Lang; materials: StockMaterial[]; canEdit: boolean }) {
  const vi = lang === "vi";
  const l: L = (a, b) => (vi ? a : b);
  const [group, setGroup] = useState("");
  const [form, setForm] = useState<{ m: StockMaterial | null } | null>(null);
  const close = useCallback(() => setForm(null), []);
  const [busy, start] = useTransition();
  const [error, setError] = useState("");
  const router = useRouter();
  const groups = [...new Set([...GROUPS.map((g) => g[0]), ...materials.map((m) => m.category)])];
  const list = materials.filter((m) => !group || (group === "off" ? !m.active : m.category === group));
  return (
    <section className="card space-y-4">
      <div className="row">
        <h1 className="h1">{l("Danh mục vật tư", "Material catalogue")}</h1>
        {canEdit && (
          <button type="button" className="btn-primary !rounded-full px-4" onClick={() => setForm({ m: null })}>
            + {l("Thêm vật tư", "Add material")}
          </button>
        )}
      </div>
      {!materials.length ? (
        <div className="space-y-3">
          <p className="muted">{l("Danh mục còn trống.", "The catalogue is empty.")}</p>
          {canEdit && (
            <button
              type="button"
              className="btn !rounded-full px-4"
              disabled={busy}
              onClick={() =>
                start(async () => {
                  const r = await addStarterMaterials();
                  setError(r.error ?? "");
                  router.refresh();
                })
              }
            >
              {l("Thêm 6 vật tư thường dùng", "Add the 6 usual materials")}: {STARTER.map((x) => x[0]).join(", ")}
            </button>
          )}
          {error && <p className="error">{error}</p>}
        </div>
      ) : (
        <>
          <Pick className="max-w-xs" label={l("Nhóm", "Group")} value={group} onChange={setGroup}>
            <option value="">{l("Tất cả nhóm", "All groups")}</option>
            {groups.map((g) => (
              <option key={g} value={g}>
                {groupName(g, vi)}
              </option>
            ))}
            <option value="off">{l("Ngừng dùng", "Not in use")}</option>
          </Pick>
          <div className="overflow-x-auto">
            <table className="table">
              <thead>
                <tr>
                  <th>{l("Mã", "Code")}</th>
                  <th>{l("Tên vật tư", "Material")}</th>
                  <th>{l("Nhóm", "Group")}</th>
                  <th>{l("ĐVT", "Unit")}</th>
                  <th>{l("Trạng thái", "Status")}</th>
                </tr>
              </thead>
              <tbody>
                {list.map((m) => (
                  <tr key={m.id}>
                    <td className="text-xs text-slate-500">{m.code}</td>
                    <td className="font-medium">
                      {canEdit ? (
                        <button type="button" className="link text-left" onClick={() => setForm({ m })}>
                          {m.name}
                        </button>
                      ) : (
                        m.name
                      )}
                      {m.spec && <div className="text-xs font-normal text-slate-500">{m.spec}</div>}
                    </td>
                    <td>{groupName(m.category, vi)}</td>
                    <td className="first-letter:uppercase">{m.unit}</td>
                    <td>
                      <span className={`pill whitespace-nowrap ${m.active ? GREEN : GREY}`}>{m.active ? l("Hoạt động", "Active") : l("Ngừng dùng", "Not in use")}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {!list.length && <p className="muted">{l("Không có vật tư nào trong nhóm này.", "Nothing in this group.")}</p>}
        </>
      )}
      {form && <MaterialForm l={l} vi={vi} m={form.m} groups={groups} onClose={close} />}
    </section>
  );
}

function MaterialForm({ l, vi, m, groups, onClose }: { l: L; vi: boolean; m: StockMaterial | null; groups: string[]; onClose: () => void }) {
  const f = useSaveForm(l, saveCatalogueItem, onClose);
  const opt = (n: number | null | undefined) => (n === null || n === undefined ? "" : inputQty(n));
  const vnd = (s: string) => {
    const d = s.replace(/\D/g, "").slice(0, 12);
    return d ? Number(d).toLocaleString("vi-VN") : "";
  };
  const [v, setV] = useState({
    name: m?.name ?? "",
    category: m?.category ?? "Dunnage",
    unit: m?.unit ?? "",
    buyPrice: vnd(String(m?.buyPrice ?? "")),
    sellPrice: vnd(String(m?.sellPrice ?? "")),
    minWarehouse: opt(m?.minWarehouse),
    minBoat: opt(m?.minBoat),
    supplier: m?.supplier ?? "",
    spec: m?.spec ?? "",
    active: m ? m.active : true,
  });
  const set = (patch: Partial<typeof v>) => {
    f.touch();
    setV({ ...v, ...patch });
  };
  const optional = l("Không bắt buộc", "Optional");
  const input = (key: "name" | "buyPrice" | "sellPrice" | "minWarehouse" | "minBoat", name: string, hint: string, clean = (s: string) => s) => (
    <label>
      <span className={caption}>{name}</span>
      <input className={field} value={v[key]} maxLength={200} placeholder={hint} inputMode={clean === vnd ? "numeric" : clean === digits ? "decimal" : undefined} onChange={(e) => set({ [key]: clean(e.target.value) })} />
    </label>
  );
  const units = [...new Set([...ITEM_UNITS.DN, "bộ", "mét", "lít", v.unit])].filter(Boolean);
  return (
    <Modal title={m ? `${l("Sửa vật tư", "Edit material")} ${m.code}` : l("Thêm vật tư", "Add material")} hideClose wide onClose={f.leave}>
      <form
        className="grid gap-3 sm:grid-cols-2"
        onSubmit={(e) => {
          e.preventDefault();
          f.send({ id: m?.id ?? "", ...v, active: v.active ? "1" : "" });
        }}
      >
        <label>
          <span className={caption}>{l("Mã vật tư", "Material code")}</span>
          <input className={`${field} opacity-60`} disabled value={m?.code ?? ""} placeholder={l("Tự động tạo", "Automatic")} />
        </label>
        {input("name", l("Tên vật tư", "Material name") + " *", l("VD: Cót lớn", "e.g. Large mat"))}
        <div>
          <span className={caption}>{l("Nhóm vật tư", "Group")} *</span>
          <Pick label={l("Nhóm vật tư", "Group")} value={v.category} onChange={(category) => set({ category })}>
            {groups.map((g) => (
              <option key={g} value={g}>
                {groupName(g, vi)}
              </option>
            ))}
          </Pick>
        </div>
        <div>
          <span className={caption}>{l("Đơn vị tính", "Unit")} *</span>
          <Pick label={l("Đơn vị tính", "Unit")} value={v.unit} onChange={(unit) => set({ unit })}>
            <option value="">{l("Chọn đơn vị", "Choose a unit")}</option>
            {units.map((x) => (
              <option key={x}>{x}</option>
            ))}
          </Pick>
        </div>
        {input("buyPrice", l("Đơn giá mua tham khảo", "Reference buying price"), "VND", vnd)}
        {input("sellPrice", l("Đơn giá bán tham khảo", "Reference selling price"), "VND", vnd)}
        {input("minWarehouse", l("Tồn tối thiểu - Kho", "Minimum in warehouse"), optional, digits)}
        {input("minBoat", l("Tồn tối thiểu - Đò", "Minimum on boat"), optional, digits)}
        <label className="sm:col-span-2">
          <span className={caption}>{l("Nhà cung cấp mặc định", "Usual supplier")}</span>
          <VendorInput l={l} className={field} value={v.supplier} placeholder={optional} onChange={(supplier) => set({ supplier })} />
        </label>
        <label className="sm:col-span-2">
          <span className={caption}>{l("Quy cách / Mô tả", "Specification")}</span>
          <textarea rows={2} maxLength={1000} className={`w-full rounded-2xl border border-stone-300 bg-white px-4 py-2 text-sm dark:border-slate-700 dark:bg-slate-900 ${focus}`} placeholder={l("Kích thước, chất liệu, đặc điểm…", "Size, material, features…")} value={v.spec} onChange={(e) => set({ spec: e.target.value })} />
        </label>
        <label className="flex items-center gap-2 sm:col-span-2">
          <input type="checkbox" className="h-4 w-4" checked={v.active} onChange={(e) => set({ active: e.target.checked })} />
          {l("Đang hoạt động", "In use")}
        </label>
        {f.error && (
          <p className="error sm:col-span-2" role="alert">
            {f.error}
          </p>
        )}
        <div className="flex justify-end gap-2 sm:col-span-2">
          <button type="button" className="btn !rounded-full px-5" onClick={f.leave}>
            {l("Hủy", "Cancel")}
          </button>
          <button className="btn-primary !rounded-full px-5" disabled={f.pending}>
            {f.pending ? l("Đang lưu…", "Saving…") : l("Lưu", "Save")}
          </button>
        </div>
      </form>
    </Modal>
  );
}
