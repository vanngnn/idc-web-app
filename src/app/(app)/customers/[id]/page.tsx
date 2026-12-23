import { RecordStamp } from "@/components/RecordStamp";
import { portfolio, financeAccess, totals, money } from "@/lib/portfolio";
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
import { parseYear } from "@/lib/config";
import { customerFolderName, customerRel } from "@/lib/folders";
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

  const jobs = (await portfolio(user)).filter((j) => j.customerId === id);
  const rows = (await db
      .select()
      .from(t.records))
    .filter(
      (r) =>
        r.customerId === id && r.jobId && jobs.some((j) => j.id === r.jobId),
    );
  const sum = totals(rows);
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
          <h1 className="h1">{c.code ? `${c.code}. ${c.name}` : c.name}</h1>
          <p className="muted">
            {c.shortName} · {year}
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
        {financeAccess(user) && (
          <>
            <p>
              {label(lang, "receivable")} · {money(sum.receivable)}
            </p>
            {rows
              .filter((r) => ["invoice", "receipt"].includes(r.kind))
              .map((r) => (
                <Link
                  key={r.id}
                  className="link block"
                  href={"/jobs/" + r.jobId + "?tab=finance"}
                >
                  {label(
                    lang,
                    r.kind === "invoice" ? "invoices" : "transactions",
                  )}{" "}
                  · {r.title} · {money(r.amount || 0)}
                </Link>
              ))}
          </>
        )}
      </section>
      <CustomerDetail
        lang={lang}
        year={year}
        customer={c}
        trips={trips}
        canEdit={canEditOtherServices(user)}
        folderRel={customerRel(
          year,
          c.folderName ?? customerFolderName(c.code, c.name),
        )}
      />
    </div>
  );
}
