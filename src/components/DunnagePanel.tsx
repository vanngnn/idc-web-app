"use client";

import { useCallback, useState } from "react";
import { Pencil } from "lucide-react";
import type { Lang } from "@/lib/i18n";
import { fmtDate } from "@/lib/format";
import { tidyTime } from "@/lib/crew";
import { ITEM_UNITS, itemsOf, type Item } from "@/lib/workspace";
import { deliveriesOf, fmtQty, fulfilment, inputQty, materialsOf, sortDeliveries, toQty, unplanned, type Delivery, type Material } from "@/lib/dunnage";
import { saveDelivery, saveMaterial } from "@/actions/dunnage";
import { findMaterial, sameUnit } from "@/lib/stock";
import { MaterialName } from "./MaterialName";
import { VendorInput } from "./VendorInput";
import { Modal } from "./Modal";
import { useSaveForm as useForm } from "./useSaveForm";
import { DatePick, caption, control, focus } from "./ServiceFormParts";

type L = (vi: string, en: string) => string;
/** catalogue materials with what is on the boat now */
type Catalogue = { name: string; aliases: string | null; unit: string; boat: number }[];
type Values = Record<string, string>;
const DONE = "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300";
const WAIT = "bg-orange-100 text-orange-800 dark:bg-orange-950 dark:text-orange-300";
const field = `${control} ${focus} px-4`;
/** Quantity typed so far: digits with "." or "," */
const digits = (v: string) => v.replace(/[^\d.,]/g, "").slice(0, 12);

/** Vật tư and Cấp hàng tabs of a dunnage job. */
export function DunnagePanel({ lang, jobId, tab, values, canEdit, catalogue }: { lang: Lang; jobId: string; tab: "materials" | "deliveries"; values: Values; canEdit: boolean; catalogue: Catalogue }) {
  const l: L = (vi, en) => (lang === "vi" ? vi : en);
  const [material, setMaterial] = useState<{ item: Item | null } | null>(null);
  const [delivery, setDelivery] = useState<{ d: Delivery | null; fill?: boolean } | null>(null);
  const close = useCallback(() => {
    setMaterial(null);
    setDelivery(null);
  }, []);
  const rows = materialsOf(values),
    items = itemsOf("DN", values);

  return (
    <>
      {tab === "materials" ? (
        <Materials l={l} rows={rows} canEdit={canEdit} onAdd={() => setMaterial({ item: null })} onEdit={(id) => setMaterial({ item: items.find((x) => x.id === id) ?? null })} />
      ) : (
        <Deliveries l={l} rows={rows} list={sortDeliveries(deliveriesOf(values))} canEdit={canEdit} onOpen={(d, fill) => setDelivery({ d, fill })} />
      )}
      {material && <MaterialForm l={l} jobId={jobId} item={material.item} catalogue={catalogue} onClose={close} />}
      {delivery && <DeliveryForm l={l} jobId={jobId} values={values} d={delivery.d} fill={!!delivery.fill} catalogue={catalogue} onClose={close} />}
    </>
  );
}

function Materials({ l, rows, canEdit, onAdd, onEdit }: { l: L; rows: Material[]; canEdit: boolean; onAdd: () => void; onEdit: (id: string) => void }) {
  const { full, total } = fulfilment(rows);
  const planned = rows.some((x) => x.planned > 0);
  const num = "text-right tabular-nums";
  return (
    <section className="card">
      <div className="row mb-3">
        <h2 className="section-title">{l("Yêu cầu vật tư", "Materials requested")}</h2>
        {canEdit && (
          <button type="button" className="btn btn-sm !rounded-full !px-3 !py-1.5" onClick={onAdd}>
            + {l("Thêm vật tư", "Add material")}
          </button>
        )}
      </div>
      {!rows.length ? (
        <p className="muted">{l("Chưa có vật tư nào được yêu cầu.", "No materials requested yet.")}</p>
      ) : (
        <>
          <div className="overflow-x-auto">
            <table className="table">
              <thead>
                <tr>
                  <th>{l("Vật tư", "Material")}</th>
                  <th className="!text-right">{l("Yêu cầu", "Requested")}</th>
                  <th className="!text-right">{l("Đã cấp", "Delivered")}</th>
                  {planned && <th className="!text-right">{l("Đã lên lịch", "Scheduled")}</th>}
                  <th className="!text-right">{l("Còn thiếu", "Missing")}</th>
                  {canEdit && <th className="w-10" />}
                </tr>
              </thead>
              <tbody>
                {rows.map((x) => {
                  const over = x.requested !== null && x.delivered > x.requested ? x.delivered - x.requested : 0;
                  const pct = x.requested ? Math.min(100, (x.delivered / x.requested) * 100) : 0;
                  return (
                    <tr key={x.id}>
                      <td className="min-w-44">
                        <div>
                          {x.name}
                          {x.unit && <span className="text-slate-500"> ({x.unit})</span>}
                        </div>
                        {x.requested ? (
                          <div className="mt-1.5 h-1.5 max-w-60 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700">
                            <div className={`h-full rounded-full ${pct === 100 ? "bg-emerald-600" : "bg-amber-500"}`} style={{ width: pct + "%" }} />
                          </div>
                        ) : (
                          <div className="text-xs text-slate-500">
                            {x.extra ? l("Không có trong yêu cầu", "Not on the request") : l("Chưa có số lượng yêu cầu", "No requested quantity yet")}
                          </div>
                        )}
                        {x.supplier && <div className="mt-1 text-xs text-slate-500">{x.supplier}</div>}
                      </td>
                      <td className={num}>{x.requested === null ? "—" : fmtQty(x.requested)}</td>
                      <td className={num}>
                        {fmtQty(x.delivered)}
                        {over > 0 && (
                          <div className="text-xs text-slate-500">
                            {l("dư", "over by")} {fmtQty(over)}
                          </div>
                        )}
                      </td>
                      {planned && <td className={num}>{fmtQty(x.planned)}</td>}
                      <td className={`${num} font-medium ${x.requested === null ? "" : x.missing ? "text-orange-600 dark:text-orange-400" : "text-emerald-700 dark:text-emerald-400"}`}>
                        {x.requested === null ? "—" : fmtQty(x.missing)}
                      </td>
                      {canEdit && <td className="!px-0 !py-1 text-right">{!x.extra && <EditButton label={`${l("Sửa", "Edit")} ${x.name}`} onClick={() => onEdit(x.id)} />}</td>}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className="row mt-4 text-sm">
            <span className="muted">{l("Vật tư đã cấp đủ", "Fully delivered")}</span>
            <strong className="tabular-nums">
              {full}/{total} {l("loại", "materials")}
            </strong>
          </div>
        </>
      )}
    </section>
  );
}

function EditButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button type="button" aria-label={label} onClick={onClick} className="rounded-md p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200">
      <Pencil size={15} />
    </button>
  );
}

function Deliveries({ l, rows, list, canEdit, onOpen }: { l: L; rows: Material[]; list: Delivery[]; canEdit: boolean; onOpen: (d: Delivery | null, fill?: boolean) => void }) {
  const next = rows.filter((x) => unplanned(x) > 0);
  const card = (key: string, title: string, sub: string, badge: React.ReactNode, lines: { key: string; name: string; unit: string; qty: number }[], more?: React.ReactNode) => (
    <article key={key} className="rounded-2xl border border-slate-200 p-4 dark:border-slate-700">
      <div className="flex items-start justify-between gap-3 border-b border-slate-200 pb-3 dark:border-slate-700">
        <div className="min-w-0">
          <h3 className="font-semibold">{title}</h3>
          <p className="muted">{sub}</p>
        </div>
        <div className="flex items-center gap-1">{badge}</div>
      </div>
      <dl className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
        {lines.map((x) => (
          <div key={x.key} className="rounded-xl bg-slate-100 px-3 py-2.5 text-center dark:bg-slate-800">
            <dt className="muted break-words">{x.name}</dt>
            <dd className="text-lg font-semibold tabular-nums">
              {fmtQty(x.qty)}
              {x.unit && <span className="text-xs font-normal text-slate-500"> {x.unit}</span>}
            </dd>
          </div>
        ))}
      </dl>
      {more}
    </article>
  );
  return (
    <section className="card space-y-4">
      <div className="row">
        <h2 className="section-title">{l("Cấp hàng", "Deliveries")}</h2>
        {canEdit && rows.length > 0 && (
          <button type="button" className="btn-primary !rounded-full px-4" onClick={() => onOpen(null)}>
            + {l("Thêm đợt cấp", "Add delivery")}
          </button>
        )}
      </div>
      {!rows.length && <p className="muted">{l("Thêm vật tư ở mục Vật tư trước, rồi quay lại đây để cấp hàng.", "Add materials on the Materials tab first, then come back to plan deliveries.")}</p>}
      {rows.length > 0 && !list.length && !next.length && <p className="muted">{l("Chưa có đợt cấp nào.", "No deliveries yet.")}</p>}
      {list.map((d) =>
        card(
          d.id,
          d.ref,
          [d.date ? fmtDate(d.date) : l("Ngày chưa xác định", "Date not set"), d.time, d.buoy, d.boat].filter(Boolean).join(" · "),
          <>
            <span className={`pill ${d.status === "done" ? DONE : WAIT}`}>{d.status === "done" ? l("Đã cấp", "Delivered") : l("Chờ cấp", "Waiting")}</span>
            {canEdit && <EditButton label={`${l("Sửa", "Edit")} ${d.ref}`} onClick={() => onOpen(d)} />}
          </>,
          d.lines.map((x) => ({ key: x.item, name: rows.find((r) => r.id === x.item)?.name ?? x.name, unit: x.unit, qty: x.qty })),
          d.note && <p className="mt-3 whitespace-pre-wrap break-words text-sm">{d.note}</p>,
        ),
      )}
      {next.length > 0 &&
        card(
          "next",
          l("Đợt cấp tiếp theo", "Next delivery"),
          l("Ngày chưa xác định", "Date not set"),
          <span className={`pill ${WAIT}`}>{l("Chưa lên lịch", "Not scheduled")}</span>,
          next.map((x) => ({ key: x.id, name: x.name, unit: x.unit, qty: unplanned(x) })),
          canEdit && (
            <button type="button" className="btn btn-sm mt-3 !rounded-full !px-3 !py-1.5" onClick={() => onOpen(null, true)}>
              {l("Cấp phần còn thiếu", "Deliver what is missing")}
            </button>
          ),
        )}
    </section>
  );
}

const removeButton = (l: L, busy: boolean, onClick: () => void) => (
  <button type="button" className="btn-danger mr-auto !rounded-full px-4" disabled={busy} onClick={() => confirm(l("Xóa mục này?", "Delete this entry?")) && onClick()}>
    {l("Xóa", "Delete")}
  </button>
);

function MaterialForm({ l, jobId, item, catalogue, onClose }: { l: L; jobId: string; item: Item | null; catalogue: Catalogue; onClose: () => void }) {
  const f = useForm(l, saveMaterial, onClose);
  const [v, setV] = useState({ name: item?.name ?? "", quantity: item?.quantity ?? "", unit: item?.unit ?? "", supplier: item?.supplier ?? "" });
  const set = (k: keyof typeof v) => (e: { target: { value: string } }) => {
    f.touch();
    setV({ ...v, [k]: k === "quantity" ? digits(e.target.value) : e.target.value });
  };
  const units = [...new Set([...ITEM_UNITS.DN, v.unit])].filter(Boolean);
  return (
    <Modal title={item ? l("Sửa vật tư", "Edit material") : l("Thêm vật tư", "Add material")} hideClose onClose={f.leave}>
      <form
        className="grid gap-3 sm:grid-cols-2"
        onSubmit={(e) => {
          e.preventDefault();
          f.send({ jobId, id: item?.id ?? "", ...v });
        }}
      >
        <div className="sm:col-span-2">
          <span className={caption}>{l("Vật tư", "Material")} *</span>
          <MaterialName
            list={catalogue}
            className={field}
            value={v.name}
            autoFocus
            label={l("Vật tư", "Material")}
            hint={catalogue.length ? l("Chọn vật tư", "Choose a material") : l("Cót lớn, giấy, bạt…", "Large mat, paper, tarpaulin…")}
            other={l("Khác (tự nhập)…", "Other (type it)…")}
            onChange={(name, unit) => {
              f.touch();
              setV({ ...v, name, unit: unit ?? v.unit });
            }}
          />
        </div>
        <label>
          <span className={caption}>{l("Số lượng yêu cầu", "Requested quantity")} *</span>
          <input className={field} value={v.quantity} onChange={set("quantity")} inputMode="decimal" placeholder="0" />
        </label>
        <label>
          <span className={caption}>{l("Đơn vị", "Unit")}</span>
          <select className={field} value={v.unit} onChange={set("unit")}>
            <option value="">{l("Không ghi", "None")}</option>
            {units.map((x) => (
              <option key={x}>{x}</option>
            ))}
          </select>
        </label>
        <label className="sm:col-span-2">
          <span className={caption}>{l("Nhà cung cấp", "Supplier")}</span>
          <VendorInput l={l} className={field} value={v.supplier} onChange={(x) => set("supplier")({ target: { value: x } })} placeholder={l("Không bắt buộc", "Optional")} />
        </label>
        {f.error && (
          <p className="error sm:col-span-2" role="alert">
            {f.error}
          </p>
        )}
        <div className="flex justify-end gap-2 sm:col-span-2">
          {item && removeButton(l, f.pending, () => f.send({ jobId, id: item.id, remove: "1" }))}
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

function DeliveryForm({ l, jobId, values, d, fill, catalogue, onClose }: { l: L; jobId: string; values: Values; d: Delivery | null; fill: boolean; catalogue: Catalogue; onClose: () => void }) {
  const f = useForm(l, saveDelivery, onClose);
  // what the other deliveries leave open; this one's own quantities are in the form
  const rows = materialsOf(values, d?.id);
  // a material taken off the request since is only known from this delivery
  for (const x of d?.lines ?? [])
    if (!rows.some((r) => r.id === x.item))
      rows.push({ id: x.item, name: x.name, unit: x.unit, supplier: "", requested: null, delivered: 0, planned: 0, missing: 0, extra: true });
  const open = Object.fromEntries(rows.map((x) => [x.id, unplanned(x)]));
  const missing = () => Object.fromEntries(rows.filter((x) => open[x.id]).map((x) => [x.id, inputQty(open[x.id])]));
  const [v, setV] = useState({ ref: d?.ref ?? "", date: d?.date ?? "", time: d?.time ?? "", buoy: d ? d.buoy : (values.terminal ?? ""), note: d?.note ?? "", boat: d?.boat ?? "" });
  const [qty, setQty] = useState<Record<string, string>>(() => (d ? Object.fromEntries(d.lines.map((x) => [x.item, inputQty(x.qty)])) : fill ? missing() : {}));
  const [all, setAll] = useState(false);
  const mine = new Set(d?.lines.map((x) => x.item));
  const needed = (x: Material) => x.missing > 0 || x.requested === null || mine.has(x.id);
  const shown = rows.filter((x) => (all && !x.extra) || (needed(x) && (!x.extra || mine.has(x.id))));
  const hidden = rows.filter((x) => !x.extra && !needed(x)).length;
  const set = (k: keyof typeof v) => (value: string) => {
    f.touch();
    setV({ ...v, [k]: value });
  };
  const submit = (status: "planned" | "done") => f.send({ jobId, id: d?.id ?? "", status, ...v, ...Object.fromEntries(Object.entries(qty).map(([k, n]) => ["qty:" + k, n])) });
  const done = d?.status === "done";
  /** On the boat now, not counting what this delivery itself already took. */
  const onBoat = (x: Material) => {
    const m = findMaterial(catalogue, x.name);
    if (!m || !sameUnit(x.unit, m.unit)) return null;
    return m.boat + (done ? (d.lines.find((y) => y.item === x.id)?.qty ?? 0) : 0);
  };
  const text = (k: "ref" | "buoy" | "time", name: string, hint: string) => (
    <label>
      <span className={caption}>{name}</span>
      <input
        className={field}
        value={v[k]}
        placeholder={hint}
        maxLength={k === "ref" ? 40 : 200}
        inputMode={k === "time" ? "numeric" : undefined}
        onChange={(e) => set(k)(e.target.value)}
        onBlur={k === "time" ? () => tidyTime(v.time) !== v.time && set("time")(tidyTime(v.time)) : undefined}
      />
    </label>
  );
  return (
    <Modal title={d ? `${l("Sửa đợt cấp", "Edit delivery")} ${d.ref}` : l("Thêm đợt cấp hàng", "Add delivery")} hideClose wide onClose={f.leave}>
      {/* Enter must not confirm a delivery by accident, so the two buttons are the only way to save */}
      <form className="space-y-4" onSubmit={(e) => e.preventDefault()}>
        <div className="grid gap-3 sm:grid-cols-2">
          {text("ref", l("Ref đò", "Delivery ref"), l("Tự động tạo hoặc nhập", "Automatic, or type one"))}
          <DatePick name="date" label={l("Ngày cấp", "Delivery date")} placeholder={l("Chọn ngày", "Choose a date")} value={v.date} onChange={set("date")} />
          {text("buoy", l("Phao", "Buoy"), l("Nhập phao", "Enter buoy"))}
          {text("time", l("Giờ cấp", "Delivery time"), "HH:MM")}
          <label className="sm:col-span-2">
            <span className={caption}>{l("Nhà cung cấp đò", "Boat supplier")}</span>
            <VendorInput l={l} className={field} value={v.boat} onChange={set("boat")} placeholder={l("Không bắt buộc", "Optional")} />
          </label>
        </div>
        <div className="row">
          <h3 className="font-semibold">{l("Vật tư cấp", "Materials delivered")}</h3>
          {Object.values(open).some(Boolean) && (
            <button
              type="button"
              className="btn btn-sm !rounded-full !px-3 !py-1.5"
              onClick={() => {
                f.touch();
                setQty({ ...qty, ...missing() });
              }}
            >
              {l("Cấp phần còn thiếu", "Fill in what is missing")}
            </button>
          )}
        </div>
        <table className="table">
          <thead>
            <tr>
              <th>{l("Vật tư", "Material")}</th>
              <th className="!text-right">{l("Còn thiếu", "Missing")}</th>
              <th className="w-32">{l("SL cấp", "Quantity")}</th>
            </tr>
          </thead>
          <tbody>
            {shown.map((x) => {
              const n = toQty(qty[x.id]) ?? 0,
                boat = onBoat(x);
              return (
                <tr key={x.id}>
                  <td>
                    {x.name}
                    {x.unit && <span className="text-slate-500"> ({x.unit})</span>}
                    {x.requested !== null && n > x.missing && (
                      <div className="text-xs text-orange-700 dark:text-orange-400">
                        {l("Nhiều hơn phần còn thiếu", "More than is missing")}: {fmtQty(n - x.missing)}
                      </div>
                    )}
                    {boat !== null && (
                      <div className={`text-xs ${n > boat ? "text-orange-700 dark:text-orange-400" : "text-slate-500"}`}>
                        {l("Tồn đò", "On the boat")}: {fmtQty(boat)}
                        {n > boat && ` · ${l("không đủ", "not enough")}`}
                      </div>
                    )}
                  </td>
                  <td className="text-right tabular-nums">
                    {x.requested === null ? "—" : fmtQty(x.missing)}
                    {x.planned > 0 && (
                      <div className="text-xs text-slate-500">
                        {l("đã lên lịch", "scheduled")} {fmtQty(x.planned)}
                      </div>
                    )}
                  </td>
                  <td>
                    <input
                      className={`${field} tabular-nums`}
                      aria-label={`${l("SL cấp", "Quantity")} ${x.name}`}
                      inputMode="decimal"
                      placeholder="0"
                      value={qty[x.id] ?? ""}
                      onChange={(e) => {
                        f.touch();
                        setQty({ ...qty, [x.id]: digits(e.target.value) });
                      }}
                    />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {!shown.length && <p className="muted">{l("Tất cả vật tư đã được cấp đủ.", "Everything has been delivered.")}</p>}
        {hidden > 0 && !all && (
          <button type="button" className="link text-sm" onClick={() => setAll(true)}>
            {l(`Hiện ${hidden} vật tư đã cấp đủ`, `Show ${hidden} fully delivered`)}
          </button>
        )}
        <label className="block">
          <span className={caption}>{l("Ghi chú", "Notes")}</span>
          <textarea
            rows={2}
            maxLength={1000}
            className={`w-full rounded-2xl border border-stone-300 bg-white px-4 py-2 text-sm dark:border-slate-700 dark:bg-slate-900 ${focus}`}
            placeholder={l("Không bắt buộc", "Optional")}
            value={v.note}
            onChange={(e) => set("note")(e.target.value)}
          />
        </label>
        {f.error && (
          <p className="error" role="alert">
            {f.error}
          </p>
        )}
        <div className="flex flex-wrap justify-end gap-2 border-t border-slate-200 pt-4 dark:border-slate-700">
          {d && removeButton(l, f.pending, () => f.send({ jobId, id: d.id, remove: "1" }))}
          <button type="button" className="btn !rounded-full px-5" onClick={f.leave}>
            {l("Hủy", "Cancel")}
          </button>
          <button type="button" className="btn !rounded-full px-5" disabled={f.pending} onClick={() => submit("planned")}>
            {done ? l("Chuyển về chờ cấp", "Back to waiting") : l("Lưu lịch cấp", "Save as planned")}
          </button>
          <button type="button" className="btn-primary !rounded-full px-5" disabled={f.pending} onClick={() => submit("done")}>
            {f.pending ? l("Đang lưu…", "Saving…") : done ? l("Lưu", "Save") : l("Xác nhận đã cấp", "Confirm delivered")}
          </button>
        </div>
      </form>
    </Modal>
  );
}
