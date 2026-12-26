import { NextResponse, type NextRequest } from "next/server";
import { eq } from "drizzle-orm";
import { db, t, first } from "@/db";
import { getCurrentUser } from "@/lib/auth";
import { canViewVendors } from "@/lib/vendorServer";
import { BUCKETS, receiptKey } from "@/lib/storage";
import { serveFile } from "@/lib/serveFile";

/** A document in a supplier's profile, for anyone who can see suppliers. */
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const u = await getCurrentUser();
  if (!u) return new NextResponse("Unauthorized", { status: 401 });
  if (!canViewVendors(u)) return new NextResponse("Forbidden", { status: 403 });
  const f = await first(db.select().from(t.vendorFiles).where(eq(t.vendorFiles.id, (await params).id)));
  if (!f || f.deletedAt) return new NextResponse("Not found", { status: 404 });
  return serveFile(BUCKETS.receipts, receiptKey(f.sha256, f.fileName), f.fileName, f.mime, req.nextUrl.searchParams.get("download") === "1");
}
