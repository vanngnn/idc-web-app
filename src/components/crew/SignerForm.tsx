"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Eye, FileText, Info, Paperclip, ScanLine, X } from "lucide-react";
import { savePeople, uploadCrewFile } from "@/actions/crew";
import { PASSPORT_FOLDER, RANKS, cleanPerson, type CrewLine, type PersonKey, type SignerKind } from "@/lib/crew";
import { EMPTY_PASSPORT } from "@/lib/passport";
import { Modal } from "../Modal";
import { ORANGE, ORANGE_TEXT, Pick, RED_TEXT, field, type L } from "../stock/kit";
import { DatePick, caption } from "../ServiceFormParts";

const MAX = 25 * 1024 * 1024;
type Fields = Partial<Record<PersonKey, string>>;
type Draft = { key: number; f: Fields; /** chosen here, not stored yet */ file: File | null; url: string; check: string[]; note: string; open: boolean };
let nextKey = 0;

/** "Thêm ON SIGNERS / OFF SIGNERS": reads passports, or takes one person by hand. With `line` it edits that person or fills in that place. */
export function SignerForm({ l, jobId, kind, line, known, onClose }: { l: L; jobId: string; kind: SignerKind; line: CrewLine | null; known: CrewLine[]; onClose: () => void }) {
  const editing = !!line?.f.name;
  const router = useRouter();
  const [tab, setTab] = useState<"upload" | "manual">(line ? "manual" : "upload");
  const [rows, setRows] = useState<Draft[]>([]);
  const [one, setOne] = useState<Draft>(() => ({ key: ++nextKey, f: line ? { ...line.f } : {}, file: null, url: "", check: [], note: "", open: true }));
  const [reading, setReading] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [bad, setBad] = useState<{ key: number; field: PersonKey } | null>(null);
  const [touched, setTouched] = useState(false);
  const [over, setOver] = useState(false);
  const picker = useRef<HTMLInputElement>(null);
  const alive = useRef(true),
    urls = useRef<string[]>([]),
    stored = useRef(new Map<File, string>());

  useEffect(() => {
    alive.current = true;
    const list = urls.current;
    return () => {
      alive.current = false;
      list.forEach((u) => URL.revokeObjectURL(u));
    };
  }, []);
  const urlOf = (file: File) => {
    const u = URL.createObjectURL(file);
    urls.current.push(u);
    return u;
  };
  const leave = useCallback(() => {
    if (saving) return;
    if (!(touched || rows.length) || confirm(l("Bỏ các thông tin chưa lưu?", "Discard what you haven't saved?"))) onClose();
  }, [saving, touched, rows.length, l, onClose]);

  const read = async (files: File[]) => {
    const notes: string[] = [];
    const good = files.filter((f) => {
      const ok = /^(application\/pdf|image\/(png|jpeg))$/.test(f.type);
      if (!ok) notes.push(l(`${f.name} không phải PDF, JPG hoặc PNG`, `${f.name} isn't a PDF, JPG or PNG`));
      else if (f.size > MAX) notes.push(l(`${f.name} lớn hơn 25 MB`, `${f.name} is over 25 MB`));
      return ok && f.size <= MAX;
    });
    setError(notes.join("\n"));
    if (!good.length) return;
    let n = 0;
    const say = () => setReading(l(`Đang đọc hộ chiếu ${Math.min(n + 1, good.length)}/${good.length}…`, `Reading passport ${Math.min(n + 1, good.length)}/${good.length}…`));
    say();
    const blank = (file: File, note: string): Draft => ({ key: ++nextKey, f: { page: "1" }, file, url: urlOf(file), check: [], note, open: true });
    const seen = new Set<File>();
    try {
      const { readPassports } = await import("./readPassport");
      await readPassports(good, (file, found) => {
        if (!alive.current) return;
        seen.add(file);
        n++;
        say();
        const url = found?.length ? urlOf(file) : "";
        const next: Draft[] = found?.length
          ? found.map((x) => ({ key: ++nextKey, f: { ...x.p, page: String(x.page) }, file, url, check: x.check, note: "", open: false }))
          : [blank(file, found ? l("Không đọc được hộ chiếu trong tệp này. Nhập tay theo tệp.", "No passport could be read from this file. Fill it in by hand.") : l("Không mở được tệp này.", "This file can't be opened."))];
        setRows((old) => [...old, ...next]);
      });
    } catch {
      if (!alive.current) return;
      setError(l("Không tải được bộ đọc hộ chiếu. Có thể nhập tay.", "The passport reader couldn't be loaded. You can fill in the details by hand."));
      setRows((old) => [...old, ...good.filter((f) => !seen.has(f)).map((f) => blank(f, ""))]);
    }
    if (alive.current) setReading("");
  };

  const change = (d: Draft, k: PersonKey, v: string): Draft => ({ ...d, f: { ...d.f, [k]: v }, check: d.check.filter((x) => x !== k) });
  const setRow = (key: number, fn: (d: Draft) => Draft) => {
    setBad(null);
    setRows((old) => old.map((x) => (x.key === key ? fn(x) : x)));
  };

  const twin = (d: Draft) => !!d.f.passport && (known.some((x) => x.id !== line?.id && x.f.passport === d.f.passport) || rows.some((x) => x !== d && x.key < d.key && x.f.passport === d.f.passport));

  const save = async () => {
    const list = tab === "upload" ? rows : [one];
    for (const d of list) {
      const r = cleanPerson((k) => d.f[k] ?? "");
      if ("bad" in r) {
        if (tab === "upload") setRow(d.key, (x) => ({ ...x, open: true }));
        setBad({ key: d.key, field: r.bad });
        return setError((d.f.name || (tab === "upload" ? d.file?.name : "") ? `${d.f.name || d.file?.name}: ` : "") + l(...r.text));
      }
      // refused before anything is uploaded
      if (twin(d)) return setError(`${r.f.name}: ${l("hộ chiếu này đã có trong danh sách", "this passport is already on the list")}`);
    }
    setSaving(true);
    setError("");
    try {
      // a file with several passports is stored once; one already stored isn't sent again after a refusal
      for (const file of new Set(list.map((d) => d.file))) {
        if (!file || stored.current.has(file)) continue;
        const fd = new FormData();
        fd.set("file", file);
        const r = await uploadCrewFile(jobId, PASSPORT_FOLDER, fd);
        if (!r.id) throw new Error(r.error);
        stored.current.set(file, r.id);
      }
      const r = await savePeople(jobId, kind, list.map((d) => ({ id: editing ? line!.id : "", slot: line?.id, f: { ...d.f, file: d.file ? stored.current.get(d.file)! : (d.f.file ?? "") } })));
      if (!r.ok) throw new Error(r.error);
      onClose();
      router.refresh();
    } catch (e) {
      const text = e instanceof Error ? e.message : "";
      setError(!text || /fetch|network|unexpected/i.test(text) ? l("Không kết nối được máy chủ. Thử lại.", "Couldn't reach the server. Try again.") : text);
      setSaving(false);
    }
  };

  const ready = tab === "manual" ? touched : rows.length > 0 && !reading;
  const title = `${editing ? l("Sửa", "Edit") : l("Thêm", "Add")} ${kind === "crewOn" ? "ON SIGNERS" : "OFF SIGNERS"}`;
  const icon = "inline-flex rounded p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white";
  return (
    <Modal wide title={title} onClose={leave}>
      <div className="space-y-4">
        {!line && (
          <div role="tablist" className="flex gap-1">
            {([["upload", l("Tải hộ chiếu", "Upload passports")], ["manual", l("Nhập thủ công", "Enter by hand")]] as const).map(([k, n]) => (
              <button key={k} type="button" role="tab" aria-selected={tab === k} disabled={saving} onClick={() => { setError(""); setTab(k); }} className={`rounded-full px-4 py-2 text-sm font-medium ${tab === k ? "bg-slate-200 text-slate-900 dark:bg-slate-700 dark:text-white" : "text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"}`}>
                {n}
              </button>
            ))}
          </div>
        )}
        {tab === "upload" ? (
          <>
            <div
              className={`flex flex-col items-center gap-2 rounded-xl border px-4 py-6 text-center ${over ? "border-sky-500 ring-2 ring-sky-200 dark:ring-sky-900" : "border-slate-200 dark:border-slate-700"}`}
              onDragOver={(e) => {
                e.preventDefault();
                setOver(true);
              }}
              onDragLeave={() => setOver(false)}
              onDrop={(e) => {
                e.preventDefault();
                setOver(false);
                if (!reading && !saving && e.dataTransfer.files.length) void read([...e.dataTransfer.files]);
              }}
            >
              <ScanLine size={36} strokeWidth={1.6} aria-hidden />
              <p className="font-semibold">{l("Tải hộ chiếu thuyền viên", "Upload crew passports")}</p>
              <p className="muted">{l("Kéo thả hoặc chọn nhiều tệp cùng lúc", "Drop or choose several files at once")}</p>
              <button type="button" className="btn-primary" disabled={!!reading || saving} onClick={() => picker.current?.click()}>+ {l("Chọn tệp", "Choose files")}</button>
              <p className="muted">PDF, JPG, PNG</p>
              <input
                ref={picker}
                type="file"
                multiple
                accept="application/pdf,image/png,image/jpeg"
                className="hidden"
                onChange={(e) => {
                  const files = [...(e.target.files ?? [])];
                  e.target.value = "";
                  if (files.length) void read(files);
                }}
              />
            </div>
            <p className="flex items-start gap-2 text-sm text-slate-600 dark:text-slate-300">
              <Info size={16} aria-hidden className="mt-0.5 shrink-0 text-sky-600 dark:text-sky-400" />
              {l("Hệ thống tự động đọc thông tin hộ chiếu. Chức danh được chọn thủ công.", "Passport details are read automatically. Ranks are chosen by hand.")}
            </p>
            {reading && <p role="status" className="muted">{reading}</p>}
            {rows.length > 0 && (
              <section className="border-t border-slate-200 pt-4 dark:border-slate-700">
                <h3 className="font-semibold">{l("Kết quả trích xuất", "What was read")}</h3>
                <p className="muted mb-2">{l(`${rows.length} hộ chiếu. So lại với tệp gốc trước khi lưu.`, `${rows.length} passport(s). Compare them with the originals before saving.`)}</p>
                <ul className="divide-y divide-slate-200 dark:divide-slate-800">
                  {rows.map((d) => (
                    <li key={d.key} className="space-y-3 py-3">
                      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2 sm:grid-cols-[minmax(0,1fr)_11rem_auto]">
                        <div className="min-w-0">
                          <div className="break-words font-medium">{d.f.name || d.file?.name} {d.f.nationality && <span className="muted font-normal">· {d.f.nationality}</span>}</div>
                          {twin(d) && <span className={`text-sm ${RED_TEXT}`}>{l("Hộ chiếu này đã có trong danh sách", "This passport is already on the list")}</span>}
                          {d.check.length > 0 && <button type="button" className={`pill ${ORANGE}`} onClick={() => setRow(d.key, (x) => ({ ...x, open: true }))}>{l(`${d.check.length} ô cần kiểm tra`, `${d.check.length} to check`)}</button>}
                          {d.note && <p className={`text-sm ${ORANGE_TEXT}`}>{d.note}</p>}
                        </div>
                        <div className="col-span-2 row-start-2 sm:col-span-1 sm:row-start-auto"><RankPick l={l} value={d.f.rank ?? ""} hint={l("Chọn", "Choose")} onChange={(v) => setRow(d.key, (x) => change(x, "rank", v))} /></div>
                        <div className="flex">
                          <button type="button" className={icon} aria-expanded={d.open} title={l("Xem và sửa thông tin", "See and edit the details")} aria-label={l(`Thông tin của ${d.f.name || d.file?.name}`, `Details of ${d.f.name || d.file?.name}`)} onClick={() => setRow(d.key, (x) => ({ ...x, open: !x.open }))}><FileText size={18} /></button>
                          <a className={icon} href={`${d.url}#page=${d.f.page || 1}`} target="_blank" title={l("Xem hộ chiếu", "View passport")} aria-label={l(`Xem hộ chiếu của ${d.f.name || d.file?.name}`, `View the passport of ${d.f.name || d.file?.name}`)}><Eye size={18} /></a>
                          <button type="button" className={icon} title={l("Bỏ", "Take out")} aria-label={l(`Bỏ ${d.f.name || d.file?.name}`, `Take out ${d.f.name || d.file?.name}`)} disabled={saving} onClick={() => setRows((old) => old.filter((x) => x !== d))}><X size={18} /></button>
                        </div>
                      </div>
                      {d.open && <PersonFields l={l} d={d} bad={bad?.key === d.key ? bad.field : ""} noRank onChange={(k, v) => setRow(d.key, (x) => change(x, k, v))} />}
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </>
        ) : (
          <>
            <PersonFields
              l={l}
              d={one}
              bad={bad?.key === one.key ? bad.field : ""}
              onChange={(k, v) => {
                setTouched(true);
                setBad(null);
                setOne((x) => change(x, k, v));
              }}
            />
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl border border-slate-200 px-4 py-3 text-sm dark:border-slate-700">
              <label className="flex cursor-pointer items-center gap-2">
                <Paperclip size={16} aria-hidden />
                <span className={one.file || one.f.file ? "break-all" : "link"}>{one.file?.name ?? (one.f.file ? l("Đổi tệp hộ chiếu", "Replace the passport file") : l("Đính kèm hộ chiếu (không bắt buộc)", "Attach the passport (optional)"))}</span>
                <input
                  type="file"
                  accept="application/pdf,image/png,image/jpeg"
                  className="sr-only"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    e.target.value = "";
                    if (!file) return;
                    if (file.size > MAX) return setError(l(`${file.name} lớn hơn 25 MB`, `${file.name} is over 25 MB`));
                    setError("");
                    setTouched(true);
                    setOne((x) => ({ ...x, file, url: urlOf(file), f: { ...x.f, page: "" } }));
                  }}
                />
              </label>
              {(one.url || one.f.file) && <a className="link" href={one.url || `/api/job-files/${one.f.file}${one.f.page ? "#page=" + one.f.page : ""}`} target="_blank">{l("Xem", "View")} ↗</a>}
            </div>
          </>
        )}
        {error && <p role="alert" className={`whitespace-pre-line text-sm ${RED_TEXT}`}>{error}</p>}
        <div className="flex justify-end gap-2 border-t border-slate-200 pt-4 dark:border-slate-700">
          <button type="button" className="btn" disabled={saving} onClick={leave}>{l("Hủy", "Cancel")}</button>
          <button type="button" className="btn-primary" disabled={!ready || saving} onClick={() => void save()}>{saving ? l("Đang lưu…", "Saving…") : l("Lưu thuyền viên", "Save crew")}</button>
        </div>
      </div>
    </Modal>
  );
}

function RankPick({ l, value, hint, onChange }: { l: L; value: string; hint: string; onChange: (v: string) => void }) {
  return (
    <Pick label={l("Chức danh", "Rank")} value={value} onChange={onChange}>
      <RankOptions value={value} hint={hint} />
    </Pick>
  );
}

export function RankOptions({ value, hint }: { value: string; hint: string }) {
  return (
    <>
      <option value="">{hint}</option>
      {value && !RANKS.some(([, r]) => r.includes(value)) && <option>{value}</option>}
      {RANKS.map(([group, list]) => (
        <optgroup key={group} label={group}>
          {list.map((r) => <option key={r}>{r}</option>)}
        </optgroup>
      ))}
    </>
  );
}

function PersonFields({ l, d, bad, noRank, onChange }: { l: L; d: Draft; bad: string; noRank?: boolean; onChange: (k: PersonKey, v: string) => void }) {
  const missing = (k: string) => (k in EMPTY_PASSPORT && d.check.includes(k) ? " ⚠" : "");
  const text = (k: PersonKey, label: string, hint: string, wide: boolean, max = 120) => (
    <label className={`block min-w-0 ${wide ? "sm:col-span-2" : ""}`}>
      <span className={`${caption} ${missing(k) ? ORANGE_TEXT : ""}`}>{label}{missing(k)}</span>
      <input className={`${field} ${bad === k ? "!border-red-500" : ""}`} aria-invalid={bad === k} value={d.f[k] ?? ""} placeholder={hint} maxLength={max} autoComplete="off" onChange={(e) => onChange(k, e.target.value)} />
    </label>
  );
  const day = (k: PersonKey, label: string) => (
    <div className={bad === k ? "rounded-3xl [&_label>span:last-child]:!border-red-500" : ""}>
      <DatePick name="" label={label + missing(k)} placeholder="dd/mm/yyyy" value={d.f[k] ?? ""} onChange={(v) => onChange(k, v)} />
    </div>
  );
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      {text("name", "Họ và tên / Full Name", l("Nhập theo hộ chiếu", "As in the passport"), true)}
      <div>
        <span className={`${caption} ${missing("sex") ? ORANGE_TEXT : ""}`}>Giới tính / Sex{missing("sex")}</span>
        <Pick label="Giới tính / Sex" value={d.f.sex ?? ""} onChange={(v) => onChange("sex", v)}>
          <option value="">{l("Chọn", "Choose")}</option>
          <option value="M">{l("Nam (M)", "Male (M)")}</option>
          <option value="F">{l("Nữ (F)", "Female (F)")}</option>
        </Pick>
      </div>
      {day("dob", "Ngày sinh / DOB")}
      {text("nationality", "Quốc tịch / Nationality", "IND, PHL, VNM...", false, 40)}
      {noRank ? (
        text("passport", "Số hộ chiếu / Passport No.", "Passport number", false, 20)
      ) : (
        <>
          <div>
            <span className={caption}>Chức danh / Rank</span>
            <RankPick l={l} value={d.f.rank ?? ""} hint={l("Chọn chức danh", "Choose a rank")} onChange={(v) => onChange("rank", v)} />
          </div>
          {text("passport", "Số hộ chiếu / Passport No.", "Passport number", true, 20)}
        </>
      )}
      {day("issued", "Ngày cấp / Date of Issue")}
      {day("expires", "Ngày hết hạn / Date of Expiry")}
      {text("birthPlace", "Nơi sinh / Place of Birth", "Place of birth", true)}
    </div>
  );
}
