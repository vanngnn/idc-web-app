import Link from "next/link";
import { and, asc, desc, eq, ilike, like, or } from "drizzle-orm";
import { db, t } from "@/db";
import { requireUser, canByCode } from "@/lib/auth";
import { getT } from "@/lib/i18n-server";
import { agencyPics, parseYear } from "@/lib/config";
import { balanceOf, type AgyRow } from "@/lib/agy";
import { agyYearDir } from "@/lib/folders";
import { AgyView } from "./AgyView";

export const metadata = { title: "AGY" };

type SP = Promise<{ year?: string; q?: string; month?: string; bal?: string }>;

export default async function AgyPage({ searchParams }: { searchParams: SP }) {
  const user = await requireUser();
  const { t: tr, lang } = await getT();
  if (!canByCode(user, "AGENCY", "VIEW"))
    return <p className="error">{tr("c.noPermission")}</p>;

  const sp = await searchParams;
  const year = (await parseYear(sp.year));
  const q = (sp.q ?? "").trim();
  const month = (sp.month ?? "").trim(); // YYYY-MM
  const onlyBalance = sp.bal === "1";

  const conds = [eq(t.agencyCalls.year, year)];
  if (q) {
    const p = `%${q}%`;
    conds.push(
      or(
        ilike(t.agencyCalls.ref, p),
        ilike(t.agencyCalls.vesselName, p),
        ilike(t.agencyCalls.owner, p),
        ilike(t.agencyCalls.port, p),
        ilike(t.agencyCalls.broker, p),
      )!,
    );
  }
  if (/^\d{4}-\d{2}$/.test(month))
    conds.push(like(t.agencyCalls.arrivalDate, `${month}%`));

  const all = (await db
      .select()
      .from(t.agencyCalls)
      .where(and(...conds))
      .orderBy(desc(t.agencyCalls.ref), asc(t.agencyCalls.createdAt))) as unknown as AgyRow[];

  const hasBalance = (r: AgyRow) => {
    const b = balanceOf(r);
    return b !== null && Math.abs(b) > 0.004;
  };
  const balanceCount = all.filter(hasBalance).length;
  const rows = onlyBalance ? all.filter(hasBalance) : all;

  const yearDir = agyYearDir(year);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="h1">
          {tr("agy.title")} {year}
        </h1>
        <div className="flex items-center gap-1 text-sm">
          <Link className="chip" href={`/agy?year=${year - 1}`}>
            ← {year - 1}
          </Link>
          <Link className="chip" href={`/agy?year=${year + 1}`}>
            {year + 1} →
          </Link>
        </div>
      </div>

      <AgyView
        lang={lang}
        year={year}
        rows={rows}
        canEdit={canByCode(user, "AGENCY", "FULL")}
        pics={(await agencyPics())}
        yearDir={yearDir}
        filters={{ q, month, onlyBalance, balanceCount }}
      />
    </div>
  );
}
