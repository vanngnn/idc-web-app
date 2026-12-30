import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { getLang } from "@/lib/i18n-server";
import { canApproveFinance } from "@/lib/financeServer";
import { accountHref, cash, debtsOf, stillFree } from "@/lib/accounts";
import { loadPayables, loadReceivables } from "@/lib/accountsServer";
import { loadSlips } from "@/lib/vendorLedgerServer";
import { fmtDate } from "@/lib/format";
import { AllocateForm } from "@/components/finance/RemittanceForm";

export const metadata = { title: "Phân bổ vào Ref" };

/** Gives a client's or a vendor's payment that has no Ref to Refs. */
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const u = await requireUser();
  if (!canApproveFinance(u)) redirect("/transactions");
  const vi = (await getLang()) === "vi",
    l = (a: string, b: string) => (vi ? a : b),
    id = (await params).id;
  const [IN, OUT, slips] = await Promise.all([loadReceivables(u, vi), loadPayables(u, vi), loadSlips()]);
  const own = (list: typeof IN.accounts) => list.find((a) => a.paid.some((p) => p.id === id && stillFree(a, p) > 0));
  const client = own(IN.accounts),
    a = client ?? own(OUT.accounts);
  if (!a) notFound();
  const p = a.paid.find((x) => x.id === id)!,
    back = client ? accountHref(a) : "/payable/" + encodeURIComponent(a.id);
  return (
    <section className="card mx-auto max-w-4xl space-y-5">
      <div className="muted"><Link className="link" href={client ? "/receivable" : "/payable"}>{client ? l("Phải thu", "Accounts receivable") : l("Phải trả", "Accounts payable")}</Link> / <Link className="link" href={back}>{a.short || a.name}</Link> / {l("Phân bổ", "Allocate")}</div>
      <div><h1 className="h1">{l("Phân bổ vào Ref", "Give to Refs")}</h1><p className="muted mt-1">{[slips?.get(p.batch), fmtDate(p.date), cash(p.amount, a.currency), p.reference].filter(Boolean).join(" · ")}</p></div>
      <AllocateForm vi={vi} id={id} side={client ? "IN" : "OUT"} cur={a.currency} amount={stillFree(a, p)} debts={debtsOf(a)} back={back} />
    </section>
  );
}
