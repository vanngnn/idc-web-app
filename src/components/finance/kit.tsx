import Link from "next/link";

export { good, num, owed } from "./look";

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

/** Tabs of a whole page: underlined, with how many wait. */
export function PageTabs({ items, at }: { items: [key: string, name: string, href: string, count?: number][]; at: string }) {
  return (
    <nav className="flex gap-6 overflow-x-auto border-b border-slate-200 dark:border-slate-700 print:hidden">
      {items.map(([k, name, href, n]) => (
        <Link key={k} href={href} aria-current={at === k ? "page" : undefined} className={`-mb-px flex items-center gap-2 whitespace-nowrap border-b-2 px-1 pb-3 text-sm ${at === k ? "border-teal-600 font-semibold text-teal-700 dark:border-teal-400 dark:text-teal-300" : "border-transparent text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white"}`}>
          {name}
          {!!n && <span className="rounded-full bg-orange-500 px-2 py-0.5 text-xs font-semibold tabular-nums text-white">{n}</span>}
        </Link>
      ))}
    </nav>
  );
}
