import Link from "next/link";
import { notFound } from "next/navigation";
import { StockSetup, stockPage } from "@/components/stock/stockPage";
import { Stat } from "@/components/stock/kit";
import { requireUser } from "@/lib/auth";
import { byNewest, priceOn } from "@/lib/vendors";
import { canViewVendors, loadPrices, loadVendors } from "@/lib/vendorServer";
import { fmtDate, todayIso } from "@/lib/format";
import { fmtQty } from "@/lib/dunnage";
import { balances, byDate, effect, entryTitle } from "@/lib/stock";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { stock, vi, l, canOpenJobs } = await stockPage();
  if (!stock) return <StockSetup vi={vi} />;
  const { id } = await params,
    m = stock.materials.find((x) => x.id === id);
  if (!m) notFound();
  const vendors = canViewVendors(await requireUser()) ? await loadVendors() : null;
  const prices = vendors ? (await loadPrices()).filter((p) => p.materialId === m.id) : [];
  const offers = (vendors ?? [])
    .map((v) => ({ v, all: byNewest(prices.filter((p) => p.vendorId === v.id)) }))
    .filter((x) => x.all.length)
    .map((x) => ({ ...x, now: priceOn(x.all, todayIso()) }))
    .sort((a, b) => (a.now?.price ?? Infinity) - (b.now?.price ?? Infinity));
  const now = balances(stock)[m.id],
    total = Math.round((now.KHO + now.DO) * 1000) / 1000;
  // shares only make sense while neither place is below zero
  const share = total > 0 && now.KHO >= 0 && now.DO >= 0 ? (now.KHO / total) * 100 : null;
  const pct = (n: number) => n.toLocaleString(vi ? "vi-VN" : "en", { maximumFractionDigits: 1 }) + "%";
  const history = stock.entries.filter((e) => e.done && e.lines.some((x) => x.material === m.id)).sort((a, b) => byDate(b, a));
  const change = (n: number) => (
    <td className={`text-right tabular-nums ${n > 0 ? "text-emerald-700 dark:text-emerald-400" : n < 0 ? "text-red-600 dark:text-red-400" : "text-slate-400"}`}>{n ? (n > 0 ? "+" : "−") + fmtQty(Math.abs(n)) : "—"}</td>
  );
  return (
    <div className="stack">
      <div className="muted">
        <Link className="link" href="/inventory">
          {l("Tồn kho", "Stock on hand")}
        </Link>{" "}
        / {m.code}
      </div>
      <div>
        <h1 className="h1">{m.name}</h1>
        <p className="muted mt-1">
          {m.code} · {l("Đơn vị", "Unit")}: {m.unit}
          {!m.active && ` · ${l("Ngừng dùng", "Not in use")}`}
        </p>
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        <Stat name={l("Kho", "Warehouse")} value={fmtQty(now.KHO)} red={now.KHO < 0} />
        <Stat name={l("Đò", "Boat")} value={fmtQty(now.DO)} red={now.DO < 0} />
        <Stat name={l("Tổng tồn", "Total")} value={fmtQty(total)} />
      </div>
      {share !== null && (
        <section className="card">
          <h2 className="section-title mb-3">{l("Phân bổ tồn kho", "Where it is")}</h2>
          <div className="flex h-6 gap-1" aria-hidden>
            {share > 0 && <div className="rounded-md bg-[#2c4260] dark:bg-sky-700" style={{ width: share + "%" }} />}
            {share < 100 && <div className="rounded-md bg-[#93b4d0]" style={{ width: 100 - share + "%" }} />}
          </div>
          <div className="muted mt-2 flex justify-between">
            <span>
              {l("Kho", "Warehouse")} · {pct(share)}
            </span>
            <span>
              {l("Đò", "Boat")} · {pct(100 - share)}
            </span>
          </div>
        </section>
      )}
      {offers.length > 0 && (
        <section className="card">
          <h2 className="section-title mb-3">{l("Nhà cung cấp & đơn giá", "Suppliers & prices")}</h2>
          <div className="overflow-x-auto">
            <table className="table">
              <thead>
                <tr>
                  <th>{l("Nhà cung cấp", "Supplier")}</th>
                  <th className="!text-right">{l("Đơn giá hiện hành", "Current price")}</th>
                  <th>{l("Áp dụng từ", "From")}</th>
                </tr>
              </thead>
              <tbody>
                {offers.map(({ v, now: p }) => (
                  <tr key={v.id}>
                    <td>
                      <Link className="link" href={`/vendors/${v.id}?tab=goods`}>
                        {v.name}
                      </Link>
                      {!v.active && <span className="text-xs text-slate-500"> · {l("Ngừng dùng", "Inactive")}</span>}
                    </td>
                    <td className="text-right tabular-nums">{p ? p.price.toLocaleString("vi-VN") + " ₫" : "—"}</td>
                    <td>{p ? fmtDate(p.validFrom) : l("Sắp áp dụng", "Upcoming")}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
      <section className="card">
        <h2 className="section-title mb-3">{l("Lịch sử giao dịch", "History")}</h2>
        {history.length ? (
          <div className="overflow-x-auto">
            <table className="table">
              <thead>
                <tr>
                  <th>{l("Ngày", "Date")}</th>
                  <th>{l("Nội dung", "What")}</th>
                  <th className="!text-right">{l("Kho", "Warehouse")}</th>
                  <th className="!text-right">{l("Đò", "Boat")}</th>
                </tr>
              </thead>
              <tbody>
                {history.map((e) => {
                  const qty = e.lines.filter((x) => x.material === m.id).reduce((n, x) => n + x.qty, 0),
                    d = effect(e, qty);
                  return (
                    <tr key={e.id}>
                      <td className="whitespace-nowrap">{fmtDate(e.date)}</td>
                      <td>
                        {entryTitle(e, vi)}
                        <div className="text-xs text-slate-500">
                          {e.type === "SHIP" && canOpenJobs ? (
                            <Link className="link" href={`/jobs/${e.jobId}?tab=deliveries`}>
                              {e.ref}
                            </Link>
                          ) : (
                            e.ref
                          )}
                          {e.party && ` · ${e.party}`}
                        </div>
                      </td>
                      {change(d.KHO)}
                      {change(d.DO)}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="muted">{l("Chưa có giao dịch nào.", "Nothing yet.")}</p>
        )}
      </section>
    </div>
  );
}
