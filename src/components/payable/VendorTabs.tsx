import Link from "next/link";

/** Top of Phải trả Vendor: where you are, and the two views of it. */
export function VendorHeader({ vi, at }: { vi: boolean; at: "balances" | "costs" }) {
  const l = (a: string, b: string) => (vi ? a : b);
  const tabs = [["balances", "/payable", l("Tổng hợp", "Overview")], ["costs", "/payable?tab=costs", l("Chi phí Vendor", "Vendor costs")]] as const;
  return (
    <>
      <div>
        <div className="muted">{l("Tài chính & Kế toán", "Finance & accounting")} / {l("Phải trả", "Accounts payable")}</div>
        <h1 className="h1 mt-1">{l("Phải trả Vendor", "Owed to vendors")}</h1>
      </div>
      <UnderlineTabs at={at} items={tabs.map(([k, href, name]) => [k, name, href])} />
    </>
  );
}

export function UnderlineTabs({ items, at }: { items: [key: string, name: string, href: string][]; at: string }) {
  return (
    <nav className="flex gap-6 overflow-x-auto border-b border-slate-200 dark:border-slate-700 print:hidden">
      {items.map(([k, name, href]) => (
        <Link key={k} href={href} scroll={false} aria-current={k === at ? "page" : undefined} className={`-mb-px whitespace-nowrap border-b-2 px-1 pb-2.5 text-sm ${k === at ? "border-teal-600 font-semibold text-teal-700 dark:border-teal-400 dark:text-teal-300" : "border-transparent text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200"}`}>
          {name}
        </Link>
      ))}
    </nav>
  );
}

/** Three figures with their currency underneath. */
export function MoneyCards({ items }: { items: [name: string, value: number, tone?: string][] }) {
  return (
    <div className="grid gap-3 sm:grid-cols-3">
      {items.map(([k, v, tone]) => (
        <div key={k} className="rounded-xl border border-slate-200 p-4 dark:border-slate-700">
          <div className="muted">{k}</div>
          <div className={`mt-1 text-2xl font-bold tabular-nums ${tone ?? ""}`}>{v.toLocaleString("vi-VN")}</div>
          <div className="muted mt-2">VND</div>
        </div>
      ))}
    </div>
  );
}
