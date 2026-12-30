export const services = {
  AGY: "AGENCY",
  CC: "CREW",
  DN: "DUNNAGE",
  SPP: "SPARE",
} as const;
export type Service = keyof typeof services;
/** URL segment of each service's dedicated page: /operations/services/<slug> */
export const slugs: Record<Service, string> = {
  AGY: "agency",
  CC: "crew-change",
  DN: "dunnage",
  SPP: "spare-parts",
};
export const serviceHref = (code: string) =>
  "/operations/services/" + (slugs[code as Service] ?? code.toLowerCase());
export const serviceBySlug = (slug: string) =>
  (Object.keys(slugs) as Service[]).find((c) => slugs[c] === slug);
export const codes = Object.keys(services) as Service[];
/** Services done for a customer directly. Each job is numbered per customer (LP27-001) and belongs to no AGY. */
export const DIRECT = ["CC", "DN", "SPP"] as const satisfies readonly Service[];
export type DirectService = (typeof DIRECT)[number];
export const isDirectService = (s: string | null | undefined): s is DirectService => DIRECT.includes(s as DirectService);
/** A customer's own job, unlike older service records kept under an AGY. */
export const isDirect = (j: { service: string | null; masterId: string | null }) => isDirectService(j.service) && !j.masterId;
export function serviceName(code: string | null, lang: string) {
  return (
    (
      {
        AGY: lang === "vi" ? "Đại lý tàu" : "Agency",
        CC: lang === "vi" ? "Thay thuyền viên" : "Crew Change",
        DN: lang === "vi" ? "Chèn lót" : "Dunnage",
        SPP: lang === "vi" ? "Phụ tùng" : "Spare Parts",
      } as Record<string, string>
    )[code || ""] || "—"
  );
}
export const titles: Record<string, [string, string]> = {
  dashboard: ["Tổng quan", "Overview"],
  notifications: ["Thông báo", "Notifications"],
  clients: ["Đối tác", "Partners"],
  owners: ["Chủ tàu", "Ship owners"],
  vessels: ["Danh mục tàu", "Vessels"],
  vendors: ["Nhà cung cấp", "Suppliers"],
  customers: ["Khách hàng", "Clients"],
  operations: ["Quản lý nghiệp vụ", "Operations"],
  jobs: ["Tất cả hồ sơ", "All Jobs"],
  "client-services": ["Dịch vụ khách hàng", "Client services"],
  dispatch: ["Điều phối", "Coordination"],
  services: ["Dịch vụ", "Services"],
  schedule: ["Lịch nghiệp vụ", "Operations Schedule"],
  cars: ["Lịch xe", "Car schedule"],
  documents: ["Tài liệu", "Documents"],
  stock: ["Kho & Vật tư", "Stock & Materials"],
  inventory: ["Tồn kho", "Stock on hand"],
  "inventory/transactions": ["Nhập / Xuất / Chuyển", "In / Out / Transfer"],
  "inventory/schedule": ["Lịch cấp vật tư", "Material schedule"],
  "inventory/counts": ["Kiểm kê", "Stock counts"],
  "inventory/materials": ["Danh mục vật tư", "Material catalogue"],
  taskGroup: ["Quản lý công việc", "Task Management"],
  tasks: ["Công việc", "Tasks"],
  team: ["Quản lý nhân sự", "Team Management"],
  allocation: ["Phân công công việc", "Work Allocation"],
  workload: ["Khối lượng công việc", "Team Workload"],
  employees: ["Nhân viên & Phòng ban", "Employees & Departments"],
  payroll: ["Bảng lương", "Payroll"],
  accounts: ["Tài chính & Kế toán", "Finance & Accounting"],
  finance: ["Tổng quan tài chính", "Financial Overview"],
  invoices: ["Hóa đơn", "Invoices"],
  receivable: ["Phải thu", "Accounts Receivable"],
  payable: ["Phải trả", "Accounts Payable"],
  "payable/staff": ["Nhân viên", "Employees"],
  "payable/vendors": ["Vendor", "Vendors"],
  expenses: ["Tất cả chi phí", "All expenses"],
  "job-finance": ["Tài chính theo hồ sơ", "Job finance"],
  receipts: ["Chứng từ & Biên lai", "Receipts & documents"],
  staffExpenses: ["Chi phí nhân viên", "Employee expenses"],
  "my-expenses": ["Chi phí của tôi", "My expenses"],
  reimbursements: ["Hoàn ứng nhân viên", "Reimbursements"],
  advances: ["Tạm ứng & Quyết toán", "Advances & settlement"],
  "expense-approvals": ["Chi phí chờ duyệt", "Expense approvals"],
  transactions: ["Giao dịch", "Transactions"],
  "transactions/staff": ["Nhân viên", "Employees"],
  "transactions/vendors": ["Vendor", "Vendors"],
  "transactions/clients": ["Khách hàng", "Clients"],
  profitability: ["Lợi nhuận theo việc", "Job Profitability"],
  reporting: ["Báo cáo", "Reporting"],
  reports: ["Báo cáo & Phân tích", "Reports & Analytics"],
  admin: ["Quản trị hệ thống", "Administration"],
  "admin/users": ["Tài khoản", "User accounts"],
  "admin/departments": ["Phòng ban", "Departments"],
  "admin/configuration": ["Cấu hình hệ thống", "System configuration"],
  "admin/audit-log": ["Nhật ký hoạt động", "Activity log"],
  settings: ["Cài đặt cá nhân", "Personal settings"],
  search: ["Tìm kiếm", "Search"],
  activity: ["Hoạt động", "Activity"],
};
export const label = (lang: string, key: string) =>
  titles[key]?.[lang === "vi" ? 0 : 1] ?? key;
export const active = (j: { status: string }) =>
  j.status === "OPEN" || j.status === "IN_PROGRESS";
export const details: Record<string, [string, string, string, string?][]> = {
  AGY: [
    ["voyage", "Số chuyến", "Voyage no."],
    ["flag", "Cờ tàu", "Flag"],
    ["inward", "Thủ tục nhập cảnh", "Inward formalities", "done"],
    ["outward", "Thủ tục xuất cảnh", "Outward formalities", "done"],
    ["letter", "Công văn", "Official letter"],
    ["clearance", "Thủ tục cảng", "Port clearance"],
    ["coord", "Điều phối", "Coordination"],
  ],
  CC: [
    ["agent", "Agent", "Agent"],
    ["flag", "Cờ tàu", "Flag"],
    ["terminal", "Cầu cảng", "Terminal"],
    ["letter", "Công văn", "Official letter"],
    ["on", "Lên tàu (số người)", "Crew on", "number"],
    ["off", "Rời tàu (số người)", "Crew off", "number"],
    ["date", "Ngày thay thuyền viên", "Crew change date", "date"],
    ["transfer", "Xe & chuyến bay", "Transport & flights"],
    ["papers", "Giấy tờ", "Documentation"],
  ],
  DN: [
    ["terminal", "Cầu cảng / phao", "Terminal / buoy"],
    ["material", "Loại vật liệu", "Material type"],
    ["quantity", "Khối lượng", "Quantity"],
    ["supplier", "Nhà cung cấp", "Supplier"],
    ["purchase", "Thu mua", "Procurement"],
    ["delivery", "Ngày giao", "Delivery date", "date"],
  ],
  SPP: [
    ["parts", "Mô tả phụ tùng", "Part description"],
    ["partType", "Loại phụ tùng", "Part type"],
    ["quantity", "Số lượng", "Quantity"],
    ["vendor", "Nhà cung cấp", "Supplier"],
    ["tracking", "Vận đơn", "Tracking number"],
    ["delivery", "Ngày giao", "Delivery date", "date"],
  ],
};
export function detailValues(
  value: string | null | undefined,
): Record<string, string> {
  if (!value) return {};
  try {
    const parsed = JSON.parse(value);
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed))
      return parsed;
  } catch {}
  return { extra: value };
}

/**
 * Whether the Agency service itself was requested on a master AGY job.
 * Older / imported AGY jobs have no "requested" list and count as Agency jobs.
 */
export function hasAgency(j: { service: string | null; masterId: string | null; instructions: string | null }) {
  if (j.service !== "AGY" || j.masterId) return false;
  const requested = detailValues(j.instructions).requested;
  return requested === undefined || requested.split(",").includes("AGY");
}

/** Creation time of the Agency service on a master AGY (its own time if added later). */
export function agencyCreatedAt(j: { createdAt: Date; instructions: string | null }) {
  const at = detailValues(j.instructions).agencyAt;
  const d = at ? new Date(at) : null;
  return d && !Number.isNaN(d.getTime()) ? d : j.createdAt;
}

/** One line of a dunnage (DN) material list or a spare parts (SPP) list. */
export type Item = { /** links deliveries to the line, so it survives renaming */ id: string; name: string; type: string; quantity: string; unit: string; supplier: string };
export type ItemService = "DN" | "SPP";
export const hasItems = (service: string | null | undefined): service is ItemService =>
  service === "DN" || service === "SPP";
/** Plain detail fields that hold a summary of the list, for tables and older records. */
const ITEM_FIELDS: Record<ItemService, Record<Exclude<keyof Item, "unit" | "id">, string>> = {
  DN: { name: "material", type: "", quantity: "quantity", supplier: "supplier" },
  SPP: { name: "parts", type: "partType", quantity: "quantity", supplier: "vendor" },
};
/** Detail fields replaced by the list on the job page. */
export const itemFields = (service: ItemService) => Object.values(ITEM_FIELDS[service]).filter(Boolean);
export const ITEM_UNITS: Record<ItemService, string[]> = {
  DN: ["m³", "tấn", "kg", "tấm", "cây", "cái", "bộ", "bó", "cuộn", "kiện"],
  SPP: ["cái", "bộ", "cặp", "hộp", "kiện", "cuộn", "mét", "kg", "lít"],
};

/** List lines from JSON, trimmed, without blank lines. */
export function readItems(json: string | null | undefined): Item[] {
  if (!json) return [];
  try {
    const list: unknown = JSON.parse(json);
    if (!Array.isArray(list)) return [];
    const text = (v: unknown) => (typeof v === "string" ? v.trim().slice(0, 200) : "");
    const used = new Set(list.map((x) => text(x?.id)));
    const spare = () => {
      let n = 0;
      while (used.has("i" + n)) n++;
      used.add("i" + n);
      return "i" + n;
    };
    return list
      .slice(0, 100)
      .map((x) => ({
        id: text(x?.id),
        name: text(x?.name),
        type: text(x?.type),
        quantity: text(x?.quantity),
        unit: text(x?.unit),
        supplier: text(x?.supplier),
      }))
      .filter((x) => x.name || x.type || x.quantity || x.supplier)
      // lists saved before lines had ids
      .map((x) => ({ ...x, id: x.id || spare() }));
  } catch {
    return [];
  }
}

/** A record's list; records saved before the list existed have a single line. */
export function itemsOf(service: ItemService, v: Record<string, string>): Item[] {
  const items = readItems(v.items);
  if (items.length) return items;
  const f = ITEM_FIELDS[service];
  const one = { id: "i0", name: v[f.name] || "", type: v[f.type] || "", quantity: v[f.quantity] || "", unit: "", supplier: v[f.supplier] || "" };
  return one.name || one.type || one.quantity || one.supplier ? [one] : [];
}

/** The list condensed into the plain detail fields shown in tables. */
export function itemSummary(service: ItemService, items: Item[]): Record<string, string> {
  const f = ITEM_FIELDS[service];
  const join = (xs: string[]) => [...new Set(xs.filter(Boolean))].join(", ");
  return {
    [f.name]: join(items.map((x) => x.name)),
    ...(f.type ? { [f.type]: join(items.map((x) => x.type)) } : {}),
    [f.quantity]: items.map((x) => (x.quantity ? `${x.quantity} ${x.unit}`.trim() : "")).filter(Boolean).join(", "),
    [f.supplier]: join(items.map((x) => x.supplier)),
  };
}
