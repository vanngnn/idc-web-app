import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { getLang } from "@/lib/i18n-server";
import { seesAllFinance } from "@/lib/financeServer";
import { VendorAccount } from "@/components/payable/VendorAccount";

export const metadata = { title: "Phải trả Vendor" };

export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ tab?: string; from?: string; to?: string }> }) {
  const u = await requireUser();
  if (!seesAllFinance(u)) redirect("/dashboard");
  return <VendorAccount id={decodeURIComponent((await params).id)} u={u} lang={await getLang()} sp={await searchParams} />;
}
