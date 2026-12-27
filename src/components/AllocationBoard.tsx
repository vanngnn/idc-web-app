"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { ChevronRight } from "lucide-react";
import { assignJob } from "@/actions/jobs";
import type { Lang } from "@/lib/i18n";
import { codes, serviceName, type Service } from "@/lib/workspace";
import { JobStatusBadge } from "./Badges";
import { BLUE, GREEN, ORANGE, ORANGE_TEXT, Pick, RED_TEXT, SearchBox, Stat } from "./stock/kit";

export type RefCard = { id: string; code: string; vessel: string; service: Service; status: string; href: string; date: string; done: number; total: number; /** empty while nobody is in charge */ owner: string; canEdit: boolean };
type Person = { id: string; name: string; active: boolean };

const TONE: Record<Service, string> = { AGY: BLUE, CC: "bg-violet-100 text-violet-800 dark:bg-violet-950 dark:text-violet-300", DN: "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300", SPP: GREEN };
/** Entry for Refs without anyone in charge; ids of people are never empty. */
const NOBODY = "";
const plain = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/gi, "d").toLowerCase();

/** Phân công công việc: who is in charge of which open Ref, by person or as one list. */
export function AllocationBoard({ lang, refs, people }: { lang: Lang; refs: RefCard[]; people: Person[] }) {
  const l = (vi: string, en: string) => (lang === "vi" ? vi : en);
  const router = useRouter();
  const [view, setView] = useState<"people" | "refs">("people");
  const [chosen, setChosen] = useState<string | null>(null);
  const [find, setFind] = useState("");
  const [service, setService] = useState("");
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");

  const of = (id: string) => refs.filter((r) => r.owner === id);
  const staff = people.map((p) => ({ ...p, refs: of(p.id) })).sort((a, b) => b.refs.length - a.refs.length || a.name.localeCompare(b.name, "vi")),
    free = of(NOBODY),
    who = chosen ?? (staff[0]?.refs.length ? staff[0].id : NOBODY);
  const kinds = (list: RefCard[]) => codes.filter((c) => list.some((r) => r.service === c)).map((c) => serviceName(c, lang)).join(" · ");
  const person = staff.find((p) => p.id === who),
    title = person?.name ?? l("Chưa phân công", "Unassigned");
  const has = (text: string) => plain(text).includes(plain(find.trim()));

  const assign = async (r: RefCard, to: string) => {
    setBusy(r.id);
    setChosen(who); // the list is reordered by the change; stay on this person
    setError("");
    const x = await assignJob(r.id, to).catch((): { error?: string } => ({ error: l("Không kết nối được máy chủ. Thử lại.", "Couldn't reach the server. Try again.") }));
    setBusy("");
    if (x.error) setError(x.error);
    else router.refresh();
  };
  const owner = (r: RefCard) =>
    r.canEdit ? (
      <select className={`w-40 max-w-full rounded-full border border-stone-300 bg-white px-3 py-1 text-sm dark:border-slate-700 dark:bg-slate-900 ${r.owner ? "" : ORANGE_TEXT}`} aria-label={l(`Người phụ trách ${r.code}`, `Person in charge of ${r.code}`)} disabled={!!busy} value={r.owner} onChange={(e) => void assign(r, e.target.value)}>
        <option value="">{l("Chưa phân công", "Unassigned")}</option>
        {people.filter((p) => p.active || p.id === r.owner).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
      </select>
    ) : (
      <span className={r.owner ? "" : ORANGE_TEXT}>{people.find((p) => p.id === r.owner)?.name ?? l("Chưa phân công", "Unassigned")}</span>
    );
  const pill = (r: RefCard) => <span className={`pill ${TONE[r.service]}`}>{r.service}</span>;
  const services = (
    <Pick className="w-full sm:w-56" label={l("Dịch vụ", "Service")} value={service} onChange={setService}>
      <option value="">{l("Tất cả dịch vụ", "All services")}</option>
      {codes.map((c) => <option key={c} value={c}>{serviceName(c, lang)}</option>)}
    </Pick>
  );
  const row = (id: string, name: string, list: RefCard[]) => (
    <button key={id} type="button" aria-pressed={who === id} onClick={() => setChosen(id)} className={`flex w-full items-center gap-3 rounded-xl border px-3 py-2.5 text-left ${who === id ? "border-sky-600 bg-sky-50 dark:border-sky-500 dark:bg-sky-950" : "border-slate-200 bg-white hover:border-sky-400 dark:border-slate-700 dark:bg-slate-900"}`}>
      <span aria-hidden className={`grid h-9 w-9 shrink-0 place-items-center rounded-full text-sm ${id ? "bg-[#10263e] text-white dark:bg-slate-700" : ORANGE}`}>{id ? name.trim().split(" ").at(-1)![0]?.toUpperCase() : "?"}</span>
      <span className="min-w-0 flex-1">
        <span className="block truncate font-medium">{name}</span>
        {id && <span className="muted block truncate">{kinds(list) || l("Chưa có Ref", "No Refs")}</span>}
      </span>
      <span className={`pill tabular-nums ${!id && list.length ? ORANGE : "bg-slate-200 text-slate-700 dark:bg-slate-700 dark:text-slate-200"}`}>{list.length}</span>
    </button>
  );

  const shown = (view === "refs" ? refs.filter((r) => has(`${r.code} ${r.vessel} ${people.find((p) => p.id === r.owner)?.name ?? ""}`)) : of(who)).filter((r) => !service || r.service === service);
  const none = <p className="muted rounded-xl border border-dashed border-slate-300 p-6 text-center dark:border-slate-700">{service || (view === "refs" && find) ? l("Không có Ref phù hợp.", "No matching Refs.") : l("Không có Ref nào đang mở.", "No open Refs.")}</p>;

  return (
    <div className="stack">
      <div className="row flex-wrap">
        <div>
          <h1 className="h1">{l("Phân công công việc", "Work Allocation")}</h1>
          <p className="muted mt-1">{l("Quản lý hồ sơ theo nhân viên", "Jobs by person in charge")}</p>
        </div>
        <div className="flex gap-1 rounded-lg bg-slate-100 p-1 text-sm dark:bg-slate-800">
          {([["people", l("Nhân viên", "Employees")], ["refs", l("Tất cả Ref", "All Refs")]] as const).map(([k, text]) => (
            <button key={k} type="button" aria-pressed={view === k} onClick={() => { setView(k); setFind(""); }} className={`rounded-md px-3 py-1.5 ${view === k ? "bg-white font-medium shadow-sm dark:bg-slate-600" : "text-slate-600 dark:text-slate-300"}`}>{text}</button>
          ))}
        </div>
      </div>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <Stat name={l("Ref đang mở", "Open Refs")} value={refs.length} />
        <Stat name={l("Đang phụ trách", "In charge")} value={l(`${staff.filter((p) => p.refs.length).length} nhân viên`, `${staff.filter((p) => p.refs.length).length} people`)} />
        <Stat name={l("Chưa phân công", "Unassigned")} value={<span className={free.length ? ORANGE_TEXT : ""}>{free.length} Ref</span>} />
      </div>
      {error && <p role="alert" className={`text-sm ${RED_TEXT}`}>{error}</p>}
      {view === "people" ? (
        <div className="grid gap-6 border-t border-slate-200 pt-5 dark:border-slate-800 lg:grid-cols-[300px_1fr]">
          <section className="min-w-0 space-y-2">
            <h2 className="section-title">{l("Nhân viên", "Employees")}</h2>
            {/* a long list would push the Refs off a phone's screen */}
            <Pick className="lg:hidden" label={l("Chọn nhân viên", "Choose an employee")} value={who} onChange={setChosen}>
              {staff.map((p) => <option key={p.id} value={p.id}>{p.name} ({p.refs.length})</option>)}
              <option value={NOBODY}>{l("Chưa phân công", "Unassigned")} ({free.length})</option>
            </Pick>
            <div className="hidden space-y-2 lg:block">
              <div className="flex"><SearchBox value={find} onChange={setFind} hint={l("Tìm nhân viên...", "Find an employee...")} /></div>
              {staff.filter((p) => has(p.name)).map((p) => row(p.id, p.name, p.refs))}
              {row(NOBODY, l("Chưa phân công", "Unassigned"), free)}
            </div>
          </section>
          <section className="min-w-0 space-y-3">
            <div className="row flex-wrap">
              <div>
                <h2 className="text-lg font-semibold">{title}</h2>
                <p className="muted">{l(`${of(who).length} Ref đang mở`, `${of(who).length} open Refs`)}</p>
              </div>
              {services}
            </div>
            {shown.length
              ? shown.map((r) => (
                  <article key={r.id} className="relative rounded-xl border border-slate-200 bg-white p-4 hover:border-sky-400 dark:border-slate-700 dark:bg-slate-900">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        {/* the link covers the card; the list of people sits above it */}
                        <Link href={r.href} className="break-words font-semibold after:absolute after:inset-0">{r.vessel}</Link>
                        <div className="mt-1 flex items-center gap-2 text-sm"><span className="text-sky-700 dark:text-sky-400">{r.code}</span>{pill(r)}</div>
                      </div>
                      <ChevronRight size={18} aria-hidden className="mt-1 shrink-0 text-slate-400" />
                    </div>
                    <div className="mt-2 flex items-center justify-between gap-3 text-sm"><span>{r.date}</span><JobStatusBadge status={r.status} lang={lang} /></div>
                    <div className="mt-2 flex items-center gap-3 text-sm">
                      <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700"><div className="h-full rounded-full bg-emerald-600" style={{ width: `${r.total ? (r.done / r.total) * 100 : 0}%` }} /></div>
                      <span className="tabular-nums">{r.done}/{r.total} {l("công việc", "tasks")}</span>
                    </div>
                    {r.canEdit && <div className="relative z-[1] mt-3 flex w-fit max-w-full items-center gap-2 text-sm"><span className="muted">{l("Phụ trách", "In charge")}</span>{owner(r)}</div>}
                  </article>
                ))
              : none}
          </section>
        </div>
      ) : (
        <section className="space-y-3 border-t border-slate-200 pt-5 dark:border-slate-800">
          <div className="flex flex-wrap gap-2"><SearchBox value={find} onChange={setFind} hint={l("Tìm Ref, tàu, nhân viên...", "Find a Ref, vessel or person...")} />{services}</div>
          {shown.length ? (
            <div className="card overflow-x-auto">
              <table className="table max-sm:[&_td]:!px-1.5 max-sm:[&_th]:!px-1.5">
                <thead>
                  <tr>
                    <th>Ref</th>
                    <th className="max-md:hidden">{l("Tàu", "Vessel")}</th>
                    <th className="max-md:hidden">{l("Ngày", "Date")}</th>
                    <th className="max-md:hidden">{l("Công việc", "Tasks")}</th>
                    <th className="max-sm:hidden">{l("Trạng thái", "Status")}</th>
                    <th>{l("Phụ trách", "In charge")}</th>
                  </tr>
                </thead>
                <tbody>
                  {shown.map((r) => (
                    <tr key={r.id}>
                      <td>
                        <span className="flex flex-wrap items-center gap-x-2"><Link className="link whitespace-nowrap" href={r.href}>{r.code}</Link>{pill(r)}</span>
                        <div className="muted md:hidden">{r.vessel}<br />{r.date} · {r.done}/{r.total}</div>
                      </td>
                      <td className="max-md:hidden">{r.vessel}</td>
                      <td className="whitespace-nowrap max-md:hidden">{r.date}</td>
                      <td className="tabular-nums max-md:hidden">{r.done}/{r.total}</td>
                      <td className="max-sm:hidden"><JobStatusBadge status={r.status} lang={lang} /></td>
                      <td>{owner(r)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            none
          )}
        </section>
      )}
    </div>
  );
}
