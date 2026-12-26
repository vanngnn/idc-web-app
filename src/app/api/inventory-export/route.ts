import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { getLang } from "@/lib/i18n-server";
import { todayIso } from "@/lib/format";
import { balances } from "@/lib/stock";
import { canViewStock, loadStock } from "@/lib/stockServer";
import { xlsx } from "@/lib/xlsx";

/** Stock on hand as an Excel file. */
export async function GET() {
  const u = await getCurrentUser();
  if (!u) return new NextResponse("Unauthorized", { status: 401 });
  if (!canViewStock(u)) return new NextResponse("Forbidden", { status: 403 });
  const stock = await loadStock();
  if (!stock) return new NextResponse("Not found", { status: 404 });
  const vi = (await getLang()) === "vi",
    now = balances(stock);
  const rows = stock.materials
    .filter((m) => m.active || now[m.id].KHO || now[m.id].DO)
    .map((m) => [m.code, m.name, m.category, m.unit, now[m.id].KHO, now[m.id].DO, Math.round((now[m.id].KHO + now[m.id].DO) * 1000) / 1000]);
  const head = vi ? ["Mã", "Vật tư", "Nhóm", "ĐVT", "Kho", "Đò", "Tổng tồn"] : ["Code", "Material", "Group", "Unit", "Warehouse", "Boat", "Total"];
  return new NextResponse(new Uint8Array(xlsx(vi ? "Tồn kho" : "Stock", [head, ...rows], [10, 28, 16, 10, 12, 12, 12])), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="ton-kho-${todayIso()}.xlsx"`,
      "Cache-Control": "private, no-store",
    },
  });
}
