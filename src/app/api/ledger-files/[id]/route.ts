import { NextResponse, type NextRequest } from "next/server";
import { eq } from "drizzle-orm";
import { db, t, first } from "@/db";
import { getCurrentUser } from "@/lib/auth";
import { canApproveFinance, seesAllFinance } from "@/lib/financeServer";
import { loadPayrollBooks } from "@/lib/payrollBooks";
import { BUCKETS, receiptKey } from "@/lib/storage";
import { serveFile } from "@/lib/serveFile";

/** Evidence of a vendor payment or ledger entry, for those who see all finance; a reported transfer also for whoever sent it. */
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const u = await getCurrentUser();
  if (!u) return new NextResponse("Unauthorized", { status: 401 });
  const f = await first(db.select().from(t.ledgerFiles).where(eq(t.ledgerFiles.id, (await params).id)));
  if (!f) return new NextResponse("Not found", { status: 404 });
  // proof of a salary payment is for accounting, and for whoever sent it
  const sent = f.owner.startsWith("sub:") ? await first(db.select({ by: t.moneyReports.submittedById, kind: t.moneyReports.kind }).from(t.moneyReports).where(eq(t.moneyReports.id, f.owner.slice(4)))) : undefined;
  if (!canApproveFinance(u) && sent?.by !== u.id && (sent?.kind === "SALARY" || (await loadPayrollBooks())?.payments.some((p) => p.id === f.owner))) return new NextResponse("Forbidden", { status: 403 });
  if (!seesAllFinance(u)) {
    if (sent?.by !== u.id) return new NextResponse("Forbidden", { status: 403 });
  }
  return serveFile(BUCKETS.receipts, receiptKey(f.sha256, f.fileName), f.fileName, f.mime, req.nextUrl.searchParams.get("download") === "1");
}
