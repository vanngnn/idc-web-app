"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ChevronDown, Layers, Plus, Trash2, Wrench } from "lucide-react";
import type { Lang } from "@/lib/i18n";
import { fmtDate } from "@/lib/format";
import { ITEM_UNITS, detailValues, itemsOf, readItems, serviceName, type Item, type ItemService } from "@/lib/workspace";
import { saveJob } from "@/actions/jobs";
import { catalogueNames } from "@/actions/stock";
import { MaterialName, type CatalogueItem } from "./MaterialName";
import { VendorInput } from "./VendorInput";
import { ActionForm } from "./ActionForm";
import { Modal } from "./Modal";
import { DatePick, ServiceBasics, ServiceCreated, caption, control, focus, primary, section } from "./ServiceFormParts";
import type { JobLite, Option } from "./JobForm";

/** not crypto.randomUUID(): that needs https, and the office opens the app over plain http */
const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
type Row = Item & { key: number };
const blank: Omit<Item, "id"> = { name: "", type: "", quantity: "", unit: "", supplier: "" };
const cell = `h-8 w-full min-w-0 rounded-full border border-stone-300 bg-white px-3 text-sm dark:border-slate-700 dark:bg-slate-900 ${focus}`;
const area = `w-full rounded-lg border border-stone-300 bg-white px-3 py-2 dark:border-slate-700 dark:bg-slate-900 ${focus}`;
const columns: Record<ItemService, string> = {
  DN: "sm:grid-cols-[1rem_minmax(0,1fr)_minmax(0,1fr)_5rem_minmax(0,1fr)_2rem]",
  SPP: "sm:grid-cols-[1rem_minmax(0,1.5fr)_minmax(0,1fr)_4rem_5rem_minmax(0,1fr)_2rem]",
};

type Pair = [vi: string, en: string];
const TEXT: Record<ItemService, Record<"add" | "edit" | "created" | "list" | "addItem" | "item" | "name" | "nameHint" | "count" | "later" | "delivery" | "notesHint", Pair>> = {
  DN: {
    add: ["Thêm dịch vụ chèn lót", "Add dunnage service"],
    edit: ["Sửa dịch vụ chèn lót", "Edit dunnage service"],
    created: ["Đã tạo dịch vụ chèn lót", "Dunnage service created"],
    list: ["Yêu cầu vật tư", "Materials required"],
    addItem: ["Thêm vật tư", "Add material"],
    item: ["vật tư", "material"],
    name: ["Loại vật tư", "Material"],
    nameHint: ["Tên vật tư", "Material name"],
    count: ["Loại vật tư", "Materials"],
    later: ["Có thể cập nhật danh sách vật tư sau khi tạo dịch vụ.", "You can update the material list after creating the service."],
    delivery: ["Ngày dự kiến giao vật tư", "Planned delivery date"],
    notesHint: ["Yêu cầu chèn lót, quy cách vật tư, hướng dẫn thực hiện...", "Dunnage requirements, material specifications, instructions..."],
  },
  SPP: {
    add: ["Thêm dịch vụ phụ tùng", "Add spare parts service"],
    edit: ["Sửa dịch vụ phụ tùng", "Edit spare parts service"],
    created: ["Đã tạo dịch vụ phụ tùng", "Spare parts service created"],
    list: ["Danh sách phụ tùng", "Parts required"],
    addItem: ["Thêm phụ tùng", "Add part"],
    item: ["phụ tùng", "part"],
    name: ["Mô tả phụ tùng", "Part description"],
    nameHint: ["Tên, mã phụ tùng", "Part name or number"],
    count: ["Số phụ tùng", "Parts"],
    later: ["Có thể cập nhật danh sách phụ tùng sau khi tạo dịch vụ.", "You can update the parts list after creating the service."],
    delivery: ["Ngày dự kiến giao phụ tùng", "Planned delivery date"],
    notesHint: ["Quy cách, hãng sản xuất, hướng dẫn giao nhận...", "Specifications, maker, delivery instructions..."],
  },
};

/** Adds a dunnage (DN) or spare parts (SPP) record to a master AGY job, or edits one. */
export function ServiceItemsForm({
  service,
  lang,
  job,
  master,
  customers,
  users,
  preview,
  source,
  onClose,
}: {
  service: ItemService;
  lang: Lang;
  /** the record being edited, or null for a new one */
  job: JobLite | null;
  master: JobLite;
  customers: Option[];
  users: Option[];
  preview?: string;
  /** accepted quotation being converted into this record */
  source?: { id: string; title: string };
  onClose: () => void;
}) {
  const l = (vi: string, en: string) => (lang === "vi" ? vi : en);
  const tx = TEXT[service];
  const spp = service === "SPP";
  const router = useRouter();
  const [state, action, pending] = useActionState(saveJob, undefined);
  const saved = detailValues(job?.instructions);
  const nextKey = useRef(1);
  const [rows, setRows] = useState<Row[]>(() => {
    const items = itemsOf(service, saved);
    return (items.length ? items : [{ ...blank, id: newId() }]).map((m) => ({ ...m, key: nextKey.current++ }));
  });
  const [catalogue, setCatalogue] = useState<CatalogueItem[]>([]);
  useEffect(() => {
    // without the list, names are simply typed
    if (service === "DN") catalogueNames().then(setCatalogue, () => {});
  }, [service]);
  const [delivery, setDelivery] = useState(saved.delivery ?? "");
  // For a new record, blank dates are saved as the master's, so start from those.
  const [eta, setEta] = useState((job ?? master).eta ?? "");
  const [etd, setEtd] = useState((job ?? master).etd ?? "");

  useEffect(() => {
    if (state?.ok && job) onClose();
  }, [state, job, onClose]);

  const vessel = master.vesselName || master.title;
  const pick = l("Chọn ngày", "Choose a date");
  const items = JSON.stringify(rows.map(({ key: _key, ...m }) => m));

  if (!job && state?.ok && state.id)
    return (
      <ServiceCreated
        lang={lang}
        title={l(...tx.created)}
        id={state.id}
        code={state.code ?? service}
        linkedTo={`${master.code} · ${vessel}`}
        facts={[
          [l(...tx.count), readItems(items).length],
          [l("Ngày giao", "Delivery"), fmtDate(delivery) || "—"],
          [l("Hạn hoàn thành", "Due date"), fmtDate(etd) || "—"],
        ]}
        onClose={() => {
          onClose();
          router.refresh();
        }}
      />
    );

  const update = (key: number, patch: Partial<Item>) =>
    setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  const remove = (key: number) =>
    setRows((rs) => (rs.length > 1 ? rs.filter((r) => r.key !== key) : [{ ...blank, id: newId(), key: nextKey.current++ }]));

  const names = {
    name: l(...tx.name),
    type: l("Loại", "Type"),
    quantity: l("Số lượng", "Quantity"),
    unit: l("Đơn vị", "Unit"),
    supplier: l("Nhà cung cấp", "Supplier"),
  };
  const small = "mb-1 block text-xs text-stone-600 dark:text-slate-400 sm:sr-only";

  return (
    <Modal
      title={l(...(job ? tx.edit : tx.add))}
      subtitle={`${master.code} → ${job?.code ?? (preview || service)}`}
      icon={
        <span className="grid h-12 w-12 shrink-0 place-items-center rounded-xl bg-stone-100 text-[#766a58] dark:bg-slate-800 dark:text-stone-300">
          {spp ? <Wrench size={22} aria-hidden /> : <Layers size={22} aria-hidden />}
        </span>
      }
      hideClose
      onClose={onClose}
      wide
    >
      <ActionForm action={action} className="space-y-5">
        <input type="hidden" name="id" value={job?.id ?? ""} />
        <input type="hidden" name="service" value={service} />
        <input type="hidden" name="masterId" value={master.id} />
        <input type="hidden" name="quoteId" value={source?.id ?? ""} />
        <input type="hidden" name="items" value={items} />
        {!job && <input type="hidden" name="title" value={source?.title || `${serviceName(service, lang)} · ${vessel}`} />}

        <ServiceBasics lang={lang} master={master} customers={customers} users={users} job={job} />

        <section className={section}>
          <div className="flex items-center justify-between gap-3">
            <h3 className="font-semibold">{l(...tx.list)}</h3>
            <button
              type="button"
              className="inline-flex shrink-0 items-center gap-2 whitespace-nowrap rounded-full border border-stone-300 px-3 py-1 text-sm hover:bg-stone-100 dark:border-slate-700 dark:hover:bg-slate-800"
              onClick={() => setRows((rs) => [...rs, { ...blank, id: newId(), key: nextKey.current++ }])}
            >
              <Plus size={14} aria-hidden /> {l(...tx.addItem)}
            </button>
          </div>
          <div>
            <div aria-hidden className={`hidden gap-4 border-b border-stone-200 pb-2 text-xs text-stone-600 dark:border-slate-700 dark:text-slate-400 sm:grid ${columns[service]}`}>
              <span>#</span>
              <span>{names.name}</span>
              {spp && <span>{names.type}</span>}
              <span>{names.quantity}</span>
              <span>{names.unit}</span>
              <span>{names.supplier}</span>
            </div>
            {rows.map((r, i) => (
              <div
                key={r.key}
                role="group"
                aria-label={`${l(...tx.item)} ${i + 1}`}
                className={`grid grid-cols-2 items-end gap-3 border-b border-stone-200 py-3 last:border-0 dark:border-slate-700 sm:items-center sm:gap-4 sm:border-0 sm:py-2 ${columns[service]}`}
              >
                <span className="col-span-2 text-sm tabular-nums sm:col-span-1">{i + 1}</span>
                <div className="col-span-2 sm:col-span-1">
                  <span aria-hidden className={small}>{names.name}</span>
                  <MaterialName
                    list={catalogue}
                    className={cell}
                    value={r.name}
                    required={!!(r.type || r.quantity || r.supplier)}
                    label={names.name}
                    hint={catalogue.length ? l("Chọn vật tư", "Choose a material") : l(...tx.nameHint)}
                    other={l("Khác (tự nhập)…", "Other (type it)…")}
                    onChange={(name, unit) => update(r.key, { name, ...(unit ? { unit } : {}) })}
                  />
                </div>
                {spp && (
                  <label className="col-span-2 sm:col-span-1">
                    <span className={small}>{names.type}</span>
                    <input
                      className={cell}
                      value={r.type}
                      maxLength={200}
                      placeholder={l("Máy, điện...", "Engine, electrical...")}
                      onChange={(e) => update(r.key, { type: e.target.value })}
                    />
                  </label>
                )}
                <label>
                  <span className={small}>{names.quantity}</span>
                  <input
                    className={`${cell} tabular-nums`}
                    value={r.quantity}
                    inputMode="decimal"
                    maxLength={20}
                    placeholder="0"
                    onChange={(e) => update(r.key, { quantity: e.target.value.replace(/[^\d.,]/g, "") })}
                  />
                </label>
                <label>
                  <span className={small}>{names.unit}</span>
                  <span className="relative block">
                    <select
                      className={`${cell} appearance-none !pr-7 ${r.unit ? "" : "text-stone-400"}`}
                      value={r.unit}
                      onChange={(e) => update(r.key, { unit: e.target.value })}
                    >
                      <option value="">{l("ĐVT", "Unit")}</option>
                      {ITEM_UNITS[service].map((x) => (
                        <option key={x}>{x}</option>
                      ))}
                    </select>
                    <ChevronDown size={14} aria-hidden className="pointer-events-none absolute right-2.5 top-[9px] text-stone-500" />
                  </span>
                </label>
                <label>
                  <span className={small}>{names.supplier}</span>
                  <VendorInput
                    l={l}
                    compact
                    className={cell}
                    value={r.supplier}
                    placeholder={l("Chưa chọn", "Not chosen")}
                    onChange={(supplier) => update(r.key, { supplier })}
                  />
                </label>
                <button
                  type="button"
                  className="grid h-8 w-8 place-items-center justify-self-end rounded-full text-stone-600 hover:bg-stone-100 dark:text-slate-300 dark:hover:bg-slate-800"
                  aria-label={`${l("Xóa", "Remove")} ${l(...tx.item)} ${i + 1}`}
                  onClick={() => remove(r.key)}
                >
                  <Trash2 size={16} />
                </button>
              </div>
            ))}
          </div>
          {!job && (
            <p className="text-sm text-stone-600 dark:text-slate-400">
              {l(...tx.later)}
            </p>
          )}
        </section>

        <section className={section}>
          <h3 className="font-semibold">{l("Lịch trình thực hiện", "Schedule")}</h3>
          <div className="grid gap-3 sm:grid-cols-2">
            <DatePick name="delivery" label={l(...tx.delivery)} placeholder={pick} value={delivery} onChange={setDelivery} />
            {!spp && (
              <label className="block">
                <span className={caption}>{l("Cầu cảng / phao", "Terminal / buoy")}</span>
                <input name="terminal" defaultValue={saved.terminal ?? ""} placeholder="BP11" className={`${control} ${focus} px-4`} />
              </label>
            )}
            {spp && (
              <label className="block">
                <span className={caption}>{l("Vận đơn", "Tracking number")}</span>
                <input
                  name="tracking"
                  defaultValue={saved.tracking ?? ""}
                  placeholder={l("Số vận đơn (nếu có)", "Tracking number (if any)")}
                  className={`${control} ${focus} px-4`}
                />
              </label>
            )}
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <DatePick name="eta" label={l("Ngày bắt đầu", "Start date")} placeholder={pick} value={eta} onChange={setEta} />
            <DatePick name="etd" label={l("Hạn hoàn thành", "Due date")} placeholder={pick} value={etd} min={eta} onChange={setEtd} />
          </div>
        </section>

        <section className={section}>
          <h3 className="font-semibold">{l("Thông tin bổ sung", "Additional information")}</h3>
          {job && (
            <div className={spp ? undefined : "grid gap-3 sm:grid-cols-2"}>
              <label className="block">
                <span className={caption}>{l("Tiêu đề", "Title")}</span>
                <input name="title" required defaultValue={job.title} className={area} />
              </label>
              {!spp && (
                <label>
                  <span className={caption}>{l("Thu mua", "Procurement")}</span>
                  <input name="purchase" defaultValue={saved.purchase ?? ""} className={area} />
                </label>
              )}
            </div>
          )}
          <label className="block">
            <span className={caption}>{l("Ghi chú & yêu cầu đặc biệt", "Notes & special requests")}</span>
            <textarea
              name="extra"
              rows={3}
              defaultValue={saved.extra ?? ""}
              className={area}
              placeholder={l(...tx.notesHint)}
            />
          </label>
          {job?.note && (
            <label className="block">
              <span className={caption}>{l("Ghi chú khác", "Other notes")}</span>
              <textarea name="note" rows={2} defaultValue={job.note} className={area} />
            </label>
          )}
        </section>

        {state?.error && <p className="error" role="alert">{state.error}</p>}

        <div className="flex justify-end gap-2 border-t border-stone-200 pt-5 dark:border-slate-700">
          <button type="button" className="btn px-4 py-2.5" onClick={onClose}>
            {l("Hủy", "Cancel")}
          </button>
          <button className={primary} disabled={pending}>
            {pending ? l("Đang lưu…", "Saving…") : job ? l("Lưu", "Save") : l("Tạo dịch vụ", "Create service")}
          </button>
        </div>
      </ActionForm>
    </Modal>
  );
}
