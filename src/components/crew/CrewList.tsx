"use client";

import { useCallback, useState } from "react";
import { useRouter } from "next/navigation";
import { Download, FileCheck2 } from "lucide-react";
import { removePerson } from "@/actions/crew";
import { crewCount, crewLines, crewSum, type CrewLine, type SignerKind } from "@/lib/crew";
import { GREEN, GREEN_TEXT, ORANGE, ORANGE_TEXT, RED_TEXT, type L } from "../stock/kit";
import { RowMenu } from "./RowMenu";
import { SignerForm } from "./SignerForm";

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
    setBusy(true);
    setError("");
    const r = await removePerson(jobId, kind, x.id).catch(() => ({ ok: false, error: l("Không kết nối được máy chủ. Thử lại.", "Couldn't reach the server. Try again.") }));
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
          <table className="table mt-3">
            <thead>
              <tr>
                <th className="w-10">#</th>
                <th>{l("Họ và tên", "Full name")}</th>
                <th className="hidden sm:table-cell">{l("Quốc tịch", "Nationality")}</th>
                <th className="hidden sm:table-cell">Rank</th>
                <th>{l("Hộ chiếu", "Passport")}</th>
                {canEdit && <th className="w-12" />}
              </tr>
            </thead>
            <tbody>
              {rows.map((x, i) => {
                const f = x?.f ?? {};
                const href = canEdit && f.file ? `/api/job-files/${f.file}${f.page ? "#page=" + f.page : ""}` : "";
                return (
                  <tr key={(x?.id ?? "") + i}>
                    <td className="tabular-nums text-slate-500 dark:text-slate-400">{i + 1}</td>
                    <td>
                      {f.name ? canEdit ? <button type="button" className="text-left font-medium hover:underline" onClick={() => setOpen({ kind, line: x })}>{f.name}</button> : <span className="font-medium">{f.name}</span> : canEdit ? <button type="button" className="link text-left" onClick={() => setOpen({ kind, line: x })}>{l("Chưa nhập", "Not filled in")}</button> : <span className="muted">{l("Chưa nhập", "Not filled in")}</span>}
                      <div className="muted sm:hidden">{[f.nationality, f.rank].filter(Boolean).join(" · ")}</div>
                    </td>
                    <td className="hidden sm:table-cell">{f.nationality || "—"}</td>
                    <td className="hidden sm:table-cell">{f.rank || (f.name ? <span className={ORANGE_TEXT}>{l("Chưa chọn", "Not chosen")}</span> : "—")}</td>
                    <td className="whitespace-nowrap tabular-nums">
                      {href ? (
                        <a className={`-m-1.5 inline-flex rounded p-1.5 hover:bg-slate-100 dark:hover:bg-slate-800 ${GREEN_TEXT}`} href={href} target="_blank" rel="noreferrer" title={l("Xem hộ chiếu", "View passport")} aria-label={l(`Xem hộ chiếu của ${f.name}`, `View the passport of ${f.name}`)}><FileCheck2 size={18} /></a>
                      ) : f.file ? (
                        <span role="img" className={`inline-flex ${GREEN_TEXT}`} title={l("Đã có hộ chiếu", "Passport on file")} aria-label={l("Đã có hộ chiếu", "Passport on file")}><FileCheck2 size={18} /></span>
                      ) : (
                        <span className={`pill ${ORANGE}`}>{f.passport ? l("Thiếu tệp", "No file") : l("Thiếu hộ chiếu", "No passport")}</span>
                      )}
                    </td>
                    {canEdit && (
                      <td className="!py-1 text-right">
                        {x && (
                          <RowMenu
                            label={l(`Thao tác với ${f.name || "dòng " + (i + 1)}`, `Actions for ${f.name || "row " + (i + 1)}`)}
                            busy={busy}
                            items={[
                              [f.name ? l("Sửa", "Edit") : l("Nhập thông tin", "Fill in"), () => setOpen({ kind, line: x })],
                              [l("Xóa", "Remove"), () => void remove(kind, x), true],
                            ]}
                          />
                        )}
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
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
