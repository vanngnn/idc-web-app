// Server and scripts only.
import fs from "node:fs";
import path from "node:path";
import { PDFDocument, degrees, rgb, type PDFFont, type PDFPage } from "pdf-lib";
import fontkit from "@pdf-lib/fontkit";
import { SECTIONS, attachedPages, convert, lineRate, lineTotal, nameVi, numerals, paidTotal, show, tripTotals, type Currency, type TripBank, type TripData, type TripJob } from "./trip";

const asset = (name: string) => fs.readFileSync(path.join(process.cwd(), "assets", name));
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const nth = (n: number) => (n % 100 > 10 && n % 100 < 14 ? "th" : (["th", "st", "nd", "rd"][n % 10] ?? "th"));
/** Aug 04th, 2026 */
const shortDate = (s: string) => {
  const [y, m, d] = s.split("-").map(Number);
  return d ? `${MONTHS[m - 1].slice(0, 3)} ${String(d).padStart(2, "0")}${nth(d)}, ${y}` : "";
};
/** 17th July, 2026 */
const longDate = (s: string) => {
  const [y, m, d] = s.split("-").map(Number);
  return d ? `${d}${nth(d)} ${MONTHS[m - 1]}, ${y}` : "";
};

// column edges of the table, as on IDC's own form (US Letter)
const L = 65, C1 = 135.3, C2 = 397.2, C3 = 469.8, R = 557.5, TOP = 770, BOTTOM = 40, H = 11.1, SIZE = 8;

/** The Voyage Disbursement Account followed by the original documents, untouched, in the order of its lines. */
export async function buildTripPdf({ data, job, bank, preparedBy, approvedBy, files, draft }: { data: TripData; job: TripJob; bank: TripBank; preparedBy: string; approvedBy: string; files: Map<string, Uint8Array>; draft: boolean }) {
  const vi = data.lang === "vi",
    l = (a: string, b: string) => (vi ? a : b),
    cur = data.currency,
    amt = (n: number) => show(n, cur, data.lang),
    vnDate = (s: string) => s.split("-").reverse().join("/"),
    day = (s: string) => (vi ? vnDate(s) : shortDate(s));
  /** How an amount in the other currency was converted, printed behind its description. */
  const how = (amount: number | null, from: Currency, rate: number | null | undefined) =>
    amount && from !== cur && rate ? ` (${from} ${show(convert(amount, from, from, null)!, from, data.lang)} ${from === "USD" ? "x" : "/"} ${show(rate, "VND", data.lang)})` : "";
  const doc = await PDFDocument.create();
  doc.registerFontkit(fontkit);
  const [font, bold, head] = await Promise.all([
    doc.embedFont(asset("fonts/DejaVuSansCondensed.ttf"), { subset: true }),
    doc.embedFont(asset("fonts/DejaVuSansCondensed-Bold.ttf"), { subset: true }),
    doc.embedPng(asset("letterhead.png")),
  ]);
  const name = `${job.ref} MV. ${job.vessel} - TRIP ACCOUNT`;
  doc.setTitle(name);
  doc.setAuthor("Indochina Shipping Service and Forwarding Co., Ltd");

  let page: PDFPage = undefined!,
    y = TOP;
  const newPage = () => {
    page = doc.addPage([612, 792]);
    y = TOP;
    if (draft) page.drawText("DRAFT", { x: 150, y: 250, size: 120, font: bold, color: rgb(0.93, 0.93, 0.93), rotate: degrees(45) });
  };
  const room = (h: number) => {
    if (y - h < BOTTOM) newPage();
  };
  const text = (s: string, x: number, o: { f?: PDFFont; size?: number; align?: "left" | "right" | "center"; at?: number } = {}) => {
    const f = o.f ?? font,
      size = o.size ?? SIZE,
      w = o.align ? f.widthOfTextAtSize(s, size) : 0;
    page.drawText(s, { x: o.align === "right" ? x - w : o.align === "center" ? x - w / 2 : x, y: o.at ?? y, size, font: f });
  };
  const wrap = (s: string, width: number, f = font, size = SIZE) => {
    const out: string[] = [];
    for (const part of s.split("\n")) {
      let row = "";
      for (const word of part.split(/\s+/).filter(Boolean)) {
        if (row && f.widthOfTextAtSize(row + " " + word, size) > width) {
          out.push(row);
          row = word;
        } else row = row ? row + " " + word : word;
      }
      out.push(row);
    }
    return out;
  };
  const line = (x1: number, y1: number, x2: number, y2: number, thickness = 0.7) => page.drawLine({ start: { x: x1, y: y1 }, end: { x: x2, y: y2 }, thickness });
  const cell = (x1: number, x2: number, top: number, h: number) => page.drawRectangle({ x: x1, y: top - h, width: x2 - x1, height: h, borderWidth: 0.7, borderColor: rgb(0, 0, 0) });

  newPage();
  page.drawImage(head, { x: L, y: 716, width: 425, height: (425 * head.height) / head.width });
  y = 692;
  text(l("Bảng quyết toán chi phí chuyến tàu", "Voyage Disbursement Account"), L + 1, { f: bold, size: 12 });
  const facts: [string, string][] = [
    [l("Số hồ sơ:", "Ref:"), job.ref], [l("Ngày lập:", "Date:"), day(data.date)], [l("Tàu:", "Vessel:"), job.vessel], [l("Số chuyến:", "Voyage No:"), data.voyageNo], [l("Hàng hóa:", "Cargo:"), data.cargo],
    [l("Cảng:", "Port of call:"), data.port || job.port], [l("Ngày đến:", "Arrival date:"), day(job.arrival)], [l("Ngày rời:", "Sailing date:"), day(job.sailing)],
  ];
  facts.forEach(([k, v], i) => {
    const at = 681 - i * H;
    text(k, C3 - 1, { align: "right", at });
    // a long cargo or port name is made to fit its space
    let size = SIZE;
    while (size > 4.5 && font.widthOfTextAtSize(v, size) > R - C3 - 3) size -= 0.25;
    text(v, R - 1, { align: "right", at, size });
  });
  text(l("Kính gửi:", "To:"), L + 1, { f: bold, at: 670 });
  let ty = 670;
  for (const s of wrap(job.customer, 265, bold, 8.4)) { text(s, C1 + 1.5, { f: bold, size: 8.4, at: ty }); ty -= H; }
  text(l("Địa chỉ:", "Address:"), L + 1, { at: ty });
  for (const s of wrap(job.address, 265)) { text(s, C1 + 1.5, { at: ty }); ty -= 10; }
  y = Math.min(591, ty - 6);
  text(l("Tổng hợp chi phí:", "Disbursements Summary:"), L + 1, { f: bold, size: 9 });

  y -= 9;
  const headH = 14;
  for (const [a, b] of [[L, C1], [C1, C2], [C2, C3], [C3, R]]) cell(a, b, y, headH);
  y -= 10;
  text(l("STT", "A/c codes"), (L + C1) / 2, { f: bold, align: "center" });
  text(l("Diễn giải", "Description"), C1 + 2, { f: bold });
  text(l("Số chứng từ", "Vouchers"), (C2 + C3) / 2, { f: bold, align: "center" });
  text(`${l("Số tiền", "Amount")} (${cur})`, (C3 + R) / 2, { f: bold, align: "center" });
  y -= 4;

  const total = (label: string, c: number, box = true) => {
    room(H + 3);
    if (box) cell(C3, R, y, H + 1);
    text(label, C3 - 2, { f: bold, align: "right", at: y - 8.5 });
    text(amt(c), R - 2, { f: bold, align: "right", at: y - 8.5 });
    y -= H + 1;
  };
  const heading = (s: string, extra = "") => {
    room(H * 3);
    text(s, L + 1, { f: bold, at: y - 9 });
    if (extra) text(extra, L + 5 + bold.widthOfTextAtSize(s, SIZE), { at: y - 9 });
    y -= H + 1.5;
  };
  const row = (no: string, desc: string, voucher: string, amount: string, first: boolean) => {
    const rows = wrap(desc, C2 - C1 - 5);
    const h = Math.max(1, rows.length) * H;
    if (y - h < BOTTOM) { line(L, y, R, y); newPage(); line(L, y, R, y); }
    if (first) line(L, y, R, y);
    for (const x of [L, C1, C2, C3, R]) line(x, y, x, y - h);
    text(no, (L + C1) / 2, { align: "center", at: y - 8.5 });
    rows.forEach((s, i) => text(s, C1 + 2, { at: y - 8.5 - i * H }));
    text(voucher, (C2 + C3) / 2, { align: "center", at: y - 8.5 });
    text(amount, R - 2, { align: "right", at: y - 8.5 });
    y -= h;
  };
  const sums = tripTotals(data);
  const block = (title: string, rows: [string, string, string][]) => {
    heading(title);
    (rows.length ? rows : [["", "", ""]]).forEach(([a, b, c], i) => row(rows.length ? String(i + 1) : "", a, b, c, i === 0));
    line(L, y, R, y);
  };
  const no = numerals(data);
  const lines = (s: "PORT" | "CARGO" | "VESSEL") => data.lines.filter((x) => x.section === s).map((x): [string, string, string] => [((vi && nameVi(x)) || x.description) + (cur === "VND" ? how(x.amount, x.currency, lineRate(x, data)) : ""), x.voucher, amt(lineTotal(x, data) ?? 0)]);
  const title = (s: "PORT" | "CARGO" | "VESSEL") => `${no[s]}. ${SECTIONS[s][vi ? 0 : 1]}`;
  block(title("PORT"), lines("PORT"));
  total(l("Cộng chi phí cảng:", "Total Port Charges:"), sums.port);
  if (no.CARGO) {
    block(title("CARGO"), lines("CARGO"));
    total(l("Cộng chi phí hàng hóa:", "Total Cargo Expenses:"), sums.cargo);
  }
  block(title("VESSEL"), lines("VESSEL"));
  total(l("Cộng chi phí tàu:", "Total Vessel Expenses:"), sums.vessel);
  block(`${no.AGENCY}. ${l("Phí đại lý", "Agency Charges")}`, sums.agency ? [[l("Phí đại lý", "Agency fee") + how(data.agencyFee, data.agencyCurrency ?? "USD", data.fx), data.agencyVoucher, amt(sums.agency)]] : []);
  total(l("Cộng phí đại lý:", "Total Agency Charges:"), sums.agency);
  y -= 4;
  total(`${l("Tạm cộng", "Sub total")} ( I+II+III${no.CARGO ? "+IV" : ""} ):`, sums.sub);
  block(`${no.OUTSTANDING}. ${l("Số dư kỳ trước", "Outstanding balance")}`, sums.outstanding ? [[(data.outstandingNote || l("Số dư kỳ trước", "Outstanding balance")) + how(data.outstanding, data.outstandingCurrency ?? "USD", data.fx), "", amt(sums.outstanding)]] : []);
  total(l("Cộng số dư kỳ trước:", "Total outstanding balance :"), sums.outstanding);
  y -= 4;
  total(`${l("Tổng cộng", "Grand total")} ( I+II+III+IV${no.CARGO ? "+V" : ""} ):`, sums.grand);
  y -= 3;
  heading(`${no.REMITTANCES}. ${l("Số tiền đã nhận:", "Remittances:")}`, l("(Quý công ty đã chuyển)", "( Fund received from your good company)"));
  (data.remittances.length ? data.remittances : [null]).forEach((r, i) => row(r ? String(i + 1) : "", r ? (r.note || l(`Nhận chuyển khoản của Quý công ty ngày ${vnDate(r.date)}, đã trừ phí ngân hàng`, `Received your Company remittance on ${longDate(r.date)} less banking charges`)) + how(r.amount, r.currency ?? "USD", r.rate ?? data.fx) : "", "", r ? amt(paidTotal(r, data) ?? 0) : "", i === 0));
  line(L, y, R, y);
  total(l("Cộng số tiền đã nhận:", "Total remittance:"), sums.remitted);
  y -= 4;
  room(H * 4);
  const ours = sums.balance >= 0;
  cell(C3, R, y, H + 3);
  cell(C3 + 1.5, R - 1.5, y - 1.5, H);
  text(sums.balance === 0 ? l("Số dư:", "Balance:") : ours ? l("Quý công ty còn phải thanh toán:", "Balance due in our favour:") : l("Số dư phải trả lại Quý công ty:", "Balance due in your favour:"), L + 1, { f: bold, at: y - 9.5 });
  text(cur + ":", C3 - 6, { f: bold, align: "right", at: y - 9.5 });
  text(amt(Math.abs(sums.balance)), R - 4, { f: bold, align: "right", at: y - 9.5 });
  y -= H + 14;

  const where = data.port || job.port;
  const thanks = vi
    ? `Trân trọng cảm ơn sự hợp tác của Quý công ty trong thời gian tàu${where ? ` tại ${where}` : " cập cảng"}. Kính đề nghị Quý công ty xác nhận các khoản trên` +
      (sums.balance > 0 ? ` và chuyển số tiền còn lại ${cur} ${amt(sums.balance)} vào tài khoản của chúng tôi trong thời gian sớm nhất.` : ".")
    : `Thank you very much for your kind cooperation during vessel staying${where ? ` at ${where}` : ""}. Please kindly confirm the above is in order` +
    (sums.balance > 0 ? ` and please arrange to remit the balance of ${cur} ${amt(sums.balance)} to our bank account at your earliest convenience.` : ".");
  for (const s of wrap(thanks, R - L - 2)) { room(H); text(s, L + 1); y -= H; }
  const accounts = [bank.usdAccount && `USD No: ${bank.usdAccount}`, bank.vndAccount && `VND No: ${bank.vndAccount}`].filter(Boolean) as string[];
  if (sums.balance > 0) {
    y -= 8;
    room(H * 7);
    text(l("Thông tin tài khoản nhận tiền:", "Please kindly note our bank details as follows:"), L + 1);
    y -= H + 1;
    const bankRows: [string, string][] = [[l("Ngân hàng", "Beneficiary Bank"), bank.bank], [l("Mã SWIFT", "SWIFT Code"), bank.swift], [l("Tên người thụ hưởng", "Beneficiary Name"), bank.beneficiary], ...accounts.map((a, i): [string, string] => [i ? "" : l("Số tài khoản", "Beneficiary's Account No"), a])];
    for (const [k, v] of bankRows) { text(k, L + 1); text(": " + v, 190); y -= H; }
  }
  y -= 6;
  room(H * 5);
  for (const [k, who, x] of [[l("Người lập:", "Prepared by:"), preparedBy, 118], [l("Người duyệt:", "Approved by:"), approvedBy, 478]] as const) {
    text(k, x, { align: "center" });
    text(who, x, { align: "center", at: y - H * 1.3, f: bold });
  }

  // original pages, one source file at a time so shared fonts and images are stored once
  const wanted = attachedPages(data);
  const copies = new Map<string, PDFPage>();
  for (const id of new Set(wanted.map((w) => w.fileId))) {
    const src = files.get(id);
    if (!src) throw new Error("missing file " + id);
    const nums = wanted.filter((w) => w.fileId === id).map((w) => w.p);
    const got = await doc.copyPages(await PDFDocument.load(src), nums.map((p) => p - 1));
    nums.forEach((p, i) => copies.set(id + p, got[i]));
  }
  for (const w of wanted) doc.addPage(copies.get(w.fileId + w.p)!);
  return doc.save();
}
