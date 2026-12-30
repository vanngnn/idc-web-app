import { seesAllFinance } from "@/lib/financeServer";
import { RecordStamp } from "@/components/RecordStamp";
import { portfolio } from "@/lib/portfolio";
import { label } from "@/lib/workspace";
import Link from "next/link";
import { notFound } from "next/navigation";
import { and, asc, eq } from "drizzle-orm";
import { db, t, first } from "@/db";
import {
  requireUser,
  canEditOtherServices,
  canViewOtherServices,
} from "@/lib/auth";
import { getT } from "@/lib/i18n-server";
import { customerCodes, usedRefCodes } from "@/lib/refCodes";
import { parseYear } from "@/lib/config";
import { CustomerDetail } from "../CustomerUI";

export default async function CustomerPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ year?: string }>;
}) {
  const user = await requireUser();
  const { t: tr, lang } = await getT();
  if (!canViewOtherServices(user))
    return <p className="error">{tr("c.noPermission")}</p>;
  const { id } = await params;
  const year = (await parseYear((await searchParams).year));
  const c = (await first(db.select().from(t.customers).where(eq(t.customers.id, id))));
  if (!c) notFound();
  const known = (await customerCodes()).get(id),
    refCode = known?.code;

  const jobs = (await portfolio(user)).filter((j) => j.customerId === id);
  const trips = (await db
      .select({
        id: t.customerTrips.id,
        ref: t.customerTrips.ref,
        service: t.customerTrips.service,
        vessel: t.customerTrips.vessel,
        folderName: t.customerTrips.folderName,
      })
      .from(t.customerTrips)
      .where(
        and(eq(t.customerTrips.customerId, id), eq(t.customerTrips.year, year)),
      )
      .orderBy(asc(t.customerTrips.ref)));

  return (
    <div className="space-y-4">
      <Link className="link text-sm" href={`/customers?year=${year}`}>
        {tr("c.back")}
      </Link>
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h1 className="h1">{c.name}</h1>
          <p className="muted">
            {[refCode, c.shortName !== c.name && c.shortName, year].filter(Boolean).join(" · ")}
          </p>
          <div className="mt-1">
            <RecordStamp
              vi={lang === "vi"}
              createdAt={c.createdAt}
              createdById={c.createdById}
              updatedAt={c.updatedAt}
              added
            />
          </div>
        </div>
        <div className="flex items-center gap-1 text-sm">
          <Link className="btn mr-2" href={`/client-services/${known?.saved ? refCode : id}`}>{label(lang, "client-services")}</Link>
          {seesAllFinance(user) && (
            <Link className="btn mr-2" href={`/receivable/${id}`}>{lang === "vi" ? "Xem công nợ" : "Open account"}</Link>
          )}
          <Link className="chip" href={`/customers/${id}?year=${year - 1}`}>
            ← {year - 1}
          </Link>
          <Link className="chip" href={`/customers/${id}?year=${year + 1}`}>
            {year + 1} →
          </Link>
        </div>
      </div>
      <section className="card stack">
        <div>
          {tr("contact")} · {c.contact || "—"} <br />
          {tr("address")} · {c.address || "—"}
        </div>
        <h2 className="section-title">
          {label(lang, "jobs")} · {jobs.length}
        </h2>
        {jobs.map((j) => (
          <div className="row" key={j.id}>
            <Link className="link" href={"/jobs/" + j.id}>
              {j.code} · {j.title}
            </Link>
            <Link className="link" href={"/jobs/" + j.id + "?tab=documents"}>
              {label(lang, "documents")} ↗
            </Link>
          </div>
        ))}
      </section>
      <CustomerDetail
        lang={lang}
        customer={{ ...c, refCode, refLocked: !!refCode && !!known?.saved && (await usedRefCodes()).has(refCode) }}
        trips={trips}
        canEdit={canEditOtherServices(user)}
      />
    </div>
  );
}
