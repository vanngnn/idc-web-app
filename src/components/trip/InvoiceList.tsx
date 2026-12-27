"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { CloudUpload, Download, Eye, FileText, MoreHorizontal } from "lucide-react";
import { removeTripFile, saveTrip, uploadTripFile } from "@/actions/trip";
import { PILOTAGE, PILOTAGE_KINDS, SECTIONS, TRIP_STATUS, isCounted, lineIssues, lineRate, lineTotal, lineVnd, nameVi, numerals, placeLines, show as money, usualVi, type TripLine, type TripRule } from "@/lib/trip";
import { ORANGE, ORANGE_TEXT, Pick, RED_TEXT, type L } from "../stock/kit";
import { DeleteButton, HandSection, useRows } from "./HandRows";
import { MAX_FILE as MAX } from "./parts";
import { useTrip, type TripState } from "./useTrip";

/** Hóa đơn tab: invoices and receipts of the voyage. What's read from them fills the Trip Account. */
export function InvoiceList({ vi, jobId, start, elsewhere, canEdit, rules, rates, about }: { vi: boolean; jobId: string; start: TripState; elsewhere: Record<string, string>; canEdit: boolean; rules: TripRule[]; rates: Record<string, number>; about: Record<string, { at: string; by: string }> }) {
  const l: L = (a, b) => (vi ? a : b);
  const { saved, busy, error, setError, step } = useTrip(start, l);
  const [over, setOver] = useState(false);
  const [byFile, setByFile] = useState(false);
  const [found, setFound] = useState("");
  const picker = useRef<HTMLInputElement>(null);
  const d = saved.data,
    open = saved.status === "DRAFT",
    edit = canEdit && open,
    pages = d.files.reduce((n, f) => n + f.pages, 0),
    check = d.lines.filter((x) => lineIssues(x, d, elsewhere).some((i) => i.block || !x.checked)).length;
  /** 22/12, with the year only when it isn't this one */
  const short = (day: string) => (day.endsWith(String(new Date().getFullYear())) ? day.slice(0, 5) : day);

  const upload = async (files: File[]) => {
    const refused: string[] = [];
    let now = saved;
    setFound("");
    for (const [i, file] of files.entries()) {
      if (file.size > MAX) {
        refused.push(l(`${file.name} lớn hơn 25 MB`, `${file.name} is over 25 MB`));
        continue;
      }
      const fd = new FormData();
      fd.set("file", file);
      let why = "";
      const done = await step(l(`Đang đọc ${file.name} (${i + 1}/${files.length})…`, `Reading ${file.name} (${i + 1}/${files.length})…`), async () => {
        const r = await uploadTripFile(jobId, now.rev, fd);
        if (!r.ok) why = r.error;
        return r;
      });
      // one bad file doesn't stop the others
      if (done) now = done;
      else if (why) refused.push(why);
      else return;
    }
    const old = new Set(saved.data.lines.map((x) => x.id)),
      added = now.data.lines.filter((x) => !old.has(x.id)),
      unsure = added.filter((x) => !x.section).length,
      kinds = new Set(added.filter((x) => x.section).map((x) => x.section + x.description)).size;
    if (added.length)
      setFound(
        l(`Đã tách thành ${added.length} chứng từ, xếp vào ${kinds} khoản mục.`, `Split into ${added.length} document(s) under ${kinds} item(s).`) +
          (unsure ? " " + l(`${unsure} chứng từ chưa nhận ra, chọn khoản mục bên dưới.`, `${unsure} not recognised: choose an item below.`) : ""),
      );
    if (refused.length) setError([...new Set(refused)].join("\n"));
  };

  const sort = (x: TripLine, pick: string) => {
    const [section, description] = JSON.parse(pick) as [TripLine["section"], string];
    const y = { ...x, section, description, nameVi: undefined };
    void step(l("Đang lưu…", "Saving…"), () =>
      saveTrip(jobId, saved.rev, { ...d, lines: placeLines(d.lines.filter((z) => z !== x), [y], rules), agencyVoucher: d.agencyVoucher || (section === "AGENCY" ? x.voucher : "") }),
    );
  };
  const no = numerals(d),
    inVnd = d.currency === "VND";
  const sections = (["", ...Object.keys(SECTIONS)] as TripLine["section"][]).flatMap((key) => {
    const lines = d.lines.filter((x) => x.section === key);
    if (!lines.length) return [];
    const counted = isCounted(key),
      number = key === "PORT" || key === "CARGO" || key === "VESSEL" ? no[key] + ". " : "";
    return [{
      key, lines, counted,
      title: key ? number + l(...SECTIONS[key]) : l("Chưa nhận ra", "Not recognised"),
      english: vi && counted && key ? SECTIONS[key][1] : "",
      sum: lines.reduce((n, x) => n + (lineTotal(x, d) ?? 0), 0),
      noRate: lines.filter((x) => x.amount !== null && lineTotal(x, d) === null).length,
      noAmount: lines.filter((x) => x.amount === null).length,
    }];
  });
  const rows = useRows({ l, jobId, d, rev: saved.rev, elsewhere, rates, locked: !edit, busy: !!busy, error, setError, step, current: async () => saved }),
    show = rows.open;
  const vnd = (n: number | null) => (n === null ? "—" : n.toLocaleString("vi-VN"));
  const crewRef = (id: string) => id && d.files.find((f) => f.id === id)?.from;
  const fileName = (id: string) => d.files.find((f) => f.id === id)?.name ?? "";

  const icon = "rounded p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white";
  return (
    <section className="stack">
      <div className="row">
        <h2 className="section-title">{l("Hóa đơn & Chứng từ", "Invoices & receipts")}</h2>
        {edit && (
          <button type="button" className="btn-primary" disabled={!!busy} onClick={() => picker.current?.click()}>
            + {l("Tải tệp lên", "Upload files")}
          </button>
        )}
      </div>
      {edit ? (
        <div
          className={`rounded-xl border bg-white px-4 py-5 text-center dark:bg-slate-900 ${over ? "border-sky-500 ring-2 ring-sky-200 dark:ring-sky-900" : "border-slate-200 dark:border-slate-700"}`}
          onDragOver={(e) => {
            e.preventDefault();
            setOver(true);
          }}
          onDragLeave={() => setOver(false)}
          onDrop={(e) => {
            e.preventDefault();
            setOver(false);
            if (!busy && e.dataTransfer.files.length) void upload([...e.dataTransfer.files]);
          }}
        >
          <p className="flex items-center justify-center gap-2 font-semibold">
            <CloudUpload size={20} aria-hidden /> {l("Kéo thả nhiều tệp vào đây", "Drop files here")}
          </p>
          <p className="muted mt-1">{l("PDF, JPG, PNG · tối đa 25 MB mỗi tệp", "PDF, JPG, PNG · up to 25 MB each")}</p>
          <input
            ref={picker}
            type="file"
            multiple
            accept="application/pdf,image/png,image/jpeg"
            className="hidden"
            onChange={(e) => {
              const files = [...(e.target.files ?? [])];
              e.target.value = "";
              if (files.length) void upload(files);
            }}
          />
        </div>
      ) : (
        !open && (
          <p className={`rounded-lg px-4 py-2 text-sm ${ORANGE}`}>
            Trip Account: {l(TRIP_STATUS[saved.status][0], TRIP_STATUS[saved.status][1])}. {l("Mở lại ở tab Trip Account để thêm hoặc xóa hóa đơn.", "Reopen it on the Trip Account tab to add or remove invoices.")}
          </p>
        )
      )}
      {busy && <p role="status" className="muted">{busy}</p>}
      {error && !rows.isOpen && <p role="alert" className={`whitespace-pre-line text-sm ${RED_TEXT}`}>{error}</p>}
      {found && !busy && <p role="status" className="text-sm">{found}</p>}
      {d.files.length || d.lines.length ? (
        <div>
          {d.lines.length > 0 && (
            <div className="mb-3 flex gap-2">
              {[false, true].map((v) => (
                <button key={String(v)} type="button" aria-pressed={byFile === v} className={`btn btn-sm ${byFile === v ? "!border-sky-600 !text-sky-700 dark:!text-sky-400" : ""}`} onClick={() => setByFile(v)}>
                  {v ? l("Theo tệp", "By file") : l("Theo khoản mục", "By item")}
                </button>
              ))}
            </div>
          )}
          {d.lines.length > 0 && !byFile ? (
            <div className="space-y-4">
              {sections.map((s) => (
                <section key={s.key} className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-900">
                  <div className="bg-slate-50 px-4 py-3 dark:bg-slate-950">
                    <h3 className={`font-semibold ${s.key ? "" : RED_TEXT}`}>{s.title}</h3>
                    {s.english && <p className="muted">{s.english}</p>}
                  </div>
                  <table className="table">
                    <thead>
                      <tr>
                        <th className="w-10">#</th>
                        <th>{l("Khoản mục", "Item")}</th>
                        {s.counted && (
                          <>
                            <th className="hidden !text-right sm:table-cell">{inVnd ? l("Gốc (USD)", "Original (USD)") : l("Gốc (VND)", "Original (VND)")}</th>
                            <th className="hidden !text-right sm:table-cell">{l("Tỷ giá", "Rate")}</th>
                            <th className="!text-right">{d.currency}</th>
                          </>
                        )}
                        <th className="w-12" />
                      </tr>
                    </thead>
                    <tbody>
                      {s.lines.map((x, n) => {
                        const issues = lineIssues(x, d, elsewhere).filter((i) => i.block || !x.checked),
                          c = lineTotal(x, d),
                          name = (vi && nameVi(x)) || x.description || l("Chưa nhận dạng", "Not recognised"),
                          missing = x.currency !== d.currency && !lineRate(x, d),
                          rate = inVnd ? (x.currency === "USD" ? lineRate(x, d) : null) : x.rate,
                          // the invoice in the other currency than the Trip Account's
                          other = !inVnd ? lineVnd(x) : x.currency === "USD" ? x.amount : null,
                          otherText = other === null ? "—" : inVnd ? money(Math.round(other * 100), "USD") : vnd(other);
                        return (
                          <tr key={x.id} className="cursor-pointer" onClick={(e) => !(e.target as Element).closest("a, button, select") && show(x.id)}>
                            <td className="!align-top tabular-nums text-slate-500 dark:text-slate-400">{n + 1}</td>
                            <td>
                              <button type="button" className="text-left font-medium hover:underline" onClick={() => show(x.id)}>{name}</button>
                              {name !== x.description && x.description && <div className="muted">{x.description}</div>}
                              <div className="muted">
                                {x.voucher ? l(`Số ${x.voucher}`, `No. ${x.voucher}`) : !x.fileId ? "" : `${fileName(x.fileId)} · ${l("trang", "page")} ${x.pages.join(", ")}`}
                                {crewRef(x.fileId) && <span className="pill mx-1 bg-slate-200 text-slate-700 dark:bg-slate-700 dark:text-slate-200" title={l("Tải lên từ hồ sơ thay thuyền viên", "Uploaded on the crew change")}>{crewRef(x.fileId)}</span>}
                                {x.manual && <span className="pill mx-1 bg-slate-200 text-slate-700 dark:bg-slate-700 dark:text-slate-200">{l("Nhập tay", "By hand")}</span>}
                                {s.key !== "" && issues.length > 0 && <span className={`pill ml-2 ${ORANGE}`} title={issues.map((i) => l(...i.text)).join("\n")}>{l("Cần kiểm tra", "To check")}</span>}
                              </div>
                              {s.counted && other !== null && (
                                <div className="muted tabular-nums sm:hidden">
                                  {otherText} {inVnd ? "USD ×" : "₫ ÷"} {missing ? <span className={ORANGE_TEXT}>{l("thiếu tỷ giá", "no rate")}</span> : vnd(rate)}
                                </div>
                              )}
                              {s.key === "" && edit && (
                                <fieldset disabled={!!busy} className="mt-1 max-w-sm">
                                  <Pick label={l("Chọn khoản mục", "Choose an item")} value="" onChange={(v) => v && sort(x, v)}>
                                    <option value="">{l("— Chọn khoản mục —", "— Choose an item —")}</option>
                                    {(["PORT", "CARGO", "VESSEL", "AGENCY"] as const).map((k) => (
                                      <optgroup key={k} label={SECTIONS[k][vi ? 0 : 1]}>
                                        {[...new Set(rules.filter((r) => r.section === k).flatMap((r) => (r.description === PILOTAGE ? PILOTAGE_KINDS : [r.description])))].map((t) => <option key={t} value={JSON.stringify([k, t])}>{(vi && usualVi(t)) || t}</option>)}
                                      </optgroup>
                                    ))}
                                    <option value={JSON.stringify(["SKIP", ""])}>{l(...SECTIONS.SKIP)}</option>
                                  </Pick>
                                </fieldset>
                              )}
                            </td>
                            {s.counted && (
                              <>
                                <td className="hidden text-right tabular-nums sm:table-cell">{otherText}</td>
                                <td className={`hidden text-right tabular-nums sm:table-cell ${missing ? ORANGE_TEXT : "text-slate-500 dark:text-slate-400"}`}>{vnd(rate)}</td>
                                <td className="text-right font-medium tabular-nums">{c === null ? "—" : money(c, d.currency)}</td>
                              </>
                            )}
                            <td>
                              <div className="flex items-center justify-end">
                              {x.fileId && <a className={`${icon} inline-block`} href={`/api/job-files/${x.fileId}#page=${x.pages[0]}`} target="_blank" rel="noreferrer" aria-label={l(`Xem chứng từ ${x.voucher || fileName(x.fileId)}`, `View ${x.voucher || fileName(x.fileId)}`)}><Eye size={18} /></a>}
                              {edit && <DeleteButton l={l} name={`${name} ${x.voucher}`.trim()} busy={!!busy} onClick={() => rows.remove(x.id)} />}
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                  {s.counted && (
                    <div className="bg-slate-50 px-4 py-3 dark:bg-slate-950">
                      <div className="flex justify-between gap-3 font-semibold">
                        <span>{s.noRate || s.noAmount ? l(`Tạm tính ${d.currency}`, `Provisional total, ${d.currency}`) : l(`Cộng ${d.currency}`, `Total ${d.currency}`)}</span>
                        <span className="text-lg tabular-nums">{inVnd ? money(s.sum, "VND") + " ₫" : "$" + money(s.sum, "USD")}</span>
                      </div>
                      {s.noRate > 0 && <p className={`text-sm ${ORANGE_TEXT}`}>{l(`Chưa bao gồm ${s.noRate} khoản mục thiếu tỷ giá`, `Without ${s.noRate} item(s) that have no rate`)}</p>}
                      {s.noAmount > 0 && <p className={`text-sm ${ORANGE_TEXT}`}>{l(`Chưa bao gồm ${s.noAmount} khoản mục thiếu số tiền`, `Without ${s.noAmount} item(s) that have no amount`)}</p>}
                    </div>
                  )}
                </section>
              ))}
            </div>
          ) : (
          <table className="table">
            <thead>
              <tr>
                <th className="w-10">#</th>
                <th>{l("Tên tệp", "File")}</th>
                <th className="hidden sm:table-cell">{l("Ngày tải", "Uploaded")}</th>
                <th className="hidden sm:table-cell">{l("Người tải", "Uploaded by")}</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {d.files.map((f, n) => {
                const info = about[f.id];
                return (
                  <tr key={f.id}>
                    <td className="align-top tabular-nums text-slate-500 dark:text-slate-400">{n + 1}</td>
                    <td>
                      <div className="flex items-start gap-3">
                        <FileText size={18} aria-hidden className="mt-0.5 shrink-0 text-slate-400" />
                        <div className="min-w-0">
                          <span className="break-all font-medium">{f.name}</span>
                          <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-slate-500 dark:text-slate-400">
                            {f.from && <span className="pill bg-slate-200 text-slate-700 dark:bg-slate-700 dark:text-slate-200">{f.from}</span>}
                            <span>PDF · {f.pages} {l("trang", f.pages === 1 ? "page" : "pages")}</span>
                            {info && <span className="sm:hidden">{short(info.at)} · {info.by}</span>}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="hidden whitespace-nowrap sm:table-cell">{info ? short(info.at) : "—"}</td>
                    <td className="hidden sm:table-cell">{info?.by || "—"}</td>
                    <td>
                      <div className="flex items-center justify-end gap-1">
                        <a className={icon} href={`/api/job-files/${f.id}`} target="_blank" rel="noreferrer" aria-label={l(`Xem ${f.name}`, `View ${f.name}`)}><Eye size={18} /></a>
                        <a className={icon} href={`/api/job-files/${f.id}?download=1`} aria-label={l(`Tải xuống ${f.name}`, `Download ${f.name}`)}><Download size={18} /></a>
                        <details
                          className="relative"
                          onBlur={(e) => {
                            if (!e.currentTarget.contains(e.relatedTarget)) e.currentTarget.open = false;
                          }}
                        >
                          <summary className={`${icon} cursor-pointer list-none`} aria-label={l(`Thao tác khác với ${f.name}`, `More for ${f.name}`)}><MoreHorizontal size={18} className="!transform-none" /></summary>
                          <div className="absolute right-0 z-10 mt-1 w-52 rounded-lg border border-slate-200 bg-white py-1 text-sm shadow-lg dark:border-slate-700 dark:bg-slate-900">
                            <Link className="block px-4 py-2 hover:bg-slate-100 dark:hover:bg-slate-800" href="?tab=trip" scroll={false}>{l("Kiểm tra số liệu đã đọc", "Check what was read")}</Link>
                            {edit && (
                              <button
                                type="button"
                                className={`block w-full px-4 py-2 text-left hover:bg-slate-100 disabled:opacity-50 dark:hover:bg-slate-800 ${RED_TEXT}`}
                                disabled={!!busy}
                                onClick={() => confirm(l(`Xóa ${f.name} và số liệu đọc từ tệp này?`, `Remove ${f.name} and what was read from it?`)) && void step(l("Đang xóa…", "Removing…"), () => removeTripFile(jobId, saved.rev, f.id))}
                              >
                                {l("Xóa", "Remove")}
                              </button>
                            )}
                          </div>
                        </details>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          )}
          <div className="row mt-3 text-sm">
            <span className="muted">
              {d.files.length} {l("tệp", d.files.length === 1 ? "file" : "files")} · {pages} {l("trang", pages === 1 ? "page" : "pages")}
            </span>
            <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
              {check > 0 && <span className={`pill ${ORANGE}`}>{l(`${check} hóa đơn cần kiểm tra`, `${check} to check`)}</span>}
              <Link className="link" href="?tab=trip" scroll={false}>{l("Kiểm tra và lập Trip Account", "Check and prepare the Trip Account")} →</Link>
            </span>
          </div>
        </div>
      ) : (
        <p className="muted py-6 text-center">{l("Chưa có hóa đơn nào.", "No invoices yet.")}</p>
      )}
      <HandSection l={l} d={d} edit={edit} busy={!!busy} onOpen={rows.open} onAdd={rows.add} onDelete={rows.remove} />
      {rows.dialog}
    </section>
  );
}
