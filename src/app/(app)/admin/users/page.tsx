import { asc } from "drizzle-orm";
import { db, t } from "@/db";
import { requireAdmin } from "@/lib/auth";
import { getT, deptName } from "@/lib/i18n-server";
import { getDepartments } from "@/lib/data";
import { fmtDateTime } from "@/lib/format";
import { UserButtons, AddUserButton } from "./UserForms";

export const metadata = { title: "Users" };

export default async function UsersPage() {
  const me = await requireAdmin();
  const { t: tr, lang } = await getT();
  const depts = (await getDepartments()).map((d) => ({
    id: d.id,
    code: d.code,
    name: deptName(d, lang),
  }));
  const users = (await db.select().from(t.users).orderBy(asc(t.users.fullName)));
  const access = (await db.select().from(t.departmentAccess));

  const accessFor = (userId: string) =>
    Object.fromEntries(
      access
        .filter((a) => a.userId === userId)
        .map((a) => [a.departmentId, a.level]),
    );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="h1">{tr("usr.title")}</h1>
          <p className="muted">{tr("usr.subtitle")}</p>
        </div>
        <AddUserButton lang={lang} depts={depts} />
      </div>
      <div className="card overflow-x-auto p-0">
        <table className="table">
          <thead>
            <tr>
              <th>{tr("usr.fullName")}</th>
              <th>{tr("usr.username")}</th>
              <th>{tr("usr.email")}</th>
              <th>{tr("usr.role")}</th>
              <th>{tr("usr.access")}</th>
              <th>{tr("usr.lastLogin")}</th>
              <th>{tr("usr.status")}</th>
              <th>{tr("c.actions")}</th>
            </tr>
          </thead>
          <tbody>
            {users.map((u) => {
              const acc = accessFor(u.id);
              const summary =
                u.role === "ADMIN"
                  ? tr("usr.allDepts")
                  : depts
                      .filter((d) => acc[d.id])
                      .map(
                        (d) =>
                          `${d.name}${acc[d.id] === "VIEW" ? ` (${tr("lvl.VIEW")})` : ""}`,
                      )
                      .join(", ") || tr("lvl.NONE");
              return (
                <tr key={u.id} className={u.active ? "" : "opacity-50"}>
                  <td className="font-medium">{u.fullName}</td>
                  <td>{u.username}</td>
                  <td>{u.email}</td>
                  <td>{tr(`role.${u.role}`)}</td>
                  <td className="max-w-xs">{summary}</td>
                  <td className="whitespace-nowrap">
                    {fmtDateTime(u.lastLoginAt)}
                  </td>
                  <td>{u.active ? tr("usr.active") : tr("usr.inactive")}</td>
                  <td>
                    <UserButtons
                      lang={lang}
                      depts={depts}
                      isSelf={u.id === me.id}
                      user={{
                        id: u.id,
                        username: u.username,
                        fullName: u.fullName,
                        email: u.email,
                        role: u.role,
                        active: u.active,
                        access: acc,
                      }}
                    />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
