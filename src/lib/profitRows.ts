import "server-only";
import type { ProfitRow } from "@/components/finance/ProfitTable";
import { add, type Figures, type Voyage } from "./register";
import { serviceName } from "./workspace";

/** Voyages as table rows, with company overhead as the last one and the total. */
export function profitRows({ voyages, overhead }: { voyages: Voyage[]; overhead?: Figures }, lang: string): { rows: ProfitRow[]; total: ProfitRow } {
  const vi = lang === "vi";
  const rows: ProfitRow[] = voyages.map((v) => ({
    id: v.job.id,
    name: v.job.code,
    sub: v.job.vesselName || v.job.title,
    href: "/jobs/" + v.job.id,
    revenue: v.revenue,
    cost: v.cost,
    pending: v.pending,
    noRate: v.noRate,
    lines: v.lines.map((x) => ({
      id: x.job.id + (x.general ? "g" : ""),
      name: x.general ? (vi ? "Chi phí chung" : "General cost") : x.job.code,
      sub: x.general ? (vi ? "Cả chuyến tàu" : "Whole voyage") : serviceName(x.job.service, lang),
      href: "/jobs/" + x.job.id,
      revenue: x.revenue,
      cost: x.cost,
      pending: x.pending,
      noRate: x.job.id === v.job.id && !x.general ? v.noRate : undefined,
      lines: [],
    })),
  }));
  if (overhead && (overhead.cost || overhead.pending)) rows.push({ id: "overhead", name: vi ? "Chi phí chung công ty" : "Company overhead", sub: "", ...overhead, lines: [] });
  return { rows, total: { id: "total", name: vi ? "Tổng cộng" : "Total", sub: "", ...add(rows), noRate: rows.reduce((n, r) => n + (r.noRate ?? 0), 0), lines: [] } };
}
