import { desc, eq } from "drizzle-orm";
import { db, t } from "@/db";
import { requireAdmin } from "@/lib/auth";
import { getT } from "@/lib/i18n-server";
import { fmtDateTimeSec } from "@/lib/format";

export const metadata = { title: "Activity log" };

export default async function AuditLogPage() {
  await requireAdmin();
  const { t: tr } = await getT();
  const rows = (await db
      .select({
        id: t.auditLogs.id,
        createdAt: t.auditLogs.createdAt,
        action: t.auditLogs.action,
        entityType: t.auditLogs.entityType,
        detail: t.auditLogs.detail,
        fullName: t.users.fullName,
        username: t.users.username,
      })
      .from(t.auditLogs)
      .leftJoin(t.users, eq(t.auditLogs.actorId, t.users.id))
      .orderBy(desc(t.auditLogs.createdAt))
      .limit(200));

  return (
    <div className="space-y-4">
      <div>
        <h1 className="h1">{tr("aud.title")}</h1>
        <p className="muted">{tr("aud.subtitle")}</p>
      </div>
      <div className="card overflow-x-auto p-0">
        <table className="table">
          <thead>
            <tr>
              <th>{tr("aud.time")}</th>
              <th>{tr("aud.actor")}</th>
              <th>{tr("aud.action")}</th>
              <th>{tr("aud.entity")}</th>
              <th>{tr("aud.detail")}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id}>
                <td className="whitespace-nowrap tabular-nums">
                  {fmtDateTimeSec(r.createdAt)}
                </td>
                <td className="whitespace-nowrap">
                  {r.username
                    ? `${r.fullName} (${r.username})`
                    : tr("c.system")}
                </td>
                <td className="font-mono text-xs">{r.action}</td>
                <td>{r.entityType}</td>
                <td className="max-w-xl break-words">{r.detail}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
