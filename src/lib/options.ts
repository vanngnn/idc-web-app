import "server-only";
import { desc } from "drizzle-orm";
import { db, t } from "@/db";
import type { Lang } from "./i18n";
import { deptName } from "./i18n-server";
import { canViewDept, canEditJobDept, type CurrentUser } from "./auth";
import { getActiveUsers, getCustomersForSelect, getDepartments } from "./data";

/** Dropdown data for the job and task forms. */
export async function formOptions(user: CurrentUser, lang: Lang) {
  const departments = (await getDepartments()).map((d) => ({
    id: d.id,
    code: d.code,
    name: deptName(d, lang),
    editable: canEditJobDept(user, d.id),
  }));
  const users = (await getActiveUsers()).map((u) => ({
    id: u.id,
    name: `${u.fullName} (${u.username})`,
  }));
  const customers = (await getCustomersForSelect());
  const jobs = (await db
      .select({
        id: t.jobs.id,
        code: t.jobs.code,
        title: t.jobs.title,
        departmentId: t.jobs.departmentId,
        status: t.jobs.status,
      })
      .from(t.jobs)
      .orderBy(desc(t.jobs.createdAt)))
    .filter((j) => canViewDept(user, j.departmentId))
    .map((j) => ({
      id: j.id,
      cancelled: j.status === "CANCELLED",
      departmentId: j.departmentId,
      name: `${j.code} — ${j.title}`,
    }));
  return { departments, users, customers, jobs };
}
