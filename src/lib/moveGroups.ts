/** The three views of Giao dịch: employees, vendors and clients. All show the same transactions as the ledger. */
import type { Move, MoveType } from "./moveFilter";

export type MoveGroup = "staff" | "vendors" | "clients";
const grey = "bg-slate-200 text-slate-800 dark:bg-slate-700 dark:text-slate-100",
  orange = "bg-orange-100 text-orange-800 dark:bg-orange-950 dark:text-orange-300",
  blue = "bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-300",
  green = "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300";
type Kind = [type: MoveType, vi: string, en: string, tone: string];
type Card = { vi: string; en: string; types: MoveType[]; good?: boolean; /** never went through the company's accounts */ outside?: boolean };
export const MOVE_GROUP: Record<MoveGroup, { title: [string, string]; who: [string, string]; ref: [string, string]; hint: [string, string]; key: "e:" | "v:" | "c:"; kinds: Kind[]; cards: Card[] }> = {
  staff: {
    title: ["Giao dịch nhân viên", "Employee transactions"], who: ["Nhân viên", "Employee"], ref: ["Ref / Kỳ lương", "Ref / Payroll"], hint: ["Tìm nhân viên, Ref, nội dung…", "Find an employee, Ref, description…"], key: "e:",
    kinds: [["SALARY", "Thanh toán lương", "Salary", grey], ["REIMB", "Hoàn ứng", "Reimbursement", blue], ["TOPUP", "Chi bù tạm ứng", "Advance topped up", blue], ["ADVANCE", "Tạm ứng", "Advance", orange], ["RETURN", "Hoàn trả tạm ứng", "Advance returned", green]],
    cards: [{ vi: "Đã trả lương", en: "Salaries paid", types: ["SALARY"] }, { vi: "Đã hoàn ứng", en: "Reimbursed", types: ["REIMB", "TOPUP"] }, { vi: "Đã tạm ứng", en: "Advanced", types: ["ADVANCE"] }, { vi: "Thu hồi tạm ứng", en: "Advances returned", types: ["RETURN"], good: true }],
  },
  vendors: {
    title: ["Giao dịch Vendor", "Vendor transactions"], who: ["Vendor", "Vendor"], ref: ["Ref", "Ref"], hint: ["Tìm Vendor, mã NCC, Ref…", "Find a vendor, vendor code, Ref…"], key: "v:",
    kinds: [["VENDOR", "Thanh toán Vendor", "Vendor payment", grey], ["VENDOR_ADV", "Tạm ứng Vendor", "Vendor advance", orange], ["VENDOR_BACK", "Vendor hoàn tiền", "Refund from the vendor", green], ["DIRECT", "Khách trả trực tiếp", "Paid by the client", blue]],
    cards: [{ vi: "Đã thanh toán", en: "Paid", types: ["VENDOR"] }, { vi: "Đã tạm ứng", en: "Advanced", types: ["VENDOR_ADV"] }, { vi: "Vendor hoàn tiền", en: "Refunded by vendors", types: ["VENDOR_BACK"], good: true }, { vi: "Khách trả trực tiếp", en: "Paid by clients directly", types: ["DIRECT"], outside: true }],
  },
  clients: {
    title: ["Giao dịch khách hàng", "Client transactions"], who: ["Khách hàng", "Client"], ref: ["Ref", "Ref"], hint: ["Tìm khách hàng, Ref, tên tàu…", "Find a client, Ref, vessel…"], key: "c:",
    kinds: [["CLIENT", "Thu công nợ", "Debt collected", green], ["CLIENT_ADV", "Chủ tàu tạm ứng", "Owner's advance", blue], ["CLIENT_BACK", "Hoàn tiền khách hàng", "Refund to the client", orange], ["DIRECT", "Khách trả trực tiếp", "Paid to a vendor", grey]],
    cards: [{ vi: "Thu công nợ", en: "Debts collected", types: ["CLIENT"], good: true }, { vi: "Khách hàng tạm ứng", en: "Client advances", types: ["CLIENT_ADV"], good: true }, { vi: "Hoàn tiền khách hàng", en: "Refunded to clients", types: ["CLIENT_BACK"] }, { vi: "Trả trực tiếp Vendor", en: "Paid to vendors directly", types: ["DIRECT"], outside: true }],
  },
};
export const groupHref = (g: MoveGroup) => "/transactions/" + g;
export const inGroup = (g: MoveGroup) => { const types = new Set<string>(MOVE_GROUP[g].kinds.map(([k]) => k)); return (m: Move) => types.has(m.type); };
/** Where a transaction belongs; a client paying a vendor is under both, so the vendor's page is used. */
export const groupOf = (t: MoveType): MoveGroup | undefined => (["staff", "vendors", "clients"] as const).find((g) => MOVE_GROUP[g].kinds.some(([k]) => k === t));
