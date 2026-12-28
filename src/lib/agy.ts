/** Shared (server + client) AGY helpers. */
export type AgyRow = {
  id: string;
  year: number;
  ref: string;
  vesselName: string;
  owner: string | null;
  port: string | null;
  arrivalDate: string | null;
  departureDate: string | null;
  cargo: string | null;
  quantity: string | null;
  loadType: "LOAD" | "DISCHARGE" | null;
  broker: string | null;
  pic: string | null;
  folderName: string | null;
  currency: "USD" | "VND";
  advanceDate: string | null;
  advanceAmount: number | null;
  tripAccount: number | null;
  payment1Date: string | null;
  payment1Amount: number | null;
  payment2Date: string | null;
  payment2Amount: number | null;
  tripAccountPdf: string | null;
  /** received later and recorded under Phải thu */
  remitted?: number;
};

/**
 * Balance = Trip Account − advance − payment 1 − payment 2 − payments recorded under Phải thu.
 * null when there is no Trip Account yet ("Chưa có TA").
 * NOTE: confirm the sign convention with Accounting.
 */
export function balanceOf(
  r: Pick<
    AgyRow,
    "tripAccount" | "advanceAmount" | "payment1Amount" | "payment2Amount" | "remitted"
  >,
) {
  if (r.tripAccount === null || r.tripAccount === undefined) return null;
  const b =
    r.tripAccount -
    (r.advanceAmount ?? 0) -
    (r.payment1Amount ?? 0) -
    (r.payment2Amount ?? 0) -
    (r.remitted ?? 0);
  return Math.round(b * 100) / 100;
}

/** File name shown for a voyage's Trip Account PDF (the stored name is in tripAccountPdf). */
export const tripAccountName = (r: { ref: string; vesselName: string }) =>
  `${r.ref} - ${r.vesselName} - TRIP ACCOUNT.pdf`;
