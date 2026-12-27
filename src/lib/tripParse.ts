/** Reads Vietnamese e-invoices and port receipts from their text, with fixed rules (no AI). */
import { CREW_NAMES, CREW_OTHER, CREW_RULES, NAME_RULES, PILOTAGE, QUARANTINE, type NoteKey, type TripJob, type TripLine, type TripRule } from "./trip";

const plain = (s: string) => s.normalize("NFC").toLowerCase().replace(/\s+/g, " ");
/** Letters and digits only, for comparing names. */
const bare = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[Đđ]/g, "D").toUpperCase().replace(/[^A-Z0-9]+/g, " ").trim();

/** "2.334,37", "3.615.452", "8,900,000" or "195" */
export function readNumber(s: string): number | null {
  const v = s.replace(/[^\d.,]/g, "").replace(/[.,]+$/, "");
  if (!/\d/.test(v)) return null;
  const last = Math.max(v.lastIndexOf("."), v.lastIndexOf(","));
  if (last < 0) return Number(v);
  const sep = v[last],
    other = sep === "." ? "," : ".",
    tail = v.length - last - 1;
  // one kind of separator in groups of three is thousands; anything else after the last one is decimals
  const decimals = v.includes(other) ? v.indexOf(sep) === last : tail !== 3 && v.indexOf(sep) === last;
  const n = Number(decimals ? v.slice(0, last).replace(/[.,]/g, "") + "." + v.slice(last + 1) : v.replace(/[.,]/g, ""));
  return Number.isFinite(n) ? n : null;
}
const iso = (d: string, m: string, y: string) => {
  const s = `${y}-${m.padStart(2, "0")}-${d.padStart(2, "0")}`;
  return Number.isNaN(Date.parse(s)) || new Date(s).getUTCDate() !== Number(d) ? "" : s;
};
const NUM = String.raw`\d[\d.,]*`;

export const isCover = (text: string) => /disbursement account/i.test(text) && /disbursements? summary|total port charges|grand total/i.test(text);

export type PageFacts = Pick<TripLine, "voucher" | "series" | "supplier" | "supplierTax" | "date" | "currency" | "amount" | "vat" | "rate" | "arrival" | "sailing"> & { more: boolean };

export function readPage(raw: string): PageFacts {
  const text = raw.normalize("NFC");
  const voucher = text.match(/Số\s*\((?:No\.?|Invoice No\.?|Number)\)\s*:*\s*(\d+)/i)?.[1] ?? text.match(/(?:^|\n|\s)Số(?: hóa đơn| HĐ)?\s*:\s*(\d{1,8})(?=\s|$)/)?.[1] ?? "";
  const series = text.match(/K[íý]\s*hiệu\s*(?:\((?:Serial|Series)[^)]*\))?\s*:*\s*([0-9A-Z]{3,10})\b/)?.[1] ?? "";
  const d =
    text.match(/Ngày[^\n]{0,14}?(\d{1,2})\s*tháng[^\d\n]{0,12}(\d{1,2})\s*năm[^\d\n]{0,10}(\d{4})/i) ??
    text.match(/Ngày\s*\(Date\)\s*:\s*(\d{1,2})[/-](\d{1,2})[/-](\d{4})/i) ??
    text.match(/Ngày (?:lập|hóa đơn)[^\d\n]{0,10}(\d{1,2})[/-](\d{1,2})[/-](\d{4})/i);
  const seller = (text.match(/(?:Tên )?(?:Đơn vị|Người) bán(?: hàng)?\s*(?:\([^)]*\))?\s*:\s*([^\n]+)/i)?.[1] ?? text.match(/^\s*((?:CÔNG TY|CẢNG VỤ|CHI NHÁNH|TRUNG TÂM)[^\n]+)/m)?.[1] ?? "")
    .split(/\s{3,}|Ký hiệu|Độc lập|CỘNG HOÀ/)[0]
    .trim();
  const taxes = [...text.matchAll(/Mã số thuế\s*(?:\([^)]*\))?\s*:?[^\d\n]*\n?\s*((?:\d ?){10}(?:\s*-\s*(?:\d ?){3})?)/gi)].map((m) => m[1].replace(/\s/g, ""));
  const sellerAt = text.search(/(?:Đơn vị|Người) bán/i);
  const supplierTax = (sellerAt >= 0 ? text.slice(sellerAt).match(/Mã số thuế\s*(?:\([^)]*\))?\s*:?\s*\n?\s*((?:\d ?){10}(?:\s*-\s*(?:\d ?){3})?)/i)?.[1]?.replace(/\s/g, "") : "") || taxes[0] || "";

  // the amount payable: the last figure of the "total payment" row, never a subtotal
  let amount: number | null = null;
  for (const re of [/Tổng cộng tiền thanh toán[^\n]*/gi, /Tổng (?:số )?tiền thanh toán[^\n]*/gi, /Tổng cộng\s*\(Total\)[^\n]*/gi, /Cộng tiền hàng(?: hóa)?, dịch vụ\s*\(Total payment\)[^\n]*/gi]) {
    for (const m of text.matchAll(re)) {
      let row = m[0].replace(/^[^:]*\)\s*:/, "").replace(/Tỷ giá.*/i, "");
      if (!/\d/.test(row)) row = text.slice(m.index + m[0].length).match(new RegExp(String.raw`^\n\s*(${NUM}(?:\s+${NUM})*)\s*(?:\n|$)`))?.[1] ?? "";
      const n = [...row.matchAll(new RegExp(NUM, "g"))].map((x) => readNumber(x[0])).filter((x): x is number => !!x);
      if (n.length) amount = n.at(-1)!;
    }
    if (amount) break;
  }

  const inWords = /USD\s*:\s*[A-Z][a-z]+/.test(text) || /bằng chữ[^\n]*đô la/i.test(text);
  const currency = /(?:Currency[^)\n]*\)|Đơn vị tiền tệ|Loại tiền)[^\n:]*:\s*USD/i.test(text) || inWords ? "USD" : "VND";
  const r = readNumber(text.match(/Tỷ giá[^\d\n]{0,30}(\d{2}[.,]?\d{3})(?!\d)/i)?.[1] ?? "");
  const rate = r && r > 10_000 && r < 100_000 ? r : null;

  // shown for information: kept only when total − tax is also printed
  let vat: number | null = null;
  const printed = new Set([...text.matchAll(new RegExp(NUM, "g"))].map((x) => readNumber(x[0])));
  const vatText = [...text.matchAll(/Tiền thuế GTGT[^\d\n]*(?:\([^)]*\))?[^\d\n]*\n?(?:\d+%\s*)?([\d.,]+)/gi)].map((m) => readNumber(m[1]));
  for (const n of [...vatText, ...(amount ? [...printed].filter((n) => n && n < amount! * 0.12) : [])]) if (n !== null && n !== undefined && amount && n < amount && printed.has(amount - n) && (n > 0 || /0\s*%/.test(text))) { vat = n; break; }

  const day = (re: RegExp) => {
    const m = text.match(re);
    return (m && iso(m[1], m[2], m[3])) || undefined;
  };
  return {
    voucher, series, supplier: seller, supplierTax, date: d ? iso(d[1], d[2], d[3]) : "", currency, amount, vat, rate,
    arrival: day(/Ngày đến\s*\(Date of arrival\)\s*:\s*(\d{1,2})[-/](\d{1,2})[-/](\d{4})/i),
    sailing: day(/Ngày rời\s*\(Date of departure\)\s*:\s*(\d{1,2})[-/](\d{1,2})[-/](\d{4})/i),
    more: Number(text.match(/trang\s*(\d+)\s*\/\s*\d+/i)?.[1] ?? 1) > 1,
  };
}

/** Inward and outward pilotage are worded alike, so the route and dates decide. */
function pilotage(text: string, date: string, job: TripJob): { description: string; unsure: boolean } {
  if (/di chuyển\s*\(/i.test(text)) return { description: `${PILOTAGE} for shifting`, unsure: false };
  const m = text.match(/Ngày đi\s*:\s*(\d{1,2})\s*-\s*(\d{1,2})\s*-\s*(\d{4})/i);
  const day = (m && iso(m[1], m[2], m[3])) || date;
  // "P/S" is the pilot station: a route that ends there is the vessel leaving
  const leaving = /-\s*P\/S/i.test(text),
    entering = /P\/S[^\n-]{0,12}-/i.test(text) && !leaving;
  if (job.sailing && day === job.sailing) return { description: `${PILOTAGE} for outward`, unsure: false };
  if (leaving) return { description: `${PILOTAGE} for outward`, unsure: !!job.sailing };
  if (entering || (job.sailing && day < job.sailing)) return { description: `${PILOTAGE} for inward`, unsure: false };
  return { description: `${PILOTAGE} for inward`, unsure: true };
}

/** Says what a quarantine invoice covers: the vessel's arrival or departure, and the cargo. */
function quarantine(low: string) {
  const parts = [
    /phương tiện nhập cảnh|tàu (?:biển )?nhập cảnh/.test(low) && "inward",
    /phương tiện xuất cảnh|tàu (?:biển )?xuất cảnh/.test(low) && "outward",
    /hàng hóa (?:nhập|xuất, nhập)/.test(low) && "cargo import",
    /hàng hóa xuất(?!, nhập)/.test(low) && "cargo export",
  ].filter(Boolean);
  return parts.length ? parts.map((p, i) => `${i ? "quarantine" : "Quarantine"} fee for ${p}`).join(" & ") : QUARANTINE;
}

/** Category named by the file itself ("Pilotage inward.pdf"). */
function byName(fileName: string, rules: TripRule[], names: TripRule[]): Pick<TripLine, "section" | "description" | "notes"> | null {
  const name = ` ${bare(fileName.replace(/\.[^.]+$/, ""))} `;
  const has = (words: string) => words.split(",").some((w) => bare(w) && name.includes(` ${bare(w)} `));
  const rule = names.find((r) => has(r.find)) ?? rules.find((r) => has(r.find));
  if (!rule) return null;
  if (rule.description === PILOTAGE) {
    const kind = has("shifting, di chuyen") ? "shifting" : has("outward, out, sailing, departure, roi, ra") ? "outward" : "inward";
    return { section: rule.section, description: `${PILOTAGE} for ${kind}`, notes: kind === "inward" && !has("inward, in, arrival, vao, den") ? ["name", "direction"] : ["name"] };
  }
  if (rule.description === QUARANTINE) {
    const inn = has("inward, in, arrival, nhap canh"),
      out = has("outward, out, departure, xuat canh");
    if (inn !== out) return { section: rule.section, description: `Quarantine fee for ${inn ? "inward" : "outward"}${has("cargo, hang hoa") ? " & quarantine fee for cargo import" : ""}`, notes: ["name"] };
  }
  return { section: rule.section, description: rule.description, notes: ["name"] };
}

/** Vessel named on the document when it isn't the job's. */
function otherVessel(text: string, vessel: string) {
  if (!vessel || ` ${bare(text)} `.includes(` ${bare(vessel)} `)) return undefined;
  const m = text.match(/Tên tàu[^:\n]*:\s*([A-Z0-9][A-Z0-9 .-]*?)(?=\s+(?:Quốc|Cảng)|\s{2,}|\n|$)/) ?? text.match(/\b(?:MV\.?|M\/V|[Tt]àu)\s+([A-Z][A-Z0-9]+(?: [A-Z0-9]+){0,3})(?=[\s.,)]|$)/);
  return m?.[1].trim() || undefined;
}

type Ctx = { fileId: string; fileName: string; job: TripJob; rules: TripRule[]; rates: Record<string, number>; newId: () => string; /** uploaded on a crew change */ crew?: boolean };

/** Turns the pages of one file into documents. Old summary pages are set apart. */
export function pagesToLines(pages: string[], { fileId, fileName, job, rules: usual, rates, newId, crew }: Ctx) {
  const rules = crew ? [...CREW_RULES, ...usual] : usual;
  const lines: TripLine[] = [],
    covers: number[] = [];
  const texts = new Map<TripLine, string>();
  pages.forEach((text, i) => {
    if (isCover(text)) return void covers.push(i + 1);
    const f = readPage(text),
      prev = lines.at(-1);
    const readable = text.replace(/\s/g, "").length > 40;
    // later pages of the same invoice
    const same = prev && prev.pages.at(-1) === i && readable && ((f.voucher && f.voucher === prev.voucher && f.series === prev.series && f.supplierTax === prev.supplierTax) || (!f.voucher && f.more));
    if (same) {
      prev.pages.push(i + 1);
      if (f.amount) Object.assign(prev, { amount: f.amount, vat: f.vat, currency: f.currency });
      prev.rate ??= f.rate;
      texts.set(prev, texts.get(prev) + "\n" + text);
      return;
    }
    const { more: _more, ...facts } = f;
    const line: TripLine = { id: newId(), fileId, pages: [i + 1], section: "", description: "", rateFrom: "", notes: readable ? [] : ["scan"], checked: false, ...facts };
    lines.push(line);
    texts.set(line, text);
  });
  const named = byName(fileName, rules, crew ? [...CREW_NAMES, ...NAME_RULES] : NAME_RULES);
  // "Tugboat.pdf" with two scanned pages is one document; it can still be split by hand
  if (named && lines.length > 1 && !covers.length && lines.every((x) => x.notes.includes("scan"))) lines.splice(0, lines.length, { ...lines[0], pages: lines.flatMap((x) => x.pages) });
  for (const x of lines) {
    // a name only says something about a file that holds a single document
    const guess = lines.length === 1 ? named : null;
    if (x.notes.includes("scan")) {
      if (guess) Object.assign(x, guess, { notes: [...x.notes, ...guess.notes] });
      continue;
    }
    const text = texts.get(x)!,
      low = plain(text);
    const rule = rules.find((r) => r.find.split(",").some((w) => w.trim() && low.includes(plain(w.trim()))));
    const notes: NoteKey[] = [];
    if (rule) {
      x.section = rule.section;
      x.description = rule.description;
      if (rule.description === PILOTAGE) {
        const p = pilotage(text, x.date, job);
        x.description = p.description;
        if (p.unsure) notes.push("direction");
      } else if (rule.description === QUARANTINE) x.description = quarantine(low);
    } else if (guess) {
      x.section = guess.section;
      x.description = guess.description;
      notes.push(...guess.notes);
    } else notes.push("unknown");
    x.otherVessel = otherVessel(text, job.vessel);
    if (job.customer && !` ${bare(text)} `.includes(` ${bare(job.customer)} `)) notes.push("customer");
    x.notes = notes;
    if (x.currency === "USD") Object.assign(x, { rateFrom: x.rate ? "invoice" : "" });
    else if (x.rate) x.rateFrom = "invoice";
    else if (rates[x.date]) Object.assign(x, { rate: rates[x.date], rateFrom: "date" });
  }
  // whatever a crew change pays for is a cost of the vessel, but someone has to look at it
  if (crew) for (const x of lines) if (!x.section) Object.assign(x, { section: "VESSEL", description: CREW_OTHER, notes: [...x.notes.filter((n) => n !== "unknown"), "crew"] });
  return { lines, covers };
}
