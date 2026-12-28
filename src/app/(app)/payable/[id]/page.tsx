import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { getLang } from "@/lib/i18n-server";
import { seesAllFinance } from "@/lib/financeServer";
import { loadVendors } from "@/lib/vendorServer";
import { AccountPage, type AccountQuery } from "@/components/finance/AccountPage";

export const metadata = { title: "Phải trả" };

export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<AccountQuery> }) {
  const u = await requireUser();
  if (!seesAllFinance(u)) redirect("/dashboard");
  const id = decodeURIComponent((await params).id);
  const v = (await loadVendors())?.find((x) => x.id === id);
  return <AccountPage side="OUT" id={id} u={u} lang={await getLang()} sp={await searchParams} partner={v && { name: v.name, profile: "/vendors/" + v.id }} />;
}
