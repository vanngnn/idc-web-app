import Link from "next/link";
import { redirect } from "next/navigation";
import { db, t } from "@/db";
import { requireUser } from "@/lib/auth";
import { getLang } from "@/lib/i18n-server";
import { canApproveFinance } from "@/lib/financeServer";
import { loadReceivables } from "@/lib/accountsServer";
import { accountChoices } from "@/lib/books";
import { clientChoices } from "@/lib/payForms";
import { loadSlips } from "@/lib/vendorLedgerServer";
import { todayIso } from "@/lib/format";
import { RemittanceForm } from "@/components/finance/RemittanceForm";

export const metadata = { title: "Ghi nhận thanh toán" };

export default async function Page({ searchParams }: { searchParams: Promise<{ customer?: string; cur?: string; only?: string }> }) {
  const u = await requireUser();
  if (!canApproveFinance(u)) redirect("/receivable");
  const vi = (await getLang()) === "vi",
    l = (a: string, b: string) => (vi ? a : b);
  const sp = await searchParams;
  const [{ accounts, ready }, customers, slips] = await Promise.all([loadReceivables(u, vi), db.select().from(t.customers), loadSlips()]);
  if (!ready) redirect("/receivable");
  const clients = clientChoices(accounts, customers);
  return (
    <section className="card mx-auto max-w-4xl space-y-5">
      <div className="muted"><Link className="link" href="/receivable">{l("Phải thu", "Accounts receivable")}</Link> / {l("Ghi nhận thanh toán", "Record payment")}</div>
      <h1 className="h1">{l("Ghi nhận thanh toán", "Record payment")}</h1>
      <RemittanceForm vi={vi} clients={clients} start={{ client: clients.some((c) => c.id === sp.customer) ? sp.customer! : "", cur: sp.cur === "USD" || sp.cur === "VND" ? sp.cur : "", only: sp.only ?? "" }} today={todayIso()} canAttach={slips !== null} accounts={await accountChoices()} />
    </section>
  );
}
