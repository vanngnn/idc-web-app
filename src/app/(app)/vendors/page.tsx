import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { getLang } from "@/lib/i18n-server";
import { canEditVendors, canViewVendors, loadVendors } from "@/lib/vendorServer";
import { VendorList } from "@/components/vendors/VendorList";
import { VendorSetup } from "@/components/vendors/VendorSetup";

export default async function Page() {
  const u = await requireUser();
  if (!canViewVendors(u)) notFound();
  const lang = await getLang(),
    all = await loadVendors();
  if (!all) return <VendorSetup vi={lang === "vi"} />;
  // bank details stay on the server: the list doesn't show them
  return <VendorList lang={lang} vendors={all.map((v) => ({ ...v, bankName: null, bankAccount: null, bankHolder: null }))} canEdit={canEditVendors(u)} />;
}
