"use client";

import { useCallback, useRef, useState } from "react";
import { Paperclip, Pencil, Trash2 } from "lucide-react";
import { ITEM_UNITS } from "@/lib/workspace";
import { fmtDate, todayIso } from "@/lib/format";
import { fmtStamp } from "@/lib/dates";
import { byNewest, priceOn, type Contact } from "@/lib/vendors";
import { saveContact, savePrice, saveVendorFiles } from "@/actions/vendors";
import { Modal } from "../Modal";
import { DatePick, caption } from "../ServiceFormParts";
import { useSaveForm } from "../useSaveForm";
import { Pick, field, num, type L } from "../stock/kit";

const nothing = () => {};
const say = (vi: boolean): L => (a, b) => (vi ? a : b);
const small = "btn btn-sm !rounded-full !px-3 !py-1.5";
const iconButton = "rounded-md p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200";
const Err = ({ text }: { text?: string }) =>
  text ? (
    <p className="error" role="alert">
      {text}
    </p>
  ) : null;

export function Contacts({ vi, vendorId, main, list, canEdit }: { vi: boolean; vendorId: string; main: Contact | null; list: Contact[]; canEdit: boolean }) {
  const l = say(vi);
  const [form, setForm] = useState<{ c: Contact | null } | null>(null);
  const close = useCallback(() => setForm(null), []);
  const row = (c: Contact, first: boolean) => (
    <li key={c.id} className="flex items-start justify-between gap-3 py-3">
      <div className="min-w-0 text-sm">
        <div className="font-medium">
          {c.name}
          {c.role && <span className="font-normal text-slate-500"> · {c.role}</span>}
          {first && <span className="font-normal text-slate-500"> · {l("Liên hệ chính", "Main contact")}</span>}
        </div>
        <div className="flex flex-wrap gap-x-4">
          {c.phone && (
            <a className="link" href={"tel:" + c.phone.replace(/[^\d+]/g, "")}>
              {c.phone}
            </a>
          )}
          {c.email && (
            <a className="link break-all" href={"mailto:" + c.email}>
              {c.email}
            </a>
          )}
        </div>
      </div>
      {canEdit && !first && (
        <button type="button" className={iconButton} aria-label={`${l("Sửa", "Edit")} ${c.name}`} onClick={() => setForm({ c })}>
          <Pencil size={15} />
        </button>
      )}
    </li>
  );
  return (
    <section className="border-t border-slate-200 pt-4 dark:border-slate-700">
      <div className="row">
        <h2 className="section-title">{l("Người liên hệ", "Contacts")}</h2>
        {canEdit && (
          <button type="button" className={small} onClick={() => setForm({ c: null })}>
            + {l("Thêm", "Add")}
          </button>
        )}
      </div>
      {!main && !list.length ? (
        <p className="muted mt-2">{l("Chưa có người liên hệ.", "No contacts yet.")}</p>
      ) : (
        <ul className="divide-y divide-slate-100 dark:divide-slate-800">
          {main && row(main, true)}
          {list.map((c) => row(c, false))}
        </ul>
      )}
      {form && <ContactForm l={l} vendorId={vendorId} c={form.c} onClose={close} />}
    </section>
  );
}

function ContactForm({ l, vendorId, c, onClose }: { l: L; vendorId: string; c: Contact | null; onClose: () => void }) {
  const f = useSaveForm(l, saveContact, onClose);
  const [v, setV] = useState({ name: c?.name ?? "", role: c?.role ?? "", phone: c?.phone ?? "", email: c?.email ?? "" });
  const input = (k: keyof typeof v, name: string) => (
    <label>
      <span className={caption}>{name}</span>
      <input
        className={field}
        maxLength={200}
        value={v[k]}
        autoFocus={k === "name"}
        onChange={(e) => {
          f.touch();
          setV({ ...v, [k]: e.target.value });
        }}
      />
    </label>
  );
  return (
    <Modal title={c ? l("Sửa người liên hệ", "Edit contact") : l("Thêm người liên hệ", "Add contact")} hideClose onClose={f.leave}>
      <form
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          f.send({ vendorId, id: c?.id ?? "", ...v });
        }}
      >
        <div className="grid gap-3 sm:grid-cols-2">
          {input("name", l("Họ tên", "Name") + " *")}
          {input("role", l("Chức vụ", "Role"))}
          {input("phone", l("SĐT", "Phone"))}
          {input("email", "Email")}
        </div>
        <Err text={f.error} />
        <div className="flex justify-end gap-2">
          {c && (
            <button type="button" className="btn-danger mr-auto !rounded-full px-4" disabled={f.pending} onClick={() => confirm(l(`Xóa ${c.name}?`, `Delete ${c.name}?`)) && f.send({ vendorId, id: c.id, remove: "1" })}>
              {l("Xóa", "Delete")}
            </button>
          )}
          <button type="button" className="btn !rounded-full px-5" onClick={f.leave}>
            {l("Hủy", "Cancel")}
          </button>
          <button className="btn-primary !rounded-full px-5" disabled={f.pending}>
            {l("Lưu", "Save")}
          </button>
        </div>
      </form>
    </Modal>
  );
}

export type PriceRow = { id: string; materialId: string | null; item: string; unit: string; price: number; validFrom: string; note: string; createdAt: string };
type Material = { id: string; name: string; code: string; unit: string };
const vnd = (n: number) => n.toLocaleString("vi-VN") + " ₫";

export function Prices({ vi, vendorId, rows, materials, canEdit }: { vi: boolean; vendorId: string; rows: PriceRow[]; materials: Material[]; canEdit: boolean }) {
  const l = say(vi);
  const [form, setForm] = useState<{ from: PriceRow | null } | null>(null);
  const close = useCallback(() => setForm(null), []);
  const del = useSaveForm(l, savePrice, nothing);
  const today = todayIso();
  const groups = new Map<string, PriceRow[]>();
  for (const r of rows) {
    const k = r.materialId ?? "s:" + r.item.toLowerCase() + "|" + r.unit.toLowerCase();
    groups.set(k, [...(groups.get(k) ?? []), r]);
  }
  return (
    <section className="space-y-3">
      <div className="row">
        <h2 className="section-title">{l("Vật tư & dịch vụ cung cấp", "Materials & services supplied")}</h2>
        {canEdit && (
          <button type="button" className={small} onClick={() => setForm({ from: null })}>
            + {l("Thêm giá", "Add price")}
          </button>
        )}
      </div>
      <Err text={del.error} />
      {!rows.length ? (
        <p className="muted">{l("Chưa có vật tư hoặc dịch vụ nào.", "No materials or services yet.")}</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="table">
            <thead>
              <tr>
                <th>{l("Vật tư / Dịch vụ", "Material / Service")}</th>
                <th>{l("ĐVT", "Unit")}</th>
                <th className="!text-right">{l("Đơn giá", "Price")}</th>
                <th>{l("Áp dụng từ", "From")}</th>
                <th>{l("Ghi chú", "Notes")}</th>
                {canEdit && <th className="w-24" />}
              </tr>
            </thead>
            {[...groups].map(([k, all]) => {
              const list = byNewest(all),
                now = priceOn(all, today);
              return (
                <tbody key={k}>
                  {list.map((r, i) => (
                    <tr key={r.id} className={r === now ? "" : "text-slate-500"}>
                      <td className="font-medium">{i === 0 && r.item}</td>
                      <td className="first-letter:uppercase">{i === 0 && (r.unit || "—")}</td>
                      <td className={`${num} ${r === now ? "font-semibold" : ""}`}>{vnd(r.price)}</td>
                      <td className="whitespace-nowrap">
                        {fmtDate(r.validFrom)}
                        <div className="text-xs">{r === now ? l("Hiện hành", "Current") : r.validFrom > today ? l("Sắp áp dụng", "Upcoming") : l("Giá cũ", "Earlier")}</div>
                      </td>
                      <td className="break-words">{r.note || "—"}</td>
                      {canEdit && (
                        <td className="whitespace-nowrap !py-1 text-right">
                          {i === 0 && (
                            <button type="button" className="link text-sm" onClick={() => setForm({ from: r })}>
                              {l("Giá mới", "New price")}
                            </button>
                          )}
                          <button
                            type="button"
                            className={iconButton}
                            aria-label={`${l("Xóa giá", "Delete price")} ${r.item} ${vnd(r.price)}`}
                            disabled={del.pending}
                            onClick={() => confirm(l("Xóa giá nhập nhầm này? Khi giá thay đổi, hãy thêm giá mới thay vì xóa.", "Delete this price? Only for mistakes: when a price changes, add a new one instead.")) && del.send({ vendorId, remove: r.id })}
                          >
                            <Trash2 size={15} />
                          </button>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              );
            })}
          </table>
        </div>
      )}
      {form && <PriceForm l={l} vendorId={vendorId} from={form.from} materials={materials} onClose={close} />}
    </section>
  );
}

function PriceForm({ l, vendorId, from, materials, onClose }: { l: L; vendorId: string; from: PriceRow | null; materials: Material[]; onClose: () => void }) {
  const f = useSaveForm(l, savePrice, onClose);
  const [what, setWhat] = useState(from ? (from.materialId ?? "service") : materials.length ? "" : "service");
  const [v, setV] = useState({ item: from?.item ?? "", unit: from?.unit ?? "", price: "", validFrom: todayIso(), note: "" });
  const set = (patch: Partial<typeof v>) => {
    f.touch();
    setV({ ...v, ...patch });
  };
  const m = materials.find((x) => x.id === what);
  const units = [...new Set([...ITEM_UNITS.DN, "chuyến", "phòng", "người", "ngày", "lần", v.unit])].filter(Boolean);
  return (
    <Modal title={from ? `${l("Giá mới", "New price")}: ${from.item}` : l("Thêm giá", "Add price")} hideClose onClose={f.leave}>
      <form
        className="grid gap-3 sm:grid-cols-2"
        onSubmit={(e) => {
          e.preventDefault();
          f.send({ vendorId, ...v, materialId: what === "service" ? "" : what });
        }}
      >
        {!from && (
          <div className="sm:col-span-2">
            <span className={caption}>{l("Vật tư / Dịch vụ", "Material / Service")} *</span>
            <Pick label={l("Vật tư / Dịch vụ", "Material / Service")} value={what} onChange={(x) => (f.touch(), setWhat(x))}>
              <option value="">{l("Chọn vật tư", "Choose a material")}</option>
              {materials.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.name} · {x.code}
                </option>
              ))}
              <option value="service">{l("Dịch vụ / khác (tự nhập)…", "Service / other (type it)…")}</option>
            </Pick>
          </div>
        )}
        {!from && what === "service" && (
          <label className="sm:col-span-2">
            <span className={caption}>{l("Tên dịch vụ", "Service")} *</span>
            <input className={field} maxLength={200} value={v.item} placeholder={l("VD: Đò ra phao, phòng đôi…", "e.g. Boat to buoy, twin room…")} onChange={(e) => set({ item: e.target.value })} />
          </label>
        )}
        <label>
          <span className={caption}>{l("Đơn giá", "Price")} *</span>
          <input
            className={`${field} tabular-nums`}
            inputMode="numeric"
            placeholder="VND"
            value={v.price}
            onChange={(e) => {
              const d = e.target.value.replace(/\D/g, "").slice(0, 12);
              set({ price: d ? Number(d).toLocaleString("vi-VN") : "" });
            }}
          />
        </label>
        <div>
          <span className={caption}>{l("Đơn vị tính", "Unit")}</span>
          {from || m ? (
            <input className={`${field} opacity-60`} disabled aria-label={l("Đơn vị tính", "Unit")} value={m?.unit ?? v.unit} />
          ) : (
            <Pick label={l("Đơn vị tính", "Unit")} value={v.unit} onChange={(unit) => set({ unit })}>
              <option value="">{l("Không ghi", "None")}</option>
              {units.map((x) => (
                <option key={x}>{x}</option>
              ))}
            </Pick>
          )}
        </div>
        <DatePick name="validFrom" label={l("Áp dụng từ ngày", "Applies from") + " *"} placeholder={l("Chọn ngày", "Choose a date")} value={v.validFrom} onChange={(validFrom) => set({ validFrom })} />
        <label>
          <span className={caption}>{l("Ghi chú", "Notes")}</span>
          <input className={field} maxLength={500} value={v.note} placeholder={l("Không bắt buộc", "Optional")} onChange={(e) => set({ note: e.target.value })} />
        </label>
        <div className="sm:col-span-2">
          <Err text={f.error} />
        </div>
        <div className="flex justify-end gap-2 sm:col-span-2">
          <button type="button" className="btn !rounded-full px-5" onClick={f.leave}>
            {l("Hủy", "Cancel")}
          </button>
          <button className="btn-primary !rounded-full px-5" disabled={f.pending}>
            {l("Lưu", "Save")}
          </button>
        </div>
      </form>
    </Modal>
  );
}

export function VendorDocs({ vi, vendorId, files, canEdit }: { vi: boolean; vendorId: string; files: { id: string; name: string; at: string; by: string }[]; canEdit: boolean }) {
  const l = say(vi);
  const f = useSaveForm(l, saveVendorFiles, nothing);
  const picker = useRef<HTMLInputElement>(null);
  return (
    <section className="space-y-3">
      <div className="row">
        <h2 className="section-title">{l("Hợp đồng & tài liệu", "Contracts & documents")}</h2>
        {canEdit && (
          <>
            <input
              ref={picker}
              type="file"
              multiple
              className="hidden"
              aria-label={l("Chọn tệp", "Choose files")}
              onChange={(e) => {
                const fd = new FormData();
                fd.set("vendorId", vendorId);
                for (const x of e.target.files ?? []) fd.append("files", x);
                e.target.value = "";
                f.send(fd);
              }}
            />
            <button type="button" className={small} disabled={f.pending} onClick={() => picker.current?.click()}>
              {f.pending ? l("Đang lưu…", "Saving…") : `+ ${l("Tải lên", "Upload")}`}
            </button>
          </>
        )}
      </div>
      <Err text={f.error} />
      {!files.length && <p className="muted">{l("Chưa có tài liệu nào.", "No documents yet.")}</p>}
      <ul className="divide-y divide-slate-100 dark:divide-slate-800">
        {files.map((x) => (
          <li key={x.id} className="flex items-center justify-between gap-3 py-3 text-sm">
            <div className="min-w-0">
              <a className="link inline-flex items-center gap-2 break-all" href={`/api/vendor-files/${x.id}`} target="_blank" rel="noreferrer">
                <Paperclip size={14} className="shrink-0" /> {x.name}
              </a>
              <div className="text-xs text-slate-500">{[fmtStamp(new Date(x.at)), x.by].filter(Boolean).join(" · ")}</div>
            </div>
            {canEdit && (
              <button type="button" className={iconButton} aria-label={`${l("Xóa", "Delete")} ${x.name}`} disabled={f.pending} onClick={() => confirm(l(`Xóa ${x.name}?`, `Delete ${x.name}?`)) && f.send({ vendorId, remove: x.id })}>
                <Trash2 size={15} />
              </button>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
