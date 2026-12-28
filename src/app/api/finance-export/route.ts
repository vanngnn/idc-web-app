import { NextResponse } from "next/server";
import { statement } from "@/lib/accounts";
import { loadPayables, loadReceivables } from "@/lib/accountsServer";
import { getCurrentUser } from "@/lib/auth";
import { seesAllFinance } from "@/lib/financeServer";
import { fmtDate, todayIso } from "@/lib/format";
import { getLang } from "@/lib/i18n-server";
import { profitRows } from "@/lib/profitRows";
import { filterCosts, loadCosts, loadProfit } from "@/lib/register";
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

/** Expenses, profit or a statement of account as an Excel file, with the filters of the page. */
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
  if (p.what === "statement") {
    const day = /^\d{4}-\d{2}-\d{2}$/;
    if (!day.test(p.from ?? "") || !day.test(p.to ?? "")) return new NextResponse("Bad request", { status: 400 });
    const { accounts } = p.side === "OUT" ? await loadPayables(u, vi) : await loadReceivables(u, vi);
    const a = accounts.find((x) => x.id === p.id && x.currency === p.cur);
    if (!a) return new NextResponse("Not found", { status: 404 });
    const s = statement(a, p.from, p.to);
    const rows: Rows = [
      [`${l("SAO KÊ CÔNG NỢ", "STATEMENT OF ACCOUNT")} · ${a.name}`],
      [`${fmtDate(p.from)} – ${fmtDate(p.to)} · ${a.currency}`],
      [l("Ngày", "Date"), "Ref", l("Nội dung", "Description"), l("Phát sinh", "Charged"), l("Thanh toán", "Paid"), l("Số dư", "Balance")],
      [l("Số dư đầu kỳ", "Opening balance"), "", "", "", "", s.opening],
      ...s.rows.map((r) => [fmtDate(r.date), r.ref, r.text, r.charge || "", r.paid || "", r.balance]),
      [l("Số dư cuối kỳ", "Closing balance"), "", "", s.charged, s.paid, s.closing],
    ];
    return file("sao-ke", l("Sao kê", "Statement"), rows, [18, 16, 48, 18, 18, 18], [0, 2, 3, rows.length - 1]);
  }
  return new NextResponse("Not found", { status: 404 });
}
