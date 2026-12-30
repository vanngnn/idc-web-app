import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Download, Eye, FileText } from "lucide-react";
import { eq } from "drizzle-orm";
import { db, t } from "@/db";
import { requireUser } from "@/lib/auth";
import { getLang } from "@/lib/i18n-server";
import { canApproveFinance, seesAllFinance } from "@/lib/financeServer";
import { loadPayables, purchaseCost } from "@/lib/accountsServer";
import { categoryName, vnd } from "@/lib/finance";
import { fmtDate } from "@/lib/format";
import { loadLedgerFiles, loadSlips } from "@/lib/vendorLedgerServer";
import { placeName } from "@/lib/stock";
import { loadStock } from "@/lib/stockServer";
import { listExpenses } from "@/lib/expenseQueries";
import { StatusPill } from "@/components/ExpenseTable";
import { NotReady, good, num, owed } from "@/components/finance/kit";
import { StockCost } from "@/components/finance/StockCost";
import { DueDate } from "@/components/payable/VendorBillForm";
import { RemoveLedger } from "@/components/payable/EntryForm";
import { loadDueDates } from "@/lib/vendorCostsServer";

export const metadata = { title: "Phải trả" };

/** One supplier bill: a stock purchase, an expense, or an older cost record. */
export default async function Bill({ params }: { params: Promise<{ key: string }> }) {
  const u = await requireUser();
  if (!seesAllFinance(u)) redirect("/dashboard");
  const lang = await getLang(),
    vi = lang === "vi",
    l = (a: string, b: string) => (vi ? a : b);
  const key = decodeURIComponent((await params).key),
    id = key.slice(key.indexOf(":") + 1);
  const [{ accounts, ready }, dues, slips, docs] = await Promise.all([loadPayables(u, vi), loadDueDates(), loadSlips(), loadLedgerFiles(key)]);
  const a = accounts.find((x) => x.charges.some((c) => c.key === key)),
    c = a?.charges.find((x) => x.key === key);
  if (!a || !c) notFound();
  const canPay = canApproveFinance(u) && ready;
  const slip = key.startsWith("nk:") ? (await loadStock())?.entries.find((e) => e.id === id) : undefined;
  const cost = slip && (await purchaseCost(id))(id);
  const expense = key.startsWith("exp:") ? (await listExpenses(u)).find((e) => e.id === id) : undefined;
  const files = slip
    ? slip.files.map((f) => ({ ...f, href: "/api/stock-files/" + f.id }))
    : expense
      ? (await db.select({ id: t.expenseFiles.id, name: t.expenseFiles.fileName }).from(t.expenseFiles).where(eq(t.expenseFiles.expenseId, id))).map((f) => ({ ...f, href: "/api/receipts/" + f.id }))
      : docs.map((f) => ({ id: f.id, name: f.fileName, href: "/api/ledger-files/" + f.id }));
  const materials = new Map((slip ? await db.select({ id: t.materials.id, name: t.materials.name, unit: t.materials.unit }).from(t.materials) : []).map((m) => [m.id, m]));
  const fact = (k: string, v: React.ReactNode) => (
    <div key={k}>
      <dt className="muted">{k}</dt>
      <dd className="font-medium">{v || "—"}</dd>
    </div>
  );
  const row = (k: string, v: number, cls = "") => (
    <div className={`row ${cls}`}>
      <span>{k}</span>
      <span className="tabular-nums">{vnd(v)}</span>
    </div>
  );
  const state: [string, string] =
    c.amount < 0 ? [c.left ? l("Chưa trừ hết", "Not used up") : l("Đã trừ", "Used up"), "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300"] : c.left <= 0 && c.amount > 0
      ? [l("Đã thanh toán", "Paid"), "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300"]
      : c.paid > 0
        ? [l("Thanh toán một phần", "Partly paid"), "bg-orange-100 text-orange-800 dark:bg-orange-950 dark:text-orange-300"]
        : [l("Chưa thanh toán", "Unpaid"), "bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300"];
  const history = a.paid.filter((p) => p.charge === key);
  return (
    <section className="card mx-auto max-w-4xl space-y-5">
      <div className="muted">
        <Link className="link" href="/payable">{l("Phải trả", "Accounts payable")}</Link> / <Link className="link" href={"/payable/" + encodeURIComponent(a.id)}>{a.short || a.name}</Link> / {c.title}
      </div>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="h1">{slip ? l("Nhập vật tư", "Stock purchase") : c.entry ? c.title : c.sub || c.title}</h1>
          <span className={`pill ${state[1]}`}>{state[0]}</span>
        </div>
        {canPay && c.left > 0 && (
          <Link className="btn-primary" href={`/payable/${encodeURIComponent(a.id)}/pay?only=${encodeURIComponent(key)}`}>{l("+ Thanh toán", "+ Pay")}</Link>
        )}
      </div>
      {!ready && <NotReady vi={vi} />}
      <dl className="grid grid-cols-2 gap-4">
        {fact(l("Ngày phát sinh", "Date"), fmtDate(c.date))}
        {dues && !c.entry && fact(l("Hạn thanh toán", "Due date"), <DueDate vi={vi} bill={key} value={dues.get(key) ?? ""} canEdit={canApproveFinance(u)} />)}
        {slip ? fact(l("Nhập vào", "Received at"), placeName(slip.to, vi)) : fact("Ref", c.href ? <Link className="link" href={c.href}>{c.ref}</Link> : c.ref)}
        {slip && fact(l("Phiếu nhập", "Stock slip"), slip.ref)}
        {slip && fact(l("Trạng thái", "Status"), <span className="pill bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300">{l("Đã nhập kho", "Received")}</span>)}
        {expense && fact(l("Loại chi phí", "Category"), categoryName(expense.category, vi))}
        {expense && fact(l("Trạng thái duyệt", "Approval"), <StatusPill status={expense.status} vi={vi} />)}
      </dl>
      {c.entry && c.sub && <p className="text-sm">{c.sub}</p>}
      {slip?.note && <p className="text-sm">{slip.note}</p>}
      {c.entry && canPay && !history.length && <RemoveLedger vi={vi} kind="entry" id={id} what={`${c.title}, ${vnd(c.amount)}`} back={"/payable/" + encodeURIComponent(a.id) + "?tab=ledger"} />}
      {expense && <Link className="link text-sm" href={"/expenses/" + id}>{l("Mở chi phí", "Open expense")} {expense.ref}</Link>}

      {cost && (
        <div>
          <div className="row mb-2">
            <h2 className="section-title">{l("Vật tư", "Materials")}</h2>
            {canPay && <StockCost vi={vi} id={id} extra={cost.extra} lines={cost.lines.map((x) => ({ id: x.id, name: materials.get(x.materialId)?.name ?? "?", unit: materials.get(x.materialId)?.unit ?? "", qty: x.qty, price: x.price }))} />}
          </div>
          <div className="overflow-x-auto">
            <table className="table">
              <thead><tr><th>{l("Vật tư", "Material")}</th>{[l("Số lượng", "Quantity"), l("Đơn giá", "Unit price"), l("Thành tiền", "Amount")].map((h) => <th key={h} className="!text-right">{h}</th>)}</tr></thead>
              <tbody>
                {cost.lines.map((x) => (
                  <tr key={x.id}>
                    <td>{materials.get(x.materialId)?.name}</td>
                    <td className={num}>{x.qty.toLocaleString("vi-VN")} {materials.get(x.materialId)?.unit}</td>
                    <td className={num}>{x.price === null ? <span className="text-amber-700 dark:text-amber-400">{l("Chưa có giá", "No price")}</span> : vnd(x.price)}</td>
                    <td className={num}>{x.price === null ? "—" : vnd(x.qty * x.price)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
      <div className="space-y-3 border-t border-slate-200 pt-4 dark:border-slate-700">
        {cost && row(l("Tiền vật tư", "Materials"), cost.goods)}
        {cost && row(l("Bốc xếp / Vận chuyển", "Handling / transport"), cost.extra)}
        {row(l("Tổng tiền", "Total"), c.amount, "font-bold")}
        {row(l("Đã thanh toán", "Paid"), c.paid, good)}
        <div className="border-t border-slate-200 pt-3 dark:border-slate-700">{row(l("Còn phải trả", "Still to pay"), c.left, `text-lg font-bold ${c.left > 0 ? owed.OUT : ""}`)}</div>
      </div>
      <div>
        <h2 className="section-title mb-2">{l("Chứng từ", "Documents")}</h2>
        {!files.length && <p className="muted">{l("Chưa có chứng từ", "No documents")}</p>}
        {files.map((f) => (
          <div key={f.id} className="flex items-center gap-2 py-1 text-sm">
            <FileText size={15} />
            <span className="min-w-0 flex-1 truncate">{f.name}</span>
            <a href={f.href} target="_blank" rel="noreferrer" aria-label={`${l("Xem", "View")} ${f.name}`} title={l("Xem", "View")}><Eye size={16} /></a>
            <a href={f.href} download={f.name} aria-label={`${l("Tải về", "Download")} ${f.name}`} title={l("Tải về", "Download")}><Download size={16} /></a>
          </div>
        ))}
      </div>
      <div>
        <h2 className="section-title mb-2">{l("Lịch sử thanh toán", "Payment history")}</h2>
        {!history.length && <p className="muted">{l("Chưa thanh toán lần nào", "Nothing paid yet")}</p>}
        {history.map((p) => (
          <div key={p.id} className="row py-1 text-sm">
            <span>{[fmtDate(p.date), p.method || p.what, p.account, p.reference, p.note].filter(Boolean).join(" · ")}</span>
            <span className="flex items-center gap-3 tabular-nums">
              {vnd(p.amount)}
              {p.batch && <Link className="link" href={"/transactions/detail/" + p.batch}>{slips?.get(p.batch) ?? l("Xem", "Open")}</Link>}
            </span>
          </div>
        ))}
      </div>
    </section>
  );
}
