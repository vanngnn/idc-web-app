"use client";

import Link from "next/link";
import { startTransition, useActionState, useCallback, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Download, Upload } from "lucide-react";
import type { Lang } from "@/lib/i18n";
import { fmtDay } from "@/lib/dates";
import { nameKey } from "@/lib/stock";
import { contactsOf, groupLabel, vendorNamesOf, VENDOR_GROUPS } from "@/lib/vendors";
import type { Vendor } from "@/lib/vendorServer";
import { importVendors, type ImportResult } from "@/actions/vendors";
import { Modal } from "../Modal";
import { GREEN, GREY, ORANGE, Pick, SearchBox, type L } from "../stock/kit";
import { ActiveBadge } from "./ActiveBadge";
import { VendorForm } from "./VendorForm";

export function VendorList({ lang, vendors, canEdit }: { lang: Lang; vendors: Vendor[]; canEdit: boolean }) {
  const vi = lang === "vi";
  const l: L = (a, b) => (vi ? a : b);
  const [q, setQ] = useState("");
  const [group, setGroup] = useState("");
  const [status, setStatus] = useState("on");
  const [adding, setAdding] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const picker = useRef<HTMLInputElement>(null);
  const close = useCallback(() => setAdding(false), []);
  const closeImport = useCallback(() => setFile(null), []);
  const own = [...new Set(vendors.map((v) => v.category ?? ""))].filter(Boolean);
  const groups = [...new Set([...VENDOR_GROUPS.map((g) => g[0]), ...own])];
  const k = nameKey(q);
  const digits = q.replace(/\D/g, "");
  const list = vendors.filter((v) => {
    if (group && (group === "none" ? v.category : v.category !== group)) return false;
    if (status && v.active !== (status === "on")) return false;
    if (!k) return true;
    const people = contactsOf(v.contacts);
    const text = [v.code, ...vendorNamesOf(v), v.pic, v.email, v.taxCode, ...people.flatMap((p) => [p.name, p.email])].join(" ");
    // phone numbers are found however they were spaced
    const phones = [v.phone, ...people.map((p) => p.phone)].map((p) => (p ?? "").replace(/\D/g, ""));
    return nameKey(text).includes(k) || (digits.length >= 3 && /^[\d\s.+()-]+$/.test(q) && phones.some((p) => p.includes(digits)));
  });
  return (
    <section className="card space-y-4">
      <div className="row">
        <h1 className="h1">{l("Nhà cung cấp", "Suppliers")}</h1>
        {canEdit && (
          <button type="button" className="btn-primary !rounded-full px-4" onClick={() => setAdding(true)}>
            + {l("Thêm NCC", "Add supplier")}
          </button>
        )}
      </div>
      <div className="flex flex-wrap gap-2">
        <SearchBox value={q} onChange={setQ} hint={l("Tìm mã, tên, PIC, SĐT…", "Find a code, name, PIC, phone…")} />
        {canEdit && (
          <>
            <input
              ref={picker}
              type="file"
              accept=".xlsx"
              className="hidden"
              aria-label={l("Tệp Excel", "Excel file")}
              onChange={(e) => {
                setFile(e.target.files?.[0] ?? null);
                e.target.value = "";
              }}
            />
            <button type="button" className="btn !rounded-full px-4" onClick={() => picker.current?.click()}>
              <Upload size={15} /> {l("Nhập Excel", "Import Excel")}
            </button>
          </>
        )}
        <a className="btn !rounded-full px-4" href="/api/vendors-export">
          <Download size={15} /> {l("Xuất Excel", "Export to Excel")}
        </a>
      </div>
      <div className="grid gap-2 sm:grid-cols-2">
        <Pick label={l("Nhóm", "Group")} value={group} onChange={setGroup}>
          <option value="">{l("Tất cả nhóm", "All groups")}</option>
          {groups.map((g) => (
            <option key={g} value={g}>
              {groupLabel(g, vi)}
            </option>
          ))}
          <option value="none">{groupLabel(null, vi)}</option>
        </Pick>
        <Pick label={l("Trạng thái", "Status")} value={status} onChange={setStatus}>
          <option value="on">{l("Đang hoạt động", "Active")}</option>
          <option value="off">{l("Ngừng dùng", "Inactive")}</option>
          <option value="">{l("Mọi trạng thái", "Any status")}</option>
        </Pick>
      </div>
      <div className="overflow-x-auto">
        <table className="table">
          <thead>
            <tr>
              <th className="w-10">#</th>
              <th>{l("Mã / Nhà cung cấp", "Code / Supplier")}</th>
              <th>{l("Nhóm", "Group")}</th>
              <th>{l("PIC / SĐT", "PIC / Phone")}</th>
              <th>Email</th>
              <th>{l("Ngày tạo", "Created")}</th>
              <th>{l("Trạng thái", "Status")}</th>
            </tr>
          </thead>
          <tbody>
            {list.map((v, i) => (
              <tr key={v.id}>
                <td className="tabular-nums text-slate-500">{i + 1}</td>
                <td>
                  <Link className="link font-medium" href={"/vendors/" + v.id}>
                    {v.name}
                  </Link>
                  <div className="text-xs text-slate-500">{[v.code, v.shortName].filter(Boolean).join(" · ")}</div>
                </td>
                <td className="text-sm">{groupLabel(v.category, vi)}</td>
                <td>
                  {v.pic || (v.phone ? "" : "—")}
                  {v.phone && (
                    <a className="link block whitespace-nowrap text-xs" href={"tel:" + v.phone.replace(/[^\d+]/g, "")}>
                      {v.phone}
                    </a>
                  )}
                </td>
                <td className="break-all">{v.email || "—"}</td>
                <td className="whitespace-nowrap tabular-nums">{fmtDay(new Date(v.createdAt))}</td>
                <td>
                  <ActiveBadge active={v.active} vi={vi} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="muted">{vendors.length ? l(`Hiển thị ${list.length} nhà cung cấp`, `Showing ${list.length} suppliers`) : l("Chưa có nhà cung cấp nào.", "No suppliers yet.")}</p>
      {adding && <VendorForm l={l} vi={vi} v={null} groups={own} bank={false} onClose={close} />}
      {file && <ImportForm key={file.name + file.lastModified} l={l} file={file} onClose={closeImport} />}
    </section>
  );
}

/** Shows what the file would add, then adds it. */
function ImportForm({ l, file, onClose }: { l: L; file: File; onClose: () => void }) {
  const router = useRouter();
  const [state, action, pending] = useActionState(importVendors, undefined as ImportResult | undefined);
  const send = (confirm: boolean) => {
    const fd = new FormData();
    fd.set("file", file);
    if (confirm) fd.set("confirm", "1");
    startTransition(() => action(fd));
  };
  const started = useRef(false);
  const begin = (el: HTMLElement | null) => {
    if (el && !started.current) {
      started.current = true;
      send(false);
    }
  };
  const rows = state?.rows ?? [];
  const count = (s: string) => rows.filter((r) => r.state === s).length;
  const names = { new: [l("Thêm mới", "New"), GREEN], exists: [l("Đã có", "Exists"), GREY], error: [l("Lỗi", "Error"), ORANGE] } as const;
  const close = () => {
    onClose();
    if (state?.added) router.refresh();
  };
  return (
    <Modal title={l("Nhập Excel", "Import Excel")} subtitle={file.name} wide hideClose onClose={close}>
      <div ref={begin} className="space-y-4">
        {pending && <p className="muted">{l("Đang đọc tệp…", "Reading the file…")}</p>}
        {state?.error && (
          <p className="error" role="alert">
            {state.error}
          </p>
        )}
        {state?.added !== undefined && <p role="status">{l(`Đã thêm ${state.added} nhà cung cấp.`, `Added ${state.added} suppliers.`)}</p>}
        {rows.length > 0 && (
          <>
            <p>
              <strong>{count("new")}</strong> {l("thêm mới", "new")} · <strong>{count("exists")}</strong> {l("đã có, bỏ qua", "already there, skipped")} · <strong>{count("error")}</strong> {l("lỗi, bỏ qua", "errors, skipped")}
            </p>
            <div className="max-h-96 overflow-auto">
              <table className="table">
                <thead>
                  <tr>
                    <th>{l("Dòng", "Row")}</th>
                    <th>{l("Mã", "Code")}</th>
                    <th>{l("Nhà cung cấp", "Supplier")}</th>
                    <th>{l("Nhóm", "Group")}</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.row}>
                      <td className="tabular-nums text-slate-500">{r.row}</td>
                      <td>{r.code || <span className="text-slate-500">{r.state === "new" ? l("tự động", "automatic") : "—"}</span>}</td>
                      <td>{r.name || "—"}</td>
                      <td>{r.group || "—"}</td>
                      <td>
                        <span className={`pill whitespace-nowrap ${names[r.state][1]}`}>{names[r.state][0]}</span>
                        {r.why && <div className="text-xs text-slate-500">{r.why}</div>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
        {state?.rows && !rows.length && <p className="muted">{l("Tệp không có dòng nào.", "The file has no rows.")}</p>}
        <div className="flex justify-end gap-2">
          <button type="button" className="btn !rounded-full px-5" onClick={close}>
            {state?.added !== undefined ? l("Đóng", "Close") : l("Hủy", "Cancel")}
          </button>
          {count("new") > 0 && (
            <button type="button" className="btn-primary !rounded-full px-5" disabled={pending} onClick={() => send(true)}>
              {l(`Thêm ${count("new")} nhà cung cấp`, `Add ${count("new")} suppliers`)}
            </button>
          )}
        </div>
      </div>
    </Modal>
  );
}
