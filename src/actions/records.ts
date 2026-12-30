"use server";
import { db, t, first, one } from "@/db";
import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import {
  requireUser,
  canEditOtherServices,
  canEditJobDept,
  canByCode,
} from "@/lib/auth";
import { approver, balance, portfolio, financeAccess } from "@/lib/portfolio";
import { str } from "@/lib/format";
import { codes, type Service } from "@/lib/workspace";
import { audit } from "@/lib/audit";
import { loadInvoiceDetails, loadPayments, loadRecords } from "@/lib/paymentsServer";
import { getLang } from "@/lib/i18n-server";
export async function recordAction(
  _old: { message: string; ok: boolean } | null,
  fd: FormData,
) {
  const u = await requireUser(),
    vi = (await getLang()) === "vi",
    v = (key: string) => str(fd.get(key));
  await loadPayments(); // finds out outside the transaction whether the table exists
  const dollars = new Set([...((await loadInvoiceDetails()) ?? new Map<string, { currency: string }>())].filter(([, d]) => d.currency === "USD").map(([id]) => id));
  const ok = await db.transaction(
      async () => {
        const kind = v("kind"),
          id = v("id"),
          job = (await portfolio(u)).find((j) => j.id === v("jobId"));
        const rows = (await loadRecords()),
          r = rows.find((x) => x.id === id);
        const sales = canEditOtherServices(u),
          finance = financeAccess(u) && canByCode(u, "ACCOUNTING", "FULL");
        if (!kind) return false;
        const amount = Number(v("amount")),
          valid = Number.isSafeInteger(amount) && amount > 0 && amount <= 1e12;
        // an invoice without a number takes the Ref of its job; the next ones get -2, -3…
        const numbered = () => {
          if (!job || kind !== "invoice") return null;
          const used = new Set(rows.filter((x) => x.kind === "invoice" && x.state !== "rejected").map((x) => x.title));
          let n = 1;
          while (used.has(job.code + (n > 1 ? `-${n}` : ""))) n++;
          return job.code + (n > 1 ? `-${n}` : "");
        };
        const title = v("title") ?? numbered(),
          note = v("note"),
          date = v("date");
        if (r) {
          const advance = async (state: string) => {
            await db.update(t.records)
                          .set({ state })
                          .where(eq(t.records.id, r.id));
            (await audit(u.id, r.kind + "." + state, "Record", r.title, r.id));
            return true;
          };
          if (
            r.kind === "inquiry" &&
            r.state === "open" &&
            kind === "quote" &&
            sales &&
            valid
          ) {
            await db.insert(t.records)
                          .values({
                            kind,
                            title: r.title,
                            customerId: r.customerId,
                            sourceId: r.id,
                            service: r.service,
                            note,
                            date,
                            amount,
                            state: "draft",
                            actorId: u.id,
                          });
            return advance("quoted");
          }
          if (!r.jobId && r.kind !== "quote") return false;
          if (r.jobId && !(await portfolio(u)).some((j) => j.id === r.jobId))
            return false;
          const permitted = r.kind === "quote" ? sales : finance;
          if (!permitted) return false;
          if (kind === "approve" && r.state === "draft" && approver(u))
            return advance("approved");
          if (kind === "reject" && r.state === "draft" && approver(u))
            return advance("rejected");
          if (kind === "accept" && r.kind === "quote" && r.state === "approved")
            return advance("accepted");
          if (kind === "issue" && r.kind === "invoice" && r.state === "approved")
            return advance("issued");
          if (
            kind === "pay" &&
            finance &&
            valid &&
            // this form takes đồng only
            !dollars.has(r.id) &&
            amount <= balance(r, rows) &&
            ((r.kind === "invoice" && r.state === "issued") ||
              (r.kind === "expense" && r.state === "approved"))
          ) {
            const k = r.kind === "invoice" ? "receipt" : "payment";
            const tx = (await one(db
                        .insert(t.records)
                        .values({
                          kind: k,
                          title: r.title,
                          sourceId: r.id,
                          jobId: r.jobId,
                          customerId: r.customerId,
                          note,
                          amount,
                          state: "posted",
                          actorId: u.id,
                        })
                        .returning()));
            (await audit(u.id, k, "Record", r.title + " " + amount, tx.id));
            return true;
          }
          return false;
        }
        if (id || !title) return false;
        let customerId = job?.customerId,
          service = job?.service;
        if (kind === "inquiry") {
          customerId = v("customerId") || undefined;
          service = v("service");
          if (
            !sales ||
            !customerId ||
            !codes.includes(service as Service) ||
            !(await first(db
                          .select()
                          .from(t.customers)
                          .where(eq(t.customers.id, customerId))))
          )
            return false;
        } else if (kind === "document") {
          if (
            !job ||
            !canEditJobDept(u, job.departmentId) ||
            !note ||
            !/^https:\/\/[^/\s]+/i.test(note)
          )
            return false;
        } else if (
          !finance ||
          !job ||
          job.customerId === "pending-client" ||
          !valid ||
          !["expense", "invoice"].includes(kind)
        )
          return false;
        const row = (await one(db
                .insert(t.records)
                .values({
                  kind,
                  title,
                  jobId: job?.id,
                  customerId,
                  service,
                  amount: ["invoice", "expense"].includes(kind) ? amount : null,
                  note,
                  date,
                  state:
                    kind === "inquiry"
                      ? "open"
                      : kind === "document"
                        ? "linked"
                        : "draft",
                  actorId: u.id,
                })
                .returning()));
        (await audit(u.id, kind + ".create", "Record", title, row.id));
        return true;
      }
    );
  revalidatePath("/", "layout");
  return {
    ok,
    message: ok
      ? vi
        ? "Đã lưu"
        : "Saved"
      : vi
        ? "Kiểm tra dữ liệu, số dư và quyền truy cập."
        : "Check the fields, outstanding amount and permissions.",
  };
}
