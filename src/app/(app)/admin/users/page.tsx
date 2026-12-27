import { asc } from "drizzle-orm";
import { db, t } from "@/db";
import { requireAdmin } from "@/lib/auth";
import { getLang, deptName } from "@/lib/i18n-server";
import { getDepartments } from "@/lib/data";
import { fmtStamp } from "@/lib/dates";
import { loadPosts } from "@/lib/peopleServer";
import { UserList } from "./UserList";

export const metadata = { title: "Người dùng" };

export default async function UsersPage() {
  const [me, lang, depts, users, access, posts] = await Promise.all([
    requireAdmin(),
    getLang(),
    getDepartments(),
    db.select().from(t.users).orderBy(asc(t.users.fullName)),
    db.select().from(t.departmentAccess),
    loadPosts(),
  ]);
  return (
    <UserList
      lang={lang}
      me={me.id}
      ready={!!posts}
      depts={depts.map((d) => ({ id: d.id, code: d.code, name: deptName(d, lang) }))}
      users={users.map((u) => {
        const post = posts?.find((p) => p.userId === u.id);
        return {
          id: u.id,
          username: u.username,
          fullName: u.fullName,
          email: u.email,
          role: u.role,
          active: u.active,
          lastLogin: fmtStamp(u.lastLoginAt),
          access: Object.fromEntries(access.filter((a) => a.userId === u.id).map((a) => [a.departmentId, a.level])),
          deptId: post?.departmentId ?? "",
          position: post?.position ?? "STAFF",
        };
      })}
    />
  );
}
