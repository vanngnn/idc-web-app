import Link from "next/link";
import { asc, eq, sql } from "drizzle-orm";
import { db, t } from "@/db";
import {
  requireUser,
  canEditOtherServices,
  canViewOtherServices,
} from "@/lib/auth";
import { getT } from "@/lib/i18n-server";
import { customerCodes, usedRefCodes } from "@/lib/refCodes";
import { parseYear } from "@/lib/config";
import { CustomerRowActions, CustomerToolbar } from "./CustomerUI";
import { createdIn, fmtDay, parseSort, sortByCreated } from "@/lib/dates";
import { CreatedFilters, FilterButtons, FilterField, filterGrid } from "@/components/CreatedFilters";

export const metadata = { title: "OTHER SERVICES" };

type SP = Promise<{ year?: string; q?: string; hidden?: string; from?: string; to?: string; sort?: string }>;

export default async function CustomersPage({
  searchParams,
}: {
  searchParams: SP;
}) {
  const user = await requireUser();
  const { t: tr, lang } = await getT();
  if (!canViewOtherServices(user))
    return <p className="error">{tr("c.noPermission")}</p>;
  const sp = await searchParams;
  const year = (await parseYear(sp.year));
  const q = (sp.q ?? "").trim().toLowerCase();
  const showHidden = sp.hidden === "1";
  const canEdit = canEditOtherServices(user);

  const vi = lang === "vi";
  const [refs, used] = await Promise.all([customerCodes(), usedRefCodes()]);
  const sort = parseSort(sp.sort);
  const filtered = (await db
      .select()
      .from(t.customers)
      .orderBy(
        sql`${t.customers.code} is null`,
        asc(t.customers.code),
        asc(t.customers.name),
      ))
    .filter((c) => c.id !== "pending-client")
    .filter((c) => showHidden || !c.hidden)
    .filter(
      (c) =>
        !q ||
        `${refs.get(c.id)?.code ?? ""} ${c.name} ${c.shortName}`.toLowerCase().includes(q),
    )
    .filter((c) => createdIn(c.createdAt, sp.from, sp.to));
  const rows = sortByCreated(filtered, sort, (c) => c.createdAt);

  const link = (id: string) => `/customers/${id}?year=${year}`;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="h1">{tr("cus.title")}</h1>
          <p className="muted">{vi ? "Danh sách khách hàng" : "Client directory"}</p>
        </div>
        <div className="flex items-center gap-1 text-sm">
          <Link className="chip" href={`/customers?year=${year - 1}`}>
            ← {year - 1}
          </Link>
          <Link className="chip" href={`/customers?year=${year + 1}`}>
            {year + 1} →
          </Link>
        </div>
      </div>

      <CustomerToolbar lang={lang} canEdit={canEdit} />

      <form method="get" className="card space-y-3">
        <input
          name="q"
          defaultValue={sp.q ?? ""}
          className="input"
          aria-label={vi ? "Tìm kiếm" : "Search"}
          placeholder={vi ? "Tìm tên khách hàng, mã…" : "Search client name, code…"}
        />
        <div className={filterGrid}>
          <CreatedFilters vi={vi} from={sp.from} to={sp.to} sort={sp.sort} added />
          <FilterField label={vi ? "Khách hàng đã ẩn" : "Hidden clients"}>
            <span className="input flex items-center gap-2">
              <input type="checkbox" name="hidden" value="1" defaultChecked={showHidden} />
              <span className="truncate">{vi ? "Hiện cả khách đã ẩn" : "Include hidden"}</span>
            </span>
          </FilterField>
          <input type="hidden" name="year" value={year} />
          <FilterButtons
            vi={vi}
            filterLabel={tr("c.filter")}
            resetHref={sp.q || sp.from || sp.to || sp.sort || sp.hidden ? "/customers" : undefined}
          />
        </div>
      </form>

      <div className="card overflow-x-auto p-0">
        <table className="table">
          <thead>
            <tr>
              <th className="w-12">#</th>
              <th>{tr("cus.name")}</th>
              <th>{tr("cus.code")}</th>
              <th>{vi ? "Ngày thêm" : "Date added"}</th>
              <th>{tr("c.notes")}</th>
              {canEdit && <th>{tr("c.actions")}</th>}
            </tr>
          </thead>
          <tbody>
            {rows.map((c, i) => (
              <tr key={c.id} className={c.hidden ? "opacity-50" : ""}>
                <td className="tabular-nums text-slate-500">{i + 1}</td>
                <td>
                  <Link className="link font-medium" href={link(c.id)}>
                    {c.name}
                  </Link>
                  {c.hidden && (
                    <span className="pill ml-2 bg-slate-200 dark:bg-slate-700">
                      {tr("cus.hiddenTag")}
                    </span>
                  )}
                </td>
                <td className="font-medium">{refs.get(c.id)?.code || "—"}</td>
                <td className="whitespace-nowrap tabular-nums">{fmtDay(c.createdAt)}</td>
                <td className="max-w-xs truncate">{c.note || "—"}</td>
                {canEdit && (
                  <td>
                    <CustomerRowActions lang={lang} customer={{ ...c, refCode: refs.get(c.id)?.code, refLocked: !!refs.get(c.id)?.saved && used.has(refs.get(c.id)!.code) }} />
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
