"use client";

import { useState, useTransition } from "react";
import { saveTripSettings } from "@/actions/trip";
import type { TripBank, TripRule } from "@/lib/trip";
import { Modal } from "../Modal";
import { Pick, RED_TEXT, field, type L } from "../stock/kit";
import { Text } from "./parts";

/** Bank details printed on page 1, and the words that decide where each document goes. */
export function SettingsDialog({ l, start, onClose }: { l: L; start: { bank: TripBank; rules: TripRule[] }; onClose: () => void }) {
  const [bank, setBank] = useState(start.bank);
  const [rules, setRules] = useState(start.rules);
  const [error, setError] = useState("");
  const [busy, go] = useTransition();
  const changed = JSON.stringify({ bank, rules }) !== JSON.stringify(start);
  const leave = () => {
    if (!changed || confirm(l("Bỏ các thông tin chưa lưu?", "Discard what you haven't saved?"))) onClose();
  };
  const b = (k: keyof TripBank) => ({ value: bank[k], onChange: (v: string) => setBank({ ...bank, [k]: v }) });
  const rule = (i: number, p: Partial<TripRule>) => setRules(rules.map((r, n) => (n === i ? { ...r, ...p } : r)));
  return (
    <Modal wide title={l("Cài đặt Trip Account", "Trip Account settings")} onClose={leave}>
      <fieldset disabled={busy} className="space-y-6">
        <section className="space-y-3">
          <h3 className="font-semibold">{l("Tài khoản nhận tiền", "Bank details")}</h3>
          <Text label={l("Ngân hàng", "Bank")} {...b("bank")} max={200} />
          <div className="grid gap-3 sm:grid-cols-[1fr_2fr]">
            <Text label="SWIFT" {...b("swift")} max={20} />
            <Text label={l("Tên người thụ hưởng", "Beneficiary name")} {...b("beneficiary")} />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <Text label={l("Số tài khoản USD", "USD account no.")} {...b("usdAccount")} max={60} />
            <Text label={l("Số tài khoản VND", "VND account no.")} {...b("vndAccount")} max={60} />
          </div>
        </section>
        <section className="space-y-3">
          <h3 className="font-semibold">{l("Quy tắc phân loại", "Sorting rules")}</h3>
          <p className="muted">{l("Chứng từ có một trong các từ khóa (cách nhau bằng dấu phẩy) sẽ vào mục đó. Quy tắc trên được xét trước.", "A document with one of the words (separated by commas) goes to that section. Rules higher up are tried first.")}</p>
          {rules.map((r, i) => (
            <div key={i} className="grid gap-2 border-t border-slate-200 pt-3 sm:grid-cols-[1fr_1fr_11rem_auto] dark:border-slate-700">
              <input className={field} aria-label={l("Từ khóa", "Words")} placeholder={l("Từ khóa trên chứng từ", "Words on the document")} value={r.find} onChange={(e) => rule(i, { find: e.target.value })} />
              <input className={field} aria-label={l("Diễn giải", "Description")} placeholder={l("Diễn giải tiếng Anh", "Description")} value={r.description} onChange={(e) => rule(i, { description: e.target.value })} />
              <Pick label={l("Mục", "Section")} value={r.section} onChange={(v) => rule(i, { section: v as TripRule["section"] })}>
                <option value="PORT">Port Charges</option>
                <option value="CARGO">Cargo Expenses</option>
                <option value="VESSEL">Vessel Expenses</option>
                <option value="AGENCY">{l("Phí đại lý", "Agency fee")}</option>
              </Pick>
              <button type="button" className="btn btn-sm self-center" aria-label={l("Xóa quy tắc", "Remove rule")} onClick={() => setRules(rules.filter((_, n) => n !== i))}>✕</button>
            </div>
          ))}
          <button type="button" className="link text-sm" onClick={() => setRules([...rules, { find: "", description: "", section: "VESSEL" }])}>+ {l("Thêm quy tắc", "Add a rule")}</button>
        </section>
        {error && <p role="alert" className={`text-sm ${RED_TEXT}`}>{error}</p>}
        <div className="flex justify-end">
          <button
            type="button"
            className="btn-primary"
            disabled={!changed}
            onClick={() =>
              go(async () => {
                const r = await saveTripSettings(bank, rules);
                if (r.ok) onClose();
                else setError(r.error ?? "");
              })
            }
          >
            {busy ? l("Đang lưu…", "Saving…") : l("Lưu", "Save")}
          </button>
        </div>
      </fieldset>
    </Modal>
  );
}
