import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { EXPENSE_STATUS, paidByShort } from "@/lib/finance";
import { seesAllFinance } from "@/lib/financeServer";
import { fmtDate, todayIso } from "@/lib/format";
import { getLang } from "@/lib/i18n-server";
import { GROUPS, REPORT_STATE, SECTIONS, SECTION_NAME, byRef, columnsOf, sortLines, summary, weekFrom, weekFull } from "@/lib/weekReport";
import { canSeeReport, personReport, staffBalances, weekOverview } from "@/lib/weekReportServer";
import { xlsx } from "@/lib/xlsx";

type Row = (string | number)[];
const file = (name: string, sheet: string, rows: Row[], widths: number[], bold: number[]) =>
  new NextResponse(new Uint8Array(xlsx(sheet, rows, widths, bold)), {
    headers: { "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "Content-Disposition": `attachment; filename="${name}.xlsx"`, "Cache-Control": "private, no-store" },
  });

/** All open balances, a week's reports (both accounting), or one employee's Schedule Report. */
export async function GET(req: Request) {
  const u = await getCurrentUser();
  if (!u) return new NextResponse("Unauthorized", { status: 401 });
  const p = new URL(req.url).searchParams,
    week = weekFrom(p.get("week")),
    who = p.get("who");
  if (!week && (who || p.get("week"))) return new NextResponse("Bad request", { status: 400 });
  if (who ? !(await canSeeReport(u, who)) : !seesAllFinance(u)) return new NextResponse("Forbidden", { status: 403 });
  const lang = await getLang(),
    vi = lang === "vi",
    l = (a: string, b: string) => (vi ? a : b);
  if (!week) {
    const { rows: list } = await staffBalances();
    const rows: Row[] = [
      [l("PHẢI TRẢ NHÂN VIÊN", "OWED TO EMPLOYEES")],
      [l("Đến ngày ", "As of ") + fmtDate(todayIso())],
      [l("Nhân viên", "Employee"), l("Chờ duyệt", "Pending approval"), l("Còn phải trả", "Still owed")],
      ...list.map((x) => [x.name, x.waiting, x.due]),
      [l("Tổng cộng", "Total"), list.reduce((n, x) => n + x.waiting, 0), list.reduce((n, x) => n + x.due, 0)],
    ];
    return file("phai-tra-nhan-vien", l("Phải trả", "Owed"), rows, [28, 18, 18], [0, 2, rows.length - 1]);
  }
  const people = await weekOverview(week);

  if (!who) {
    const list = people.map((x) => ({ name: x.name, s: summary(x.lines) })),
      sum = (f: (s: (typeof list)[number]["s"]) => number) => list.reduce((n, x) => n + f(x.s), 0);
    const rows: Row[] = [
      [l("BÁO CÁO TUẦN", "WEEKLY REPORTS")],
      [weekFull(week, vi)],
      [l("Nhân viên", "Employee"), l("Tổng báo cáo", "Report total"), l("Đã duyệt", "Approved"), l("Đã hoàn ứng", "Reimbursed"), l("Còn phải trả", "Still owed"), l("Báo cáo", "Report")],
      ...list.map((x) => [x.name, x.s.total, x.s.approved, x.s.paid, x.s.left, REPORT_STATE[x.s.state][vi ? 0 : 1]]),
      [l("Tổng", "Total"), sum((s) => s.total), sum((s) => s.approved), sum((s) => s.paid), sum((s) => s.left), ""],
    ];
    return file(`bao-cao-tuan-${week.key}`, `W${week.no}`, rows, [28, 16, 16, 16, 16, 18], [0, 2, rows.length - 1]);
  }

  const mine = who === u.id && p.get("mine") === "1",
    lines = sortLines(await personReport(who, week, mine), p.get("sort") ?? ""),
    s = summary(lines, mine),
    name = who === u.id ? u.fullName : (people.find((x) => x.id === who)?.name ?? "—");
  const rows: Row[] = [["SCHEDULE REPORT"], [name, weekFull(week, vi), REPORT_STATE[s.state][vi ? 0 : 1]], []],
    bold = [0, 1];
  const heading = (r: Row) => { bold.push(rows.length); rows.push(r); };
  for (const [at, k] of SECTIONS.entries()) {
    const own = lines.filter((x) => x.section === k);
    if (!own.length) continue;
    const counted = s.counted.filter((x) => x.section === k),
      dn = k === "DN",
      named = k === "AGY" || k === "OTHER",
      blank: Row = Array(dn ? 6 : named ? 5 : 4).fill("");
    heading([`${at + 1}. ${SECTION_NAME[k][vi ? 0 : 1]}`]);
    // headings over groups of amounts, as on the page
    heading([...blank, ...GROUPS[k].flatMap((g) => g.fields.map((_, i) => (i === 0 && g.fields.length > 1 ? g.name[vi ? 0 : 1] : "")))]);
    heading([l("Ngày chi", "Date"), "Ref", l("Tàu", "Vessel"), ...(dn ? [l("Ref đò", "Boat ref"), l("Vị trí tàu", "Position")] : named ? [k === "OTHER" ? l("Nội dung chi", "What for") : l("Thủ tục", "Procedure")] : []), l("Diễn giải", "Description"), ...columnsOf(k).map((c) => c.name[vi ? 0 : 1]), l("Ghi chú (Account)", "Note (Account)"), l("Cộng", "Total"), l("Nguồn chi", "Paid by"), l("Trạng thái", "Status")]);
    for (const x of own)
      rows.push([fmtDate(x.date) + (x.late ? ` (${l("kỳ trước", "earlier")})` : ""), x.job, x.vessel, ...(dn ? [x.boatRef, x.position] : named ? [x.procedure] : []), x.notes, ...x.cells.map((n) => n || ""), x.accountNote, x.amount, paidByShort(x.paidBy, vi), (x.reimbursed ? l("Đã hoàn ứng", "Reimbursed") : EXPENSE_STATUS[x.status][vi ? 0 : 1]) + (counted.includes(x) ? "" : l(" (không tính)", " (not counted)"))]);
    heading([l("Tổng", "Total"), ...blank.slice(1), ...columnsOf(k).map((_, i) => counted.reduce((n, x) => n + x.cells[i], 0)), "", counted.reduce((n, x) => n + x.amount, 0), "", ""]);
    rows.push([]);
  }
  heading([l("TỔNG CỘNG TUẦN", "WEEK TOTAL"), s.total]);
  rows.push([l("Công tác phí (CTP)", "Travel allowance (CTP)"), s.ctp], [l("Chi phí (không gồm CTP)", "Costs (without CTP)"), s.cost], [l("Đã hoàn ứng", "Reimbursed"), s.paid], [l("Còn phải trả", "Still owed"), s.left], []);
  heading([l("TỔNG HỢP CHI PHÍ THEO REF", "COSTS BY REF")]);
  heading(["Ref", l("Tàu", "Vessel"), l("Khoản chi", "Expenses"), l("Tổng chi phí", "Total cost"), "%"]);
  for (const r of byRef(s.counted)) rows.push([r.ref || l("Không theo Ref", "No Ref"), r.vessel, r.n, r.total, s.total ? Math.round((1000 * r.total) / s.total) / 10 : 0]);
  heading([l("Tổng", "Total"), "", s.counted.length, s.total, s.total ? 100 : 0]);
  return file(`schedule-report-${week.key}`, `W${week.no}`, rows, [24, 16, 20, 30, 34, 14, 14, 14, 14, 14, 14, 14, 16], bold);
}
