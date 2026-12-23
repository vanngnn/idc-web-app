import { eq } from "drizzle-orm";
import { db, t, first } from "@/db";
import { fmtStamp } from "@/lib/dates";

/** Exact creation time + creator, last update and completion, for a record's detail page. */
export async function RecordStamp({
  vi,
  createdAt,
  createdById,
  updatedAt,
  completedAt,
  added,
}: {
  vi: boolean;
  createdAt: Date;
  createdById: string | null;
  updatedAt: Date | null;
  completedAt?: Date | null;
  /** customers use "Ngày thêm" */
  added?: boolean;
}) {
  const creator = createdById
    ? (await first(db.select({ n: t.users.fullName }).from(t.users).where(eq(t.users.id, createdById))))?.n
    : null;
  const items: [string, string][] = [
    [
      added ? (vi ? "Ngày thêm" : "Date added") : vi ? "Ngày tạo" : "Date created",
      fmtStamp(createdAt) + (creator ? ` · ${creator}` : ` · ${vi ? "không rõ người tạo" : "creator unknown"}`),
    ],
    [vi ? "Cập nhật lần cuối" : "Last updated", updatedAt ? fmtStamp(updatedAt) : "—"],
  ];
  if (completedAt !== undefined) items.push([vi ? "Ngày hoàn thành" : "Completed", completedAt ? fmtStamp(completedAt) : "—"]);
  return (
    <dl className="flex flex-wrap gap-x-6 gap-y-1 text-xs text-slate-500">
      {items.map(([k, v]) => (
        <div key={k} className="flex gap-1">
          <dt>{k}:</dt>
          <dd className="font-medium text-slate-700 dark:text-slate-300">{v}</dd>
        </div>
      ))}
    </dl>
  );
}
