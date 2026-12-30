import "server-only";
import { like } from "drizzle-orm";
import { db, t } from "@/db";
import { foldersFor } from "./docFolders";

/** Folders people add to one job: preferences "folder:<job id>:<folder key>" → name. */
export const folderPref = (jobId: string, key = "") => `folder:${jobId}:${key}`;
/** Start of an added folder's key; the built-in ones never have it. */
export const OWN_FOLDER = "own-";

/** [key, Vietnamese name, English name]: the service's folders, then the added ones in the order they were made. */
export async function jobFolders(job: { id: string; service: string | null }): Promise<[string, string, string][]> {
  const prefix = folderPref(job.id),
    rows = await db.select().from(t.preferences).where(like(t.preferences.key, prefix + "%"));
  return [
    ...foldersFor(job.service),
    ...rows.map((r): [string, string, string] => [r.key.slice(prefix.length), r.value, r.value]).sort((a, b) => a[0].localeCompare(b[0])),
  ];
}
