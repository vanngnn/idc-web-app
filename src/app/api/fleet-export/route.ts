import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { getLang } from "@/lib/i18n-server";
import { fmtDay } from "@/lib/dates";
import { todayIso } from "@/lib/format";
import { canViewFleet, loadFleet } from "@/lib/fleetServer";
import { xlsx } from "@/lib/xlsx";

/** Owners (default) or vessels (?kind=vessels) as an Excel file the import can read back. */
export async function GET(req: Request) {
  const u = await getCurrentUser();
  if (!u) return new NextResponse("Unauthorized", { status: 401 });
  if (!canViewFleet(u)) return new NextResponse("Forbidden", { status: 403 });
  const fleet = await loadFleet();
  if (!fleet) return new NextResponse("Not found", { status: 404 });
  const vi = (await getLang()) === "vi",
    ships = new URL(req.url).searchParams.get("kind") === "vessels";
  const head = ships
    ? vi
      ? ["Tên tàu", "IMO", "Cờ tàu", "Mã chủ tàu", "Tên chủ tàu", "Ghi chú"]
      : ["Vessel name", "IMO", "Flag", "Owner code", "Owner name", "Notes"]
    : vi
      ? ["Mã chủ tàu", "Tên chủ tàu", "Mã số thuế", "PIC", "SĐT", "Email", "Địa chỉ", "Số tàu", "Danh sách tàu", "Ngày tạo"]
      : ["Owner code", "Owner name", "Tax code", "PIC", "Phone", "Email", "Address", "Number of vessels", "Vessels", "Created"];
  const rows = ships
    ? fleet.vessels.map((v) => {
        const o = fleet.owners.find((x) => x.id === v.ownerId);
        return [v.name, v.imo, v.flag, o?.code, o?.name, v.note];
      })
    : fleet.owners.map((o) => {
        const own = fleet.vessels.filter((v) => v.ownerId === o.id);
        return [o.code, o.name, o.taxCode, o.pic, o.phone, o.email, o.address, own.length, own.map((v) => v.name).join(", "), fmtDay(o.createdAt)];
      });
  const sheet = ships ? (vi ? "Danh mục tàu" : "Vessels") : vi ? "Chủ tàu" : "Ship owners";
  return new NextResponse(new Uint8Array(xlsx(sheet, [head, ...rows.map((r) => r.map((x) => x ?? ""))], ships ? [26, 12, 16, 18, 36, 30] : [18, 36, 16, 20, 16, 26, 36, 10, 40, 12])), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="${ships ? "danh-muc-tau" : "chu-tau"}-${todayIso()}.xlsx"`,
      "Cache-Control": "private, no-store",
    },
  });
}
