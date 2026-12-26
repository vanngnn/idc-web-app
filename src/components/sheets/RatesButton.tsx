"use client";

import { useCallback, useState } from "react";
import { fieldsOf, TEMPLATE, TEMPLATES, type Rates } from "@/lib/expenseTemplates";
import { saveRates } from "@/actions/sheets";
import { Modal } from "../Modal";
import { caption } from "../ServiceFormParts";
import { useSaveForm } from "../useSaveForm";
import { field } from "../stock/kit";

/** Accounting sets fixed rates; those fields then ask employees for a quantity. */
export function RatesButton({ vi, rates }: { vi: boolean; rates: Rates }) {
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);
  return (
    <>
      <button type="button" className="btn !rounded-full px-4" onClick={() => setOpen(true)}>
        {vi ? "Đơn giá cố định" : "Fixed rates"}
      </button>
      {open && <RatesForm vi={vi} rates={rates} onClose={close} />}
    </>
  );
}

function RatesForm({ vi, rates, onClose }: { vi: boolean; rates: Rates; onClose: () => void }) {
  const l = (a: string, b: string) => (vi ? a : b);
  const f = useSaveForm(l, saveRates, onClose);
  const show = (n: number) => (n ? n.toLocaleString("vi-VN") : "");
  const [v, setV] = useState<Record<string, string>>(() => Object.fromEntries(Object.entries(rates).map(([k, n]) => [k, show(n)])));
  return (
    <Modal title={l("Đơn giá cố định", "Fixed rates")} subtitle={l("Khoản có đơn giá: nhân viên nhập số lượng, hệ thống tự tính tiền. Để trống: nhập thẳng số tiền.", "With a rate, employees enter a quantity and the amount is worked out. Blank: they type the amount.")} hideClose wide onClose={f.leave}>
      <form
        className="space-y-5"
        onSubmit={(e) => {
          e.preventDefault();
          f.send(v);
        }}
      >
        {TEMPLATES.map((tpl) => (
          <fieldset key={tpl}>
            <legend className="mb-2 font-semibold">{TEMPLATE[tpl].title}</legend>
            <div className="grid gap-3 sm:grid-cols-3">
              {fieldsOf(tpl).map((x) => {
                const k = `${tpl}.${x.key}`;
                return (
                  <label key={k}>
                    <span className={caption}>{vi ? x.name[0] : x.name[1]}</span>
                    <input
                      className={`${field} tabular-nums`}
                      inputMode="numeric"
                      placeholder={l("Nhập tự do", "Any amount")}
                      value={v[k] ?? ""}
                      onChange={(e) => {
                        f.touch();
                        setV({ ...v, [k]: show(Number(e.target.value.replace(/\D/g, "").slice(0, 10))) });
                      }}
                    />
                  </label>
                );
              })}
            </div>
          </fieldset>
        ))}
        <p className="muted">{l("Đơn giá mới không làm thay đổi các chi phí đã lưu.", "New rates don't change expenses already saved.")}</p>
        {f.error && <p className="error">{f.error}</p>}
        <div className="flex justify-end gap-2">
          <button type="button" className="btn !rounded-full px-5" onClick={f.leave}>
            {l("Hủy", "Cancel")}
          </button>
          <button className="btn-primary !rounded-full px-5" disabled={f.pending}>
            {l("Lưu", "Save")}
          </button>
        </div>
      </form>
    </Modal>
  );
}
