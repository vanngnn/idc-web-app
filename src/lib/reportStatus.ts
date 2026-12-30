import type { Cur } from "./accounts";

export const REPORT_STATUS = {
  PENDING: ["Chờ xác nhận", "To confirm", "bg-orange-100 text-orange-800 dark:bg-orange-950 dark:text-orange-300"],
  MORE: ["Cần bổ sung", "More needed", "bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300"],
  CONFIRMED: ["Đã xác nhận", "Confirmed", "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300"],
  REJECTED: ["Từ chối", "Refused", "bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300"],
  DUPLICATE: ["Đã gắn vào giao dịch có sẵn", "Added to an existing transaction", "bg-sky-100 text-sky-800 dark:bg-sky-950 dark:text-sky-300"],
} as const;
export const TWIN_TONE = "bg-sky-100 text-sky-800 dark:bg-sky-950 dark:text-sky-300";

/** What a transfer's receipt says. Anything that can't be read is "" (the amount 0). */
export type Slip = { amount: number; currency: Cur; date: string; time: string; payer: string; payerBank: string; payerAccount: string; payee: string; payeeBank: string; payeeAccount: string; bankRef: string; content: string };
export const NO_SLIP: Slip = { amount: 0, currency: "VND", date: "", time: "", payer: "", payerBank: "", payerAccount: "", payee: "", payeeBank: "", payeeAccount: "", bankRef: "", content: "" };
/** The figures as accounting corrected them. */
export type Checked = Slip;

/** A transaction or an earlier report that may be the same transfer. */
export type Twin = { /** Move.key, or "sub:…" */ key: string; href: string; code: string; who: string; amount: number; currency: Cur; date: string; time: string; bank: string; bankRef: string; reasons: string[] };

export const isPdf = (name: string) => /\.pdf$/i.test(name);
