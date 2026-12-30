"use client";

import { startTransition, useActionState, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertTriangle, Paperclip, Search, X } from "lucide-react";
import type { Lang } from "@/lib/i18n";
import { CATEGORY_GROUPS, PAID_BY, equalSplit, vnd } from "@/lib/finance";
import type { ExpenseEdit, ExpenseFormData } from "@/lib/expenseOptions";
import { saveExpense } from "@/actions/finance";
import { VendorInput } from "./VendorInput";
import { Modal } from "./Modal";

/**
 * "Thêm chi phí": one receipt → one expense. Charged to one or several jobs / services,
 * split equally between them, or to the company as overhead.
 */
export function ExpenseForm({
  lang,
  data,
  expense,
  defaultTargets = [],
  onClose,
}: {
  lang: Lang;
  data: ExpenseFormData;
  expense?: ExpenseEdit;
  defaultTargets?: string[];
  onClose: () => void;
}) {
  const vi = lang === "vi";
  const l = (a: string, b: string) => (vi ? a : b);
  const router = useRouter();
  const formRef = useRef<HTMLFormElement>(null);
  const [state, action, pending] = useActionState(saveExpense, undefined);

  const [amount, setAmount] = useState(expense ? String(expense.amount) : "");
  const [currency, setCurrency] = useState(expense?.currency ?? "VND");
  const [rate, setRate] = useState(expense && expense.currency !== "VND" ? String(expense.exchangeRate) : "");
  const [paidBy, setPaidBy] = useState(expense?.paidBy ?? "EMPLOYEE");
  const [employee, setEmployee] = useState(expense?.employeeId ?? data.me.id);
  const [overhead, setOverhead] = useState(expense?.overhead ?? false);
  const [targets, setTargets] = useState<string[]>(expense?.targets ?? defaultTargets);
  const [merchant, setMerchant] = useState(expense?.merchant ?? "");
  const [q, setQ] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [removed, setRemoved] = useState<string[]>([]);
  const fileInput = useRef<HTMLInputElement>(null);

  const approved = expense?.status === "APPROVED";

  useEffect(() => {
    // keep the form open to show duplicate warnings; otherwise close and go to the expense
    if (state?.ok && !state.duplicates?.length) {
      onClose();
      router.refresh();
    }
  }, [state, onClose, router]);

  const amountVnd = Math.round((Number(amount) || 0) * (currency === "VND" ? 1 : Number(rate) || 0));
  const shares = equalSplit(amountVnd, targets.length);

  const label = (v: string) => {
    const [m, s] = v.split(":");
    const master = data.masters.find((x) => x.id === m);
    if (!master) return v;
    if (master.direct) return `${master.code} · ${master.services[0]?.label ?? ""} · ${master.vessel}`;
    if (!s) return `${master.code} · ${l("Chi phí chung của AGY", "General AGY cost")}`;
    const svc = master.services.find((x) => x.id === s);
    return `${master.code} · ${svc ? `${svc.label} ${svc.code !== master.code ? svc.code : ""}` : s}`;
  };

  const shown = useMemo(() => {
    const s = q.trim().toLowerCase();
    const list = s
      ? data.masters.filter((m) => `${m.code} ${m.vessel} ${m.client} ${m.services.map((x) => x.code).join(" ")}`.toLowerCase().includes(s))
      : data.masters.filter((m) => targets.some((v) => v.startsWith(m.id)));
    return list.slice(0, 8);
  }, [q, data.masters, targets]);

  const toggle = (v: string) => setTargets((ts) => (ts.includes(v) ? ts.filter((x) => x !== v) : [...ts, v]));
  const myAdvances = data.advances.filter((a) => a.employeeId === employee);

  const send = (intent: "draft" | "submit") => {
    if (!formRef.current) return;
    if (intent === "submit" && !formRef.current.reportValidity()) return;
    const fd = new FormData(formRef.current);
    fd.set("intent", intent);
    fd.delete("files");
    files.forEach((f) => fd.append("files", f));
    removed.forEach((id) => fd.append("removeFile", id));
    targets.forEach((v) => fd.append("targets", v));
    startTransition(() => action(fd));
  };

  const section = "space-y-3 border-t border-slate-200 pt-4 dark:border-slate-700";
  const req = <span className="text-red-500"> *</span>;

  return (
    <Modal title={expense ? `${l("Sửa chi phí", "Edit expense")} · ${expense.ref}` : l("Thêm chi phí", "Add expense")} onClose={onClose} wide>
      <form ref={formRef} onSubmit={(e) => { e.preventDefault(); send("submit"); }} className="space-y-4">
        <input type="hidden" name="id" value={expense?.id ?? ""} />
        <input type="hidden" name="overhead" value={overhead ? "1" : "0"} />

        <div className="space-y-3">
          <h3 className="font-semibold">{l("Thông tin chi phí", "Expense details")}</h3>
          <div>
            <label className="label" htmlFor="ex-title">{l("Nội dung chi phí", "Description")}{req}</label>
            <input id="ex-title" name="title" required defaultValue={expense?.title} className="input" placeholder={l("VD: Grab đưa thuyền viên ra sân bay", "e.g. Grab taking crew to the airport")} />
          </div>
          <div className="grid gap-3 md:grid-cols-2">
            <div>
              <label className="label" htmlFor="ex-cat">{l("Loại chi phí", "Category")}{req}</label>
              <select id="ex-cat" name="category" required defaultValue={expense?.category ?? ""} className="input">
                <option value="">{l("Chọn loại chi phí", "Choose a category")}</option>
                {CATEGORY_GROUPS.map((g) => (
                  <optgroup key={g.group[1]} label={vi ? g.group[0] : g.group[1]}>
                    {g.items.map(([k, a, b]) => (
                      <option key={k} value={k}>{vi ? a : b}</option>
                    ))}
                  </optgroup>
                ))}
              </select>
            </div>
            <div>
              <label className="label" htmlFor="ex-date">{l("Ngày chi phí", "Expense date")}{req}</label>
              <input id="ex-date" name="expenseDate" type="date" required defaultValue={expense?.expenseDate} className="input" />
            </div>
            <div>
              <label className="label" htmlFor="ex-amount">{l("Số tiền", "Amount")}{req}</label>
              <div className="flex gap-2">
                <input id="ex-amount" name="amount" required inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^\d.]/g, ""))} className="input text-right tabular-nums" placeholder="0" />
                <select name="currency" value={currency} onChange={(e) => setCurrency(e.target.value)} className="input w-24" aria-label={l("Tiền tệ", "Currency")}>
                  <option>VND</option>
                  <option>USD</option>
                </select>
              </div>
              {currency !== "VND" && (
                <input name="exchangeRate" required inputMode="decimal" value={rate} onChange={(e) => setRate(e.target.value.replace(/[^\d.]/g, ""))} className="input mt-2" placeholder={l("Tỷ giá sang VND, VD 25400", "Rate to VND, e.g. 25400")} />
              )}
              <p className="help">{amountVnd ? `= ${vnd(amountVnd)}` : ""}</p>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="label" htmlFor="ex-merchant">{l("Nhà cung cấp / Đơn vị bán", "Supplier / merchant")}</label>
                <VendorInput l={l} id="ex-merchant" name="merchant" value={merchant} onChange={setMerchant} className="input" />
              </div>
              <div>
                <label className="label" htmlFor="ex-inv">{l("Số hóa đơn", "Invoice no.")}</label>
                <input id="ex-inv" name="invoiceNo" defaultValue={expense?.invoiceNo ?? ""} className="input" />
              </div>
            </div>
          </div>
        </div>

        <div className={section}>
          <h3 className="font-semibold">{l("Nguồn thanh toán", "Paid by")}{req}</h3>
          <div className="grid gap-2 sm:grid-cols-2">
            {Object.entries(PAID_BY).map(([k, [a, b]]) => (
              <label key={k} className={`flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-sm ${paidBy === k ? "border-sky-500 bg-sky-50 dark:bg-sky-950/40" : "border-slate-200 dark:border-slate-700"}`}>
                <input type="radio" name="paidBy" value={k} checked={paidBy === k} onChange={() => setPaidBy(k as typeof paidBy)} />
                {vi ? a : b}
              </label>
            ))}
          </div>
          {(paidBy === "EMPLOYEE" || paidBy === "ADVANCE") && (
            <div className="grid gap-3 md:grid-cols-2">
              <div>
                <label className="label" htmlFor="ex-emp">{l("Nhân viên", "Employee")}{req}</label>
                <select id="ex-emp" name="employeeId" value={employee} onChange={(e) => setEmployee(e.target.value)} disabled={!data.accountant} className="input">
                  {(data.accountant ? data.users : [{ id: data.me.id, name: data.me.name }]).map((x) => (
                    <option key={x.id} value={x.id}>{x.name}</option>
                  ))}
                </select>
                {!data.accountant && <input type="hidden" name="employeeId" value={data.me.id} />}
                {paidBy === "EMPLOYEE" && (
                  <p className="help">{l("Tạo yêu cầu hoàn ứng sau khi kế toán duyệt.", "Becomes a reimbursement once accounting approves it.")}</p>
                )}
              </div>
              {paidBy === "ADVANCE" && (
                <div>
                  <label className="label" htmlFor="ex-adv">{l("Khoản tạm ứng", "Cash advance")}{req}</label>
                  <select id="ex-adv" name="advanceId" required defaultValue={expense?.advanceId ?? ""} className="input">
                    <option value="">{l("Chọn khoản tạm ứng", "Choose an advance")}</option>
                    {myAdvances.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.ref} · {a.purpose} · {l("còn", "left")} {vnd(a.balance)}
                      </option>
                    ))}
                  </select>
                  {!myAdvances.length && <p className="help">{l("Nhân viên này chưa có khoản tạm ứng đã chi.", "This employee has no issued advance.")}</p>}
                </div>
              )}
            </div>
          )}
        </div>

        <div className={section}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-semibold">{l("Phân bổ chi phí", "Charge to")}{req}</h3>
            <div className="inline-flex overflow-hidden rounded-lg border border-slate-300 text-sm dark:border-slate-700">
              <button type="button" onClick={() => setOverhead(false)} className={`px-3 py-1.5 ${!overhead ? "bg-slate-900 text-white dark:bg-slate-700" : ""}`}>
                {l("Hồ sơ / dịch vụ", "Jobs / services")}
              </button>
              <button type="button" onClick={() => setOverhead(true)} className={`px-3 py-1.5 ${overhead ? "bg-slate-900 text-white dark:bg-slate-700" : ""}`}>
                {l("Chi phí chung công ty", "Company overhead")}
              </button>
            </div>
          </div>

          {overhead ? (
            <p className="muted">{l("Chi phí không gắn với hồ sơ nào (VD: văn phòng).", "Not charged to any job (e.g. office costs).")}</p>
          ) : (
            <>
              <p className="help">
                {l(
                  "Chọn một hoặc nhiều hồ sơ / dịch vụ. Một biên lai chỉ nhập một lần — số tiền được chia đều tự động.",
                  "Pick one or more jobs / services. Enter a receipt once — the amount is split equally automatically.",
                )}
              </p>
              {targets.length > 0 && (
                <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200 text-sm dark:divide-slate-800 dark:border-slate-700">
                  {targets.map((v, i) => (
                    <li key={v} className="flex items-center justify-between gap-2 px-3 py-2">
                      <span>{label(v)}</span>
                      <span className="flex items-center gap-3">
                        <span className="tabular-nums text-slate-600 dark:text-slate-300">{amountVnd ? vnd(shares[i]) : "—"}</span>
                        <button type="button" aria-label={l("Bỏ", "Remove")} onClick={() => toggle(v)} className="text-slate-400 hover:text-red-600">
                          <X size={14} />
                        </button>
                      </span>
                    </li>
                  ))}
                  {targets.length > 1 && (
                    <li className="flex justify-between bg-slate-50 px-3 py-2 font-medium dark:bg-slate-800">
                      <span>{l(`Chia đều cho ${targets.length} mục`, `Split equally across ${targets.length}`)}</span>
                      <span className="tabular-nums">{vnd(amountVnd)}</span>
                    </li>
                  )}
                </ul>
              )}
              <div className="rounded-lg border border-slate-200 dark:border-slate-700">
                <div className="flex items-center gap-2 border-b border-slate-200 px-3 py-2 dark:border-slate-700">
                  <Search size={14} className="text-slate-400" />
                  <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={l("Tìm Ref, tàu, khách hàng để thêm…", "Search Ref, vessel or client to add…")} className="w-full bg-transparent text-sm outline-none" />
                </div>
                <div className="max-h-56 overflow-y-auto">
                  {shown.map((m) => (
                    <div key={m.id} className="border-b border-slate-100 px-3 py-2 text-sm last:border-0 dark:border-slate-800">
                      <div className="font-medium">
                        {m.code} · {m.vessel} <span className="text-xs font-normal text-slate-500">{m.client}</span>
                      </div>
                      <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1">
                        {m.services.map((s) => {
                          const v = `${m.id}:${s.id}`;
                          return (
                            <label key={v} className="flex items-center gap-1">
                              <input type="checkbox" checked={targets.includes(v)} onChange={() => toggle(v)} />
                              {s.label} {s.code !== m.code && <span className="text-slate-500">{s.code}</span>}
                            </label>
                          );
                        })}
                        {!m.direct && (
                          <label className="flex items-center gap-1">
                            <input type="checkbox" checked={targets.includes(m.id)} onChange={() => toggle(m.id)} />
                            {l("Chi phí chung của AGY", "General AGY cost")}
                          </label>
                        )}
                      </div>
                    </div>
                  ))}
                  {!shown.length && (
                    <p className="px-3 py-3 text-sm text-slate-500">
                      {q ? l("Không tìm thấy hồ sơ", "No matching job") : l("Gõ để tìm hồ sơ", "Type to find a job")}
                    </p>
                  )}
                </div>
              </div>
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" name="billable" value="1" defaultChecked={expense?.billable} />
                {l("Tính lại chi phí cho khách hàng", "Recharge to the client")}
              </label>
            </>
          )}
        </div>

        <div className={section}>
          <h3 className="font-semibold">{l("Hóa đơn & Chứng từ", "Receipts & documents")}</h3>
          {expense?.files.filter((f) => !removed.includes(f.id)).map((f) => (
            <div key={f.id} className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2 text-sm dark:bg-slate-800">
              <a className="link flex items-center gap-1" href={`/api/receipts/${f.id}`} target="_blank" rel="noreferrer">
                <Paperclip size={13} /> {f.name}
              </a>
              <button type="button" className="text-slate-400 hover:text-red-600" onClick={() => setRemoved((r) => [...r, f.id])} aria-label={l("Bỏ tệp", "Remove file")}>
                <X size={14} />
              </button>
            </div>
          ))}
          {files.map((f, i) => (
            <div key={i} className="flex items-center justify-between rounded-lg bg-sky-50 px-3 py-2 text-sm dark:bg-sky-950/40">
              <span className="flex items-center gap-1"><Paperclip size={13} /> {f.name}</span>
              <button type="button" className="text-slate-400 hover:text-red-600" onClick={() => setFiles((fs) => fs.filter((_, j) => j !== i))} aria-label={l("Bỏ tệp", "Remove file")}>
                <X size={14} />
              </button>
            </div>
          ))}
          <button
            type="button"
            onClick={() => fileInput.current?.click()}
            className="flex w-full flex-col items-center rounded-lg border-2 border-dashed border-slate-300 px-4 py-5 text-sm text-slate-500 hover:border-sky-400 dark:border-slate-700"
          >
            <span className="font-medium text-slate-700 dark:text-slate-200">{l("Tải lên hoặc chụp ảnh biên lai", "Upload or photograph the receipt")}</span>
            <span className="text-xs">PDF, JPG, PNG · {l("nhiều tệp", "multiple files")}</span>
          </button>
          <input
            ref={fileInput}
            type="file"
            multiple
            accept="application/pdf,image/*"
            capture="environment"
            className="hidden"
            onChange={(e) => {
              // copy the FileList before clearing the input, or the files are lost
              const picked = Array.from(e.target.files ?? []);
              setFiles((fs) => [...fs, ...picked]);
              e.target.value = "";
            }}
          />
        </div>

        <div className={section}>
          <label className="label" htmlFor="ex-note">{l("Ghi chú", "Notes")}</label>
          <textarea id="ex-note" name="note" rows={2} defaultValue={expense?.note ?? ""} className="input" />
          {approved && (
            <>
              <label className="label" htmlFor="ex-reason">{l("Lý do sửa (bắt buộc với chi phí đã duyệt)", "Reason for change (required once approved)")}{req}</label>
              <input id="ex-reason" name="changeReason" required className="input" />
            </>
          )}
        </div>

        {state?.error && <p className="error">{state.error}</p>}
        {state?.ok && !!state.duplicates?.length && (
          <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
            <div className="flex items-center gap-2 font-semibold">
              <AlertTriangle size={16} /> {l(`Đã lưu ${state.ref} — có thể trùng biên lai`, `Saved ${state.ref} — possible duplicate receipt`)}
            </div>
            <p className="mt-1">
              {l("Kế toán sẽ thấy cảnh báo này khi duyệt:", "Accounting will see this warning when reviewing:")}{" "}
              {state.duplicates.map((d, i) => (
                <span key={d.id}>
                  {i > 0 && ", "}
                  <Link className="link" href={`/expenses/${d.id}`}>{d.ref}</Link>
                </span>
              ))}
            </p>
            <button type="button" className="btn btn-sm mt-2" onClick={() => { onClose(); router.refresh(); }}>
              {l("Đóng", "Close")}
            </button>
          </div>
        )}

        {!(state?.ok && state.duplicates?.length) && (
          <div className="flex items-center justify-between border-t border-slate-200 pt-4 dark:border-slate-700">
            <button type="button" className="btn" onClick={onClose}>{l("Hủy", "Cancel")}</button>
            <div className="flex gap-2">
              {!approved && (
                <button type="button" className="btn" disabled={pending} onClick={() => send("draft")}>
                  {l("Lưu nháp", "Save draft")}
                </button>
              )}
              <button className="btn-primary" disabled={pending}>
                {approved ? l("Lưu thay đổi", "Save changes") : paidBy === "SUPPLIER" ? l("Lưu vào công nợ vendor", "Save as owed to the vendor") : l("Gửi duyệt", "Submit for approval")}
              </button>
            </div>
          </div>
        )}
      </form>
    </Modal>
  );
}

export function ExpenseButton(props: {
  lang: Lang;
  data: ExpenseFormData;
  defaultTargets?: string[];
  label?: string;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button className={props.className ?? "btn-primary"} onClick={() => setOpen(true)}>
        {props.label ?? (props.lang === "vi" ? "+ Thêm chi phí" : "+ Add expense")}
      </button>
      {open && <ExpenseForm lang={props.lang} data={props.data} defaultTargets={props.defaultTargets} onClose={() => setOpen(false)} />}
    </>
  );
}
