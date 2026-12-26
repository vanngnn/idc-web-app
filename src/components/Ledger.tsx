import Link from "next/link";
import {
  approver,
  balance,
  money,
  totals,
  type Job,
  type Entry,
} from "@/lib/portfolio";
import {
  canByCode,
  canEditJobDept,
  type CurrentUser,
} from "@/lib/auth";
import { label, serviceName } from "@/lib/workspace";
import { fmtDate, todayIso } from "@/lib/format";
import { formOptions } from "@/lib/options";
import type { Lang } from "@/lib/i18n";
import { vendorFinder } from "@/lib/vendorServer";
import { VendorName, VendorTitle } from "./VendorInput";
import { SupplierBills } from "./SupplierBills";
import { RecordForm } from "./RecordForm";

export async function Ledger({
  jobs,
  rows,
  lang,
  u,
  page,
}: {
  jobs: Job[];
  rows: Entry[];
  lang: Lang;
  u: CurrentUser;
  page: string;
}) {
  const l = (vi: string, en: string) => (lang === "vi" ? vi : en),
    title = (k: string) => label(lang, k),
    opts = (await formOptions(u, lang));
  const find = await vendorFinder(u);
  const finance = canByCode(u, "ACCOUNTING", "FULL"),
    summary = totals(rows);
  const kinds: Record<string, string[]> = {
    invoices: ["invoice"],
    expenses: ["expense"],
    transactions: ["payment", "receipt"],
    documents: ["document"],
    receivable: ["invoice"],
    payable: ["expense"],
    finance: ["invoice", "expense", "payment", "receipt"],
  };
  const states: Record<string, string> = {
    draft: l("Chờ duyệt", "Pending approval"),
    open: l("Mới", "Open"),
    approved: l("Đã duyệt", "Approved"),
    issued: l("Đã phát hành", "Issued"),
    rejected: l("Từ chối", "Rejected"),
    posted: l("Đã ghi sổ", "Posted"),
    linked: l("Đã liên kết", "Linked"),
  };
  const names: Record<string, string> = {
    invoice: title("invoices"),
    expense: title("expenses"),
    payment: l("Chi", "Payment"),
    receipt: l("Thu", "Receipt"),
    document: title("documents"),
  };
  const due = (r: Entry) =>
    (r.kind === "invoice" && r.state === "issued") ||
    (r.kind === "expense" && r.state === "approved");
  const list = rows
    .filter(
      (r) =>
        kinds[page]?.includes(r.kind) &&
        (!["receivable", "payable"].includes(page) ||
          (due(r) && balance(r, rows) > 0)),
    )
    .reverse();
  const amount = (max?: number) => (
    <input
      name="amount"
      className="input"
      type="number"
      min="1"
      max={max || 1e12}
      required
      placeholder="VND"
      aria-label="VND"
    />
  );
  const note = (hint: string) => (
    <input className="input" name="note" placeholder={hint} aria-label={hint} />
  );
  const date = (
    <label className="muted">
      {l("Hạn", "Due")} <input className="input" type="date" name="date" />
    </label>
  );
  const add = l("Thêm", "Add");
  return (
    <div className="stack">
      {page === "finance" && (
        <div className="grid gap-3 sm:grid-cols-3">
          {[
            [l("Doanh thu", "Revenue"), summary.revenue],
            [title("expenses"), summary.cost],
            [l("Dòng tiền", "Cash flow"), summary.cash],
            [title("receivable"), summary.receivable],
            [title("payable"), summary.payable],
            [l("Lợi nhuận", "Profit"), summary.profit],
          ].map(([k, n]) => (
            <div key={k} className="card">
              <p className="muted">{k}</p>
              <strong>{money(Number(n))}</strong>
            </div>
          ))}
        </div>
      )}
      {["finance", "profitability"].includes(page) && (
        <section className="card overflow-auto">
          <h2 className="section-title mb-3">{title("profitability")}</h2>
          <table className="table">
            <thead>
              <tr>
                {[
                  "REF",
                  l("Doanh thu", "Revenue"),
                  title("expenses"),
                  l("Lợi nhuận", "Profit"),
                  "%",
                ].map((h) => (
                  <th key={h}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {[...jobs, null].map((j) => {
                const s = j
                  ? totals(rows.filter((r) => r.jobId === j.id))
                  : summary;
                return (
                  <tr key={j?.id || "total"} className={j ? "" : "font-bold"}>
                    <td>
                      {j ? (
                        <Link
                          className="link"
                          href={"/jobs/" + j.id + "?tab=finance"}
                        >
                          {j.code}
                        </Link>
                      ) : (
                        l("Tổng", "Total")
                      )}
                    </td>
                    <td>{money(s.revenue)}</td>
                    <td>{money(s.cost)}</td>
                    <td>{money(s.profit)}</td>
                    <td>
                      {s.revenue
                        ? ((100 * s.profit) / s.revenue).toFixed(1)
                        : "—"}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </section>
      )}
      {(page === "documents"
        ? ["document"]
        : !finance
          ? []
          : page === "finance"
            ? ["invoice", "expense"]
            : page === "invoices"
              ? ["invoice"]
              : page === "expenses"
                ? ["expense"]
                : []
      ).map((kind) => {
        const choices = jobs.filter((j) =>
          kind === "document"
            ? canEditJobDept(u, j.departmentId)
            : j.customerId !== "pending-client",
        );
        return (
          choices.length > 0 && (
            <div key={kind} className="card">
              <RecordForm kind={kind} caption={add + " · " + names[kind]}>
                <select className="input" name="jobId" required>
                  {choices.map((j) => (
                    <option key={j.id} value={j.id}>
                      {j.code} · {j.title}
                    </option>
                  ))}
                </select>
                {kind === "expense" ? (
                  <VendorTitle vi={lang === "vi"} hint={l("Nhà cung cấp / loại chi phí", "Supplier / category")} />
                ) : (
                  <input name="title" required className="input" placeholder={l("Số / tên", "Number / title")} />
                )}
                {kind === "document" ? (
                  <input
                    type="url"
                    required
                    pattern="https://.*"
                    className="input"
                    name="note"
                    placeholder="https://…"
                  />
                ) : (
                  <>
                    {amount()}
                    {date}
                    {note(l("Ghi chú", "Notes"))}
                  </>
                )}
              </RecordForm>
            </div>
          )
        );
      })}
      {page === "transactions" && (
        <div className="flex gap-3">
          {["receivable", "payable"].map((k) => (
            <Link className="btn" key={k} href={"/" + k}>
              {title(k)} ↗
            </Link>
          ))}
        </div>
      )}
      {(page === "payable" || page === "transactions") && <SupplierBills u={u} lang={lang} paid={page === "transactions"} />}
      {page !== "profitability" && (
        <section className="card divide-y dark:divide-slate-700">
          {!list.length && (
            <p className="muted">{l("Chưa có dữ liệu", "No records yet")}</p>
          )}
          {list.map((r) => {
            const job = jobs.find((j) => j.id === r.jobId),
              remaining = balance(r, rows);
            return (
              <article key={r.id} className="space-y-3 py-4 text-sm">
                <div className="row">
                  <div>
                    <strong>
                      {r.kind === "document" ? (
                        <a
                          className="link"
                          href={r.note!}
                          target="_blank"
                          rel="noreferrer"
                        >
                          {r.title} ↗
                        </a>
                      ) : (
                        <VendorName name={r.title} id={["expense", "payment"].includes(r.kind) ? find(r.title)?.id : undefined} />
                      )}
                    </strong>{" "}
                    · {names[r.kind]} · {states[r.state]}
                    <p className="muted">
                      {job && (
                        <Link className="link" href={"/jobs/" + job.id}>
                          {job.code} ·{" "}
                        </Link>
                      )}
                      {opts.customers.find((c) => c.id === r.customerId)?.name}{" "}
                      · {serviceName(r.service ?? job?.service ?? null, lang)} ·{" "}
                      {fmtDate(r.date)} {r.kind !== "document" && r.note}
                    </p>
                  </div>
                  {r.amount && (
                    <div className="text-right font-semibold">
                      {money(r.amount)}
                      {due(r) && (
                        <p
                          className={
                            r.date && r.date < todayIso() && remaining
                              ? "text-red-600"
                              : "muted"
                          }
                        >
                          {l("Còn lại", "Outstanding")} · {money(remaining)}
                        </p>
                      )}
                    </div>
                  )}
                </div>
                {r.state === "draft" && finance && approver(u) && (
                  <div className="flex gap-2">
                    <RecordForm
                      kind="approve"
                      id={r.id}
                      caption={l("Duyệt", "Approve")}
                    />
                    <RecordForm
                      kind="reject"
                      id={r.id}
                      caption={l("Từ chối", "Reject")}
                    />
                  </div>
                )}
                {r.state === "approved" && r.kind === "invoice" && finance && (
                  <RecordForm
                    kind="issue"
                    id={r.id}
                    caption={l("Phát hành nội bộ", "Mark issued")}
                  />
                )}
                {due(r) && finance && remaining > 0 && (
                  <RecordForm
                    kind="pay"
                    id={r.id}
                    caption={
                      r.kind === "invoice" ? names.receipt : names.payment
                    }
                  >
                    {amount(remaining)}
                    {note(l("Mã giao dịch", "Transaction reference"))}
                  </RecordForm>
                )}
              </article>
            );
          })}
        </section>
      )}
    </div>
  );
}
