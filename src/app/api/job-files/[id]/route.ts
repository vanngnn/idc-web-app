import path from "node:path";
import { NextResponse, type NextRequest } from "next/server";
import { eq } from "drizzle-orm";
import { db, t } from "@/db";
import { getCurrentUser } from "@/lib/auth";
import { portfolio } from "@/lib/portfolio";
import { jobFolderDir } from "@/lib/financeServer";
import { serveFile } from "@/lib/serveFile";

/** A file from a job's document folders, for anyone who can see that job. */
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const u = await getCurrentUser();
  if (!u) return new NextResponse("Unauthorized", { status: 401 });
  const f = db.select().from(t.jobFiles).where(eq(t.jobFiles.id, (await params).id)).get();
  if (!f || f.deletedAt) return new NextResponse("Not found", { status: 404 });
  const job = portfolio(u).find((j) => j.id === f.jobId);
  if (!job) return new NextResponse("Forbidden", { status: 403 });
  return serveFile(path.join(jobFolderDir(job.code, f.folder), f.storedName), f.fileName, f.mime, req.nextUrl.searchParams.get("download") === "1");
}
