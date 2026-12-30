"use server";

import { and, eq, isNull } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { db, first, t } from "@/db";
import { audit } from "@/lib/audit";
import { canEditJobDept, requireUser } from "@/lib/auth";
import { getT } from "@/lib/i18n-server";
import { OWN_FOLDER, folderPref, jobFolders } from "@/lib/jobFolders";
import { portfolio } from "@/lib/portfolio";

type Result = { ok?: boolean; error?: string };

async function editable(jobId: string) {
  const u = await requireUser(),
    { lang } = await getT(),
    job = (await portfolio(u)).find((j) => j.id === jobId);
  return { u, vi: lang === "vi", job: job && canEditJobDept(u, job.departmentId) ? job : null };
}
const same = (s: string) => s.normalize("NFC").toLowerCase();

/** "+ Tạo thư mục": one more document folder in this job only. */
export async function createJobFolder(jobId: string, name: string): Promise<Result> {
  const { u, vi, job } = await editable(jobId);
  if (!job) return { error: vi ? "Không có quyền sửa hồ sơ này" : "You can't edit this job" };
  const n = String(name).normalize("NFC").replace(/\s+/g, " ").trim();
  if (!n) return { error: vi ? "Nhập tên thư mục" : "Enter a folder name" };
  if (n.length > 80) return { error: vi ? "Tên thư mục tối đa 80 ký tự" : "Folder names can have up to 80 characters" };
  const out = await db.transaction(async (): Promise<Result> => {
    if ((await jobFolders(job)).some(([, a, b]) => same(a) === same(n) || same(b) === same(n))) return { error: vi ? `Thư mục “${n}” đã có` : `There is already a folder “${n}”` };
    const key = OWN_FOLDER + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    await db.insert(t.preferences).values({ key: folderPref(job.id, key), value: n });
    await audit(u.id, "document.folder", "Job", `${job.code} / + ${n}`, job.id);
    return { ok: true };
  });
  if (out.ok) revalidatePath(`/jobs/${job.id}`);
  return out;
}

/** Only an added folder, and only while it is empty. */
export async function deleteJobFolder(jobId: string, key: string): Promise<Result> {
  const { u, vi, job } = await editable(jobId);
  if (!job) return { error: vi ? "Không có quyền sửa hồ sơ này" : "You can't edit this job" };
  if (!String(key).startsWith(OWN_FOLDER)) return { error: vi ? "Không xóa được thư mục có sẵn" : "Built-in folders can't be deleted" };
  const out = await db.transaction(async (): Promise<Result> => {
    if (await first(db.select({ id: t.jobFiles.id }).from(t.jobFiles).where(and(eq(t.jobFiles.jobId, job.id), eq(t.jobFiles.folder, key), isNull(t.jobFiles.deletedAt))))) return { error: vi ? "Thư mục còn tệp nên không xóa được" : "The folder still holds files, so it can't be deleted" };
    const pref = folderPref(job.id, key),
      row = await first(db.select().from(t.preferences).where(eq(t.preferences.key, pref)));
    if (!row) return { ok: true };
    await db.delete(t.preferences).where(eq(t.preferences.key, pref));
    await audit(u.id, "document.folder", "Job", `${job.code} / − ${row.value}`, job.id);
    return { ok: true };
  });
  if (out.ok) revalidatePath(`/jobs/${job.id}`);
  return out;
}
