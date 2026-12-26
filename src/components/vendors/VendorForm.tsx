"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { groupLabel, VENDOR_GROUPS } from "@/lib/vendors";
import type { Vendor } from "@/lib/vendorServer";
import { saveVendor } from "@/actions/vendors";
import { Modal } from "../Modal";
import { caption, focus } from "../ServiceFormParts";
import { useSaveForm } from "../useSaveForm";
import { Pick, field, type L } from "../stock/kit";

const KEYS = ["name", "shortName", "category", "taxCode", "address", "pic", "phone", "email", "paymentTerms", "bankName", "bankAccount", "bankHolder", "note"] as const;
type Key = (typeof KEYS)[number];

/** Adds a supplier with the basics; editing also has payment terms, bank details and status. */
export function VendorForm({ l, vi, v, groups, bank, onClose }: { l: L; vi: boolean; v: Vendor | null; groups: string[]; bank: boolean; onClose: () => void }) {
  const router = useRouter();
  const save = useCallback(async (prev: Awaited<ReturnType<typeof saveVendor>> | undefined, fd: FormData) => {
    const r = await saveVendor(prev, fd);
    if (r.ok && !fd.get("id") && r.id) router.push("/vendors/" + r.id);
    return r;
  }, [router]);
  const f = useSaveForm(l, save, onClose);
  const [x, setX] = useState(() => Object.fromEntries(KEYS.map((k) => [k, v?.[k] ?? ""])) as Record<Key, string>);
  const [active, setActive] = useState(v?.active ?? true);
  const set = (k: Key, value: string) => {
    f.touch();
    setX({ ...x, [k]: value });
  };
  const input = (k: Key, name: string, hint: string, half = false, extra: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <label className={half ? "" : "sm:col-span-2"}>
      <span className={caption}>{name}</span>
      <input className={field} maxLength={k === "address" || k === "paymentTerms" ? 500 : 200} value={x[k]} placeholder={hint} onChange={(e) => set(k, e.target.value)} {...extra} />
    </label>
  );
  const optional = l("Không bắt buộc", "Optional");
  const title = "border-t border-slate-200 pt-4 font-semibold sm:col-span-2 dark:border-slate-700";
  const options = [...new Set([...VENDOR_GROUPS.map((g) => g[0]), ...groups, x.category])].filter(Boolean);
  return (
    <Modal title={v ? `${l("Sửa nhà cung cấp", "Edit supplier")} ${v.code}` : l("Thêm nhà cung cấp", "Add supplier")} hideClose wide onClose={f.leave}>
      <form
        className="grid gap-3 sm:grid-cols-2"
        onSubmit={(e) => {
          e.preventDefault();
          f.send({ id: v?.id ?? "", ...x, active: active ? "1" : "" });
        }}
      >
        <h3 className="font-semibold sm:col-span-2">{l("Thông tin cơ bản", "Basics")}</h3>
        <label>
          <span className={caption}>{l("Mã NCC", "Supplier code")}</span>
          <input className={`${field} opacity-60`} disabled value={v?.code ?? ""} placeholder={l("Tự động tạo", "Automatic")} />
        </label>
        {input("taxCode", l("Mã số thuế", "Tax code"), optional, true, { inputMode: "numeric", maxLength: 30 })}
        {input("name", l("Tên nhà cung cấp", "Supplier name") + " *", l("Tên đầy đủ", "Full name"), false, { autoFocus: !v })}
        {input("shortName", l("Tên viết tắt", "Short name"), l("Tên thường dùng", "Name used day to day"))}
        <div className="sm:col-span-2">
          <span className={caption}>{l("Nhóm nhà cung cấp", "Group")}</span>
          <Pick label={l("Nhóm nhà cung cấp", "Group")} value={x.category} onChange={(c) => set("category", c)}>
            <option value="">{l("Chưa phân loại", "No group")}</option>
            {options.map((g) => (
              <option key={g} value={g}>
                {groupLabel(g, vi)}
              </option>
            ))}
          </Pick>
        </div>
        {input("address", l("Địa chỉ", "Address"), l("Địa chỉ", "Address"))}
        <h3 className={title}>{l("Thông tin liên hệ", "Contact")}</h3>
        {input("pic", "PIC", l("Người liên hệ", "Contact person"), true)}
        {input("phone", l("SĐT", "Phone"), l("Số điện thoại", "Phone number"), true, { type: "tel", maxLength: 60 })}
        {input("email", "Email", "Email", false, { inputMode: "email" })}
        {v && (
          <>
            <h3 className={title}>{l("Thanh toán", "Payment")}</h3>
            {input("paymentTerms", l("Điều khoản thanh toán", "Payment terms"), l("VD: 30 ngày sau hóa đơn", "e.g. 30 days after invoice"))}
            {bank && (
              <>
                {input("bankName", l("Ngân hàng", "Bank"), optional, true)}
                {input("bankAccount", l("Số tài khoản", "Account number"), optional, true, { maxLength: 60 })}
                {input("bankHolder", l("Chủ tài khoản", "Account holder"), optional)}
              </>
            )}
          </>
        )}
        <label className="sm:col-span-2">
          <span className={caption}>{l("Ghi chú", "Notes")}</span>
          <textarea rows={2} maxLength={1000} className={`w-full rounded-2xl border border-stone-300 bg-white px-4 py-2 text-sm dark:border-slate-700 dark:bg-slate-900 ${focus}`} placeholder={optional} value={x.note} onChange={(e) => set("note", e.target.value)} />
        </label>
        {v && (
          <label className="flex items-center gap-2 sm:col-span-2">
            <input type="checkbox" className="h-4 w-4" checked={active} onChange={(e) => (f.touch(), setActive(e.target.checked))} />
            {l("Đang hoạt động", "Active")}
          </label>
        )}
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

export function EditVendor({ vi, v, bank }: { vi: boolean; v: Vendor; bank: boolean }) {
  const l: L = (a, b) => (vi ? a : b);
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);
  // opened again after saving, the form must start from the new values
  useEffect(() => setOpen(false), [v]);
  return (
    <>
      <button type="button" className="btn-primary !rounded-full px-5" onClick={() => setOpen(true)}>
        {l("Sửa", "Edit")}
      </button>
      {open && <VendorForm l={l} vi={vi} v={v} groups={[]} bank={bank} onClose={close} />}
    </>
  );
}
