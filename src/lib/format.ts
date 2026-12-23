/** YYYY-MM-DD -> DD/MM/YYYY */
export function fmtDate(iso: string | null | undefined) {
  if (!iso) return "";
  const [y, m, d] = iso.slice(0, 10).split("-");
  return d && m && y ? `${d}/${m}/${y}` : iso;
}

export function fmtDateTime(d: Date | null | undefined) {
  if (!d) return "";
  const p = (n: number) => String(n).padStart(2, "0");
  return `${p(d.getDate())}/${p(d.getMonth() + 1)}/${d.getFullYear()}, ${p(d.getHours())}:${p(d.getMinutes())}`;
}

export function fmtDateTimeSec(d: Date) {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${fmtDateTime(d)}:${p(d.getSeconds())}`;
}

/** vi-VN style: 1.234,56 for USD, 1.234 for VND */
export function fmtMoney(
  n: number | null | undefined,
  currency: "USD" | "VND" = "USD",
) {
  if (n === null || n === undefined || Number.isNaN(n)) return "";
  return new Intl.NumberFormat("vi-VN", {
    minimumFractionDigits: currency === "USD" ? 2 : 0,
    maximumFractionDigits: currency === "USD" ? 2 : 0,
  }).format(n);
}

/** Accepts "1.234,56", "1,234.56", "1234.56", "19 680 200" */
export function parseMoney(
  v: FormDataEntryValue | string | null | undefined,
): number | null {
  if (v === null || v === undefined) return null;
  let s = String(v).trim().replace(/\s/g, "");
  if (!s) return null;
  const lastComma = s.lastIndexOf(",");
  const lastDot = s.lastIndexOf(".");
  if (lastComma > -1 && lastDot > -1) {
    // whichever comes last is the decimal separator
    s =
      lastComma > lastDot
        ? s.replace(/\./g, "").replace(",", ".")
        : s.replace(/,/g, "");
  } else if (lastComma > -1) {
    // "1,234,567" (thousands) vs "12,5" (decimal)
    const parts = s.split(",");
    s = parts.slice(1).every((p) => p.length === 3)
      ? parts.join("")
      : s.replace(",", ".");
  } else if ((s.match(/\./g)?.length ?? 0) > 1) {
    s = s.replace(/\./g, ""); // "19.680.200"
  }
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

export function str(v: FormDataEntryValue | null | undefined): string | null {
  if (v === null || v === undefined) return null;
  const s = String(v).trim();
  return s === "" ? null : s;
}

export function todayIso() {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

export function addDaysIso(iso: string, days: number) {
  const d = new Date(iso + "T00:00:00");
  d.setDate(d.getDate() + days);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}
