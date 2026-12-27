"use client";
import Link, { useLinkStatus } from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import {
  LayoutDashboard,
  Bell,
  BriefcaseBusiness,
  Layers,
  Anchor,
  Ship,
  Package,
  Wrench,
  CalendarDays,
  Folder,
  CheckSquare,
  ListChecks,
  Columns3,
  CalendarCheck,
  UserRoundCheck,
  ChartBar,
  Contact,
  Wallet,
  Receipt,
  ArrowDownLeft,
  ArrowUpRight,
  Coins,
  ArrowLeftRight,
  ChartPie,
  ChartColumn,
  Shield,
  ChevronDown,
  Search,
  Menu,
  Settings,
  LogOut,
  PanelLeftClose,
  FolderKanban,
  ReceiptText,
  UserRoundPen,
  HandCoins,
  Banknote,
  ClipboardCheck,
  ClipboardList,
  Warehouse,
  Building2,
  Store,
  type LucideIcon,
} from "lucide-react";
import { Prefs } from "./Prefs";
import { logout } from "@/app/login/actions";
import { label, serviceName, serviceHref } from "@/lib/workspace";
import type { Lang } from "@/lib/i18n";
const icons: Record<string, LucideIcon> = {
  dashboard: LayoutDashboard,
  notifications: Bell,
  customers: Building2,
  owners: Anchor,
  vessels: Ship,
  vendors: Store,
  jobs: BriefcaseBusiness,
  services: Layers,
  agy: Anchor,
  CC: Ship,
  DN: Package,
  SPP: Wrench,
  schedule: CalendarDays,
  documents: Folder,
  inventory: Warehouse,
  "inventory/transactions": ArrowLeftRight,
  "inventory/schedule": CalendarDays,
  "inventory/counts": ClipboardList,
  "inventory/materials": Layers,
  tasks: CheckSquare,
  "my-tasks": ListChecks,
  board: Columns3,
  calendar: CalendarCheck,
  allocation: UserRoundCheck,
  workload: ChartBar,
  employees: Contact,
  finance: Wallet,
  invoices: Receipt,
  receivable: ArrowDownLeft,
  payable: ArrowUpRight,
  expenses: Coins,
  transactions: ArrowLeftRight,
  profitability: ChartPie,
  "job-finance": FolderKanban,
  receipts: ReceiptText,
  "my-expenses": UserRoundPen,
  reimbursements: HandCoins,
  advances: Banknote,
  "expense-approvals": ClipboardCheck,
  reports: ChartColumn,
  settings: Settings,
};
/** Spinner on the clicked sidebar link, shown at once while its page loads. */
function Pending() {
  const { pending } = useLinkStatus();
  return pending ? (
    <span
      aria-hidden
      className="ml-auto h-3 w-3 shrink-0 animate-spin rounded-full border-2 border-white/30 border-t-white"
    />
  ) : null;
}
export function Shell({
  lang,
  theme,
  userName,
  role,
  admin,
  clients,
  finance,
  allowed,
  count,
  stock = false,
  approver = false,
  approvals = 0,
  children,
}: {
  /** can see Kho & Vật tư */
  stock?: boolean;
  approver?: boolean;
  approvals?: number;
  lang: Lang;
  theme: string;
  userName: string;
  role: string;
  admin: boolean;
  clients: boolean;
  finance: boolean;
  allowed: string[];
  count: number;
  children: React.ReactNode;
}) {
  const [mobile, setMobile] = useState(false),
    [hidden, hide] = useState(false),
    path = usePathname(),
    vi = lang === "vi";
  const title = (key: string) => label(lang, key);
  const link = (key: string, code?: string) => {
    const href = code ? serviceHref(code) : "/" + key;
    const selected =
      path === href ||
      (key === "agy" && path === "/agy") ||
      (["jobs", "customers", "owners", "vessels"].includes(key) && path.startsWith(href + "/"));
    const Icon = icons[key] || Shield;
    return (
      <Link
        prefetch={false}
        key={key}
        href={href}
        onClick={() => setMobile(false)}
        aria-current={selected ? "page" : undefined}
        className={`flex items-center gap-2 rounded-md px-2 py-[7px] text-[13px] leading-4 ${selected ? "bg-[#314b66] text-white" : "text-slate-200 hover:bg-white/10"}`}
      >
        <Icon size={15} strokeWidth={1.6} />
        {code ? serviceName(code, lang) : title(key)}
        <Pending />
        {code && (
          <small className="ml-auto rounded bg-white/10 px-1">{code}</small>
        )}
        {key === "notifications" && count > 0 && (
          <span className="ml-auto rounded-full bg-sky-700 px-2">{count}</span>
        )}
        {key === "expense-approvals" && approvals > 0 && (
          <span className="ml-auto rounded-full bg-amber-600 px-2">{approvals}</span>
        )}
      </Link>
    );
  };
  const group = (name: string, keys: string[]) => (
    <details
      key={name}
      open={name !== "admin" || path.startsWith("/admin/")}
      className="mt-3"
    >
      <summary className="flex cursor-pointer items-center justify-between px-2 pb-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
        {title(name)}
        <ChevronDown size={13} />
      </summary>
      {keys.map((k) =>
        k === "services" ? (
          <details open key={k}>
            <summary className="flex items-center">
              <div className="flex-1">{link(k)}</div>
              <ChevronDown size={14} className="mr-2 cursor-pointer" />
            </summary>
            <div className="ml-4 border-l border-white/10 pl-1">
              {allowed.map((c) => link(c === "AGY" ? "agy" : c, c))}
            </div>
          </details>
        ) : (
          link(k)
        ),
      )}
    </details>
  );
  return (
    <div className="min-h-screen lg:flex">
      {mobile && (
        <div
          className="fixed inset-0 z-30 bg-black/40 lg:hidden"
          onClick={() => setMobile(false)}
        />
      )}
      <aside
        className={`print:hidden fixed inset-y-0 z-40 flex h-dvh w-[264px] shrink-0 flex-col bg-[#10263e] px-3 py-4 text-white lg:sticky lg:top-0 ${mobile ? "" : "-translate-x-full"} ${hidden ? "lg:hidden" : "lg:translate-x-0"}`}
      >
        <div className="mb-4 flex items-center gap-2 px-1">
          <span className="rounded-lg bg-white p-2 text-sm font-black text-[#10263e]">
            IDC
          </span>
          <div className="flex-1 text-sm font-semibold">
            IDC Workspace
            <div className="text-xs font-normal text-slate-300">
              Indochina Shipping
            </div>
          </div>
          <button
            aria-label="Menu"
            onClick={() => {
              hide(true);
              setMobile(false);
            }}
          >
            <PanelLeftClose size={17} />
          </button>
        </div>
        <form
          action="/search"
          onSubmit={() => setMobile(false)}
          className="mb-3 flex items-center gap-2 rounded-md border border-white/20 px-2 py-2"
        >
          <Search size={15} />
          <input
            name="q"
            required
            className="w-full bg-transparent text-[13px] outline-none"
            placeholder={vi ? "Tìm kiếm toàn hệ thống…" : "Search anything…"}
          />
        </form>
        <nav className="min-h-0 flex-1 overflow-y-auto pb-3 [scrollbar-width:thin]">
          {link("dashboard")}
          {link("notifications")}
          {group("operations", ["jobs", "services", "schedule", "documents"])}
          {(clients || allowed.includes("AGY")) &&
            group("clients", [
              ...(clients ? ["customers"] : []),
              ...(allowed.includes("AGY") ? ["owners", "vessels"] : []),
              ...(clients ? ["vendors"] : []),
            ])}
          {stock &&
            group("stock", [
              "inventory",
              "inventory/transactions",
              "inventory/schedule",
              "inventory/counts",
              "inventory/materials",
            ])}
          {group("taskGroup", ["tasks", "my-tasks", "board", "calendar"])}
          {group("team", ["allocation", "workload", "employees"])}
          {finance &&
            group("accounts", [
              "finance",
              "job-finance",
              "invoices",
              "receivable",
              "expenses",
              "payable",
              "receipts",
              "transactions",
              "profitability",
            ])}
          {group("staffExpenses", [
            "my-expenses",
            "advances",
            ...(approver ? ["expense-approvals", "reimbursements"] : []),
          ])}
          {group("reporting", ["reports"])}
          {admin &&
            group("admin", [
              "admin/users",
              "admin/departments",
              "admin/configuration",
              "admin/audit-log",
            ])}
        </nav>
        <details className="border-t border-white/15 pt-3">
          <summary className="flex cursor-pointer items-center gap-2">
            <span className="grid h-8 w-8 place-items-center rounded-full bg-[#354f6b]">
              {userName[0]}
            </span>
            <span className="flex-1 text-sm">
              {userName}
              <small className="block text-slate-300">{role}</small>
            </span>
            <ChevronDown size={16} />
          </summary>
          {link("settings")}
          <div className="my-2 rounded-lg bg-white p-1 text-slate-900 dark:bg-slate-900 dark:text-white">
            <Prefs lang={lang} theme={theme} />
          </div>
          <form action={logout}>
            <button className="flex items-center gap-2 px-2 text-sm">
              <LogOut size={15} />
              {vi ? "Đăng xuất" : "Sign out"}
            </button>
          </form>
        </details>
      </aside>
      <main className="mx-auto min-w-0 max-w-[1600px] flex-1 p-4 md:p-7">
        <button
          className={`btn mb-3 print:hidden ${hidden ? "" : "lg:hidden"}`}
          aria-label="Menu"
          onClick={() => {
            hide(false);
            setMobile(!matchMedia("(min-width:1024px)").matches);
          }}
        >
          <Menu size={16} />
        </button>
        {children}
      </main>
    </div>
  );
}
