import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { canApproveFinance } from "@/lib/financeServer";
import { fmtDate } from "@/lib/format";
import { getLang } from "@/lib/i18n-server";
import { PAYROLL_STATE, isMonth, monthName, stateOf, totals } from "@/lib/payroll";
import { payrollMonth } from "@/lib/payrollServer";
import { xlsx } from "@/lib/xlsx";

/** A month's payroll with its payments. */
export async function GET(req: Request) {
  const u = await getCurrentUser();
  if (!u) return new NextResponse("Unauthorized", { status: 401 });
  if (!canApproveFinance(u)) return new NextResponse("Forbidden", { status: 403 });
  const month = new URL(req.url).searchParams.get("month");
  if (!isMonth(month)) return new NextResponse("Bad request", { status: 400 });
  const vi = (await getLang()) === "vi",
    l = (a: string, b: string) => (vi ? a : b),
    { period, rows } = await payrollMonth(month, vi),
    s = totals(rows);
  const out: (string | number)[][] = [
    [l("BẢNG LƯƠNG", "PAYROLL")],
    [`${monthName(month, vi)} · ${period.closedAt ? l("Đã chốt", "Closed") : l("Chưa chốt", "Open")} · ${l("Tuần", "Weeks")} ${period.weeks.map((w) => w.no).join(", ")}`],
    [l("Nhân viên", "Employee"), l("Lương", "Salary"), l("Thưởng", "Bonus"), "CTP", l("Chi phí", "Expenses"), l("Tổng được nhận", "Entitled to"), l("Tạm ứng đã quyết toán", "Advance settled"), l("Đã thanh toán", "Paid"), l("Còn lại", "Left"), l("Trạng thái", "Status")],
    ...rows.map((r) => [r.name, r.salary, r.bonus, r.ctp, r.cost, r.gross, r.advance, r.paid, r.left, PAYROLL_STATE[stateOf(r)][vi ? 0 : 1]]),
    [l("Tổng", "Total"), s.salary, s.bonus, s.ctp, s.cost, s.gross, s.advance, s.paid, s.left, ""],
    [],
  ];
  const bold = [0, 2, out.length - 2, out.length, out.length + 1];
  out.push([l("LỊCH SỬ THANH TOÁN", "PAYMENTS")], [l("Nhân viên", "Employee"), l("Ngày", "Date"), l("Lương & thưởng", "Salary & bonus"), l("CTP & chi phí", "CTP & expenses"), l("Số tiền", "Amount"), l("Nội dung", "Description")]);
  for (const r of rows) for (const x of r.history) out.push([r.name, fmtDate(x.date), x.salary, x.expense, x.amount, x.move ? x.text : l("Cấn trừ lương và chi phí", "Salary set against expenses")]);
  return new NextResponse(new Uint8Array(xlsx(monthName(month, vi).replace("/", "-"), out, [28, 16, 16, 16, 16, 18, 20, 16, 16, 18], bold)), {
    headers: { "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "Content-Disposition": `attachment; filename="bang-luong-${month}.xlsx"`, "Cache-Control": "private, no-store" },
  });
}
