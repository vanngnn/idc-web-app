/** Trip Account (Voyage Disbursement Account): types and calculations shared by the form, the server and the PDF. */

export type Section = "PORT" | "CARGO" | "VESSEL" | "AGENCY" | "SKIP" | "";
export type Currency = "USD" | "VND";
type Text = [vi: string, en: string];

export type TripLine = {
  id: string;
  /** typed by hand: its file, when it has one, is the receipt someone attached */
  manual?: boolean;
  /** empty on a hand-typed line without a receipt */
  fileId: string;
  /** pages of the file, from 1, that make up this document */
  pages: number[];
  /** AGENCY = supporting evidence only (the fee comes from the portal), SKIP = left out, "" = not decided */
  section: Section;
  /** English, as printed on the Trip Account */
  description: string;
  /** Vietnamese name, only when someone changed it */
  nameVi?: string;
  voucher: string;
  series: string;
  supplier: string;
  supplierTax: string;
  date: string;
  currency: Currency;
  /** total payable, tax included */
  amount: number | null;
  vat: number | null;
  /** VND per USD, kept with the line for good */
  rate: number | null;
  /** printed on the invoice, taken from the rate list for its date, or typed on the line */
  rateFrom: "invoice" | "date" | "manual" | "";
  /** what the reader wasn't sure of */
  notes: NoteKey[];
  /** a different vessel named on the document */
  otherVessel?: string;
  /** arrival and sailing dates printed on the maritime receipt */
  arrival?: string;
  sailing?: string;
  /** a person has compared it with the document */
  checked: boolean;
};
export type NoteKey = "crew" | "scan" | "unknown" | "customer" | "direction" | "name";
/** `currency`: USD when not said; `rate`: VND per USD, for money received in the other currency than the Trip Account's */
export type Remittance = { id: string; date: string; amount: number | null; note: string; currency?: Currency; rate?: number | null };
export type TripFile = {
  id: string;
  name: string;
  pages: number;
  sha: string;
  /** copied from the Hóa đơn tab of a crew change: its file there and the crew change's Ref */
  src?: string;
  from?: string;
  /** was already here when the crew change uploaded the same file, so it stays when that one is deleted */
  kept?: boolean;
};
export type TripVersion = { no: number; fileId: string; name: string; at: string; preparedBy: string; approvedBy: string; grand: number; balance: number; /** USD when not said */ currency?: Currency; lines: TripLine[]; /** cents or đồng: earlier voyages' balance within `grand`, and what this voyage cost by section */ carried?: number; parts?: Record<"PORT" | "CARGO" | "VESSEL" | "AGENCY", number> };
export type TripData = {
  /** language of the printed page */
  lang: "en" | "vi";
  /** currency everything is added up in */
  currency: Currency;
  /** VND per USD for what has no rate of its own: agency fee, previous balance, USD invoices without a printed rate */
  fx: number | null;
  files: TripFile[];
  /** old summary pages, never used in the calculation */
  covers: { fileId: string; page: number }[];
  lines: TripLine[];
  voyageNo: string;
  cargo: string;
  /** overrides the job's port on the printed page */
  port: string;
  date: string;
  agencyFee: number | null;
  /** currency the fee is typed in; USD when not said */
  agencyCurrency?: Currency;
  agencyVoucher: string;
  outstanding: number | null;
  outstandingCurrency?: Currency;
  outstandingNote: string;
  remittances: Remittance[];
  /** receipts attached to what has no line of its own: "agency", "outstanding" or the id of a remittance -> file */
  receipts?: Record<string, string>;
  /** from the approver, when returned */
  returnNote: string;
  versions: TripVersion[];
};
export type TripStatus = "DRAFT" | "SUBMITTED" | "APPROVED";
export const TRIP_STATUS: Record<TripStatus, [string, string, string]> = {
  DRAFT: ["Nháp", "Draft", "bg-slate-200 text-slate-700 dark:bg-slate-700 dark:text-slate-200"],
  SUBMITTED: ["Chờ duyệt", "Pending approval", "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300"],
  APPROVED: ["Đã duyệt", "Approved", "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300"],
};
export const SECTIONS: Record<Exclude<Section, "">, Text> = {
  PORT: ["Chi phí cảng", "Port Charges"],
  CARGO: ["Chi phí hàng hóa", "Cargo Expenses"],
  VESSEL: ["Chi phí tàu", "Vessel Expenses"],
  AGENCY: ["Phí đại lý (chỉ đính kèm)", "Agency fee (attached only)"],
  SKIP: ["Bỏ qua (không đưa vào)", "Leave out"],
};

/** Sections whose documents add up to the total. */
export const COUNTED = ["PORT", "CARGO", "VESSEL"] as const;
export const isCounted = (s: Section) => (COUNTED as readonly string[]).includes(s);
/** Section numbers on the printed page: Cargo Expenses takes II only on a voyage that has some. */
export function numerals(d: TripData) {
  const n = d.lines.some((x) => x.section === "CARGO") ? ["II", "III", "IV", "V", "VI"] : ["", "II", "III", "IV", "V"];
  return { PORT: "I", CARGO: n[0], VESSEL: n[1], AGENCY: n[2], OUTSTANDING: n[3], REMITTANCES: n[4] };
}

/** What the job and customer say; the printed page and the checks use it. */
export type TripJob = { ref: string; vessel: string; customer: string; address: string; port: string; arrival: string; sailing: string };

export const emptyTrip = (date: string): TripData => ({
  lang: "en", currency: "USD", fx: null, files: [], covers: [], lines: [], voyageNo: "", cargo: "", port: "", date, agencyFee: null, agencyVoucher: "",
  outstanding: null, outstandingNote: "", remittances: [], returnNote: "", versions: [],
});

// ───────── money: always whole cents (USD) or whole đồng (VND), never AI or typed subtotals ─────────

/** Rounded half up to cents, unaffected by binary fractions such as 1.005. */
export const cents = (usd: number) => Math.sign(usd) * Math.round(Number((Math.abs(usd) * 100).toFixed(4)));
const dong = (vnd: number) => Math.sign(vnd) * Math.round(Number(Math.abs(vnd).toFixed(4)));
/** An amount in cents or đồng of another currency. Null without an amount or a needed rate. */
export function convert(amount: number | null, from: Currency, to: Currency, rate: number | null | undefined): number | null {
  if (amount === null) return null;
  const whole = to === "USD" ? cents : dong;
  if (from === to) return whole(amount);
  return rate ? whole(to === "USD" ? amount / rate : amount * rate) : null;
}
/** A VND invoice needs its own rate; a USD one may use the Trip Account's. */
export const lineRate = (x: TripLine, d: TripData) => x.rate ?? (x.currency === "USD" ? d.fx : null);
/** Amount of a line in the Trip Account's currency (cents or đồng). */
export const lineTotal = (x: TripLine, d: TripData) => convert(x.amount, x.currency, d.currency, lineRate(x, d));
export const paidTotal = (r: Remittance, d: TripData) => convert(r.amount, r.currency ?? "USD", d.currency, r.rate ?? d.fx);
/** Cents or đồng as text: 1,234.56 or 1.234.567 (1,234,567 in English). */
export const show = (n: number, c: Currency, lang: "vi" | "en" = "vi") => (c === "USD" ? usd(n) : n.toLocaleString(lang === "vi" ? "vi-VN" : "en-US"));
export const usd = (c: number) => (c < 0 ? "-" : "") + (Math.abs(c) / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export function tripTotals(d: TripData) {
  const sum = (s: Section) => d.lines.filter((x) => x.section === s).reduce((n, x) => n + (lineTotal(x, d) ?? 0), 0);
  const port = sum("PORT"),
    cargo = sum("CARGO"),
    vessel = sum("VESSEL"),
    agency = convert(d.agencyFee, d.agencyCurrency ?? "USD", d.currency, d.fx) ?? 0,
    outstanding = convert(d.outstanding, d.outstandingCurrency ?? "USD", d.currency, d.fx) ?? 0,
    remitted = d.remittances.reduce((n, r) => n + (paidTotal(r, d) ?? 0), 0);
  const sub = port + cargo + vessel + agency,
    grand = sub + outstanding;
  return { port, cargo, vessel, agency, sub, outstanding, grand, remitted, balance: grand - remitted };
}

export type TripBalance = { owed: number; currency: Currency; received: { id: string; date: string; amount: number; currency: Currency }[] };
/** Fills in what Phải thu says: the balance from before and the money received for this voyage. Rows typed by hand stay. */
export function withBalance(d: TripData, b: TripBalance): TripData {
  const mine = (r: Remittance) => b.received.find((x) => x.id === r.id);
  const kept = d.remittances.filter((r) => !r.id.startsWith("p-") || mine(r) || d.receipts?.[r.id]).map((r) => { const x = mine(r); return x ? { ...r, date: x.date, amount: x.amount, currency: x.currency } : r; });
  const added = b.received.filter((x) => !kept.some((r) => r.id === x.id || (r.date === x.date && r.amount === x.amount && (r.currency ?? "USD") === x.currency)));
  return { ...d, outstanding: b.owed || null, outstandingCurrency: b.currency, remittances: [...kept, ...added.map((x) => ({ ...x, note: "" }))] };
}

/** Is the Trip Account's own rate needed? */
export const needsFx = (d: TripData) =>
  (!!d.agencyFee && (d.agencyCurrency ?? "USD") !== d.currency) ||
  (!!d.outstanding && (d.outstandingCurrency ?? "USD") !== d.currency) ||
  (d.currency === "VND" && d.lines.some((x) => isCounted(x.section) && x.currency === "USD" && !x.rate));

/** Order of the printed page, which is also the order of the attached documents. */
export const orderedLines = (d: TripData) => [...COUNTED, "AGENCY" as const].flatMap((s) => d.lines.filter((x) => x.section === s));

// ───────── checks ─────────

/** Is the file still behind a line or attached as a receipt? */
export const fileUsed = (d: TripData, id: string) => d.lines.some((x) => x.fileId === id) || Object.values(d.receipts ?? {}).includes(id);
/** A new line to be typed by hand. */
export const blankLine = (id: string, section: Section, currency: Currency): TripLine => ({
  id, manual: true, fileId: "", pages: [], section, description: "", voucher: "", series: "", supplier: "", supplierTax: "", date: "", currency, amount: null, vat: null, rate: null, rateFrom: "", notes: [], checked: false,
});
/** Pages printed behind the Trip Account: the documents in the order of the lines, then the attached receipts. */
export function attachedPages(d: TripData) {
  const extra = ["agency", "outstanding", ...d.remittances.map((r) => r.id)].flatMap((k) => {
    const f = d.files.find((y) => y.id === d.receipts?.[k]);
    return f ? Array.from({ length: f.pages }, (_, i) => ({ fileId: f.id, p: i + 1 })) : [];
  });
  return [...orderedLines(d).flatMap((x) => x.pages.map((p) => ({ fileId: x.fileId, p }))), ...extra];
}

/** One and the same invoice: seller, series and number. */
export const invoiceKey = (x: TripLine) => (x.voucher && (x.supplierTax || x.supplier) ? [x.supplierTax || x.supplier.toUpperCase(), x.series.toUpperCase(), x.voucher.replace(/^0+/, "")].join("|") : "");

export type Issue = { block: boolean; text: Text };

/** Problems of each line. Blocking ones must be fixed; the others need someone to tick "checked". */
export function lineIssues(x: TripLine, d: TripData, elsewhere: Record<string, string>): Issue[] {
  if (x.section === "SKIP") return [];
  const out: Issue[] = [];
  const add = (block: boolean, vi: string, en: string) => out.push({ block, text: [vi, en] });
  if (x.notes.includes("scan")) add(false, "Trang scan, không đọc được chữ. Nhập tay theo chứng từ.", "Scanned page with no readable text. Fill it in from the document.");
  if (!x.section) add(true, "Chưa chọn mục", "No section chosen");
  else if (x.notes.includes("name")) add(false, "Xếp mục theo tên tệp, cần xem lại", "Sorted by its file name, please check");
  if (x.section && x.notes.includes("crew")) add(false, "Chứng từ của thay thuyền viên, chưa rõ khoản mục", "From a crew change, item not recognised");
  if (x.section === "AGENCY") return out;
  if (!x.description.trim() && !(d.lang === "vi" && x.nameVi)) add(true, "Thiếu diễn giải", "No description");
  if (x.manual && !x.fileId) add(false, "Chưa đính kèm chứng từ", "No receipt attached");
  if (!x.manual && !x.voucher.trim()) add(true, "Thiếu số chứng từ", "No voucher number");
  if (!x.amount) add(true, "Thiếu số tiền", "No amount");
  if (x.currency !== d.currency && !lineRate(x, d)) add(true, "Thiếu tỷ giá", "No exchange rate");
  const key = invoiceKey(x);
  if (key && d.lines.some((y) => y !== x && y.section !== "SKIP" && invoiceKey(y) === key)) add(true, "Trùng chứng từ trong Trip Account này", "Same invoice twice in this Trip Account");
  if (key && elsewhere[key]) add(false, `Chứng từ này đã có trong ${elsewhere[key]}`, `This invoice is already in ${elsewhere[key]}`);
  if (x.otherVessel) add(false, `Chứng từ ghi tàu ${x.otherVessel}`, `The document names vessel ${x.otherVessel}`);
  if (x.notes.includes("customer")) add(false, "Tên khách trên chứng từ khác hồ sơ", "The customer on the document differs from the job");
  if (x.notes.includes("direction")) add(false, "Chưa rõ hoa tiêu vào hay rời", "Unclear whether this is inward or outward pilotage");
  return out;
}

/** What still stops the Trip Account from being sent for approval. */
export function tripProblems(d: TripData, elsewhere: Record<string, string>): Text[] {
  const out: Text[] = [];
  const used = d.lines.filter((x) => isCounted(x.section));
  if (!used.length) out.push(["Chưa có chi phí nào", "There are no expenses yet"]);
  const all = d.lines.map((x) => ({ x, i: lineIssues(x, d, elsewhere) }));
  const blocked = all.filter((y) => y.i.some((i) => i.block)).length,
    unchecked = all.filter((y) => !y.x.checked && y.i.length && !y.i.some((i) => i.block)).length;
  if (blocked) out.push([`${blocked} chứng từ còn thiếu hoặc sai thông tin`, `${blocked} document(s) with missing or wrong details`]);
  if (unchecked) out.push([`${unchecked} chứng từ có cảnh báo cần đánh dấu "Đã kiểm tra"`, `${unchecked} document(s) with a warning to tick as checked`]);
  if (needsFx(d) && !d.fx) out.push(["Thiếu tỷ giá quy đổi", "No conversion rate"]);
  if (d.remittances.some((r) => r.amount && paidTotal(r, d) === null)) out.push(["Khoản tiền đã nhận thiếu tỷ giá", "A remittance has no exchange rate"]);
  if (d.agencyFee === null) out.push(["Chưa nhập phí đại lý", "No agency fee"]);
  if (d.agencyFee && !d.agencyVoucher.trim()) out.push(["Thiếu số hóa đơn phí đại lý", "No agency fee invoice number"]);
  if (d.remittances.some((r) => !r.date || !r.amount)) out.push(["Khoản tiền đã nhận thiếu ngày hoặc số tiền", "A remittance has no date or amount"]);
  if (!d.date) out.push(["Thiếu ngày lập", "No issue date"]);
  return out;
}

/** Things worth knowing that don't stop anything. */
export function tripNotices(d: TripData, job: TripJob): Text[] {
  const out: Text[] = [];
  if (!d.voyageNo.trim()) out.push(["Chưa có số chuyến (Voyage No.)", "No voyage number"]);
  if (!job.address) out.push(["Khách hàng chưa có địa chỉ trong danh sách khách hàng", "The customer has no address in the customer list"]);
  if (!job.arrival || !job.sailing) out.push(["Hồ sơ AGY thiếu ngày đến hoặc ngày rời", "The AGY job has no arrival or sailing date"]);
  const day = (s: string) => s.split("-").reverse().join("/");
  for (const x of d.lines) {
    if (x.section === "SKIP") continue;
    if (x.arrival && job.arrival && x.arrival !== job.arrival) out.push([`Ngày đến: hồ sơ AGY ghi ${day(job.arrival)}, chứng từ ${x.voucher} ghi ${day(x.arrival)}`, `Arrival: the AGY job says ${day(job.arrival)}, document ${x.voucher} says ${day(x.arrival)}`]);
    if (x.sailing && job.sailing && x.sailing !== job.sailing) out.push([`Ngày rời: hồ sơ AGY ghi ${day(job.sailing)}, chứng từ ${x.voucher} ghi ${day(x.sailing)}`, `Sailing: the AGY job says ${day(job.sailing)}, document ${x.voucher} says ${day(x.sailing)}`]);
  }
  return out;
}

// ───────── classification rules ─────────

/** `find`: words separated by commas; the first rule with a word on the document is used. */
export type TripRule = { find: string; description: string; section: Exclude<Section, "SKIP" | ""> };
/** Its description is completed with "for shifting", "for inward" or "for outward". */
export const PILOTAGE = "Pilotage fee";
/** Its description is completed with what the invoice covers: inward, outward, cargo import. */
export const QUARANTINE = "Quarantine fee for inward & quarantine fee for cargo import";
export const DEFAULT_RULES: TripRule[] = [
  { find: "lệ phí hàng hải, bảo đảm hàng hải, phí trọng tải", description: "Tonnage Dues/Navigation Dues/Clearance fee", section: "PORT" },
  { find: "hoa tiêu hàng hải", description: PILOTAGE, section: "PORT" },
  { find: "phí cầu bến, buộc/ cởi dây, buộc/cởi dây", description: "Berth dues/ Mooring & unmooring", section: "PORT" },
  { find: "lai dắt", description: "Tug assistance charges for inward & outward", section: "PORT" },
  { find: "kiểm dịch, kiểm tra y tế", description: QUARANTINE, section: "PORT" },
  { find: "kiểm đếm, kiểm kiện, tally", description: "Tally fee for discharging", section: "CARGO" },
  { find: "cẩu bờ, cẩu trục bờ, shore crane", description: "Shore crane fee", section: "CARGO" },
  { find: "phí đại lý", description: "Agency fee", section: "AGENCY" },
  { find: "máy hút mùi", description: "Cooker Hood", section: "VESSEL" },
  { find: "dịch vụ đò, phí đò, thuê đò, ca nô, cano", description: "Boat fee for Shipowner on board at anchorage", section: "VESSEL" },
  { find: "phòng nghỉ, khách sạn", description: "Hotel for Shipowner's Representative", section: "VESSEL" },
];

/** Words people use in file names, for scans and photos whose text can't be read. Compared without accents. */
export const NAME_RULES: TripRule[] = [
  { find: "tonnage, navigation, maritime dues, clearance, cang vu, hang hai phi", description: "Tonnage Dues/Navigation Dues/Clearance fee", section: "PORT" },
  { find: "pilotage, pilot, hoa tieu", description: PILOTAGE, section: "PORT" },
  { find: "quarantine, quarantines, kiem dich, y te", description: QUARANTINE, section: "PORT" },
  { find: "berth, mooring, unmooring, cau ben, buoc coi day", description: "Berth dues/ Mooring & unmooring", section: "PORT" },
  { find: "tug, tugs, tugboat, lai dat, tau lai", description: "Tug assistance charges for inward & outward", section: "PORT" },
  { find: "tally, kiem dem, kiem kien", description: "Tally fee for discharging", section: "CARGO" },
  { find: "shore crane, crane, cau bo", description: "Shore crane fee", section: "CARGO" },
  { find: "agency fee, phi dai ly", description: "Agency fee", section: "AGENCY" },
  { find: "cooker hood, may hut mui", description: "Cooker Hood", section: "VESSEL" },
  { find: "boat, phi do, thue do, dich vu do, cano, ca no", description: "Boat fee for Shipowner on board at anchorage", section: "VESSEL" },
  { find: "hotel, khach san, phong nghi", description: "Hotel for Shipowner's Representative", section: "VESSEL" },
];
/** Costs of a crew change, looked for first in the files uploaded there. */
export const CREW_RULES: TripRule[] = [
  { find: "phòng nghỉ, khách sạn, lưu trú, tiền phòng", description: "Hotel for crew change", section: "VESSEL" },
  { find: "vé máy bay", description: "Air tickets for crew change", section: "VESSEL" },
  { find: "xuất nhập cảnh, thị thực, visa, biên phòng", description: "Immigration fee for crew change", section: "VESSEL" },
  { find: "dịch vụ đò, phí đò, thuê đò, ca nô, cano", description: "Boat fee for crew change", section: "VESSEL" },
  { find: "đưa đón, thuê xe, dịch vụ xe, vận chuyển hành khách, vận tải hành khách, taxi", description: "Transportation for crew change", section: "VESSEL" },
];
export const CREW_NAMES: TripRule[] = [
  { find: "hotel, khach san, phong nghi", description: "Hotel for crew change", section: "VESSEL" },
  { find: "ticket, tickets, air ticket, flight, ve may bay", description: "Air tickets for crew change", section: "VESSEL" },
  { find: "immigration, visa, bien phong, xuat nhap canh", description: "Immigration fee for crew change", section: "VESSEL" },
  { find: "boat, phi do, thue do, dich vu do, cano, ca no", description: "Boat fee for crew change", section: "VESSEL" },
  { find: "transport, transportation, taxi, car, xe, dua don, thue xe", description: "Transportation for crew change", section: "VESSEL" },
];
/** For a crew change document that isn't recognised. */
export const CREW_OTHER = "Crew change expenses";
export const PILOTAGE_KINDS = ["shifting", "inward", "outward"].map((k) => `${PILOTAGE} for ${k}`);

const NAMES_VI: Record<string, string> = {
  "Tonnage Dues/Navigation Dues/Clearance fee": "Trọng tải phí / Phí hàng hải",
  [`${PILOTAGE} for shifting`]: "Hoa tiêu dịch chuyển",
  [`${PILOTAGE} for inward`]: "Hoa tiêu dẫn tàu vào",
  [`${PILOTAGE} for outward`]: "Hoa tiêu dẫn tàu ra",
  "Berth dues/ Mooring & unmooring": "Phí cầu bến / Buộc cởi dây",
  "Tug assistance charges for inward & outward": "Phí tàu lai",
  "Tally fee for discharging": "Phí kiểm đếm hàng hóa",
  "Shore crane fee": "Phí cẩu bờ",
  "Agency fee": "Phí đại lý",
  "Cooker Hood": "Máy hút mùi",
  "Boat fee for Shipowner on board at anchorage": "Phí đò đưa chủ tàu lên tàu",
  "Hotel for Shipowner's Representative": "Khách sạn cho đại diện chủ tàu",
  "Hotel for crew change": "Khách sạn cho thuyền viên thay",
  "Air tickets for crew change": "Vé máy bay cho thuyền viên thay",
  "Immigration fee for crew change": "Phí xuất nhập cảnh thay thuyền viên",
  "Boat fee for crew change": "Phí đò thay thuyền viên",
  "Transportation for crew change": "Xe đưa đón thuyền viên thay",
  [CREW_OTHER]: "Chi phí thay thuyền viên",
};
/** Usual Vietnamese name of an English description; empty when there is none. */
export const usualVi = (description: string) => NAMES_VI[description] ?? (description.startsWith("Quarantine fee") ? "Phí kiểm dịch" : "");
export const nameVi = (x: TripLine) => x.nameVi || usualVi(x.description);

/** The amount in VND: as billed, or converted at the rate printed on a USD invoice. */
export const lineVnd = (x: TripLine) => (x.amount === null ? null : x.currency === "VND" ? x.amount : x.rate ? Math.round(x.amount * x.rate) : null);

/** Place of a line among the categories; anything typed by hand comes last. */
function rank(x: TripLine, rules: TripRule[]) {
  const kind = PILOTAGE_KINDS.indexOf(x.description),
    i = rules.findIndex((r) => r.section === x.section && (r.description === x.description || (kind >= 0 && r.description === PILOTAGE) || (r.description === QUARANTINE && x.description.startsWith("Quarantine fee"))));
  return i < 0 ? Infinity : i + (kind + 1) / 10;
}
/** Adds lines in the order of the categories, leaving the lines already there in the order they are. */
export function placeLines(old: TripLine[], added: TripLine[], rules: TripRule[]) {
  const out = [...old];
  for (const x of added) {
    const at = out.findIndex((y) => y.section === x.section && rank(y, rules) > rank(x, rules));
    out.splice(at < 0 ? out.length : at, 0, x);
  }
  return out;
}

export type TripBank = { bank: string; swift: string; beneficiary: string; usdAccount: string; vndAccount: string };
export const EMPTY_BANK: TripBank = { bank: "", swift: "", beneficiary: "INDOCHINA SHIPPING SERVICE AND FORWARDING COMPANY LIMITED", usdAccount: "", vndAccount: "" };
export const bankReady = (b: TripBank) => !!(b.bank && b.beneficiary && (b.usdAccount || b.vndAccount));
