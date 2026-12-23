import "server-only";
import { db, t } from "@/db";
import { eq } from "drizzle-orm";
function preference(key: string) {
  return db.select().from(t.preferences).where(eq(t.preferences.key, key)).get()
    ?.value;
}
export function agencyPics() {
  return (
    preference("pics") ||
    process.env.AGY_PICS ||
    "Dũng,Trung,Khôi,Bách,Trọng"
  )
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}
export function defaultYear() {
  const y = Number(preference("year") || process.env.DEFAULT_YEAR);
  return Number.isInteger(y) && y > 2000 && y < 2100
    ? y
    : new Date().getFullYear();
}
export function parseYear(v: string | string[] | undefined) {
  const n = Number(Array.isArray(v) ? v[0] : v);
  return Number.isInteger(n) && n > 2000 && n < 2100 ? n : defaultYear();
}
