import Link from "next/link";
import { StockSetup, stockPage } from "@/components/stock/stockPage";
import { PrintButton } from "@/components/stock/PrintButton";
import { fmtDate } from "@/lib/format";
import { fmtQty } from "@/lib/dunnage";
import { byDate } from "@/lib/stock";

/** Delivery receipts to print and have signed: one page per ship delivery between two days. */
export default async function Page({ searchParams }: { searchParams: Promise<{ from?: string; to?: string }> }) {
  const { stock, vi, l } = await stockPage();
  if (!stock) return <StockSetup vi={vi} />;
  const { from = "", to = "" } = await searchParams;
  const list = stock.entries.filter((e) => e.type === "SHIP" && e.date && e.date >= from && e.date <= to).sort(byDate);
  const cell = "border border-slate-400 px-3 py-2";
  return (
    <div className="stack">
      <div className="row print:hidden">
        <div>
          <Link className="link" href="/inventory/schedule">
            {l("Lịch cấp vật tư", "Material schedule")}
          </Link>{" "}
          / {l("Biên nhận", "Receipts")} ({list.length})
        </div>
        {list.length > 0 && <PrintButton text={l("In / Lưu PDF", "Print / Save PDF")} />}
      </div>
      {!list.length && <p className="card">{l("Không có đợt cấp nào trong những ngày này.", "No deliveries on these days.")}</p>}
      {list.map((e) => (
        <article key={e.id} className="mx-auto w-full max-w-3xl break-after-page rounded-xl bg-white p-8 text-black last:break-after-auto print:max-w-none print:p-0">
          <p className="font-semibold">INDOCHINA SHIPPING</p>
          <h1 className="mt-6 text-center text-xl font-bold">BIÊN NHẬN GIAO VẬT TƯ</h1>
          <p className="text-center">DELIVERY RECEIPT</p>
          <dl className="mt-6 grid grid-cols-2 gap-x-6 gap-y-2 text-sm">
            {[
              ["Số / Ref", e.ref],
              ["Ngày / Date", [fmtDate(e.date), e.time].filter(Boolean).join(" ")],
              ["Tàu / Vessel", e.vessel],
              ["Phao / Buoy", e.buoy || "…………………"],
              ["Hồ sơ / Job", e.jobCode],
            ].map(([k, v]) => (
              <div key={k} className="flex gap-2">
                <dt className="text-slate-600">{k}:</dt>
                <dd className="font-semibold">{v}</dd>
              </div>
            ))}
          </dl>
          <table className="mt-6 w-full border-collapse text-sm">
            <thead>
              <tr>
                {["STT / No.", "Vật tư / Material", "ĐVT / Unit", "Số lượng / Quantity"].map((x, i) => (
                  <th key={x} className={`${cell} ${i === 3 ? "text-right" : "text-left"}`}>
                    {x}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {e.lines.map((x, i) => (
                <tr key={i}>
                  <td className={cell}>{i + 1}</td>
                  <td className={cell}>{x.name}</td>
                  <td className={cell}>{x.unit}</td>
                  <td className={`${cell} text-right tabular-nums`}>{fmtQty(x.qty)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {e.note && (
            <p className="mt-4 whitespace-pre-wrap text-sm">
              Ghi chú / Remarks: {e.note}
            </p>
          )}
          <div className="mt-10 grid grid-cols-2 gap-6 pb-24 text-center text-sm">
            <div>
              <strong>Bên giao / Delivered by</strong>
              <p className="text-slate-600">(Ký, ghi rõ họ tên / Signature, full name)</p>
            </div>
            <div>
              <strong>Bên nhận / Received by</strong>
              <p className="text-slate-600">(Ký, đóng dấu tàu / Signature, ship&apos;s stamp)</p>
            </div>
          </div>
        </article>
      ))}
    </div>
  );
}
