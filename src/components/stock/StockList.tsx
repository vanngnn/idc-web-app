"use client";

import Link from "next/link";
import { useState } from "react";
import { Download } from "lucide-react";
import type { Lang } from "@/lib/i18n";
import { fmtQty } from "@/lib/dunnage";
import { balances, namesOf, nameKey, unknownNames, type Stock, type StockMaterial } from "@/lib/stock";
import { Pick, RED_TEXT, SearchBox, Stat, num, type L } from "./kit";

export function StockList({ lang, stock }: { lang: Lang; stock: Stock }) {
  const l: L = (vi, en) => (lang === "vi" ? vi : en);
  const [q, setQ] = useState("");
  const [show, setShow] = useState("");
  const now = balances(stock);
  const all = stock.materials.filter((m) => m.active || now[m.id].KHO || now[m.id].DO);
  const low = (m: StockMaterial) => (m.minWarehouse !== null && now[m.id].KHO < m.minWarehouse) || (m.minBoat !== null && now[m.id].DO < m.minBoat);
  const list = all.filter(
    (m) =>
      (!q.trim() || nameKey(m.code).includes(nameKey(q)) || namesOf(m).some((n) => n.includes(nameKey(q)))) &&
      (show === "boat" ? now[m.id].DO <= 0 : show === "warehouse" ? now[m.id].KHO <= 0 : show === "low" ? low(m) : true),
  );
  const unknown = unknownNames(stock);
  const cell = (n: number, min: number | null) => (
    <td className={`${num} ${n <= 0 ? RED_TEXT : ""}`}>
      {fmtQty(n)}
      {min !== null && n < min && (
        <div className="text-xs text-orange-700 dark:text-orange-400">
          {l("tối thiểu", "min.")} {fmtQty(min)}
        </div>
      )}
    </td>
  );
  return (
    <section className="space-y-4">
      <div className="row">
        <h1 className="h1">{l("Tồn kho", "Stock on hand")}</h1>
        <a className="btn !rounded-full px-4" href="/api/inventory-export">
          <Download size={15} /> {l("Xuất Excel", "Export to Excel")}
        </a>
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        <Stat name={l("Loại vật tư", "Materials")} value={all.length} />
        <Stat name={l("Vị trí lưu trữ", "Storage places")} value={2} />
        <Stat name={l("Hết hàng trên đò", "Out of stock on the boat")} value={all.filter((m) => now[m.id].DO <= 0).length} red={all.some((m) => now[m.id].DO <= 0)} />
      </div>
      {unknown.length > 0 && (
        <p className="notice">
          {l("Đã cấp hoặc lên lịch nhưng không có trong danh mục (hoặc khác đơn vị tính), nên chưa trừ tồn: ", "Delivered or planned, but not in the catalogue (or in another unit), so not taken off stock: ")}
          <strong>{unknown.join(", ")}</strong>.{" "}
          <Link className="link" href="/inventory/materials">
            {l("Thêm vào danh mục", "Add to the catalogue")}
          </Link>
        </p>
      )}
      <div className="card space-y-4">
        <div className="flex flex-wrap gap-2">
          <SearchBox value={q} onChange={setQ} hint={l("Tìm vật tư…", "Find a material…")} />
          <Pick className="w-56" label={l("Lọc", "Filter")} value={show} onChange={setShow}>
            <option value="">{l("Tất cả vật tư", "All materials")}</option>
            <option value="boat">{l("Hết hàng trên đò", "Out of stock on the boat")}</option>
            <option value="warehouse">{l("Hết hàng trong kho", "Out of stock in the warehouse")}</option>
            <option value="low">{l("Dưới mức tối thiểu", "Below the minimum")}</option>
          </Pick>
        </div>
        <div className="overflow-x-auto">
          <table className="table">
            <thead>
              <tr>
                <th>{l("Mã / Vật tư", "Code / Material")}</th>
                <th>{l("ĐVT", "Unit")}</th>
                <th className="!text-right">{l("Kho", "Warehouse")}</th>
                <th className="!text-right">{l("Đò", "Boat")}</th>
                <th className="!text-right">{l("Tổng tồn", "Total")}</th>
              </tr>
            </thead>
            <tbody>
              {list.map((m) => (
                <tr key={m.id}>
                  <td>
                    <Link className="link font-medium" href={"/inventory/" + m.id}>
                      {m.name}
                    </Link>
                    <div className="text-xs text-slate-500">{m.code}</div>
                  </td>
                  <td className="first-letter:uppercase">{m.unit}</td>
                  {cell(now[m.id].KHO, m.minWarehouse)}
                  {cell(now[m.id].DO, m.minBoat)}
                  <td className={`${num} font-semibold`}>{fmtQty(now[m.id].KHO + now[m.id].DO)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="muted">
          {all.length ? (
            l(`Hiển thị ${list.length} vật tư`, `Showing ${list.length} materials`)
          ) : (
            <>
              {l("Chưa có vật tư nào. ", "No materials yet. ")}
              <Link className="link" href="/inventory/materials">
                {l("Mở danh mục vật tư", "Open the catalogue")}
              </Link>
            </>
          )}
        </p>
      </div>
    </section>
  );
}
