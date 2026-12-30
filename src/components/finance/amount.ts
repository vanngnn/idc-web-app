import type { Cur } from "@/lib/accounts";

/** What someone typed: "1.234.567" for đồng; dollars may have cents after a dot or comma. */
export function readAmount(s: string, c: Cur) {
  if (c === "VND") return Number(s.replace(/\D/g, "").slice(0, 13)) || 0;
  const clean = s.replace(/[^\d.,]/g, "").slice(0, 16),
    m = clean.match(/^(.*)[.,](\d{1,2})$/);
  return m ? Number(m[1].replace(/\D/g, "") + "." + m[2]) : Number(clean.replace(/\D/g, "")) || 0;
}
export const writeAmount = (n: number, c: Cur) => (!n ? "" : c === "VND" ? n.toLocaleString("vi-VN") : n.toLocaleString("en-US", { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 }));
