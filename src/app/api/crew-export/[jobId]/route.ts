import { NextResponse, type NextRequest } from "next/server";
import { canEditJobDept, getCurrentUser } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { crewLines, type SignerKind } from "@/lib/crew";
import { fmtDate } from "@/lib/format";
import { portfolio } from "@/lib/portfolio";
import { detailValues } from "@/lib/workspace";
import { xlsx } from "@/lib/xlsx";

const HEAD = ["No.", "Name", "Sex", "DOB", "Nationality", "Rank", "Passport", "Date of issue", "Date of expiry", "Place of birth", "File Link"];

/** Crew List of a crew change as an Excel file, laid out like IDC's own sheet. Full passport details, so only for people who can edit the job. */
export async function GET(req: NextRequest, { params }: { params: Promise<{ jobId: string }> }) {
  const u = await getCurrentUser();
  if (!u) return new NextResponse("Unauthorized", { status: 401 });
  const id = (await params).jobId;
  const job = (await portfolio(u)).find((j) => j.id === id);
  if (!job || job.service !== "CC") return new NextResponse("Not found", { status: 404 });
  if (!canEditJobDept(u, job.departmentId)) return new NextResponse("Forbidden", { status: 403 });
  const v = detailValues(job.instructions);
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host") ?? req.nextUrl.host,
    site = `${req.headers.get("x-forwarded-proto") ?? req.nextUrl.protocol.replace(":", "")}://${host}`;
  type Row = Parameters<typeof xlsx>[1][number];
  const rows: Row[] = [["CREW LIST"], ["Ref:", job.code], ["MV:", job.vesselName ?? job.title], ["Flag:", v.flag ?? ""], ["Date:", fmtDate(v.date) || ""], ["Port:", job.port ?? ""]];
  const bold = [0];
  const list = (title: string, kind: SignerKind) => {
    rows.push([], [title], HEAD);
    bold.push(rows.length - 2, rows.length - 1);
    crewLines(kind, v)
      .filter((x) => x.f.name)
      .forEach(({ f }, i) =>
        rows.push([i + 1, f.name, f.sex ?? "", fmtDate(f.dob) || "", f.nationality ?? "", f.rank ?? "", f.passport ?? "", fmtDate(f.issued) || "", fmtDate(f.expires) || "", f.birthPlace ?? "", f.file ? { href: `${site}/api/job-files/${f.file}${f.page ? "#page=" + f.page : ""}`, text: "Passport" } : ""]),
      );
  };
  list("ONSIGNER", "crewOn");
  list("OFFSIGNER", "crewOff");
  await audit(u.id, "crew.export", "Job", `${job.code} / Crew List`, job.id);
  return new NextResponse(new Uint8Array(xlsx("Crew List", rows, [8, 30, 7, 13, 13, 15, 14, 15, 15, 28, 12], bold)), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="${job.code.replace(/[^\w-]/g, "_")}-crew-list.xlsx"`,
      "Cache-Control": "private, no-store",
    },
  });
}
