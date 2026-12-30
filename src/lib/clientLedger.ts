import { refHref, tidy, type Account } from "./accounts";
import { shortRefs, vendorLedger } from "./vendorLedger";
import { serviceName } from "./workspace";

export const isMonth = (v?: string) => /^20\d\d-(0[1-9]|1[0-2])$/.test(v ?? "");
export const nextMonth = (m: string, by = 1) => new Date(Date.UTC(Number(m.slice(0, 4)), Number(m.slice(5)) - 1 + by, 1)).toISOString().slice(0, 7);

/** A client's account for one month, like a utility bill: what was owed before, what happened, what carries over. `month` "all" = everything. */
export function clientLedger(a: Account, slips: Map<string, string> | null, lang: string, asked: string | undefined, today: string) {
  const vi = lang === "vi",
    month = asked === "all" ? "" : isMonth(asked) ? asked! : today.slice(0, 7);
  const all = vendorLedger(a);
  const inside = all.filter((r) => !month || r.date.slice(0, 7) === month),
    opening = month ? tidy(all.filter((r) => r.date.slice(0, 7) < month).reduce((n, r) => n + r.amount, 0), a.currency) : 0;
  let balance = opening;
  const rows = inside.map((r) => {
    const c = r.charge,
      p = r.parts[0];
    balance = tidy(balance + r.amount, a.currency);
    const text = c ? `${c.ref} — ${c.key.startsWith("call:") ? "Trip Account" : serviceName(c.service ?? null, lang)}` : `${r.amount > 0 ? (vi ? "Hoàn tiền khách hàng" : "Refund to the client") : "Remittance"} ${slips?.get(r.batch) ?? ""}`.trim();
    const sub = c ? [c.vessel, c.key.startsWith("call:") ? "" : c.title].filter(Boolean).join(" · ") : [p.what, p.method, p.reference, shortRefs(r.parts.map((x) => x.ref), 3) || (p.free ? (p.advance !== undefined ? (vi ? "Trả trước" : "In advance") : vi ? "Chưa phân bổ" : "Not allocated") : "")].filter(Boolean).join(" · ");
    return { key: r.key, date: r.date, text, sub, href: c ? refHref(c.ref, a.currency) : r.batch ? "/transactions/detail/" + r.batch : "", charged: r.amount > 0 ? r.amount : 0, paid: r.amount < 0 ? -r.amount : 0, balance };
  });
  return { month, opening, rows, closing: balance, next: month ? nextMonth(month).split("-").reverse().join("/") : "" };
}
