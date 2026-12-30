import type { Cur } from "./accounts";
import { plainText } from "./vendorCosts";

export const MOVE_TYPE = {
  CLIENT: ["Khách hàng thanh toán", "Client payment"],
  CLIENT_ADV: ["Khách hàng tạm ứng", "Client advance"],
  CLIENT_BACK: ["Hoàn tiền khách hàng", "Refund to a client"],
  VENDOR: ["Thanh toán Vendor", "Vendor payment"],
  VENDOR_ADV: ["Tạm ứng Vendor", "Vendor advance"],
  VENDOR_BACK: ["Vendor hoàn tiền", "Refund from a vendor"],
  DIRECT: ["Khách hàng trả trực tiếp Vendor", "Client paid the vendor"],
  REIMB: ["Hoàn ứng nhân viên", "Staff reimbursement"],
  SALARY: ["Thanh toán lương nhân viên", "Employee pay"],
  ADVANCE: ["Tạm ứng nhân viên", "Staff advance"],
  RETURN: ["Hoàn trả tạm ứng", "Advance returned"],
  TOPUP: ["Chi bù tạm ứng", "Advance topped up"],
  COMPANY: ["Công ty chi trực tiếp", "Paid by the company"],
  INTERNAL: ["Chuyển tiền nội bộ", "Internal transfer"],
  OTHER_IN: ["Thu khác", "Other income"],
  OTHER_OUT: ["Chi khác", "Other payment"],
} as const satisfies Record<string, [string, string]>;
export type MoveType = keyof typeof MOVE_TYPE;
/** direct: between a client and a vendor; internal: between the company's own accounts. Neither is in the totals. */
export const MOVE_DIR = { in: ["Thu", "In"], out: ["Chi", "Out"], internal: ["Nội bộ", "Internal"], direct: ["Thanh toán trực tiếp", "Paid directly"] } as const;
export type MoveDir = keyof typeof MOVE_DIR;

/** One confirmed movement of money. */
export type Move = {
  /** the batch of a payment; the record itself for reimbursements, advances and company expenses */
  key: string;
  /** YYYY-MM-DD, "" when nobody entered it */
  date: string;
  /** HH:MM or HH:MM:SS when known */
  time: string;
  /** when it was recorded, ISO */
  at: string;
  dir: MoveDir;
  /** REM26-0084, PAY26-0082, RMB26-001… */
  code: string;
  who: string;
  /** "c:" client, "v:" vendor or "e:" employee, then the id */
  people: { id: string; name: string }[];
  type: MoveType;
  method: string;
  /** through a bank, so it can be matched with a statement */
  bank: boolean;
  ref: string;
  refs: string[];
  services: string[];
  detail: string;
  amount: number;
  currency: Cur;
  /** the bank's own number of the transfer */
  bankRef: string;
  accountId: string;
  account: string;
  /** where an internal transfer went */
  toAccountId: string;
  matched: boolean;
  /** entered on the finance pages, so it can be deleted */
  removable: boolean;
  /** more to search for: vessels, codes, full names */
  also: string;
  /** short text for the Ref column, and where it leads */
  mark: string;
  markHref: string;
  /** the client's or vendor's payment behind it */
  side?: "IN" | "OUT";
  /** the reimbursement, advance or expense behind it */
  source?: string;
};
export const moveHref = (m: Pick<Move, "key">) => "/transactions/detail/" + encodeURIComponent(m.key);
export type MoveFilter = { dir?: string; type?: string; q?: string; account?: string; who?: string; ref?: string; service?: string; match?: string };
export const NO_FILTER = { dir: "", type: "", q: "", account: "", who: "", ref: "", service: "", match: "" };
export function filterMoves(rows: Move[], f: MoveFilter) {
  const words = plainText(f.q ?? "").split(/\s+/).filter(Boolean),
    ref = plainText(f.ref ?? "").trim();
  return rows.filter(
    (m) =>
      (!f.dir || m.dir === f.dir) &&
      (!f.type || m.type === f.type) &&
      (!f.account || (f.account === "none" ? m.bank && !m.accountId : m.accountId === f.account || m.toAccountId === f.account)) &&
      (!f.who || m.people.some((p) => p.id === f.who)) &&
      (!ref || m.refs.some((r) => plainText(r).includes(ref))) &&
      (!f.service || m.services.includes(f.service)) &&
      (!f.match || (m.bank && m.matched === (f.match === "yes"))) &&
      words.every((w) => plainText([m.code, m.who, ...m.refs, m.detail, m.also, m.bankRef, String(m.amount), ...MOVE_TYPE[m.type]].join(" ")).includes(w)),
  );
}
export const moveTotal = (rows: Move[], dir: MoveDir) => rows.reduce((n, m) => n + (m.dir === dir ? m.amount : 0), 0);
/** Newest first, by the day and time of the transaction. */
export const newestFirst = (a: Move, b: Move) => b.date.localeCompare(a.date) || b.time.localeCompare(a.time) || b.at.localeCompare(a.at) || b.code.localeCompare(a.code);
