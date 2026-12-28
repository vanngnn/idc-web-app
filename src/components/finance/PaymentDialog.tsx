"use client";
import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { cash, tidy, type Cur, type Side } from "@/lib/accounts";
import { removePayment, saveOther, savePayment } from "@/actions/payments";
import { Field, Modal } from "../Modal";

/** What the form needs to know of an account. */
export type Payer = { id: string; name: string; currency: Cur; charges: { key: string; ref: string; text: string; left: number; noTa?: boolean }[] };
type Mode = Side | "IN+" | "OUT+";

/** "1.234.567" for đồng; dollars may have cents after a dot or comma. */
function read(s: string, c: Cur) {
  if (c === "VND") return Number(s.replace(/\D/g, "")) || 0;
  const clean = s.replace(/[^\d.,]/g, ""),
    m = clean.match(/^(.*)[.,](\d{1,2})$/);
  return m ? Number(m[1].replace(/\D/g, "") + "." + m[2]) : Number(clean.replace(/\D/g, "")) || 0;
}
const write = (n: number, c: Cur) => (!n ? "" : c === "VND" ? n.toLocaleString("vi-VN") : n.toLocaleString("vi-VN", { maximumFractionDigits: 2 }));

export function PaymentButton({ vi, modes, payers = {}, accounts, today, label, only, className = "btn-primary" }: {
  vi: boolean;
  /** what can be recorded; the first one is chosen */
  modes: Mode[];
  payers?: Partial<Record<Side, Payer[]>>;
  /** bank accounts used before */
  accounts: string[];
  today: string;
  label: string;
  /** start with this debt */
  only?: string;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className={className} onClick={() => setOpen(true)}>{label}</button>
      {open && <Dialog {...{ vi, modes, payers, accounts, today, label, only }} onClose={() => setOpen(false)} />}
    </>
  );
}

function Dialog({ vi, modes, payers, accounts, today, label, only, onClose }: { vi: boolean; modes: Mode[]; payers: Partial<Record<Side, Payer[]>>; accounts: string[]; today: string; label: string; only?: string; onClose: () => void }) {
  const l = (a: string, b: string) => (vi ? a : b);
  const router = useRouter();
  const [mode, setMode] = useState(modes[0]);
  const other = mode.endsWith("+"),
    side = mode.slice(0, mode.length - (other ? 1 : 0)) as Side;
  const list = useMemo(() => (payers[side] ?? []).filter((p) => p.charges.length), [payers, side]);
  const [who, setWho] = useState(list.length === 1 ? 0 : -1);
  const p = other ? undefined : list[who];
  const [freeCur, setFreeCur] = useState<Cur>("VND");
  const cur = other ? freeCur : (p?.currency ?? "VND");
  const [total, setTotal] = useState("");
  const [parts, setParts] = useState<Record<string, string>>({});
  const [what, setWhat] = useState("");
  const [f, setF] = useState({ date: today, method: "BANK", account: "", reference: "", note: "" });
  const [error, setError] = useState("");
  const [pending, start] = useTransition();

  // oldest debts are settled first; what is left over goes to a voyage still without a Trip Account
  const charges = p ? [...p.charges].sort((a, b) => Number(b.key === only) - Number(a.key === only) || Number(!!a.noTa) - Number(!!b.noTa)) : [];
  const spread = (n: number) => {
    let rest = n;
    const out: Record<string, string> = {};
    for (const c of charges) {
      const x = c.noTa ? rest : Math.min(rest, c.left);
      if (x > 0) out[c.key] = write(tidy(x, cur), cur);
      rest = tidy(rest - Math.max(0, x), cur);
    }
    setParts(out);
  };
  const sum = tidy(Object.values(parts).reduce((n, x) => n + read(x, cur), 0), cur);
  const amount = read(total, cur);
  const switchTo = (m: Mode) => {
    const next = (payers[m.replace("+", "") as Side] ?? []).filter((x) => x.charges.length);
    setMode(m);
    setWho(next.length === 1 ? 0 : -1);
    setTotal("");
    setParts({});
    setError("");
  };
  const typed = !!(total || what || f.reference || f.note);
  const leave = () => {
    if (!typed || confirm(l("Bỏ các thông tin chưa lưu?", "Discard what you haven't saved?"))) onClose();
  };
  const save = () => {
    if (!other && !p) return setError(side === "IN" ? l("Chọn khách hàng", "Choose a client") : l("Chọn nhà cung cấp", "Choose a supplier"));
    if (!amount) return setError(l("Nhập số tiền", "Enter an amount"));
    if (!other && sum !== amount)
      return setError(l(`Các dòng bên dưới cộng lại là ${cash(sum, cur)}, chưa khớp số tiền ${cash(amount, cur)}.`, `The lines below add up to ${cash(sum, cur, false)}, not ${cash(amount, cur, false)}.`));
    setError("");
    start(async () => {
      const r = other ? await saveOther(side, cur, amount, what, f) : await savePayment(side, p!.id, cur, f, Object.entries(parts).map(([key, x]) => ({ key, amount: read(x, cur) })));
      if (r.error) return setError(r.error);
      onClose();
      router.refresh();
    });
  };
  const names: Record<Mode, string> = { IN: l("Khách hàng trả", "Client payment"), OUT: l("Trả nhà cung cấp", "Pay a supplier"), "IN+": l("Thu khác", "Other income"), "OUT+": l("Chi khác", "Other payment") };
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF({ ...f, [k]: e.target.value });

  return (
    <Modal title={label.replace(/^\+ /, "")} onClose={leave} wide>
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); save(); }}>
        {modes.length > 1 && (
          <div className="flex flex-wrap gap-2">
            {modes.map((m) => (
              <button key={m} type="button" className={m === mode ? "chip-active" : "chip"} aria-pressed={m === mode} onClick={() => switchTo(m)}>{names[m]}</button>
            ))}
          </div>
        )}
        {mode === "OUT+" && <p className="help">{l("Chi phí của công việc thì nhập ở Thêm chi phí để được tính vào lợi nhuận. Mục này chỉ ghi dòng tiền.", "Enter job costs under Add expense so they count towards profit. This only records money moving.")}</p>}
        {other ? (
          <div className="grid gap-3 sm:grid-cols-[1fr_auto]">
            <Field label={l("Nội dung", "What for")}><input className="input" value={what} onChange={(e) => setWhat(e.target.value)} maxLength={200} autoFocus aria-label={l("Nội dung", "What for")} /></Field>
            <Field label={l("Loại tiền", "Currency")}>
              <select className="input" value={freeCur} onChange={(e) => setFreeCur(e.target.value as Cur)} aria-label={l("Loại tiền", "Currency")}><option>VND</option><option>USD</option></select>
            </Field>
          </div>
        ) : list.length === 0 ? (
          <p className="notice">{l("Không còn khoản nào chưa thanh toán.", "Nothing is waiting to be paid.")}</p>
        ) : (
          <Field label={side === "IN" ? l("Khách hàng", "Client") : l("Nhà cung cấp", "Supplier")}>
            <select className="input" value={who} onChange={(e) => { setWho(Number(e.target.value)); setTotal(""); setParts({}); }} disabled={list.length === 1} aria-label={side === "IN" ? l("Khách hàng", "Client") : l("Nhà cung cấp", "Supplier")}>
              {list.length > 1 && <option value={-1}>{l("Chọn…", "Choose…")}</option>}
              {list.map((x, i) => <option key={x.id + x.currency} value={i}>{x.name} · {x.currency}</option>)}
            </select>
          </Field>
        )}
        {(other || p) && (
          <>
            <div className="grid gap-3 sm:grid-cols-3">
              <Field label={`${l("Số tiền", "Amount")} (${cur})`}>
                <input className="input text-right tabular-nums" inputMode="decimal" value={total} aria-label={l("Số tiền", "Amount")} onChange={(e) => { setTotal(e.target.value); if (!other) spread(read(e.target.value, cur)); }} onBlur={() => setTotal(write(amount, cur))} />
              </Field>
              <Field label={l("Ngày", "Date")}><input className="input dark:[color-scheme:dark]" type="date" value={f.date} onChange={set("date")} required aria-label={l("Ngày", "Date")} /></Field>
              <Field label={l("Hình thức", "Method")}>
                <select className="input" value={f.method} onChange={set("method")} aria-label={l("Hình thức", "Method")}>
                  <option value="BANK">{l("Chuyển khoản", "Bank transfer")}</option>
                  <option value="CASH">{l("Tiền mặt", "Cash")}</option>
                </select>
              </Field>
              <Field label={l("Tài khoản", "Account")}>
                <input className="input" list="fin-accounts" value={f.account} onChange={set("account")} placeholder={l("VD: VCB USD", "e.g. VCB USD")} aria-label={l("Tài khoản", "Account")} />
                <datalist id="fin-accounts">{accounts.map((a) => <option key={a} value={a} />)}</datalist>
              </Field>
              <Field label={l("Mã giao dịch", "Bank reference")}><input className="input" value={f.reference} onChange={set("reference")} aria-label={l("Mã giao dịch", "Bank reference")} /></Field>
              <Field label={l("Ghi chú", "Notes")}><input className="input" value={f.note} onChange={set("note")} aria-label={l("Ghi chú", "Notes")} /></Field>
            </div>
            {p && (
              <div>
                <p className="label">{side === "IN" ? l("Trả cho Ref nào", "Which jobs it pays") : l("Trả cho hóa đơn nào", "Which bills it pays")}</p>
                <p className="help mb-2">{l("Tự chia từ khoản cũ nhất. Sửa lại nếu cần.", "Filled in from the oldest debt. Change it if needed.")}</p>
                <div className="max-h-64 divide-y divide-slate-100 overflow-y-auto rounded-lg border border-slate-200 dark:divide-slate-800 dark:border-slate-700">
                  {charges.map((c) => (
                    <label key={c.key} className="flex items-center gap-3 px-3 py-2 text-sm">
                      <span className="min-w-0 flex-1">
                        <span className="font-medium">{c.ref}</span> <span className="text-slate-500">{c.text}</span>
                        <span className="block text-xs text-slate-500">{c.noTa ? l("Chưa có Trip Account, ghi là tạm ứng", "No Trip Account yet, recorded as an advance") : `${l("Còn", "Left")} ${cash(c.left, cur, vi)}`}</span>
                      </span>
                      <input
                        className="input !w-36 text-right tabular-nums"
                        inputMode="decimal"
                        value={parts[c.key] ?? ""}
                        aria-label={`${l("Số tiền cho", "Amount for")} ${c.ref} ${c.text}`}
                        onChange={(e) => {
                          const next = { ...parts, [c.key]: e.target.value };
                          setParts(next);
                          setTotal(write(tidy(Object.values(next).reduce((n, x) => n + read(x, cur), 0), cur), cur));
                        }}
                      />
                    </label>
                  ))}
                </div>
              </div>
            )}
          </>
        )}
        {error && <p className="error" role="alert">{error}</p>}
        <div className="flex justify-end gap-2">
          <button type="button" className="btn" onClick={leave}>{l("Hủy", "Cancel")}</button>
          <button className="btn-primary" disabled={pending || (!other && !p)}>{pending ? l("Đang lưu…", "Saving…") : l("Lưu", "Save")}</button>
        </div>
      </form>
    </Modal>
  );
}

export function RemovePayment({ id, what, vi }: { id: string; what: string; vi: boolean }) {
  const router = useRouter();
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  return (
    <>
      <button
        type="button"
        className="text-xs text-red-600 hover:underline disabled:opacity-50 dark:text-red-400 print:hidden"
        disabled={pending}
        onClick={() =>
          confirm(vi ? `Xóa khoản thanh toán ${what}?` : `Delete the payment ${what}?`) &&
          start(async () => {
            const r = await removePayment(id);
            if (r.error) return setError(r.error);
            router.refresh();
          })
        }
      >
        {vi ? "Xóa" : "Delete"}
      </button>
      {error && <small className="block text-red-600">{error}</small>}
    </>
  );
}
