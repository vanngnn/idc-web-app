import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { getLang } from "@/lib/i18n-server";
import { canApproveFinance } from "@/lib/financeServer";
import { todayIso } from "@/lib/format";
import { vendorAccount } from "@/lib/vendorAccountServer";
import { loadVendorCosts } from "@/lib/vendorCostsServer";
import { accountChoices } from "@/lib/books";
import { loadSlips } from "@/lib/vendorLedgerServer";
import { VendorPayment, type Payable } from "@/components/payable/VendorPayment";

export const metadata = { title: "Thanh toán Vendor" };

export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ only?: string }> }) {
  const u = await requireUser();
  const id = decodeURIComponent((await params).id);
  if (!canApproveFinance(u)) redirect("/payable");
  const vi = (await getLang()) === "vi",
    l = (a: string, b: string) => (vi ? a : b);
  const [v, { rows: costs }, slips] = await Promise.all([vendorAccount(u, vi, id), loadVendorCosts(u, vi), loadSlips()]);
  if (!v) notFound();
  if (!v.ready) redirect(v.href);
  const { a } = v;
  const rows: Payable[] = a.charges
    .filter((c) => c.left)
    .map((c) => {
      // the job behind a bill, when there is just one
      const own = costs.filter((r) => r.bill === c.key),
        one = own.length === 1 ? own[0] : undefined;
      return {
        key: c.key,
        date: c.date,
        ref: one?.ref ?? (c.ref || c.title),
        refHref: one ? (one.jobId ? "/jobs/" + one.jobId : "") : (c.href ?? ""),
        vessel: one ? one.vessel : [...new Set(own.map((r) => r.ref))].join(", "),
        what: c.entry ? [c.title, c.sub].filter(Boolean).join(": ") : (one?.what ?? (c.sub || c.title)),
        amount: c.amount,
        paid: c.paid,
        left: c.left,
      };
    })
    .sort((x, y) => x.date.localeCompare(y.date) || x.ref.localeCompare(y.ref));
  return (
    <section className="card mx-auto max-w-4xl space-y-5">
      <div className="muted">
        <Link className="link" href="/payable">{l("Phải trả", "Accounts payable")}</Link> / <Link className="link" href={v.href}>{v.code || v.label}</Link> / {l("Thanh toán", "Payment")}
      </div>
      <h1 className="h1">{l("Thanh toán Vendor", "Pay a vendor")}</h1>
      <VendorPayment vi={vi} vendor={{ id, name: v.name, code: v.code, label: v.label, href: v.href }} rows={rows} debt={a.left} today={todayIso()} only={(await searchParams).only} canAttach={slips !== null} accounts={await accountChoices()} />
    </section>
  );
}
