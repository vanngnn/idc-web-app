import Link from "next/link";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { getLang } from "@/lib/i18n-server";
import { canApproveFinance, seesAllFinance } from "@/lib/financeServer";
import { cash, perCurrency } from "@/lib/accounts";
import { loadPayables, loadReceivables } from "@/lib/accountsServer";
import { filterMoves, loadMoves, type MoveFilter } from "@/lib/moves";
import { loadPayments } from "@/lib/paymentsServer";
import { fmtDate, todayIso } from "@/lib/format";
import { FilterButtons, FilterField, filterGrid } from "@/components/CreatedFilters";
import { Cards } from "@/components/finance/Cards";
import { NotReady, Tabs, accountNames, good, num, owed, payersOf } from "@/components/finance/kit";
import { PaymentButton, RemovePayment } from "@/components/finance/PaymentDialog";

export const metadata = { title: "Giao dịch" };

export default async function Transactions({ searchParams }: { searchParams: Promise<MoveFilter> }) {
  const u = await requireUser();
  if (!seesAllFinance(u)) redirect("/dashboard");
  const vi = (await getLang()) === "vi",
    l = (a: string, b: string) => (vi ? a : b);
  const sp = await searchParams;
  const { moves, ready } = await loadMoves(u, vi);
  const canPay = canApproveFinance(u) && ready;
  const [IN, OUT, payments] = canPay ? await Promise.all([loadReceivables(u, vi), loadPayables(u, vi), loadPayments()]) : [];
  const rows = filterMoves(moves, sp);
  const options = (f: (m: (typeof moves)[number]) => string) => [...new Set(moves.map(f).filter(Boolean))].sort((a, b) => a.localeCompare(b, "vi"));
  const query = new URLSearchParams(Object.entries(sp).filter(([, v]) => v) as [string, string][]);
  const tab = (k: string) => {
    const p = new URLSearchParams(query);
    if (k) p.set("dir", k);
    else p.delete("dir");
    return "/transactions" + (p.size ? "?" + p : "");
  };
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <h1 className="h1">{l("Giao dịch", "Transactions")}</h1>
        {canPay && <PaymentButton vi={vi} modes={["IN", "OUT", "IN+", "OUT+"]} payers={{ IN: payersOf(IN!.accounts), OUT: payersOf(OUT!.accounts) }} accounts={accountNames(payments!)} today={todayIso()} label={l("+ Thêm giao dịch", "+ Add transaction")} />}
      </div>
      {!ready && <NotReady vi={vi} />}
      <Cards
        items={[
          [l("Tổng thu", "Money in"), perCurrency(rows, (m) => (m.in ? m.amount : 0), vi), good],
          [l("Tổng chi", "Money out"), perCurrency(rows, (m) => (m.in ? 0 : m.amount), vi), owed.IN],
          [l("Thu – Chi", "In – Out"), perCurrency(rows, (m) => (m.in ? m.amount : -m.amount), vi)],
        ]}
      />
      <Tabs at={sp.dir ?? ""} items={[["", l("Tất cả", "All"), tab("")], ["in", l("Thu", "In"), tab("in")], ["out", l("Chi", "Out"), tab("out")]]} />
      <form className={`card ${filterGrid}`}>
        {sp.dir && <input type="hidden" name="dir" value={sp.dir} />}
        <FilterField label={l("Từ ngày", "From")}><input type="date" name="from" defaultValue={sp.from} className="input dark:[color-scheme:dark]" /></FilterField>
        <FilterField label={l("Đến ngày", "To")}><input type="date" name="to" defaultValue={sp.to} className="input dark:[color-scheme:dark]" /></FilterField>
        <FilterField label={l("Tài khoản", "Account")}>
          <select name="account" defaultValue={sp.account ?? ""} className="input"><option value="">{l("Tất cả", "All")}</option>{options((m) => m.account).map((x) => <option key={x}>{x}</option>)}</select>
        </FilterField>
        <FilterField label={l("Loại giao dịch", "Type")}>
          <select name="kind" defaultValue={sp.kind ?? ""} className="input"><option value="">{l("Tất cả", "All")}</option>{options((m) => m.kind).map((x) => <option key={x}>{x}</option>)}</select>
        </FilterField>
        <FilterField label={l("Tìm", "Search")}><input name="q" defaultValue={sp.q} className="input" /></FilterField>
        <FilterButtons vi={vi} filterLabel={l("Lọc", "Filter")} resetHref={[...query.keys()].some((k) => k !== "dir") ? "/transactions" + (sp.dir ? "?dir=" + sp.dir : "") : undefined} />
      </form>
      <div className="card !p-0">
        {!rows.length ? (
          <p className="muted py-8 text-center">{l("Chưa có giao dịch nào", "No transactions yet")}</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="table">
              <thead>
                <tr>
                  <th>{l("Ngày", "Date")}</th>
                  <th>{l("Nội dung", "Description")}</th>
                  <th>Ref</th>
                  <th>{l("Tài khoản", "Account")}</th>
                  <th className="!text-right">{l("Số tiền", "Amount")}</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((m) => (
                  <tr key={m.key}>
                    <td className="whitespace-nowrap">{fmtDate(m.date) || "—"}</td>
                    <td>
                      <span className="font-medium">{m.what}</span>
                      <div className="text-xs text-slate-500">{[m.in ? l("Thu", "In") : l("Chi", "Out"), m.kind, m.detail].filter(Boolean).join(" · ")}</div>
                    </td>
                    <td className="whitespace-nowrap">{m.ref ? m.href ? <Link className="link" href={m.href}>{m.ref}</Link> : m.ref : "—"}</td>
                    <td>{m.account || "—"}</td>
                    <td className={`${num} font-semibold ${m.in ? good : owed.IN}`}>
                      {m.in ? "+" : "−"}{cash(m.amount, m.currency, vi)}
                      {canPay && m.removable && <div><RemovePayment id={m.key} what={`${m.what} · ${cash(m.amount, m.currency, vi)}`} vi={vi} /></div>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
