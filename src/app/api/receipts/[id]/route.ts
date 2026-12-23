import { NextResponse, type NextRequest } from "next/server";
import { eq } from "drizzle-orm";
import { db, t } from "@/db";
import { getCurrentUser } from "@/lib/auth";
import { portfolio } from "@/lib/portfolio";
import { receiptPath, seesAllFinance } from "@/lib/financeServer";
import { serveFile } from "@/lib/serveFile";

/** Receipt file of an expense: its owner, accounting, or anyone who can see a job it is charged to. */
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const u = await getCurrentUser();
  if (!u) return new NextResponse("Unauthorized", { status: 401 });
  const f = db.select().from(t.expenseFiles).where(eq(t.expenseFiles.id, (await params).id)).get();
  if (!f) return new NextResponse("Not found", { status: 404 });
  const e = db.select().from(t.expenses).where(eq(t.expenses.id, f.expenseId)).get();
  const jobs = new Set(portfolio(u).map((j) => j.id));
  const allowed =
    seesAllFinance(u) ||
    e?.createdById === u.id ||
    e?.employeeId === u.id ||
    db.select().from(t.expenseAllocations).where(eq(t.expenseAllocations.expenseId, f.expenseId)).all().some((a) => jobs.has(a.masterId));
  if (!allowed) return new NextResponse("Forbidden", { status: 403 });
  return serveFile(receiptPath(f.sha256, f.fileName), f.fileName, f.mime, req.nextUrl.searchParams.get("download") === "1");
}
