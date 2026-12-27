import { NextResponse, type NextRequest } from "next/server";
import { eq } from "drizzle-orm";
import { db, t } from "@/db";
import { getCurrentUser } from "@/lib/auth";
import { loadBank, openTrip, tripFiles } from "@/lib/tripServer";
import { buildTripPdf } from "@/lib/tripPdf";

/** Preview of a Trip Account that isn't approved yet, marked DRAFT. */
export async function GET(_req: NextRequest, { params }: { params: Promise<{ jobId: string }> }) {
  const u = await getCurrentUser();
  if (!u) return new NextResponse("Unauthorized", { status: 401 });
  const o = await openTrip(u, (await params).jobId);
  if (!o || o === "missing") return new NextResponse("Not found", { status: 404 });
  const [bank, files, preparer] = await Promise.all([loadBank(), tripFiles(o), db.select({ name: t.users.fullName }).from(t.users).where(eq(t.users.id, o.row?.preparedById ?? ""))]);
  if (!files) return new NextResponse("A document could not be read from storage", { status: 502 });
  const pdf = await buildTripPdf({ data: o.data, job: o.job, bank, preparedBy: preparer[0]?.name ?? "", approvedBy: "", files, draft: true });
  return new NextResponse(new Uint8Array(pdf), {
    headers: { "Content-Type": "application/pdf", "Content-Disposition": `inline; filename="${o.j.code.replace(/[^\w-]/g, "_")}-DRAFT.pdf"`, "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" },
  });
}
