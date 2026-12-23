import { NextResponse, type NextRequest } from "next/server";
import { eq } from "drizzle-orm";
import { db, t, first } from "@/db";
import { getCurrentUser } from "@/lib/auth";
import { portfolio } from "@/lib/portfolio";
import { BUCKETS, jobFileKey } from "@/lib/storage";
import { serveFile } from "@/lib/serveFile";

/** A file from a job's document folders, for anyone who can see that job. */
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const u = await getCurrentUser();
  if (!u) return new NextResponse("Unauthorized", { status: 401 });
  const f = (await first(db.select().from(t.jobFiles).where(eq(t.jobFiles.id, (await params).id))));
  if (!f || f.deletedAt) return new NextResponse("Not found", { status: 404 });
  const job = (await portfolio(u)).find((j) => j.id === f.jobId);
  if (!job) return new NextResponse("Forbidden", { status: 403 });
  return serveFile(BUCKETS.jobFiles, jobFileKey(job.code, f.folder, f.storedName), f.fileName, f.mime, req.nextUrl.searchParams.get("download") === "1");
}
