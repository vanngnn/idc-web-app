"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { saveStockCost } from "@/actions/payments";
import { vnd } from "@/lib/finance";
import { Field, Modal } from "../Modal";

/** Lets accounting enter what the supplier really charged for a purchase. */
export function StockCost({ vi, id, lines, extra }: { vi: boolean; id: string; lines: { id: string; name: string; qty: number; unit: string; price: number | null }[]; extra: number }) {
  const l = (a: string, b: string) => (vi ? a : b);
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [price, setPrice] = useState<Record<string, string>>({});
  const [more, setMore] = useState("");
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  const num = (s: string) => Number(s.replace(/\D/g, "")) || 0;
  const dots = (s: string) => (s.replace(/\D/g, "") ? num(s).toLocaleString("vi-VN") : "");
  const begin = () => {
    setPrice(Object.fromEntries(lines.map((x) => [x.id, x.price === null ? "" : x.price.toLocaleString("vi-VN")])));
    setMore(extra ? extra.toLocaleString("vi-VN") : "");
    setError("");
    setOpen(true);
  };
  const total = lines.reduce((n, x) => n + Math.round(x.qty * num(price[x.id] ?? "")), 0) + num(more);
  return (
    <>
      <button type="button" className="btn btn-sm" onClick={begin}>{l("Sửa đơn giá", "Edit prices")}</button>
      {open && (
        <Modal title={l("Đơn giá mua", "Purchase prices")} onClose={() => setOpen(false)}>
          <form
            className="space-y-3"
            onSubmit={(e) => {
              e.preventDefault();
              start(async () => {
                // a price left empty stays unknown
                const r = await saveStockCost(id, Object.fromEntries(Object.entries(price).filter(([, v]) => v).map(([k, v]) => [k, num(v)])), num(more));
                if (r.error) return setError(r.error);
                setOpen(false);
                router.refresh();
              });
            }}
          >
            {lines.map((x) => (
              <Field key={x.id} label={`${x.name} · ${x.qty.toLocaleString("vi-VN")} ${x.unit}`}>
                <input className="input text-right tabular-nums" inputMode="numeric" value={price[x.id] ?? ""} onChange={(e) => setPrice({ ...price, [x.id]: dots(e.target.value) })} placeholder={l("Đơn giá", "Unit price")} aria-label={x.name} />
              </Field>
            ))}
            <Field label={l("Bốc xếp / Vận chuyển", "Handling / transport")}>
              <input className="input text-right tabular-nums" inputMode="numeric" value={more} onChange={(e) => setMore(dots(e.target.value))} aria-label={l("Bốc xếp / Vận chuyển", "Handling / transport")} />
            </Field>
            <p className="row font-semibold"><span>{l("Tổng tiền", "Total")}</span><span className="tabular-nums">{vnd(total)}</span></p>
            {error && <p className="error" role="alert">{error}</p>}
            <div className="flex justify-end gap-2">
              <button type="button" className="btn" onClick={() => setOpen(false)}>{l("Hủy", "Cancel")}</button>
              <button className="btn-primary" disabled={pending}>{l("Lưu", "Save")}</button>
            </div>
          </form>
        </Modal>
      )}
    </>
  );
}
