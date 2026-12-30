"use client";

import Link from "next/link";
import { startTransition, useActionState, useCallback, useEffect, useRef, useState } from "react";
import { CheckCircle2, ChevronDown, Paperclip, Pencil, Trash2, X } from "lucide-react";
import type { Lang } from "@/lib/i18n";
import { vnd } from "@/lib/finance";
import { fmtDate, todayIso } from "@/lib/format";
import { computeAmounts, fieldsOf, needsRef, rateFor, sheetTotal, TEMPLATE, TEMPLATES, type Rates, type SheetData, type Template } from "@/lib/expenseTemplates";
import type { RefOption, SheetEdit, SheetFormData } from "@/lib/sheetServer";
import { saveSheets, type SheetInput } from "@/actions/sheets";
import { deleteDraftExpense } from "@/actions/finance";
import { Modal } from "../Modal";
import { DatePick, caption, focus } from "../ServiceFormParts";
import { Pick, field, type L } from "../stock/kit";

type Item = Omit<SheetInput, "template"> & {
  template: Template;
  status?: string;
  statusNote?: string | null;
  saved?: { template: Template; data: SheetData; files: { id: string; name: string }[] };
  files: File[];
};
const LIMIT = 24 * 1024 * 1024;
const money = (n: number) => (n ? n.toLocaleString("vi-VN") : "");
const area = `w-full rounded-2xl border border-stone-300 bg-white px-4 py-2 text-sm dark:border-slate-700 dark:bg-slate-900 ${focus}`;
let counter = 0;
const newKey = () => "k" + ++counter;

const savedFor = (x: Item) => (x.saved?.template === x.template ? x.saved.data : undefined);
/** What an item is called: its Ref, or what an other cost was for. */
const nameOf = (x: Item, refs: RefOption[]) => (needsRef(x.template) ? (refs.find((r) => r.id === x.jobId)?.code ?? "—") : x.info.procedure || TEMPLATE[x.template].title);
const totalOf = (x: Item, rates: Rates) => sheetTotal(computeAmounts(x.template, x.typed, rates, savedFor(x)));
const fromEdit = (e: SheetEdit): Item => ({
  key: newKey(),
  id: e.id,
  jobId: e.jobId,
  template: e.template,
  date: e.date,
  fund: e.fund,
  info: e.data.info,
  typed: Object.fromEntries(Object.entries(e.data.amounts).map(([k, a]) => [k, money(a.qty ?? a.vnd)])),
  note: e.note,
  removeFiles: [],
  files: [],
  status: e.status,
  statusNote: e.statusNote,
  saved: { template: e.template, data: e.data, files: e.files },
});

export function SheetForm({ lang, data, edit = [] }: { lang: Lang; data: SheetFormData; edit?: SheetEdit[] }) {
  const vi = lang === "vi";
  const l: L = (a, b) => (vi ? a : b);
  const { refs, rates } = data;
  const [date, setDate] = useState(edit[0]?.date ?? todayIso());
  const [fund, setFund] = useState(edit[0]?.fund ?? "EMPLOYEE");
  const [items, setItems] = useState<Item[]>(() => edit.map(fromEdit));
  const [open, setOpen] = useState<string | null>(() => items[0]?.key ?? null);
  const [dialog, setDialog] = useState<{ item: Item | null } | null>(null);
  const [reason, setReason] = useState("");
  const [dirty, setDirty] = useState(false);
  const [problem, setProblem] = useState("");
  const [state, action, pending] = useActionState(saveSheets, undefined);
  const close = useCallback(() => setDialog(null), []);

  useEffect(() => {
    if (state?.key) setOpen(state.key);
  }, [state]);
  useEffect(() => {
    if (!dirty || state?.ok) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty, state]);

  const status = items.length ? items[0].status : undefined;
  // accounting correcting something already sent: it keeps its status
  const sent = status === "SUBMITTED" || status === "APPROVED";
  const single = !!edit.length && edit[0].status !== "DRAFT";
  const change = (key: string, patch: Partial<Item>) => {
    setDirty(true);
    setItems((all) => all.map((x) => (x.key === key ? { ...x, ...patch } : x)));
  };
  // Refs still on the old default date follow it
  const setDefaultDate = (value: string) => {
    if (items.some((x) => x.date === date)) setDirty(true);
    setItems((all) => all.map((x) => (x.date === date ? { ...x, date: value } : x)));
    setDate(value);
  };
  // the source of funds is only chosen here, so it applies to every Ref
  const setFunds = (value: string) => {
    if (items.length) setDirty(true);
    setItems((all) => all.map((x) => ({ ...x, fund: value })));
    setFund(value);
  };
  const total = items.reduce((n, x) => n + totalOf(x, rates), 0);
  const send = (intent: "draft" | "submit") => {
    if (items.flatMap((x) => x.files).reduce((n, f) => n + f.size, 0) > LIMIT)
      return setProblem(l("Tổng dung lượng chứng từ quá 24 MB. Hãy bỏ bớt tệp hoặc gửi làm nhiều lần.", "The attachments are over 24 MB together. Remove some, or send in several goes."));
    setProblem("");
    const fd = new FormData();
    fd.set("intent", intent);
    fd.set("changeReason", reason);
    fd.set("items", JSON.stringify(items.map(({ files: _f, saved: _s, status: _st, statusNote: _n, ...x }, i) => ({ ...x, rates: Object.fromEntries(fieldsOf(x.template).map((a) => [a.key, rateFor(x.template, a.key, rates, savedFor(items[i]))]).filter(([, r]) => r)) }))));
    for (const x of items) for (const f of x.files) fd.append("file:" + x.key, f);
    startTransition(() => action(fd));
  };
  const remove = async (x: Item) => {
    const code = nameOf(x, refs);
    if (x.id) {
      if (!confirm(l(`Xóa bản nháp ${code}?`, `Delete the ${code} draft?`))) return;
      const r = await deleteDraftExpense(x.id);
      if (r.error) return setProblem(r.error);
    } else if (totalOf(x, rates) && !confirm(l(`Bỏ ${code}?`, `Remove ${code}?`))) return;
    setItems((all) => all.filter((y) => y.key !== x.key));
  };

  if (state?.ok && state.saved) {
    const sum = state.saved.reduce((n, x) => n + x.vnd, 0);
    return (
      <section className="card mx-auto max-w-xl space-y-5">
        <div role="status" className="flex flex-col items-center gap-2 text-center">
          <CheckCircle2 size={44} strokeWidth={1.6} className="text-emerald-600 dark:text-emerald-400" aria-hidden />
          <h1 className="h1">{state.sent && !sent ? l("Đã gửi duyệt", "Sent for approval") : sent ? l("Đã lưu thay đổi", "Changes saved") : l("Đã lưu vào báo cáo tuần", "Added to your weekly report")}</h1>
          <p className="text-2xl font-semibold tabular-nums">{vnd(sum)}</p>
        </div>
        <ul className="divide-y divide-slate-100 dark:divide-slate-800">
          {state.saved.map((x) => (
            <li key={x.id} className="row py-2">
              <span>
                <Link className="link" href={"/expenses/" + x.id}>
                  {x.ref}
                </Link>{" "}
                · {x.code}
              </span>
              <span className="tabular-nums">{vnd(x.vnd)}</span>
            </li>
          ))}
        </ul>
        {!state.sent && !sent && <p className="muted text-center">{l("Chưa gửi duyệt. Cuối tuần mở báo cáo tuần, xem lại và gửi một lần.", "Not sent yet. At the end of the week, open the weekly report, review it and send it once.")}</p>}
        <div className="grid gap-2 sm:grid-cols-2">
          <Link className="btn !rounded-full" href="/dashboard">
            {l("Về trang chủ", "Back to home page")}
          </Link>
          <Link className="btn-primary !rounded-full" href={state.sent || sent ? "/my-expenses" : "/my-expenses/report"}>
            {state.sent || sent ? l("Chi phí của tôi", "My expenses") : l("Xem báo cáo tuần", "Weekly report")}
          </Link>
        </div>
      </section>
    );
  }

  return (
    <section className="card mx-auto max-w-3xl space-y-5">
      <div>
        <div className="muted">
          <Link className="link" href="/my-expenses">
            {l("Chi phí của tôi", "My expenses")}
          </Link>{" "}
          / {edit.length ? (single ? edit[0].ref : l("Sửa bản nháp", "Edit draft")) : l("Thêm chi phí", "Add expenses")}
        </div>
        <h1 className="h1 mt-1">{l("Khai báo chi phí", "Expense report")}</h1>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        {!single && <DatePick name="date" label={l("Ngày chi mặc định", "Default expense date")} placeholder={l("Chọn ngày", "Choose a date")} value={date} onChange={setDefaultDate} />}
        <div>
          <span className={caption}>{single ? l("Nguồn chi", "Source of funds") : l("Nguồn chi mặc định", "Default source of funds")}</span>
          <Fund l={l} vi={vi} data={data} value={fund} onChange={setFunds} />
        </div>
      </div>
      <div className="space-y-3 border-t border-slate-200 pt-5 dark:border-slate-700">
        {items.map((x) => {
          const ref = refs.find((r) => r.id === x.jobId);
          const shown = open === x.key;
          return (
            <article key={x.key} className={`rounded-xl border ${state?.key === x.key ? "border-red-400" : "border-slate-200 dark:border-slate-700"}`}>
              <button type="button" aria-expanded={shown} className="flex w-full items-start justify-between gap-3 p-4 text-left" onClick={() => setOpen(shown ? null : x.key)}>
                <span className="min-w-0">
                  <span className="block break-words font-semibold">
                    {[nameOf(x, refs), ref?.vessel].filter(Boolean).join(" · ")}
                  </span>
                  <span className="muted block">
                    {[TEMPLATE[x.template].title, x.date && fmtDate(x.date), fundName(x.fund, data, l), x.files.length + (x.saved?.files.length ?? 0) - x.removeFiles.length > 0 && `${x.files.length + (x.saved?.files.length ?? 0) - x.removeFiles.length} ${l("chứng từ", "files")}`].filter(Boolean).join(" · ")}
                  </span>
                </span>
                <span className="flex shrink-0 items-center gap-1 font-semibold tabular-nums">
                  {vnd(totalOf(x, rates))}
                  <ChevronDown size={16} aria-hidden className={shown ? "rotate-180" : ""} />
                </span>
              </button>
              {shown && (
                <div className="mx-4 space-y-4 border-t border-slate-200 py-4 dark:border-slate-700">
                  {x.statusNote && (
                    <p className="error">
                      {l("Ghi chú của người duyệt: ", "Approver's note: ")}
                      {x.statusNote}
                    </p>
                  )}
                  <Amounts l={l} vi={vi} x={x} rates={rates} onChange={(typed) => change(x.key, { typed })} />
                  <AccountNote vi={vi} x={x} onChange={(info) => change(x.key, { info })} />
                  <label className="block">
                    <span className={caption}>{l("Diễn giải", "Description")}</span>
                    <input className={field} maxLength={1000} value={x.note} placeholder={l("Nội dung chi phí…", "What it was for…")} onChange={(e) => change(x.key, { note: e.target.value })} />
                  </label>
                  <Files l={l} x={x} onChange={(p) => change(x.key, p)} />
                  <div className="flex items-center justify-between">
                    <button type="button" className="btn btn-sm !rounded-full !px-3 !py-1.5" onClick={() => setDialog({ item: x })}>
                      <Pencil size={13} /> {l("Sửa thông tin", "Edit details")}
                    </button>
                    {(!x.id || x.status === "DRAFT") && (
                      <button type="button" className="rounded-md p-2 text-slate-400 hover:text-red-600" aria-label={`${l("Xóa", "Delete")} ${nameOf(x, refs)}`} onClick={() => remove(x)}>
                        <Trash2 size={16} />
                      </button>
                    )}
                  </div>
                </div>
              )}
            </article>
          );
        })}
        {!single && (
          <button type="button" className="btn w-full !rounded-full" onClick={() => setDialog({ item: null })}>
            + {l("Thêm chi phí", "Add expense")}
          </button>
        )}
      </div>
      {status === "APPROVED" && (
        <label className="block">
          <span className={caption}>{l("Lý do sửa (bắt buộc với chi phí đã duyệt)", "Reason for change (required once approved)")} *</span>
          <input className={field} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} />
        </label>
      )}
      <div className="flex flex-wrap items-end justify-between gap-3 border-t border-slate-200 pt-4 dark:border-slate-700">
        <span className="muted">
          {items.length} {l("khoản chi", items.length === 1 ? "expense" : "expenses")}
        </span>
        <span className="text-2xl font-semibold tabular-nums">{vnd(total)}</span>
      </div>
      {(problem || state?.error) && (
        <p className="error" role="alert">
          {problem || state?.error}
        </p>
      )}
      <div className="flex justify-end gap-2">
        {sent ? (
          <button type="button" className="btn-primary !rounded-full px-5" disabled={pending} onClick={() => send("draft")}>
            {pending ? l("Đang lưu…", "Saving…") : l("Lưu thay đổi", "Save changes")}
          </button>
        ) : (
          <>
            {/* expenses are entered day by day and sent once a week */}
            <button type="button" className="btn !rounded-full px-5" disabled={pending || !items.length} onClick={() => send("submit")}>
              {l("Gửi duyệt ngay", "Send now")}
            </button>
            <button type="button" className="btn-primary !rounded-full px-5" disabled={pending || !items.length} onClick={() => send("draft")}>
              {pending ? l("Đang lưu…", "Saving…") : l("Lưu vào báo cáo tuần", "Save to weekly report")}
            </button>
          </>
        )}
      </div>
      {dialog && (
        <RefDialog
          l={l}
          vi={vi}
          data={data}
          item={dialog.item}
          start={{ date, fund }}
          onClose={close}
          onSave={(x) => {
            setDirty(true);
            if (dialog.item) setItems(items.map((y) => (y.key === x.key ? x : y)));
            else setItems([...items, x]);
            setOpen(x.key);
            setDialog(null);
          }}
        />
      )}
    </section>
  );
}

function fundName(v: string, data: SheetFormData, l: L) {
  if (v === "EMPLOYEE") return l("Nhân viên chi", "Employee paid");
  if (v === "COMPANY") return l("Công ty chi", "Company paid");
  if (v.startsWith("ADVANCE:")) return `${l("Tạm ứng", "Advance")} ${data.advances.find((a) => v === "ADVANCE:" + a.id)?.ref ?? ""}`.trim();
  return "";
}

function Fund({ l, vi, data, value, onChange }: { l: L; vi: boolean; data: SheetFormData; value: string; onChange: (v: string) => void }) {
  const known = ["EMPLOYEE", "COMPANY"].includes(value) || data.advances.some((a) => value === "ADVANCE:" + a.id);
  return (
    <Pick label={vi ? "Nguồn chi" : "Source of funds"} value={value} onChange={onChange}>
      <option value="EMPLOYEE">{l("Nhân viên tự chi (chờ hoàn ứng)", "I paid (to be reimbursed)")}</option>
      {data.advances.map((a) => (
        <option key={a.id} value={"ADVANCE:" + a.id}>
          {l("Tạm ứng", "Advance")} {a.ref} · {a.purpose} · {l("còn", "left")} {vnd(a.balance)}
        </option>
      ))}
      <option value="COMPANY">{l("Công ty đã chi", "Company paid")}</option>
      {!known && <option value={value}>{l("Tạm ứng đã quyết toán", "Settled advance")}</option>}
    </Pick>
  );
}

const ACCOUNT_KEY = "accountNote";
/** What the extra costs were for: its own column in the weekly report. */
function AccountNote({ vi, x, onChange }: { vi: boolean; x: Item; onChange: (info: Record<string, string>) => void }) {
  const i = TEMPLATE[x.template].info.find((y) => y.account);
  if (!i) return null;
  return (
    <label className="block">
      <span className={caption}>{vi ? i.name[0] : i.name[1]}</span>
      <input className={field} maxLength={200} value={x.info[i.key] ?? ""} placeholder={i.hint?.[vi ? 0 : 1]} onChange={(e) => onChange({ ...x.info, [i.key]: e.target.value })} />
    </label>
  );
}

/** The template's amount fields; a field with a fixed rate asks for the quantity. */
function Amounts({ l, vi, x, rates, onChange }: { l: L; vi: boolean; x: Item; rates: Rates; onChange: (typed: Record<string, string>) => void }) {
  return (
    <>
      {TEMPLATE[x.template].groups.map((g) => (
        <fieldset key={g.name[1]} className="border-t border-slate-200 pt-4 first:border-0 first:pt-0 dark:border-slate-700">
          <legend className="sr-only">{vi ? g.name[0] : g.name[1]}</legend>
          <div aria-hidden className="mb-2 font-medium">
            {vi ? g.name[0] : g.name[1]}
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            {g.fields.map((a) => {
              const rate = rateFor(x.template, a.key, rates, savedFor(x));
              const n = Number((x.typed[a.key] ?? "").replace(/\D/g, "")) || 0;
              return (
                <label key={a.key}>
                  <span className={caption}>
                    {vi ? a.name[0] : a.name[1]}
                    {rate ? ` · ${l("số lượng", "quantity")}` : ""}
                  </span>
                  <input className={`${field} tabular-nums`} inputMode="numeric" value={x.typed[a.key] ?? ""} placeholder={rate ? "0" : "0 ₫"} onChange={(e) => onChange({ ...x.typed, [a.key]: money(Number(e.target.value.replace(/\D/g, "").slice(0, rate ? 5 : 12))) })} />
                  {rate && (
                    <span className="mt-1 block text-xs tabular-nums text-slate-500">
                      × {vnd(rate)} = {vnd(n * rate)}
                    </span>
                  )}
                </label>
              );
            })}
          </div>
        </fieldset>
      ))}
    </>
  );
}

function Files({ l, x, wide, onChange }: { l: L; x: Item; wide?: boolean; onChange: (p: Partial<Item>) => void }) {
  const picker = useRef<HTMLInputElement>(null);
  const kept = x.saved?.files.filter((f) => !x.removeFiles.includes(f.id)) ?? [];
  const row = "flex items-center justify-between gap-2 rounded-lg bg-slate-50 px-3 py-2 text-sm dark:bg-slate-800";
  const bin = "text-slate-400 hover:text-red-600";
  return (
    <div className="space-y-2">
      {kept.map((f) => (
        <div key={f.id} className={row}>
          <a className="link break-all" href={"/api/receipts/" + f.id} target="_blank" rel="noreferrer">
            {f.name}
          </a>
          <button type="button" className={bin} aria-label={`${l("Bỏ tệp", "Remove file")} ${f.name}`} onClick={() => onChange({ removeFiles: [...x.removeFiles, f.id] })}>
            <X size={14} />
          </button>
        </div>
      ))}
      {x.files.map((f, i) => (
        <div key={i} className={row}>
          <span className="break-all">{f.name}</span>
          <button type="button" className={bin} aria-label={`${l("Bỏ tệp", "Remove file")} ${f.name}`} onClick={() => onChange({ files: x.files.filter((_, j) => j !== i) })}>
            <X size={14} />
          </button>
        </div>
      ))}
      <button type="button" className={wide ? "btn w-full !rounded-full" : "btn btn-sm !rounded-full !px-3 !py-1.5"} onClick={() => picker.current?.click()}>
        <Paperclip size={14} /> {wide ? l("Đính kèm chứng từ", "Attach documents") : l("Chứng từ", "Documents")}
      </button>
      <input
        ref={picker}
        type="file"
        multiple
        accept="application/pdf,image/*"
        className="hidden"
        aria-label={l("Chọn chứng từ", "Choose documents")}
        onChange={(e) => {
          const picked = Array.from(e.target.files ?? []);
          e.target.value = "";
          onChange({ files: [...x.files, ...picked] });
        }}
      />
    </div>
  );
}

/** The note survives a change of Ref or of the type of job. */
const kept = (info: Record<string, string>, to: Template): Record<string, string> => (info[ACCOUNT_KEY] && TEMPLATE[to].info.some((i) => i.account) ? { [ACCOUNT_KEY]: info[ACCOUNT_KEY] } : {});
const refText = (r: RefOption) => `${r.code} · ${r.vessel}`;

function RefDialog({ l, vi, data, item, start, onClose, onSave }: { l: L; vi: boolean; data: SheetFormData; item: Item | null; start: { date: string; fund: string }; onClose: () => void; onSave: (x: Item) => void }) {
  const { refs, rates } = data;
  const [x, setX] = useState<Item>(() => item ?? { key: newKey(), jobId: "", template: "AGY", ...start, info: {}, typed: {}, note: "", removeFiles: [], files: [] });
  const [typedRef, setTypedRef] = useState(() => {
    const r = refs.find((y) => y.id === item?.jobId);
    return r ? refText(r) : "";
  });
  const [error, setError] = useState("");
  const [changed, setChanged] = useState(false);
  const set = (p: Partial<Item>) => {
    setChanged(true);
    setError("");
    setX((old) => ({ ...old, ...p }));
  };
  const def = TEMPLATE[x.template];
  const ref = refs.find((r) => r.id === x.jobId);
  const leave = useCallback(() => {
    if (!changed || confirm(l("Bỏ các thông tin chưa lưu?", "Discard what you haven't saved?"))) onClose();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [changed, onClose]);

  const switchTo = (template: Template) => {
    if (template === x.template) return;
    const fits = ref && ref.service === template;
    // amounts carry over only to fields the new template has too
    const keys = new Set(fieldsOf(template).filter((a) => !rateFor(template, a.key, rates, savedFor({ ...x, template })) && !rateFor(x.template, a.key, rates, savedFor(x))).map((a) => a.key));
    if (!fits) setTypedRef("");
    set({ template, jobId: fits ? x.jobId : "", info: { ...(fits ? ref.info[template] : {}), ...kept(x.info, template) }, typed: Object.fromEntries(Object.entries(x.typed).filter(([k]) => keys.has(k))) });
  };
  const pickRef = (text: string) => {
    setTypedRef(text);
    const code = text.split("·")[0].trim().toUpperCase();
    const r = refs.find((y) => y.code.toUpperCase() === code);
    if (!r) return set({ jobId: "" });
    if (r.id === x.jobId) return;
    // the Ref decides the template
    const template = r.template;
    const typed = template === x.template ? x.typed : {};
    set({ jobId: r.id, template, info: { ...(r.info[template] ?? {}), ...kept(x.info, template), ...(x.info.procedure && template === "AGY" ? { procedure: x.info.procedure } : {}) }, typed });
  };
  const total = totalOf(x, rates);
  const list = refs.filter((r) => r.service === x.template);
  const rule = "border-t border-slate-200 pt-4 dark:border-slate-700";

  return (
    <Modal title={item ? l("Sửa chi phí", "Edit expense") : l("Thêm chi phí", "Add expense")} hideClose wide onClose={leave}>
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (needsRef(x.template) && !x.jobId) return setError(typedRef ? l("Không tìm thấy Ref này. Chọn trong danh sách.", "That Ref wasn't found. Choose one from the list.") : l("Chọn Ref", "Choose a Ref"));
          if (!x.date) return setError(l("Chọn ngày chi", "Choose the expense date"));
          const blank = def.info.find((i) => i.required && !x.info[i.key]?.trim());
          if (blank) return setError(l(`Nhập ${blank.name[0].toLowerCase()}`, `Fill in "${blank.name[1]}"`));
          if (!total) return setError(l("Nhập ít nhất một khoản tiền", "Enter at least one amount"));
          onSave(x);
        }}
      >
        <div>
          <span className={caption}>{l("Loại công việc", "Type of job")}</span>
          <div role="group" aria-label={l("Loại công việc", "Type of job")} className="flex flex-wrap gap-1">
            {TEMPLATES.map((k) => (
              <button key={k} type="button" aria-pressed={k === x.template} onClick={() => switchTo(k)} className={`rounded-full border px-3 py-1.5 text-sm ${k === x.template ? "border-[#10263e] bg-[#10263e] text-white dark:border-slate-100 dark:bg-slate-100 dark:text-slate-900" : "border-slate-300 dark:border-slate-700"}`}>
                {TEMPLATE[k].tab}
              </button>
            ))}
          </div>
        </div>
        <div className={rule}>
          <h3 className="mb-3 font-semibold uppercase">{def.title}</h3>
          <div className="grid gap-3 sm:grid-cols-2">
            <DatePick name="date" label={l("Ngày chi", "Expense date") + " *"} placeholder={l("Chọn ngày", "Choose a date")} value={x.date} onChange={(v) => set({ date: v })} />
            {needsRef(x.template) && (
              <>
                <label>
                  <span className={caption}>Ref *</span>
                  <input className={field} list="sheet-refs" autoComplete="off" value={typedRef} placeholder={l("Chọn Ref", "Choose a Ref")} onChange={(e) => pickRef(e.target.value)} />
                  <datalist id="sheet-refs">
                    {list.map((r) => (
                      <option key={r.id} value={refText(r)} />
                    ))}
                  </datalist>
                  {!list.length && <span className="mt-1 block text-xs text-slate-500">{l("Chưa có hồ sơ nào thuộc loại này.", "No jobs of this type yet.")}</span>}
                </label>
                <label>
                  <span className={caption}>{l("Tàu", "Vessel")}</span>
                  <input className={`${field} opacity-60`} disabled value={ref?.vessel ?? ""} placeholder={l("Tự động điền", "Automatic")} />
                </label>
              </>
            )}
            {def.info.filter((i) => !i.account).map((i) => (
              <label key={i.key}>
                <span className={caption}>{(vi ? i.name[0] : i.name[1]) + (i.required ? " *" : "")}</span>
                <input className={field} maxLength={200} value={x.info[i.key] ?? ""} placeholder={i.hint ? (vi ? i.hint[0] : i.hint[1]) : ""} onChange={(e) => set({ info: { ...x.info, [i.key]: e.target.value } })} />
              </label>
            ))}
          </div>
        </div>
        <div className={`${rule} space-y-4`}>
          <Amounts l={l} vi={vi} x={x} rates={rates} onChange={(typed) => set({ typed })} />
          <AccountNote vi={vi} x={x} onChange={(info) => set({ info })} />
        </div>
        <div className={`${rule} space-y-3`}>
          <label className="block">
            <span className={caption}>{l("Diễn giải", "Description")}</span>
            <textarea rows={2} className={area} maxLength={1000} value={x.note} placeholder={l("VD: Đưa 3 TV đi bệnh viện", "E.g. took 3 crew to hospital")} onChange={(e) => set({ note: e.target.value })} />
          </label>
          <Files l={l} x={x} wide onChange={set} />
        </div>
        <div className="row">
          <span className="muted">{l("Tổng cộng", "Total")}</span>
          <span className="text-xl font-semibold tabular-nums">{vnd(total)}</span>
        </div>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <div className="flex justify-end gap-2">
          <button type="button" className="btn !rounded-full px-5" onClick={leave}>
            {l("Hủy", "Cancel")}
          </button>
          <button className="btn-primary !rounded-full px-5">{l("Lưu chi phí", "Save expense")}</button>
        </div>
      </form>
    </Modal>
  );
}
