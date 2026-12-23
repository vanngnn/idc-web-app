import "server-only";
import { extractText, getDocumentProxy } from "unpdf";
import { parseMoney } from "./format";

export type TripAccountFields = Partial<{
  ref: string;
  vesselName: string;
  port: string;
  arrivalDate: string;
  departureDate: string;
  cargo: string;
  quantity: string;
  loadType: "LOAD" | "DISCHARGE";
  currency: "USD" | "VND";
  tripAccount: number;
}>;

/** dd/mm/yyyy | dd.mm.yy | dd-mm-yyyy | "12 Jan 2026" -> YYYY-MM-DD */
function toIso(s: string | undefined): string | undefined {
  if (!s) return undefined;
  const m = s.match(/(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{2,4})/);
  if (m) {
    const [, d, mo, y] = m;
    const yy = y.length === 2 ? `20${y}` : y;
    return `${yy}-${mo.padStart(2, "0")}-${d.padStart(2, "0")}`;
  }
  const months = [
    "jan",
    "feb",
    "mar",
    "apr",
    "may",
    "jun",
    "jul",
    "aug",
    "sep",
    "oct",
    "nov",
    "dec",
  ];
  const m2 = s.match(/(\d{1,2})\s*([A-Za-z]{3})[a-z]*[\s,.\-]*(\d{4})/);
  if (m2) {
    const mi = months.indexOf(m2[2].toLowerCase());
    if (mi >= 0)
      return `${m2[3]}-${String(mi + 1).padStart(2, "0")}-${m2[1].padStart(2, "0")}`;
  }
  return undefined;
}

const DATE = String.raw`(\d{1,2}[\/.\-]\d{1,2}[\/.\-]\d{2,4}|\d{1,2}\s*[A-Za-z]{3}[a-z]*[\s,.\-]*\d{4})`;

/**
 * Best-effort extraction from the first page of a Trip Account PDF.
 * The real layout of IDC's Trip Account isn't known yet — adjust the patterns below
 * against a few real files (see README → "Trip Account PDF").
 */
export function parseTripAccountText(text: string): TripAccountFields {
  const out: TripAccountFields = {};
  const one = (re: RegExp) => text.match(re)?.[1]?.trim();

  const ref = text.match(/AGY\s?\d{2}-\d{3}/i)?.[0];
  if (ref) out.ref = ref.replace(/\s/g, "").toUpperCase();

  const vessel = one(
    /(?:M\/V|M\.V\.|MV|VESSEL(?:'S NAME)?)[\s:.]+([A-Z0-9][A-Z0-9 .\-]{1,40}?)(?=\s{2,}|\n|\s+VOY|\s+PORT|\s+ETA|$)/i,
  );
  if (vessel) out.vesselName = vessel.toUpperCase();

  const port = one(
    /PORT(?:\s+OF\s+CALL)?[\s:]+([A-Za-z .]{2,30}?)(?=\s{2,}|\n|$)/i,
  );
  if (port) out.port = port;

  out.arrivalDate = toIso(
    one(
      new RegExp(
        String.raw`(?:ARRIVAL|ARRIVED|A\.?T\.?A|ETA)[\s:]+${DATE}`,
        "i",
      ),
    ),
  );
  out.departureDate = toIso(
    one(
      new RegExp(
        String.raw`(?:DEPARTURE|SAILED|A\.?T\.?D|ETD)[\s:]+${DATE}`,
        "i",
      ),
    ),
  );

  const cargo = text.match(
    /\b(LOAD(?:ING)?|DISCHARG(?:E|ING))\b[\s:]+([\d.,]+\s*M?T?S?)\s+(?:OF\s+)?([A-Za-z ]{2,30})/i,
  );
  if (cargo) {
    out.loadType = /^LOAD/i.test(cargo[1]) ? "LOAD" : "DISCHARGE";
    out.quantity = cargo[2].trim();
    out.cargo = `${out.loadType === "LOAD" ? "Load" : "Discharge"} ${cargo[3].trim()}`;
  }

  const usd = (text.match(/\bUSD\b|US\$/g) || []).length;
  const vnd = (text.match(/\bVND\b|VNĐ|đồng/gi) || []).length;
  if (usd || vnd) out.currency = vnd > usd ? "VND" : "USD";

  // last "TOTAL" amount on the page is usually the trip account total
  const totals = [
    ...text.matchAll(
      /(?:GRAND\s+TOTAL|TOTAL\s+AMOUNT|TOTAL\s+DUE|TRIP\s+ACCOUNT|TOTAL)[^\d\n]{0,30}([\d][\d.,\s]*\d)/gi,
    ),
  ];
  const last = totals.at(-1)?.[1];
  const amount = parseMoney(last ?? null);
  if (amount !== null) out.tripAccount = amount;

  for (const k of Object.keys(out) as (keyof TripAccountFields)[])
    if (out[k] === undefined) delete out[k];
  return out;
}

export async function readTripAccountPdf(
  data: ArrayBuffer,
): Promise<{ fields: TripAccountFields; text: string }> {
  const pdf = await getDocumentProxy(new Uint8Array(data));
  const { text } = await extractText(pdf, { mergePages: false });
  const first = (Array.isArray(text) ? text[0] : text) ?? "";
  return { fields: parseTripAccountText(first), text: first };
}
