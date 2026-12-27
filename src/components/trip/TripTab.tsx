import { and, eq, isNull } from "drizzle-orm";
import { db, t } from "@/db";
import { fmtDay } from "@/lib/dates";
import type { Lang } from "@/lib/i18n";
import { TRIP_DOCS_FOLDER } from "@/lib/storage";
import { CREW_RULES, bankReady } from "@/lib/trip";
import { loadBank, loadRules, loadTripRates, type openTrip } from "@/lib/tripServer";
import { InvoiceList } from "./InvoiceList";
import { TripEditor } from "./TripEditor";

/** Hóa đơn (upload) and Trip Account (check, total, approve) tabs of an AGY job: two views of the same record. */
export async function TripTab({ lang, o, show }: { lang: Lang; o: Awaited<ReturnType<typeof openTrip>>; show: "invoices" | "trip" }) {
  if (!o) return null;
  if (o === "missing")
    return <p className="card muted">{lang === "vi" ? "Mục này sẽ dùng được sau khi quản trị viên tạo bảng dữ liệu Trip Account." : "This section will work once an admin creates the Trip Account table."}</p>;
  const start = { rev: o.rev, status: o.status, data: o.data },
    vi = lang === "vi";
  if (show === "invoices") {
    const [rules, rates, rows] = await Promise.all([loadRules(), loadTripRates(), db
      .select({ id: t.jobFiles.id, at: t.jobFiles.createdAt, by: t.users.fullName })
      .from(t.jobFiles)
      .leftJoin(t.users, eq(t.users.id, t.jobFiles.uploadedById))
      .where(and(eq(t.jobFiles.jobId, o.j.id), eq(t.jobFiles.folder, TRIP_DOCS_FOLDER), isNull(t.jobFiles.deletedAt)))]);
    return <InvoiceList vi={vi} jobId={o.j.id} start={start} elsewhere={o.elsewhere} canEdit={o.canEdit} rules={[...rules, ...CREW_RULES]} rates={rates} about={Object.fromEntries(rows.map((r) => [r.id, { at: fmtDay(r.at), by: r.by ?? "" }]))} />;
  }
  const [bank, rules, rates] = await Promise.all([loadBank(), loadRules(), loadTripRates()]);
  return (
    <TripEditor
      vi={vi}
      jobId={o.j.id}
      start={start}
      job={o.job}
      elsewhere={o.elsewhere}
      rates={rates}
      canEdit={o.canEdit}
      canApprove={o.canApprove}
      bankReady={bankReady(bank)}
      settings={o.canApprove ? { bank, rules } : null}
    />
  );
}
