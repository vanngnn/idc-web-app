import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { getLang } from "@/lib/i18n-server";
import { canEditStock, canViewStock, loadStock } from "@/lib/stockServer";
import { canByCode } from "@/lib/auth";

/** Everything a Kho & Vật tư page starts from; 404 without permission. */
export async function stockPage() {
  const u = await requireUser();
  if (!canViewStock(u)) notFound();
  const lang = await getLang(),
    vi = lang === "vi";
  return { stock: await loadStock(), lang, vi, l: (a: string, b: string) => (vi ? a : b), canEdit: canEditStock(u), canOpenJobs: canByCode(u, "DUNNAGE", "VIEW") };
}

export function StockSetup({ vi }: { vi: boolean }) {
  return (
    <p className="card">
      {vi
        ? "Kho vật tư chưa được cài đặt: các bảng dữ liệu mới chưa có trong cơ sở dữ liệu (npm run db:migrate)."
        : "Stock isn't set up yet: its new tables are not in the database (npm run db:migrate)."}
    </p>
  );
}
