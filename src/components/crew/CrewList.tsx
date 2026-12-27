"use client";

import { useCallback, useState } from "react";
import { useRouter } from "next/navigation";
import { Download, FileCheck2, Pencil, Trash2 } from "lucide-react";
import { removePerson, setRank, type CrewResult } from "@/actions/crew";
import { crewCount, crewLines, crewSum, type CrewLine, type SignerKind } from "@/lib/crew";
import { fmtDate } from "@/lib/format";
import { GREEN, GREEN_TEXT, ORANGE, ORANGE_TEXT, RED_TEXT, type L } from "../stock/kit";
import { RankOptions, SignerForm } from "./SignerForm";

const wide = "hidden sm:table-cell",
  date = "whitespace-nowrap tabular-nums",
  icon = "rounded p-1.5 text-slate-500 hover:bg-slate-100 disabled:opacity-50 dark:text-slate-400 dark:hover:bg-slate-800";
type Open = { kind: SignerKind; line: CrewLine | null };
export const TITLES: Record<SignerKind, string> = { crewOn: "ON SIGNERS", crewOff: "OFF SIGNERS" };

/** Thuyền viên tab: everyone joining and leaving, one row each, with the places still to be filled in. */
export function CrewList({ l, jobId, values, canEdit }: { l: L; jobId: string; values: Record<string, string>; canEdit: boolean }) {
  const [open, setOpen] = useState<Open | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const router = useRouter();
  const close = useCallback(() => setOpen(null), []);
  const named = [...crewLines("crewOn", values), ...crewLines("crewOff", values)].some((x) => x.f.name);

  const remove = async (kind: SignerKind, x: CrewLine) => {
    const what = x.f.name || [x.f.nationality, x.f.rank].filter(Boolean).join(" ");
    if (!confirm(l(`Xóa ${what} khỏi ${TITLES[kind]}?`, `Remove ${what} from ${TITLES[kind]}?`) + (x.f.file ? l("\nTệp hộ chiếu cũng bị xóa nếu không còn ai dùng.", "\nThe passport file is removed too, unless someone else uses it.") : ""))) return;
    await run(removePerson(jobId, kind, x.id));
  };
  const run = async (work: Promise<CrewResult>) => {
    setBusy(true);
    setError("");
    const r = await work.catch((): CrewResult => ({ error: l("Không kết nối được máy chủ. Thử lại.", "Couldn't reach the server. Try again.") }));
    setBusy(false);
    if (r.ok) router.refresh();
    else setError(r.error ?? "");
  };

  const table = (kind: SignerKind) => {
    const lines = crewLines(kind, values),
      people = lines.filter((x) => x.f.name),
      total = crewCount(kind, values),
      missing = total - people.length;
    const count = new Map<string, number>();
    for (const x of lines) if (x.f.nationality) count.set(x.f.nationality, (count.get(x.f.nationality) ?? 0) + (Number(x.f.qty) || 1));
    const summary = [...[...count].map(([k, n]) => `${n} ${k}`), ...(missing ? [l(`${missing} chưa nhập thông tin`, `${missing} without details`)] : [])].join(" · ");
    // planned places: first those with a nationality, then the ones nothing is known about
    const places: (CrewLine | null)[] = [
      ...lines.filter((x) => !x.f.name).flatMap((x) => Array.from({ length: Number(x.f.qty) || 1 }, () => x)),
      ...Array.from({ length: Math.max(0, total - crewSum(lines)) }, () => null),
    ];
    const rows: (CrewLine | null)[] = [...people, ...places];
    return (
      <section key={kind} className="card">
        <div className="row">
          <h3 className="flex items-center gap-2 text-base font-semibold">
            {TITLES[kind]}
            {total > 0 && <span className={`pill ${kind === "crewOn" && !missing ? GREEN : ORANGE}`}>{people.length}/{total} {l("người", "crew")}</span>}
          </h3>
          {canEdit && (
            <button type="button" className="btn" aria-label={`${l("Thêm", "Add")} ${TITLES[kind]}`} onClick={() => setOpen({ kind, line: null })}>
              + {l("Thêm", "Add")}
            </button>
          )}
        </div>
        <p className="muted mt-1">{summary || l("Chưa có thuyền viên.", "No crew yet.")}</p>
        {rows.length > 0 && (
          <div className="mt-3 overflow-x-auto">
            <table className="table [&_td]:!px-2 [&_th]:!px-2">
              <thead>
                <tr>
                  <th className="w-8">#</th>
                  <th>{l("Họ và tên", "Full name")}</th>
                  {canEdit && <th className={wide}>{l("Giới tính", "Sex")}</th>}
                  {canEdit && <th className={wide}>{l("Ngày sinh", "DOB")}</th>}
                  <th className={wide}>{l("Quốc tịch", "Nationality")}</th>
                  <th className={wide}>Rank</th>
                  {canEdit && <th className={wide}>{l("Số hộ chiếu", "Passport")}</th>}
                  {canEdit && <th className={wide}>{l("Ngày cấp", "Issued")}</th>}
                  {canEdit && <th className={wide}>{l("Hết hạn", "Expires")}</th>}
                  {canEdit && <th className={wide}>{l("Nơi sinh", "Place of birth")}</th>}
                  <th>{canEdit ? l("Tệp", "File") : l("Hộ chiếu", "Passport")}</th>
                  {canEdit && <th className="w-16" />}
                </tr>
              </thead>
              <tbody>
                {rows.map((x, i) => {
                  const f = x?.f ?? {};
                  const href = canEdit && f.file ? `/api/job-files/${f.file}${f.page ? "#page=" + f.page : ""}` : "";
                  // orange: still missing for someone who is already named
                  const cell = (v?: string) => v || <span className={f.name ? ORANGE_TEXT : "muted"}>—</span>;
                  const who = f.name || l(`dòng ${i + 1}`, `row ${i + 1}`);
                  return (
                    <tr key={(x?.id ?? "") + i}>
                      <td className="tabular-nums text-slate-500 dark:text-slate-400">{i + 1}</td>
                      <td className="sm:min-w-36">
                        {canEdit ? <button type="button" className={`text-left ${f.name ? "font-medium hover:underline" : "link"}`} onClick={() => setOpen({ kind, line: x })}>{f.name || l("Chưa nhập", "Not filled in")}</button> : <span className={f.name ? "font-medium" : "muted"}>{f.name || l("Chưa nhập", "Not filled in")}</span>}
                        <div className="muted sm:hidden">
                          <div>{[f.nationality, f.rank].filter(Boolean).join(" · ")}</div>
                          {canEdit && f.name && (
                            <>
                              <div>{[f.sex, f.dob && fmtDate(f.dob), f.birthPlace].filter(Boolean).join(" · ")}</div>
                              <div>{[f.passport, (f.issued || f.expires) && `${f.issued ? fmtDate(f.issued) : "…"} → ${f.expires ? fmtDate(f.expires) : "…"}`].filter(Boolean).join(" · ")}</div>
                            </>
                          )}
                        </div>
                      </td>
                      {canEdit && <td className={wide}>{cell(f.sex)}</td>}
                      {canEdit && <td className={`${wide} ${date}`}>{cell(f.dob && fmtDate(f.dob))}</td>}
                      <td className={wide}>{cell(f.nationality)}</td>
                      <td className={wide}>
                        {canEdit && x && f.name ? (
                          <select className={`w-28 rounded-full border border-stone-300 bg-white px-2 py-1 text-sm dark:border-slate-700 dark:bg-slate-900 ${f.rank ? "" : ORANGE_TEXT}`} aria-label={l(`Chức danh của ${who}`, `Rank of ${who}`)} disabled={busy} value={f.rank ?? ""} onChange={(e) => void run(setRank(jobId, kind, x.id, e.target.value))}>
                            <RankOptions value={f.rank ?? ""} hint={l("Chọn", "Choose")} />
                          </select>
                        ) : (
                          cell(f.rank)
                        )}
                      </td>
                      {canEdit && <td className={`${wide} ${date}`}>{cell(f.passport)}</td>}
                      {canEdit && <td className={`${wide} ${date}`}>{cell(f.issued && fmtDate(f.issued))}</td>}
                      {canEdit && <td className={`${wide} ${date}`}>{cell(f.expires && fmtDate(f.expires))}</td>}
                      {canEdit && <td className={wide}>{cell(f.birthPlace)}</td>}
                      <td className="whitespace-nowrap">
                        {href ? (
                          <a className="link inline-flex items-center gap-1 align-middle" href={href} target="_blank" rel="noreferrer" aria-label={l(`Xem hộ chiếu của ${who}`, `View the passport of ${who}`)}><FileCheck2 size={16} aria-hidden /> {l("Xem", "View")}</a>
                        ) : f.file ? (
                          <span role="img" className={`inline-flex ${GREEN_TEXT}`} title={l("Đã có hộ chiếu", "Passport on file")} aria-label={l("Đã có hộ chiếu", "Passport on file")}><FileCheck2 size={18} /></span>
                        ) : (
                          <span className={`pill ${ORANGE}`} title={f.passport ? l("Thiếu tệp hộ chiếu", "Passport file missing") : l("Thiếu hộ chiếu", "Passport missing")}>{canEdit ? l("Thiếu", "Missing") : l("Thiếu hộ chiếu", "No passport")}</span>
                        )}
                      </td>
                      {canEdit && (
                        <td className="whitespace-nowrap !py-1 text-right">
                          {x && (
                            <>
                              <button type="button" className={icon} disabled={busy} title={l("Sửa", "Edit")} aria-label={l(`Sửa ${who}`, `Edit ${who}`)} onClick={() => setOpen({ kind, line: x })}><Pencil size={16} /></button>
                              <button type="button" className={icon} disabled={busy} title={l("Xóa", "Remove")} aria-label={l(`Xóa ${who}`, `Remove ${who}`)} onClick={() => void remove(kind, x)}><Trash2 size={16} /></button>
                            </>
                          )}
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    );
  };

  return (
    <div className="stack">
      <div className="row">
        <h2 className="section-title">{l("Thuyền viên", "Crew")}</h2>
        {canEdit && named && (
          <a className="btn" href={`/api/crew-export/${jobId}`}>
            <Download size={16} aria-hidden /> {l("Xuất Crew List", "Export Crew List")}
          </a>
        )}
      </div>
      {error && <p role="alert" className={`text-sm ${RED_TEXT}`}>{error}</p>}
      {table("crewOn")}
      {table("crewOff")}
      {open && <SignerForm l={l} jobId={jobId} kind={open.kind} line={open.line} known={crewLines(open.kind, values)} onClose={close} />}
    </div>
  );
}
