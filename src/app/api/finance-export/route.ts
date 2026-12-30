import { NextResponse } from "next/server";
import { tidy } from "@/lib/accounts";
import { clientLedger } from "@/lib/clientLedger";
import { MOVE_DIR, MOVE_TYPE, filterMoves, moveTotal } from "@/lib/moveFilter";
import { loadMoves } from "@/lib/moves";
import { loadReceivables } from "@/lib/accountsServer";
import { getCurrentUser } from "@/lib/auth";
import { dayOf } from "@/lib/dates";
import { seesAllFinance } from "@/lib/financeServer";
import { fmtDate, todayIso } from "@/lib/format";
import { getLang } from "@/lib/i18n-server";
import { inPeriod, periodName, readPeriod } from "@/lib/period";
import { profitRows } from "@/lib/profitRows";
import { filterCosts, loadCosts, loadProfit } from "@/lib/register";
import { serviceName } from "@/lib/workspace";
import { BILL_STATE, costTotals, filterVendorCosts, plainText, readFilter } from "@/lib/vendorCosts";
import { loadVendorCosts } from "@/lib/vendorCostsServer";
import { ledgerRange, recordedBy, vendorAccount } from "@/lib/vendorAccountServer";
import { ENTRY, ledgerPeriod, vendorLedger } from "@/lib/vendorLedger";
import { loadSlips } from "@/lib/vendorLedgerServer";
import { xlsx } from "@/lib/xlsx";
import { EXPENSE_STATUS } from "@/lib/finance";

type Rows = (string | number)[][];
const file = (name: string, sheet: string, rows: Rows, widths: number[], bold: number[]) =>
  new NextResponse(new Uint8Array(xlsx(sheet, rows, widths, bold)), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="${name}-${todayIso()}.xlsx"`,
      "Cache-Control": "private, no-store",
    },
  });

/** Expenses, vendor costs and balances, profit or a statement of account as an Excel file, with the filters of the page. */
export async function GET(req: Request) {
  const u = await getCurrentUser();
  if (!u) return new NextResponse("Unauthorized", { status: 401 });
  if (!seesAllFinance(u)) return new NextResponse("Forbidden", { status: 403 });
  const lang = await getLang(),
    vi = lang === "vi",
    l = (a: string, b: string) => (vi ? a : b);
  const p = Object.fromEntries(new URL(req.url).searchParams);

  if (p.what === "expenses") {
    const list = filterCosts(await loadCosts(u, vi), p);
    const groups = { STAFF: l("Nhân viên", "Staff"), VENDOR: l("Nhà cung cấp", "Supplier"), MATERIAL: l("Vật tư", "Materials"), COMPANY: l("Công ty chi", "Company") };
    const rows: Rows = [
      [l("Ngày", "Date"), "Ref", l("Nội dung", "Description"), l("Chi tiết", "Details"), l("Nguồn", "Source"), l("Người chi / NCC", "Paid by / Supplier"), l("Trạng thái", "Status"), l("Số tiền (VND)", "Amount (VND)")],
      ...list.map((c) => [fmtDate(c.date), c.ref, c.what, c.sub, groups[c.group], c.who, EXPENSE_STATUS[c.status][vi ? 0 : 1], c.amount]),
      [l("Tổng đã duyệt", "Approved total"), "", "", "", "", "", "", list.filter((c) => c.status === "APPROVED").reduce((n, c) => n + c.amount, 0)],
    ];
    return file("chi-phi", l("Chi phí", "Expenses"), rows, [12, 14, 32, 36, 16, 26, 16, 18], [0, rows.length - 1]);
  }
  if (p.what === "vendors") {
    const words = plainText(p.q ?? "").split(/\s+/).filter(Boolean);
    const list = (await loadVendorCosts(u, vi)).balances.filter((v) => words.every((w) => plainText(v.name + " " + v.code).includes(w)) && (p.show === "open" ? !v.settled : p.show === "paid" ? v.settled : true));
    const sum = (k: "total" | "paid" | "left") => list.reduce((n, v) => n + v[k], 0);
    const rows: Rows = [
      ["Vendor", l("Mã", "Code"), l("Tổng phát sinh", "Total charged"), l("Đã trả", "Paid"), l("Còn phải trả", "Still to pay")],
      ...list.map((v) => [v.name, v.code, v.total, v.paid, v.left]),
      [l("Tổng cộng", "Total"), "", sum("total"), sum("paid"), sum("left")],
    ];
    return file("phai-tra-vendor", l("Phải trả Vendor", "Vendors"), rows, [40, 14, 18, 18, 18], [0, rows.length - 1]);
  }
  if (p.what === "vendor-costs") {
    const list = filterVendorCosts((await loadVendorCosts(u, vi)).rows, readFilter(p, todayIso())),
      total = costTotals(list);
    const service = (s: string) => (s === "NK" ? l("Nhập kho", "Into stock") : s === "CHUNG" ? l("Chi phí chung", "Company cost") : serviceName(s, lang));
    const rows: Rows = [
      [l("Ngày", "Date"), "Ref", l("Tàu", "Vessel"), l("Dịch vụ", "Service"), l("Mã NCC", "Vendor code"), "Vendor", l("Nội dung", "Description"), l("Hóa đơn / Phiếu", "Invoice / Slip"), l("SL", "Qty"), l("ĐVT", "Unit"), l("Đơn giá", "Unit price"), l("Bốc xếp, xe", "Handling"), "VAT %", l("Số tiền", "Amount"), l("Đã trả", "Paid"), l("Còn lại", "Left"), l("Thanh toán", "Payment"), l("Hạn thanh toán", "Due date")],
      ...list.map((r) => [fmtDate(r.date), r.ref, r.vessel, service(r.service), r.vendorCode, r.vendor, r.what, r.doc, r.qty ?? "", r.unit, r.price ?? "", r.extra || "", r.vat || "", r.amount, r.paid, r.left, BILL_STATE[r.state][vi ? 0 : 1], r.due ? fmtDate(r.due) : ""]),
      [l("Tổng (không gồm chờ duyệt)", "Total (pending not included)"), "", "", "", "", "", "", "", "", "", "", "", "", total.amount, total.amount - total.left, total.left, "", ""],
    ];
    return file("chi-phi-vendor", l("Chi phí Vendor", "Vendor costs"), rows, [12, 14, 22, 16, 12, 26, 44, 16, 8, 8, 14, 14, 8, 16, 16, 16, 14, 14], [0, rows.length - 1]);
  }
  if (p.what === "vendor-ledger") {
    const [v, slips] = await Promise.all([vendorAccount(u, vi, p.id ?? ""), loadSlips()]);
    if (!v) return new NextResponse("Not found", { status: 404 });
    const range = ledgerRange(p, todayIso()),
      led = ledgerPeriod(vendorLedger(v.a), range.from && range.from + "-01", range.to && range.to + "-31"),
      seen = await recordedBy(v.a.charges.map((c) => c.key));
    const kind = (k: (typeof led.rows)[number]["type"]) => (k === "PAYMENT" ? l("Thanh toán", "Payment") : k === "EXPENSE" ? l("Chi phí", "Cost") : ENTRY[k][vi ? 0 : 1]);
    const rows: Rows = [
      [`${l("SỔ CÔNG NỢ", "VENDOR LEDGER")} · ${v.name}${v.code ? ` (${v.code})` : ""}`],
      [range.from ? `${range.from.split("-").reverse().join("/")} – ${range.to.split("-").reverse().join("/")}` : l("Tất cả thời gian", "All time")],
      [l("Ngày phát sinh", "Date"), l("Loại giao dịch", "Kind"), l("Phiếu / Hóa đơn", "Slip / Invoice"), "Ref", l("Nội dung", "Description"), l("Phát sinh", "Charged"), l("Thanh toán", "Paid"), l("Số dư", "Balance"), l("Ngày ghi nhận", "Recorded"), l("Người tạo", "Recorded by")],
      [l("Số dư đầu kỳ", "Opening balance"), "", "", "", "", "", "", led.opening, "", ""],
      ...led.rows.map((r) => {
        const c = r.charge,
          first = r.parts[0],
          who = c ? seen.get(c.key) : { at: first.at && dayOf(new Date(first.at)), by: first.by };
        return [fmtDate(r.date), r.type === "PAYMENT" && r.amount > 0 ? ENTRY.REFUND[vi ? 0 : 1] : kind(r.type), c ? (c.entry ? "" : c.sub ? c.title : "") : (slips?.get(r.batch) ?? ""), c ? c.ref : [...new Set(r.parts.map((x) => x.ref).filter(Boolean))].join(", "), c ? c.sub || c.title : [first.method, first.reference, first.note].filter(Boolean).join(" · "), c ? r.amount : "", c ? "" : -r.amount, r.balance, who?.at ? fmtDate(who.at) : "", who?.by ?? ""];
      }),
      [l("Số dư cuối kỳ", "Closing balance"), "", "", "", "", led.charged + led.adjusted, led.paid, led.closing, "", ""],
    ];
    return file("so-cong-no", l("Sổ công nợ", "Ledger"), rows, [16, 20, 18, 20, 44, 16, 16, 16, 14, 22], [0, 2, 3, rows.length - 1]);
  }
  if (p.what === "profit") {
    const { rows: list, total } = profitRows(await loadProfit(u, vi, p), lang);
    const bold = [0];
    const rows: Rows = [["Ref", l("Tàu / Dịch vụ", "Vessel / Service"), l("Khoản thu", "Revenue"), l("Chi phí", "Cost"), l("Chênh lệch", "Difference"), "%", l("Chi phí chờ duyệt", "Cost pending"), l("USD chưa có tỷ giá", "USD without a rate")]];
    const push = (x: (typeof list)[number], indent = "") => rows.push([indent + x.name, x.sub, x.revenue, x.cost, x.revenue - x.cost, x.revenue ? Math.round((1000 * (x.revenue - x.cost)) / x.revenue) / 10 : "", x.pending || "", x.noRate || ""]);
    for (const v of list) {
      bold.push(rows.length);
      push(v);
      if (v.lines.length > 1) v.lines.forEach((x) => push(x, "   "));
    }
    bold.push(rows.length);
    push(total);
    return file("loi-nhuan", l("Lợi nhuận", "Profit"), rows, [22, 28, 18, 18, 18, 8, 18, 18], bold);
  }
  if (p.what === "transactions") {
    const period = readPeriod(p, todayIso()),
      cur = p.cur === "USD" ? "USD" : "VND",
      list = filterMoves((await loadMoves(u, vi)).moves.filter((m) => m.currency === cur && inPeriod(m.date, period)), p);
    const rows: Rows = [
      [`${l("SỔ GIAO DỊCH", "TRANSACTIONS")} · ${periodName(period, vi)} · ${cur}`],
      [l("Ngày", "Date"), l("Giờ", "Time"), l("Mã giao dịch", "Number"), l("Đối tượng", "Party"), l("Loại giao dịch", "Type"), l("Hình thức", "Method"), l("Tài khoản", "Account"), l("Mã ngân hàng", "Bank reference"), "Ref", l("Chi tiết", "Details"), l("Đối soát", "Matched"), l("Thu", "In"), l("Chi", "Out"), l("Nội bộ / trực tiếp", "Internal / direct")],
      ...list.map((m) => [fmtDate(m.date), m.time, m.code, m.who, MOVE_TYPE[m.type][vi ? 0 : 1], m.method || MOVE_DIR[m.dir][vi ? 0 : 1], m.account, m.bankRef, m.refs.join(", "), m.detail, !m.bank ? "" : m.matched ? l("Đã khớp", "Yes") : l("Chưa", "No"), m.dir === "in" ? m.amount : "", m.dir === "out" ? m.amount : "", m.dir === "internal" || m.dir === "direct" ? m.amount : ""]),
      [l("Tổng", "Total"), "", "", "", "", "", "", "", "", "", "", moveTotal(list, "in"), moveTotal(list, "out"), moveTotal(list, "internal") + moveTotal(list, "direct")],
    ];
    return file("giao-dich", l("Giao dịch", "Transactions"), rows, [12, 9, 16, 30, 28, 16, 18, 18, 24, 44, 10, 18, 18, 18], [0, 1, rows.length - 1]);
  }
  if (p.what === "statement") {
    const [{ accounts }, slips] = await Promise.all([loadReceivables(u, vi), loadSlips()]);
    const a = accounts.find((x) => x.id === p.id && x.currency === p.cur);
    if (!a) return new NextResponse("Not found", { status: 404 });
    const s = clientLedger(a, slips, lang, p.month, todayIso()),
      sum = (k: "charged" | "paid") => tidy(s.rows.reduce((n, r) => n + r[k], 0), a.currency);
    const rows: Rows = [
      [`${l("SỔ CÔNG NỢ", "STATEMENT OF ACCOUNT")} · ${a.name}`],
      [`${s.month ? s.month.split("-").reverse().join("/") : l("Tất cả thời gian", "All time")} · ${a.currency}`],
      [l("Ngày", "Date"), l("Nội dung", "Description"), l("Chi tiết", "Details"), l("Phát sinh", "Charged"), l("Đã thu", "Received"), l("Số dư", "Balance")],
      [l("Số dư đầu kỳ", "Opening balance"), "", "", "", "", s.opening],
      ...s.rows.map((r) => [fmtDate(r.date), r.text, r.sub, r.charged || "", r.paid || "", r.balance]),
      [l("Số dư cuối kỳ", "Closing balance"), "", "", sum("charged"), sum("paid"), s.closing],
    ];
    return file("so-cong-no", l("Sổ công nợ", "Statement"), rows, [18, 34, 48, 18, 18, 18], [0, 2, 3, rows.length - 1]);
  }
  return new NextResponse("Not found", { status: 404 });
}
