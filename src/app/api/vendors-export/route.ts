import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { getLang } from "@/lib/i18n-server";
import { fmtDay } from "@/lib/dates";
import { todayIso } from "@/lib/format";
import { groupLabel } from "@/lib/vendors";
import { canViewBank, canViewVendors, loadVendors } from "@/lib/vendorServer";
import { xlsx } from "@/lib/xlsx";

/** The supplier directory as an Excel file; its columns can be read back by the import. */
export async function GET() {
  const u = await getCurrentUser();
  if (!u) return new NextResponse("Unauthorized", { status: 401 });
  if (!canViewVendors(u)) return new NextResponse("Forbidden", { status: 403 });
  const list = await loadVendors();
  if (!list) return new NextResponse("Not found", { status: 404 });
  const vi = (await getLang()) === "vi",
    bank = canViewBank(u);
  const head = vi
    ? ["Mã", "Tên nhà cung cấp", "Tên viết tắt", "Nhóm", "Mã số thuế", "PIC", "SĐT", "Email", "Địa chỉ", "Điều khoản thanh toán", "Ghi chú", "Ngày tạo", "Trạng thái"]
    : ["Code", "Supplier name", "Short name", "Group", "Tax code", "PIC", "Phone", "Email", "Address", "Payment terms", "Notes", "Created", "Status"];
  if (bank) head.push(...(vi ? ["Ngân hàng", "Số tài khoản", "Chủ tài khoản"] : ["Bank", "Account number", "Account holder"]));
  const rows = list.map((v) => [
    ...[v.code, v.name, v.shortName, groupLabel(v.category, vi), v.taxCode, v.pic, v.phone, v.email, v.address, v.paymentTerms, v.note, fmtDay(v.createdAt), v.active ? (vi ? "Hoạt động" : "Active") : vi ? "Ngừng dùng" : "Inactive"],
    ...(bank ? [v.bankName, v.bankAccount, v.bankHolder] : []),
  ].map((x) => x ?? ""));
  return new NextResponse(new Uint8Array(xlsx(vi ? "Nhà cung cấp" : "Suppliers", [head, ...rows], [10, 36, 20, 20, 16, 20, 16, 26, 36, 24, 28, 12, 12, 18, 20, 24])), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="nha-cung-cap-${todayIso()}.xlsx"`,
      "Cache-Control": "private, no-store",
    },
  });
}
