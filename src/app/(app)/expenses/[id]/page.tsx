import { paidParts } from "@/lib/payrollBooks";
import { VendorName } from "@/components/VendorInput";
import { vendorFinder } from "@/lib/vendorServer";
import Link from "next/link";
import { notFound } from "next/navigation";
import { desc, eq, inArray } from "drizzle-orm";
import { AlertTriangle, Paperclip } from "lucide-react";
import { db, t, first } from "@/db";
import { requireUser } from "@/lib/auth";
import { getLang } from "@/lib/i18n-server";
import { portfolio } from "@/lib/portfolio";
import { canApproveFinance, dupReason, duplicatesOf, seesAllFinance } from "@/lib/financeServer";
import { expenseForEdit, expenseFormData } from "@/lib/expenseOptions";
import { categoryName, PAID_BY, paymentState, vnd } from "@/lib/finance";
import { fmtDate } from "@/lib/format";
import { fmtStamp } from "@/lib/dates";
import { serviceName } from "@/lib/workspace";
import { loadSheets } from "@/lib/sheetServer";
import { fieldsOf, isTemplate, readSheet, TEMPLATE } from "@/lib/expenseTemplates";
import { inTeam, teamOf } from "@/lib/peopleServer";
import { StatusPill } from "@/components/ExpenseTable";
import { ExpenseActions } from "@/components/ExpenseActions";

export default async function ExpensePage({ params }: { params: Promise<{ id: string }> }) {
  const u = await requireUser();
  const lang = await getLang();
  const vi = lang === "vi";
  const l = (a: string, b: string) => (vi ? a : b);
  const { id } = await params;
  const e = (await first(db.select().from(t.expenses).where(eq(t.expenses.id, id))));
  if (!e) notFound();

  const jobs = (await portfolio(u));
  const byId = new Map(jobs.map((j) => [j.id, j]));
  const allocs = (await db.select().from(t.expenseAllocations).where(eq(t.expenseAllocations.expenseId, id)));
  const mine = e.createdById === u.id || e.employeeId === u.id;
  const accountant = canApproveFinance(u);
  const team = await teamOf(u);
  const leads = inTeam(team, u, e);
  if (!seesAllFinance(u) && !mine && !leads && !allocs.some((a) => byId.has(a.masterId))) notFound();
  if (e.status === "DRAFT" && !mine) notFound();

  const files = (await db.select().from(t.expenseFiles).where(eq(t.expenseFiles.expenseId, id)));
  const users = new Map((await db.select({ id: t.users.id, n: t.users.fullName }).from(t.users)).map((x) => [x.id, x.n]));
  const dups = (await duplicatesOf(id));
  const advance = e.advanceId ? (await first(db.select().from(t.advances).where(eq(t.advances.id, e.advanceId)))) : null;
  const reimb = e.reimbursementId ? (await first(db.select().from(t.reimbursements).where(eq(t.reimbursements.id, e.reimbursementId)))) : null;
  const part = (await paidParts()).get(id) ?? 0;
  const history = (await db.select().from(t.auditLogs).where(eq(t.auditLogs.entityId, id)).orderBy(desc(t.auditLogs.createdAt)));
  const [pay, payCls] = paymentState(e, vi);

  const sheets = (await loadSheets()) ?? [];
  const sheet = sheets.find((s) => s.expenseId === id);
  const tpl = sheet && isTemplate(sheet.template) ? sheet.template : null;
  const filled = sheet ? readSheet(sheet.data) : null;
  const others = sheet ? sheets.filter((s) => s.batch === sheet.batch && s.expenseId !== id).map((s) => s.expenseId) : [];
  // drafts stay private to their author
  const together = others.length ? (await db.select().from(t.expenses).where(inArray(t.expenses.id, others))).filter((x) => mine || (seesAllFinance(u) && x.status !== "DRAFT") || inTeam(team, u, x)) : [];
  const edit = (await expenseForEdit(id))!;
  const canEdit = ((mine && (e.status === "DRAFT" || e.status === "RETURNED")) || (accountant && e.status !== "REJECTED" && !e.reimbursementId && !part));

  const info: [string, React.ReactNode][] = [
    [l("Loại chi phí", "Category"), categoryName(e.category, vi)],
    [l("Ngày chi phí", "Expense date"), fmtDate(e.expenseDate)],
    [l("Số tiền", "Amount"), <span key="a" className="tabular-nums">{e.currency === "VND" ? vnd(e.amountVnd) : `${e.amount} ${e.currency} × ${e.exchangeRate} = ${vnd(e.amountVnd)}`}</span>],
    [l("Nguồn thanh toán", "Paid by"), vi ? PAID_BY[e.paidBy][0] : PAID_BY[e.paidBy][1]],
    [l("Nhân viên", "Employee"), e.employeeId ? users.get(e.employeeId) : "—"],
    [l("Nhà cung cấp / Đơn vị bán", "Supplier / merchant"), <VendorName key="v" name={e.merchant} id={(await vendorFinder(u))(e.merchant)?.id} />],
    [l("Số hóa đơn", "Invoice no."), e.invoiceNo || "—"],
    [l("Tính lại cho khách", "Recharge to client"), e.billable ? l("Có", "Yes") : l("Không", "No")],
    [l("Thanh toán", "Payment"), <span key="p" className={payCls}>{pay}</span>],
  ];

  return (
    <div className="space-y-4">
      <Link className="link text-sm" href={seesAllFinance(u) ? "/expenses" : leads ? "/expense-approvals" : "/my-expenses"}>
        ← {seesAllFinance(u) ? l("Tất cả chi phí", "All expenses") : leads ? l("Chi phí chờ duyệt", "Expense approvals") : l("Chi phí của tôi", "My expenses")}
      </Link>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="muted">{e.ref}</div>
          <h1 className="h1">{e.title}</h1>
          <div className="mt-1 flex items-center gap-2">
            <StatusPill status={e.status} vi={vi} />
            <span className="text-2xl font-bold tabular-nums">{vnd(e.amountVnd)}</span>
          </div>
          {e.statusNote && (e.status === "RETURNED" || e.status === "REJECTED") && (
            <p className="error mt-2">{l("Ghi chú của người duyệt: ", "Approver's note: ")}{e.statusNote}</p>
          )}
        </div>
        <ExpenseActions
          lang={lang}
          data={(await expenseFormData(u, lang))}
          expense={edit}
          canEdit={canEdit}
          canDecide={(accountant || leads) && e.status === "SUBMITTED"}
          canPaySupplier={accountant && e.status === "APPROVED" && e.paidBy === "SUPPLIER" && !e.supplierPaidAt}
          editHref={sheet ? "/my-expenses/edit?id=" + id : undefined}
          canDelete={e.status === "DRAFT" && e.createdById === u.id}
        />
      </div>

      {dups.length > 0 && (
        <div className="rounded-xl border border-red-300 bg-red-50 p-4 text-sm text-red-900 dark:border-red-800 dark:bg-red-950/40 dark:text-red-200">
          <div className="flex items-center gap-2 font-semibold">
            <AlertTriangle size={16} /> {l("Có thể trùng biên lai", "Possible duplicate receipt")}
          </div>
          <ul className="mt-1 list-disc pl-5">
            {dups.map((d) => (
              <li key={d.id}>
                <Link className="underline" href={`/expenses/${d.id}`}>{d.ref}</Link> — {dupReason(d.reason, vi)}
              </li>
            ))}
          </ul>
        </div>
      )}

      <section className="card grid gap-x-6 gap-y-3 sm:grid-cols-2 lg:grid-cols-3">
        {info.map(([k, v]) => (
          <div key={k}>
            <div className="text-xs text-slate-500">{k}</div>
            <div className="mt-0.5">{v}</div>
          </div>
        ))}
        {e.note && (
          <div className="sm:col-span-2 lg:col-span-3">
            <div className="text-xs text-slate-500">{l("Ghi chú", "Notes")}</div>
            <p className="whitespace-pre-wrap">{e.note}</p>
          </div>
        )}
      </section>

      {tpl && filled && (
        <section className="card space-y-3">
          <h2 className="section-title">
            {l("Chi tiết", "Breakdown")} · {TEMPLATE[tpl].title}
          </h2>
          <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {TEMPLATE[tpl].info
              .filter((x) => filled.info[x.key])
              .map((x) => (
                <div key={x.key}>
                  <dt className="text-xs text-slate-500">{vi ? x.name[0] : x.name[1]}</dt>
                  <dd className="break-words">{filled.info[x.key]}</dd>
                </div>
              ))}
          </dl>
          <table className="table">
            <tbody>
              {fieldsOf(tpl)
                .filter((x) => filled.amounts[x.key])
                .map((x) => {
                  const a = filled.amounts[x.key];
                  return (
                    <tr key={x.key}>
                      <td>
                        {vi ? x.name[0] : x.name[1]}
                        {a.rate && (
                          <span className="ml-2 text-xs tabular-nums text-slate-500">
                            {a.qty} × {vnd(a.rate)}
                          </span>
                        )}
                      </td>
                      <td className="text-right tabular-nums">{vnd(a.vnd)}</td>
                    </tr>
                  );
                })}
            </tbody>
          </table>
          {together.length > 0 && (
            <p className="text-sm">
              {l("Khai báo cùng lần: ", "Entered together with: ")}
              {together.map((x, i) => (
                <span key={x.id}>
                  {i > 0 && ", "}
                  <Link className="link" href={"/expenses/" + x.id}>
                    {x.ref}
                  </Link>
                </span>
              ))}
            </p>
          )}
        </section>
      )}

      <section className="card space-y-2">
        <h2 className="section-title">{l("Phân bổ chi phí", "Charged to")}</h2>
        {e.overhead ? (
          <p className="muted">{l("Chi phí chung công ty — không gắn hồ sơ.", "Company overhead — not charged to a job.")}</p>
        ) : (
          <table className="table">
            <thead>
              <tr>
                <th>{l("Hồ sơ", "Job")}</th>
                <th>{l("Dịch vụ", "Service")}</th>
                <th className="text-right">{l("Số tiền", "Amount")}</th>
              </tr>
            </thead>
            <tbody>
              {allocs.map((a) => {
                const m = byId.get(a.masterId);
                const s = a.serviceJobId ? byId.get(a.serviceJobId) : null;
                return (
                  <tr key={a.id}>
                    <td>{m ? <Link className="link" href={`/jobs/${m.id}?tab=finance`}>{m.code} · {m.vesselName}</Link> : "—"}</td>
                    <td>
                      {a.serviceJobId
                        ? s ? <Link className="link" href={`/jobs/${s.id}?tab=finance`}>{serviceName(s.service, lang)}{s.id !== m?.id && ` · ${s.code}`}</Link> : "—"
                        : l("Chi phí chung của AGY", "General AGY cost")}
                    </td>
                    <td className="text-right tabular-nums">{vnd(a.amountVnd)}</td>
                  </tr>
                );
              })}
            </tbody>
            {allocs.length > 1 && (
              <tfoot>
                <tr className="font-semibold">
                  <td colSpan={2} className="px-3 py-2">{l(`Chia đều cho ${allocs.length} mục`, `Split equally across ${allocs.length}`)}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{vnd(allocs.reduce((s, a) => s + a.amountVnd, 0))}</td>
                </tr>
              </tfoot>
            )}
          </table>
        )}
      </section>

      <div className="grid gap-4 lg:grid-cols-2">
        <section className="card space-y-2">
          <h2 className="section-title">{l("Hóa đơn & Chứng từ", "Receipts")}</h2>
          {files.length ? (
            files.map((f) => (
              <div key={f.id} className="flex items-center justify-between gap-2 text-sm">
                <a className="link flex items-center gap-1" href={`/api/receipts/${f.id}`} target="_blank" rel="noreferrer">
                  <Paperclip size={13} /> {f.fileName}
                </a>
                <a className="text-xs text-slate-500 hover:underline" href={`/api/receipts/${f.id}?download=1`}>⬇ {Math.ceil(f.size / 1024)} KB</a>
              </div>
            ))
          ) : (
            <p className="text-sm text-amber-700">{l("Chưa có biên lai đính kèm", "No receipt attached")}</p>
          )}
          {advance && (
            <p className="text-sm">
              {l("Trừ vào tạm ứng ", "Paid from advance ")}
              <Link className="link" href={`/advances/${advance.id}`}>{advance.ref}</Link>
            </p>
          )}
          {part > 0 && (
            <p className="notice mt-3">
              {e.reimbursementId && !reimb ? l("Đã hoàn ứng cùng kỳ lương", "Reimbursed with payroll") : l(`Đã trả ${vnd(part)} cùng kỳ lương`, `${vnd(part)} repaid with payroll`)}
            </p>
          )}
          {reimb && (
            <p className="text-sm">
              {l("Đã hoàn ứng qua ", "Reimbursed in ")}<b>{reimb.ref}</b> · {fmtDate(reimb.paidOn)} · {reimb.method === "CASH" ? l("Tiền mặt", "Cash") : l("Chuyển khoản", "Bank transfer")}
              {reimb.reference && ` · ${reimb.reference}`}
            </p>
          )}
        </section>
        <section className="card space-y-1 text-sm">
          <h2 className="section-title">{l("Lịch sử", "History")}</h2>
          <p className="text-xs text-slate-500">
            {l("Tạo", "Created")}: {fmtStamp(e.createdAt)} · {e.createdById ? users.get(e.createdById) : "—"}
            {e.approvedAt && ` · ${l("Duyệt", "Approved")}: ${fmtStamp(e.approvedAt)} · ${e.approvedById ? users.get(e.approvedById) : ""}`}
          </p>
          {history.map((h) => (
            <div key={h.id}>
              <span className="text-slate-500">{fmtStamp(h.createdAt)} · {h.actorId ? users.get(h.actorId) : l("Hệ thống", "System")}</span> · {h.action}
              {h.detail ? ` · ${h.detail}` : ""}
            </div>
          ))}
        </section>
      </div>
    </div>
  );
}
