import { NextResponse, type NextRequest } from "next/server";
import { eq } from "drizzle-orm";
import { db, t, first } from "@/db";
import { canByCode, canEditJobDept, getCurrentUser } from "@/lib/auth";
import { PRIVATE_FOLDERS } from "@/lib/crew";
import { portfolio } from "@/lib/portfolio";
import { BUCKETS, TRIP_ACCOUNT_FOLDER, TRIP_DOCS_FOLDER, jobFileKey } from "@/lib/storage";
import { serveFile } from "@/lib/serveFile";

/** A file from a job's document folders, for anyone who can see that job. Passports and crew lists need the right to edit it. */
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const u = await getCurrentUser();
  if (!u) return new NextResponse("Unauthorized", { status: 401 });
  const f = (await first(db.select().from(t.jobFiles).where(eq(t.jobFiles.id, (await params).id))));
  if (!f || f.deletedAt) return new NextResponse("Not found", { status: 404 });
  const job = (await portfolio(u)).find((j) => j.id === f.jobId);
  const trip = f.folder === TRIP_ACCOUNT_FOLDER || f.folder === TRIP_DOCS_FOLDER;
  const hidden = job?.service === "CC" && PRIVATE_FOLDERS.includes(f.folder) && !canEditJobDept(u, job.departmentId);
  if (!job || hidden || (trip && !canByCode(u, "AGENCY", "VIEW"))) return new NextResponse("Forbidden", { status: 403 });
  return serveFile(BUCKETS.jobFiles, jobFileKey(job.code, f.folder, f.storedName), f.fileName, f.mime, req.nextUrl.searchParams.get("download") === "1");
}
