"use server";
import { revalidatePath } from "next/cache";
import { eq, like } from "drizzle-orm";
import { db, t, first } from "@/db";
import { requireUser, canEditJobDept } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { str } from "@/lib/format";
import { getLang } from "@/lib/i18n-server";
import { yearOfCode } from "@/lib/numbering";
import { detailValues, itemSummary, itemsOf, type Item } from "@/lib/workspace";
import { deliveriesOf, fmtQty, materialsOf, toQty, type Delivery, type DeliveryLine } from "@/lib/dunnage";
import { tidyTime } from "@/lib/crew";

export type DunnageResult = { ok?: boolean; error?: string };
type Values = Record<string, string>;
type Change = { values: Values; action: string; detail: string } | { error: string };

/** Reads a DN job, applies one change to its values and saves it, all in one transaction. */
async function change(jobId: string, make: (values: Values, l: (vi: string, en: string) => string, code: string) => Change | Promise<Change>): Promise<DunnageResult> {
  const u = await requireUser(),
    vi = (await getLang()) === "vi";
  const l = (a: string, b: string) => (vi ? a : b);
  const result: DunnageResult = await db.transaction(async () => {
    const job = await first(db.select().from(t.jobs).where(eq(t.jobs.id, jobId)));
    if (!job || job.service !== "DN" || !canEditJobDept(u, job.departmentId))
      return { error: l("Bạn không có quyền sửa hồ sơ này", "You can't edit this job") };
    const next = await make(detailValues(job.instructions), l, job.code);
    if ("error" in next) return { error: next.error };
    await db.update(t.jobs).set({ instructions: JSON.stringify(next.values) }).where(eq(t.jobs.id, job.id));
    await audit(u.id, next.action, "Job", `${job.code} / ${next.detail}`, job.id);
    return { ok: true };
  });
  if (result.ok) revalidatePath("/", "layout");
  return result;
}
const field = (fd: FormData, k: string, max = 200) => (str(fd.get(k)) ?? "").slice(0, max);

/** Adds, changes or (with remove=1) takes a material off the request list. */
export async function saveMaterial(_prev: DunnageResult | undefined, fd: FormData): Promise<DunnageResult> {
  return change(field(fd, "jobId"), (values, l) => {
    const items = itemsOf("DN", values),
      id = field(fd, "id"),
      old = items.find((x) => x.id === id);
    if (id && !old) return { error: l("Vật tư này không còn nữa. Tải lại trang.", "This material no longer exists. Reload the page.") };
    const store = (list: Item[]) => ({ ...values, ...itemSummary("DN", list), items: JSON.stringify(list) });
    if (old && field(fd, "remove") === "1") {
      if (deliveriesOf(values).some((d) => d.lines.some((x) => x.item === old.id)))
        return { error: l("Vật tư này đã có trong đợt cấp nên không thể xóa.", "This material is on a delivery, so it can't be deleted.") };
      return { values: store(items.filter((x) => x.id !== old.id)), action: "material.delete", detail: old.name };
    }
    const name = field(fd, "name"),
      quantity = field(fd, "quantity", 20);
    if (!name) return { error: l("Nhập tên vật tư", "Enter the material") };
    if (!toQty(quantity)) return { error: l("Nhập số lượng yêu cầu", "Enter the requested quantity") };
    if (items.some((x) => x.id !== id && x.name.toLowerCase() === name.toLowerCase()))
      return { error: l("Vật tư này đã có trong danh sách", "This material is already on the list") };
    const item: Item = { id: old?.id ?? crypto.randomUUID(), name, type: old?.type ?? "", quantity, unit: field(fd, "unit"), supplier: field(fd, "supplier") };
    return {
      values: store(old ? items.map((x) => (x.id === old.id ? item : x)) : [...items, item]),
      action: old ? "material.update" : "material.add",
      detail: `${name} ${quantity} ${item.unit}`.trim(),
    };
  });
}

/** Every delivery ref in use, on any dunnage job or older imported trip. */
async function deliveryRefs(except: string) {
  const jobs = await db.select({ v: t.jobs.instructions }).from(t.jobs).where(eq(t.jobs.service, "DN"));
  const trips = await db.select({ ref: t.customerTrips.ref }).from(t.customerTrips).where(like(t.customerTrips.ref, "DO%"));
  return [
    ...jobs.flatMap((j) => deliveriesOf(detailValues(j.v))).filter((d) => d.id !== except).map((d) => d.ref),
    ...trips.map((x) => x.ref),
  ];
}

/** Plans or confirms a delivery (status "planned" or "done"), or deletes one with remove=1. */
export async function saveDelivery(_prev: DunnageResult | undefined, fd: FormData): Promise<DunnageResult> {
  return change(field(fd, "jobId"), async (values, l, code) => {
    const list = deliveriesOf(values),
      id = field(fd, "id"),
      old = list.find((x) => x.id === id);
    if (id && !old) return { error: l("Đợt cấp này không còn nữa. Tải lại trang.", "This delivery no longer exists. Reload the page.") };
    if (old && field(fd, "remove") === "1")
      return { values: { ...values, deliveries: JSON.stringify(list.filter((x) => x.id !== id)) }, action: "delivery.delete", detail: old.ref };

    const status = field(fd, "status") === "done" ? "done" : "planned",
      date = field(fd, "date"),
      time = tidyTime(field(fd, "time"));
    if (date ? !/^\d{4}-\d\d-\d\d$/.test(date) || Number.isNaN(Date.parse(date)) : status === "done")
      return { error: l("Chọn ngày cấp", "Choose the delivery date") };
    if (time && !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) return { error: l("Kiểm tra lại giờ cấp", "Check the delivery time") };

    const lines: DeliveryLine[] = [];
    for (const m of materialsOf(values)) {
      const raw = field(fd, "qty:" + m.id, 20);
      const qty = raw ? toQty(raw) : 0;
      if (qty === null || qty > 1e7) return { error: `${l("Kiểm tra lại số lượng", "Check the quantity")}: ${m.name}` };
      if (qty) lines.push({ item: m.id, name: m.name, unit: m.unit, qty });
    }
    if (!lines.length) return { error: l("Nhập số lượng cấp cho ít nhất một vật tư", "Enter a quantity for at least one material") };

    const used = await deliveryRefs(id);
    let ref = field(fd, "ref", 40).toUpperCase() || old?.ref || "";
    if (!ref) {
      const prefix = "DO" + String(yearOfCode(code) ?? new Date().getFullYear()).slice(-2) + "-";
      const top = used.filter((x) => x.startsWith(prefix)).reduce((n, x) => Math.max(n, Number(x.slice(prefix.length)) || 0), 0);
      ref = prefix + String(top + 1).padStart(3, "0");
    } else if (used.includes(ref)) return { error: l(`Ref đò ${ref} đã được dùng`, `Delivery ref ${ref} is already used`) };

    const d: Delivery = { id: old?.id ?? crypto.randomUUID(), ref, date, time, buoy: field(fd, "buoy"), note: field(fd, "note", 1000), boat: field(fd, "boat"), status, lines };
    return {
      values: { ...values, deliveries: JSON.stringify(old ? list.map((x) => (x.id === id ? d : x)) : [...list, d]) },
      action: status === "done" ? "delivery.done" : "delivery.plan",
      detail: `${ref}: ${lines.map((x) => `${x.name} ${fmtQty(x.qty)}`).join(", ")}`,
    };
  });
}
