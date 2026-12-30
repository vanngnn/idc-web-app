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
  CalendarDays,
  CarFront,
  Folder,
  ListChecks,
  UserRoundCheck,
  ChartBar,
  Contact,
  ArrowLeftRight,
  ArrowDownLeft,
  ArrowUpRight,
  ReceiptText,
  ChartPie,
  ChartColumn,
  Shield,
  ChevronDown,
  Search,
  Menu,
  Settings,
  LogOut,
  PanelLeftClose,
  UserRound,
  HandCoins,
  Wallet,
  ClipboardCheck,
  ClipboardList,
  Warehouse,
  Building2,
  Store,
  Truck,
  Users,
  type LucideIcon,
} from "lucide-react";
import { Prefs } from "./Prefs";
import { logout } from "@/app/login/actions";
import { isDirectService, label, serviceName, serviceHref } from "@/lib/workspace";
import type { Lang } from "@/lib/i18n";
const icons: Record<string, LucideIcon> = {
  dashboard: LayoutDashboard,
  notifications: Bell,
  customers: Building2,
  owners: Anchor,
  vessels: Ship,
  vendors: Store,
  jobs: BriefcaseBusiness,
  "client-services": Layers,
  agy: Anchor,
  schedule: CalendarDays,
  cars: CarFront,
  documents: Folder,
  inventory: Warehouse,
  "inventory/transactions": ArrowLeftRight,
  "inventory/schedule": CalendarDays,
  "inventory/counts": ClipboardList,
  "inventory/materials": Layers,
  tasks: ListChecks,
  allocation: UserRoundCheck,
  workload: ChartBar,
  employees: Contact,
  payroll: Wallet,
  receivable: ArrowDownLeft,
  payable: ArrowUpRight,
  "payable/staff": Users,
  "payable/vendors": Truck,
  expenses: ReceiptText,
  transactions: ArrowLeftRight,
  "transactions/staff": Users,
  "transactions/vendors": Truck,
  "transactions/clients": Building2,
  profitability: ChartPie,
  "my-expenses": UserRound,
  reimbursements: HandCoins,
  advances: Wallet,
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
  allowed,
  count,
  finance = false,
  stock = false,
  approver = false,
  teamApprover = false,
  approvals = 0,
  reports = 0,
  children,
}: {
  /** can see Tài chính & Kế toán */
  finance?: boolean;
  /** can see Kho & Vật tư */
  stock?: boolean;
  approver?: boolean;
  /** department lead or deputy: approves, but doesn't pay */
  teamApprover?: boolean;
  approvals?: number;
  /** reported transfers waiting for this person */
  reports?: number;
  lang: Lang;
  theme: string;
  userName: string;
  role: string;
  admin: boolean;
  clients: boolean;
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
    const href = code ? serviceHref(code) : key === "payable/vendors" ? "/payable" : "/" + key;
    const selected =
      path === href ||
      (key === "payable/vendors" && path.startsWith("/payable/") && !path.startsWith("/payable/staff")) ||
      (key === "payable/staff" && path.startsWith("/payable/staff/")) ||
      (key === "my-expenses" && path === "/my-expenses/report") ||
      (key === "expense-approvals" && path === "/expense-approvals/report") ||
      (key === "agy" && path === "/agy") ||
      (key === "client-services" && path.startsWith("/operations/services/") && path !== serviceHref("AGY")) ||
      (["receivable", "transactions", "jobs", "client-services", "customers", "owners", "vessels"].includes(key) && path.startsWith(href + "/"));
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
        {key === "transactions" && reports > 0 && (
          <span className="ml-auto rounded-full bg-amber-500/20 px-2 text-amber-400">{reports}</span>
        )}
        {key === "expense-approvals" && approvals > 0 && (
          <span className="ml-auto rounded-full bg-amber-500/20 px-2 text-amber-400">{approvals}</span>
        )}
      </Link>
    );
  };
  /** "Phải trả": opens into what is owed to staff and to vendors. */
  const payable = (
    <details key="payable" open={path === "/payable" || path.startsWith("/payable/") || undefined} className="group/sub">
      <summary className={`flex cursor-pointer list-none items-center gap-2 rounded-md px-2 py-[7px] text-[13px] leading-4 text-slate-200 hover:bg-white/10 [&::-webkit-details-marker]:hidden ${path.startsWith("/payable") ? "bg-white/10 font-semibold text-white" : ""}`}>
        <ArrowUpRight size={15} strokeWidth={1.6} aria-hidden />
        {title("payable")}
        <ChevronDown size={14} aria-hidden className="ml-auto transition-transform group-open/sub:rotate-0 -rotate-90" />
      </summary>
      <div className="my-1 ml-4 space-y-0.5 border-l border-white/20 pl-2">
        {link("payable/staff")}
        {link("payable/vendors")}
      </div>
    </details>
  );
  /** "Giao dịch": the ledger itself, and opens into employees, vendors and clients. */
  const inside = path === "/transactions" || path.startsWith("/transactions/"),
    ledger = (
    <details key="transactions" open={inside || undefined} className="group/sub">
      <summary className={`flex cursor-pointer list-none items-center rounded-md text-[13px] leading-4 text-slate-200 hover:bg-white/10 [&::-webkit-details-marker]:hidden ${inside ? "bg-white/10 font-semibold text-white" : ""}`}>
        <Link prefetch={false} href="/transactions" onClick={() => setMobile(false)} aria-current={path === "/transactions" ? "page" : undefined} className="flex min-w-0 flex-1 items-center gap-2 rounded-md py-[7px] pl-2">
          <ArrowLeftRight size={15} strokeWidth={1.6} aria-hidden />
          {title("transactions")}
          <Pending />
          {reports > 0 && <span className="ml-auto rounded-full bg-amber-500/20 px-2 font-normal text-amber-400">{reports}</span>}
        </Link>
        <span className="px-2 py-[7px]"><ChevronDown size={14} aria-hidden className="transition-transform group-open/sub:rotate-0 -rotate-90" /></span>
      </summary>
      <div className="my-1 ml-4 space-y-0.5 border-l border-white/20 pl-2">
        {link("transactions/staff")}
        {link("transactions/vendors")}
        {link("transactions/clients")}
      </div>
    </details>
  );
  const group = (name: string, keys: string[]) => (
    <details
      key={name}
      open
      className="mt-3"
    >
      <summary className="flex cursor-pointer items-center justify-between px-2 pb-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
        {title(name)}
        <ChevronDown size={13} />
      </summary>
      {keys.map((k) => (k === "payable" ? payable : k === "transactions" && finance ? ledger : link(k, k === "agy" ? "AGY" : undefined)))}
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
          {group("operations", [
            "jobs",
            ...(allowed.includes("AGY") ? ["agy"] : []),
            ...(allowed.some(isDirectService) ? ["client-services"] : []),
            "allocation",
          ])}
          <hr className="mt-3 border-white/15" />
          {group("dispatch", ["schedule", "cars", "documents"])}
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
          {group("taskGroup", ["tasks"])}
          {group("team", ["workload", "employees", ...(approver ? ["payroll"] : [])])}
          {finance && group("accounts", ["receivable", "payable", "expenses", "transactions", "profitability"])}
          {finance && <hr className="mt-3 border-white/15" />}
          {group("staffExpenses", [
            "my-expenses",
            ...(finance ? [] : ["transactions"]),
            "advances",
            ...(approver || teamApprover ? ["expense-approvals"] : []),
            ...(approver ? ["reimbursements"] : []),
          ])}
          {group("reporting", ["reports"])}
          <hr className="my-3 border-white/15" />
          {link("settings")}
        </nav>
        <details className="border-t border-white/15 pt-3" open={path.startsWith("/admin/") || undefined}>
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
          {admin && <div className="mt-2">{["admin/users", "admin/departments", "admin/configuration", "admin/audit-log"].map((k) => link(k))}</div>}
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
