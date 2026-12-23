import { NextResponse, type NextRequest } from "next/server";
import { eq } from "drizzle-orm";
import { db, t, first } from "@/db";
import { canByCode, getCurrentUser } from "@/lib/auth";
import { tripAccountName } from "@/lib/agy";
import { BUCKETS, TRIP_ACCOUNT_FOLDER, jobFileKey } from "@/lib/storage";
import { serveFile } from "@/lib/serveFile";

/** A voyage's Trip Account PDF, for anyone who can view the AGY page. */
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const u = await getCurrentUser();
  if (!u) return new NextResponse("Unauthorized", { status: 401 });
  if (!canByCode(u, "AGENCY", "VIEW")) return new NextResponse("Forbidden", { status: 403 });
  const v = await first(db.select().from(t.agencyCalls).where(eq(t.agencyCalls.id, (await params).id)));
  if (!v?.tripAccountPdf) return new NextResponse("Not found", { status: 404 });
  return serveFile(
    BUCKETS.jobFiles,
    jobFileKey(v.ref, TRIP_ACCOUNT_FOLDER, v.tripAccountPdf),
    tripAccountName(v),
    "application/pdf",
    req.nextUrl.searchParams.get("download") === "1",
  );
}
