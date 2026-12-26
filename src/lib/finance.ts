/** Shared (server + client) finance definitions. */

export const CATEGORY_GROUPS: { group: [string, string]; items: [string, string, string][] }[] = [
  { group: ["Đi lại", "Transportation"], items: [
    ["taxi", "Taxi / Grab", "Taxi / Grab"],
    ["vehicle", "Thuê xe", "Vehicle rental"],
    ["fuel", "Xăng dầu", "Fuel"],
    ["parking", "Phí đỗ xe & cầu đường", "Parking & tolls"],
  ] },
  { group: ["Công tác", "Travel"], items: [
    ["accommodation", "Chi phí lưu trú", "Accommodation"],
    ["meals", "Chi phí ăn uống", "Meals"],
    ["flights", "Vé máy bay", "Flights"],
    ["allowance", "Công tác phí", "Travel allowance"],
  ] },
  { group: ["Cảng & thủ tục", "Port & formalities"], items: [
    ["port", "Phí cảng", "Port fees"],
    ["terminal", "Phí bến / cầu cảng", "Terminal fees"],
    ["customs", "Phí hải quan & chứng từ", "Customs & documentation"],
    ["immigration", "Phí xuất nhập cảnh", "Immigration fees"],
    ["visa", "Phí visa", "Visa processing"],
  ] },
  { group: ["Vật tư & phụ tùng", "Materials & parts"], items: [
    ["materials", "Vật tư", "Materials"],
    ["timber", "Gỗ / ván ép", "Timber / plywood"],
    ["labour", "Nhân công", "Labour"],
    ["spareparts", "Phụ tùng", "Spare parts"],
    ["shipping", "Vận chuyển & giao hàng", "Shipping & delivery"],
  ] },
  { group: ["Nhà cung cấp", "Suppliers"], items: [["supplier", "Dịch vụ nhà cung cấp", "Supplier services"]] },
  { group: ["Chung", "General"], items: [
    ["documents", "In ấn, chứng từ & chuyển phát", "Printing, documents & courier"],
    ["communication", "Chi phí liên lạc", "Communication"],
    ["office", "Văn phòng phẩm", "Office supplies"],
    ["other", "Chi phí khác", "Other"],
  ] },
];

/** Expenses entered per Ref cover several kinds of cost, so their category is the template. */
export const TEMPLATE_CATEGORIES: Record<string, [string, string]> = {
  "tpl-AGY": ["Chi phí Agency", "Agency costs"],
  "tpl-CCNN": ["Chi phí CC Nước ngoài", "Crew change costs (foreign)"],
  "tpl-CCVN": ["Chi phí CC Việt Nam", "Crew change costs (Vietnamese)"],
  "tpl-SPP": ["Chi phí Spare Parts", "Spare parts costs"],
  "tpl-DN": ["Chi phí Dunnage", "Dunnage costs"],
};

export function categoryName(key: string, vi: boolean) {
  const tpl = TEMPLATE_CATEGORIES[key];
  if (tpl) return vi ? tpl[0] : tpl[1];
  for (const g of CATEGORY_GROUPS) for (const [k, a, b] of g.items) if (k === key) return vi ? a : b;
  return key;
}

export const PAID_BY: Record<string, [string, string, string]> = {
  COMPANY: ["Công ty đã thanh toán", "Company paid", "Công ty"],
  EMPLOYEE: ["Nhân viên tự thanh toán", "Employee paid", "Nhân viên"],
  SUPPLIER: ["Chưa thanh toán nhà cung cấp", "Supplier bill (unpaid)", "Nhà cung cấp"],
  ADVANCE: ["Sử dụng tiền tạm ứng", "Paid from cash advance", "Tạm ứng"],
};
export const paidByShort = (k: string, vi: boolean) =>
  vi ? (PAID_BY[k]?.[2] ?? k) : ({ COMPANY: "Company", EMPLOYEE: "Employee", SUPPLIER: "Supplier", ADVANCE: "Advance" } as Record<string, string>)[k] ?? k;

export const EXPENSE_STATUS: Record<string, [string, string, string]> = {
  DRAFT: ["Nháp", "Draft", "bg-slate-200 text-slate-700 dark:bg-slate-700 dark:text-slate-200"],
  SUBMITTED: ["Chờ duyệt", "Pending approval", "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300"],
  RETURNED: ["Trả lại để sửa", "Returned for changes", "bg-orange-100 text-orange-800 dark:bg-orange-950 dark:text-orange-300"],
  APPROVED: ["Đã duyệt", "Approved", "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300"],
  REJECTED: ["Từ chối", "Rejected", "bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300"],
};

export type ExpenseLike = {
  status: string;
  paidBy: string;
  reimbursementId: string | null;
  supplierPaidAt: Date | null;
};

/** What still has to happen with the money for an expense. */
export function paymentState(e: ExpenseLike, vi: boolean): [string, string] {
  const l = (a: string, b: string) => (vi ? a : b);
  if (e.status !== "APPROVED") return ["—", ""];
  if (e.paidBy === "EMPLOYEE")
    return e.reimbursementId
      ? [l("Đã hoàn ứng", "Reimbursed"), "text-emerald-700 dark:text-emerald-400"]
      : [l("Chờ hoàn ứng", "Awaiting reimbursement"), "text-amber-700 dark:text-amber-400"];
  if (e.paidBy === "SUPPLIER")
    return e.supplierPaidAt
      ? [l("Đã trả NCC", "Supplier paid"), "text-emerald-700 dark:text-emerald-400"]
      : [l("Chưa trả NCC", "Supplier unpaid"), "text-red-700 dark:text-red-400"];
  if (e.paidBy === "ADVANCE") return [l("Trừ tạm ứng", "Against advance"), "text-slate-600 dark:text-slate-300"];
  return [l("Đã thanh toán", "Paid"), "text-emerald-700 dark:text-emerald-400"];
}

export const ADVANCE_STATUS: Record<string, [string, string, string]> = {
  SUBMITTED: ["Chờ duyệt", "Pending approval", "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300"],
  APPROVED: ["Đã duyệt, chờ chi", "Approved, not issued", "bg-sky-100 text-sky-800 dark:bg-sky-950 dark:text-sky-300"],
  ISSUED: ["Đã chi tạm ứng", "Issued", "bg-violet-100 text-violet-800 dark:bg-violet-950 dark:text-violet-300"],
  SETTLED: ["Đã quyết toán", "Settled", "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300"],
  REJECTED: ["Từ chối", "Rejected", "bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300"],
  CANCELLED: ["Đã hủy", "Cancelled", "bg-slate-200 text-slate-600 dark:bg-slate-700 dark:text-slate-300"],
};

/** 1.234.567 ₫ */
export const vnd = (n: number | null | undefined) =>
  n === null || n === undefined ? "—" : new Intl.NumberFormat("vi-VN").format(Math.round(n)) + " ₫";

/** Equal split of an integer VND amount into n parts that add up exactly (remainder goes to the first parts). */
export function equalSplit(total: number, n: number) {
  if (n <= 0) return [];
  const base = Math.floor(total / n);
  const rest = total - base * n;
  return Array.from({ length: n }, (_, i) => base + (i < rest ? 1 : 0));
}
