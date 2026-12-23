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
export const financePages = [
  "finance",
  "invoices",
  "receivable",
  "payable",
  "expenses",
  "transactions",
  "profitability",
];
export const titles: Record<string, [string, string]> = {
  dashboard: ["Tổng quan", "Overview"],
  notifications: ["Thông báo", "Notifications"],
  clients: ["Quản lý khách hàng", "Client Management"],
  customers: ["Khách hàng", "Clients"],
  inquiries: ["Yêu cầu dịch vụ", "Inquiries"],
  quotes: ["Báo giá & Hợp đồng", "Quotations & Contracts"],
  operations: ["Quản lý nghiệp vụ", "Operations"],
  jobs: ["Tất cả hồ sơ", "All Jobs"],
  services: ["Dịch vụ", "Services"],
  schedule: ["Lịch nghiệp vụ", "Operations Schedule"],
  documents: ["Tài liệu", "Documents"],
  taskGroup: ["Quản lý nhiệm vụ", "Task Management"],
  tasks: ["Tất cả nhiệm vụ", "All Tasks"],
  "my-tasks": ["Nhiệm vụ của tôi", "My Tasks"],
  board: ["Bảng nhiệm vụ", "Task Board"],
  calendar: ["Lịch nhiệm vụ", "Task Calendar"],
  team: ["Quản lý nhân sự", "Team Management"],
  allocation: ["Phân công công việc", "Work Allocation"],
  workload: ["Khối lượng công việc", "Team Workload"],
  employees: ["Nhân viên & Phòng ban", "Employees & Departments"],
  accounts: ["Tài chính & Kế toán", "Finance & Accounting"],
  finance: ["Tổng quan tài chính", "Financial Overview"],
  invoices: ["Hóa đơn", "Invoices"],
  receivable: ["Phải thu", "Accounts Receivable"],
  payable: ["Phải trả", "Accounts Payable"],
  expenses: ["Tất cả chi phí", "All expenses"],
  "job-finance": ["Tài chính theo hồ sơ", "Job finance"],
  receipts: ["Chứng từ & Biên lai", "Receipts & documents"],
  staffExpenses: ["Chi phí nhân viên", "Employee expenses"],
  "my-expenses": ["Chi phí của tôi", "My expenses"],
  reimbursements: ["Hoàn ứng nhân viên", "Reimbursements"],
  advances: ["Tạm ứng & Quyết toán", "Advances & settlement"],
  "expense-approvals": ["Chi phí chờ duyệt", "Expense approvals"],
  transactions: ["Giao dịch", "Transactions"],
  profitability: ["Lợi nhuận theo việc", "Job Profitability"],
  reporting: ["Báo cáo", "Reporting"],
  reports: ["Báo cáo & Phân tích", "Reports & Analytics"],
  admin: ["Quản trị hệ thống", "Administration"],
  "admin/users": ["Tài khoản", "User accounts"],
  "admin/departments": ["Phòng ban", "Departments"],
  "admin/configuration": ["Cấu hình hệ thống", "System configuration"],
  "admin/audit-log": ["Nhật ký hoạt động", "Activity log"],
  settings: ["Cài đặt", "Settings"],
  search: ["Tìm kiếm", "Search"],
  activity: ["Hoạt động", "Activity"],
};
export const label = (lang: string, key: string) =>
  titles[key]?.[lang === "vi" ? 0 : 1] ?? key;
export const active = (j: { status: string }) =>
  j.status === "OPEN" || j.status === "IN_PROGRESS";
export const details: Record<string, [string, string, string, string?][]> = {
  AGY: [
    ["clearance", "Thủ tục cảng", "Port clearance"],
    ["coord", "Điều phối", "Coordination"],
  ],
  CC: [
    ["on", "Lên tàu (số người)", "Crew on", "number"],
    ["off", "Rời tàu (số người)", "Crew off", "number"],
    ["date", "Ngày thay thuyền viên", "Crew change date", "date"],
    ["transfer", "Xe & chuyến bay", "Transport & flights"],
    ["papers", "Giấy tờ", "Documentation"],
  ],
  DN: [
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
