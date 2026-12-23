import "server-only";
import { db, t } from "@/db";

export async function audit(
  actorId: string | null,
  action: string,
  entityType: string,
  detail?: string | null,
  entityId?: string | null,
) {
  await db.insert(t.auditLogs)
        .values({
          actorId,
          action,
          entityType,
          detail: detail ?? null,
          entityId: entityId ?? null,
        });
}

/** "field: old -> new; field2: old -> new" for fields that changed. */
export function diff<T extends Record<string, unknown>>(
  before: T,
  after: Partial<T>,
  fields: (keyof T)[],
) {
  const parts: string[] = [];
  for (const f of fields) {
    if (!(f in after)) continue;
    const a = before[f] ?? null;
    const b = after[f] ?? null;
    if (String(a ?? "") !== String(b ?? ""))
      parts.push(`${String(f)}: ${a ?? "-"} -> ${b ?? "-"}`);
  }
  return parts.join("; ");
}
