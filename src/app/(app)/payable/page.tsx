import Link from "next/link";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { getLang } from "@/lib/i18n-server";
import { canApproveFinance, seesAllFinance } from "@/lib/financeServer";
import { todayIso } from "@/lib/format";
import { readFilter } from "@/lib/vendorCosts";
import { loadVendorCosts } from "@/lib/vendorCostsServer";
import { billFormData } from "@/lib/vendorFormData";
import { NotReady, good, owed } from "@/components/finance/kit";
import { VendorList } from "@/components/payable/VendorList";
import { VendorRegister } from "@/components/payable/VendorRegister";
import { MoneyCards, VendorHeader } from "@/components/payable/VendorTabs";

export const metadata = { title: "Phải trả Vendor" };

/** Tổng hợp by vendor, and every vendor cost line by line. */
export default async function Payable({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const u = await requireUser();
  if (!seesAllFinance(u)) redirect("/dashboard");
  const lang = await getLang(),
    vi = lang === "vi",
    l = (a: string, b: string) => (vi ? a : b);
  const sp = await searchParams;
  // where older links point
  if (sp.tab === "staff") redirect("/payable/staff");
  if (sp.tab === "bills") redirect("/payable?tab=costs");
  if (sp.tab === "payments") redirect("/transactions");
  if (sp.tab === "costs") {
    const { rows, ready } = await loadVendorCosts(u, vi),
      today = todayIso();
    return (
      <section className="card space-y-5">
        <VendorHeader vi={vi} at="costs" />
        {!ready && <NotReady vi={vi} />}
        <VendorRegister vi={vi} rows={rows} start={readFilter(sp, today)} today={today} form={canApproveFinance(u) ? await billFormData(u, lang) : null} />
      </section>
    );
  }
  const { balances, ready, waiting } = await loadVendorCosts(u, vi);
  const sum = (k: "total" | "paid" | "left") => balances.reduce((n, v) => n + v[k], 0);
  return (
    <section className="card space-y-5">
      <VendorHeader vi={vi} at="balances" />
      {!ready && <NotReady vi={vi} />}
      <MoneyCards items={[[l("Tổng phát sinh", "Total charged"), sum("total")], [l("Đã thanh toán", "Paid"), sum("paid"), good], [l("Còn phải trả", "Still to pay"), sum("left"), owed.OUT]]} />
      {waiting > 0 && <p className="notice">{l(`${waiting} chi phí vendor đang chờ duyệt, chưa tính vào đây.`, `${waiting} vendor costs are waiting for approval and not counted here.`)} <Link className="underline" href="/payable?tab=costs&from=all&state=PENDING">{l("Xem", "Show")}</Link></p>}
      <VendorList vi={vi} list={balances} />
    </section>
  );
}
