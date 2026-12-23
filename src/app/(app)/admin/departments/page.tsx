import { sql } from "drizzle-orm";
import { db, t } from "@/db";
import { requireAdmin } from "@/lib/auth";
import { getT } from "@/lib/i18n-server";
import { getDepartments } from "@/lib/data";
import { renameDepartment } from "./actions";

export const metadata = { title: "Departments" };

export default async function DepartmentsPage() {
  await requireAdmin();
  const { t: tr } = await getT();
  const counts = new Map(
    (await db
            .select({ d: t.departmentAccess.departmentId, n: sql<number>`count(*)::int` })
            .from(t.departmentAccess)
            .groupBy(t.departmentAccess.departmentId))
      .map((r) => [r.d, r.n]),
  );
  return (
    <div className="space-y-4">
      <div>
        <h1 className="h1">{tr("dep.title")}</h1>
        <p className="muted">{tr("dep.subtitle")}</p>
      </div>
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {(await getDepartments()).map((d) => (
          <form key={d.id} action={renameDepartment} className="card space-y-3">
            <input type="hidden" name="id" value={d.id} />
            <div className="flex items-center justify-between">
              <div>
                <div className="text-xs font-semibold uppercase text-slate-500">
                  {tr("dep.code")}
                </div>
                <div className="font-mono font-semibold">{d.code}</div>
              </div>
              <span className="muted">
                {counts.get(d.id) ?? 0} {tr("dep.members")}
              </span>
            </div>
            <div>
              <label className="label">{tr("dep.nameVi")}</label>
              <input
                name="nameVi"
                defaultValue={d.nameVi}
                className="input"
                required
              />
            </div>
            <div>
              <label className="label">{tr("dep.nameEn")}</label>
              <input
                name="nameEn"
                defaultValue={d.nameEn}
                className="input"
                required
              />
            </div>
            <button className="btn-primary">{tr("c.save")}</button>
          </form>
        ))}
      </div>
    </div>
  );
}
