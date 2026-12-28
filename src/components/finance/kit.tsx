import Link from "next/link";
import { cash, type Account } from "@/lib/accounts";
import type { Payment } from "@/lib/paymentsServer";
import { fmtDate } from "@/lib/format";
import type { Payer } from "./PaymentDialog";
import { RemovePayment } from "./PaymentDialog";

export const num = "text-right tabular-nums whitespace-nowrap";
export const owed = { IN: "text-red-600 dark:text-red-400", OUT: "text-orange-600 dark:text-orange-400" };
export const good = "text-emerald-700 dark:text-emerald-400";

export function Tabs({ items, at }: { items: [key: string, name: string, href: string][]; at: string }) {
  return (
    <nav className="flex gap-1 overflow-x-auto print:hidden">
      {items.map(([k, name, href]) => (
        <Link key={k} href={href} scroll={false} aria-current={at === k ? "page" : undefined} className={`whitespace-nowrap rounded-full px-4 py-2 text-sm ${at === k ? "bg-[#10263e] font-medium text-white dark:bg-slate-100 dark:text-slate-900" : "text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"}`}>
          {name}
        </Link>
      ))}
    </nav>
  );
}

export const NotReady = ({ vi }: { vi: boolean }) => (
  <p className="notice print:hidden">{vi ? "Cơ sở dữ liệu chưa có bảng thanh toán nên chưa ghi nhận được thanh toán ở đây. Các số liệu khác vẫn đúng." : "The payments table hasn't been added to this database, so payments can't be recorded here yet. The other figures are right."}</p>
);

/** Open debts only: what the payment form offers. */
export const payersOf = (list: Account[]): Payer[] =>
  list
    .map((a) => ({ id: a.id, name: a.name, currency: a.currency, charges: a.charges.filter((c) => c.noTa || c.left > 0).sort((x, y) => x.date.localeCompare(y.date)).map((c) => ({ key: c.key, ref: c.ref, text: [c.title, c.sub].filter(Boolean).join(" · "), left: c.left, noTa: c.noTa })) }))
    .filter((a) => a.charges.length);
export const accountNames = (list: Payment[] | null) => [...new Set((list ?? []).map((p) => p.account).filter((x): x is string => !!x))].sort((a, b) => a.localeCompare(b, "vi"));

/** Payments of one or several accounts, newest first. */
export function PaidTable({ accounts, vi, canPay, side, showName = true }: { accounts: Account[]; vi: boolean; canPay: boolean; side: "IN" | "OUT"; showName?: boolean }) {
  const l = (a: string, b: string) => (vi ? a : b);
  const rows = accounts.flatMap((a) => a.paid.map((p) => ({ a, p }))).sort((x, y) => y.p.date.localeCompare(x.p.date));
  if (!rows.length) return <p className="muted py-8 text-center">{l("Chưa có khoản thanh toán nào", "No payments yet")}</p>;
  return (
    <div className="overflow-x-auto">
      <table className="table">
        <thead>
          <tr>
            <th>{l("Ngày", "Date")}</th>
            {showName && <th>{side === "IN" ? l("Khách hàng", "Client") : l("Nhà cung cấp", "Supplier")}</th>}
            <th>Ref</th>
            <th>{l("Hình thức / Tài khoản", "Method / Account")}</th>
            <th>{l("Ghi chú", "Notes")}</th>
            <th className="!text-right">{l("Số tiền", "Amount")}</th>
            {canPay && <th className="print:hidden" />}
          </tr>
        </thead>
        <tbody>
          {rows.map(({ a, p }) => (
            <tr key={p.id}>
              <td className="whitespace-nowrap">{fmtDate(p.date) || "—"}</td>
              {showName && <td>{a.short || a.name}</td>}
              <td className="whitespace-nowrap">{p.ref}</td>
              <td>{[p.method, p.account].filter(Boolean).join(" · ") || p.what || "—"}</td>
              <td className="text-slate-500">{[p.method && p.what, p.reference, p.note, p.by].filter(Boolean).join(" · ")}</td>
              <td className={`${num} font-semibold ${good}`}>{cash(p.amount, a.currency, vi)}</td>
              {canPay && <td className="print:hidden">{p.removable && <RemovePayment id={p.id} what={`${p.ref} · ${cash(p.amount, a.currency, vi)}`} vi={vi} />}</td>}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
