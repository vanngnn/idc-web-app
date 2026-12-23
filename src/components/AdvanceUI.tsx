"use client";

import { useActionState, useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ActionForm } from "./ActionForm";
import { Field, Modal } from "./Modal";
import { decideAdvance, issueAdvance, requestAdvance, settleAdvance } from "@/actions/finance";
import { todayIso } from "@/lib/format";

type Opt = { id: string; name: string };

export function RequestAdvanceButton({ vi, masters, users, accountant, meId }: { vi: boolean; masters: Opt[]; users: Opt[]; accountant: boolean; meId: string }) {
  const l = (a: string, b: string) => (vi ? a : b);
  const [open, setOpen] = useState(false);
  const [state, action, pending] = useActionState(requestAdvance, undefined);
  const router = useRouter();
  useEffect(() => {
    if (state?.ok) {
      setOpen(false);
      router.refresh();
    }
  }, [state, router]);
  return (
    <>
      <button className="btn-primary" onClick={() => setOpen(true)}>{l("+ Đề nghị tạm ứng", "+ Request advance")}</button>
      {open && (
        <Modal title={l("Đề nghị tạm ứng", "Request a cash advance")} onClose={() => setOpen(false)}>
          <ActionForm action={action} className="space-y-3">
            {accountant && (
              <Field label={l("Nhân viên", "Employee")}>
                <select name="employeeId" defaultValue={meId} className="input">
                  {users.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
                </select>
              </Field>
            )}
            <Field label={l("Số tiền (VND) *", "Amount (VND) *")}>
              <input name="amount" required inputMode="numeric" className="input text-right" placeholder="2000000" />
            </Field>
            <Field label={l("Mục đích *", "Purpose *")}>
              <input name="purpose" required className="input" placeholder={l("VD: Chi phí đi lại & phí cảng cho tàu TAN AN ADVANCE", "e.g. Transport & port fees for TAN AN ADVANCE")} />
            </Field>
            <Field label={l("Hồ sơ AGY liên quan", "Related AGY job")}>
              <select name="masterId" defaultValue="" className="input">
                <option value="">{l("Không gắn hồ sơ", "None")}</option>
                {masters.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
              </select>
            </Field>
            <Field label={l("Hạn quyết toán", "Settlement deadline")}>
              <input type="date" name="deadline" className="input" />
            </Field>
            {state?.error && <p className="error">{state.error}</p>}
            <div className="flex justify-end">
              <button className="btn-primary" disabled={pending}>{l("Gửi đề nghị", "Submit request")}</button>
            </div>
          </ActionForm>
        </Modal>
      )}
    </>
  );
}

export function AdvanceActions({
  vi,
  id,
  status,
  accountant,
  owner,
  balance,
  pending: pendingExpenses,
}: {
  vi: boolean;
  id: string;
  status: string;
  accountant: boolean;
  owner: boolean;
  balance: number;
  pending: number;
}) {
  const l = (a: string, b: string) => (vi ? a : b);
  const router = useRouter();
  const [busy, start] = useTransition();
  const [reason, setReason] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [issueState, issue, issuing] = useActionState(issueAdvance, undefined);
  const [settleState, settle, settling] = useActionState(settleAdvance, undefined);
  useEffect(() => {
    if (issueState?.ok || settleState?.ok) router.refresh();
  }, [issueState, settleState, router]);
  const run = (fn: () => Promise<{ ok?: boolean; error?: string }>) =>
    start(async () => {
      const r = await fn();
      if (r.error) setError(r.error);
      else {
        setReason(null);
        router.refresh();
      }
    });
  const fmt = (n: number) => new Intl.NumberFormat("vi-VN").format(Math.abs(n)) + " ₫";

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        {accountant && status === "SUBMITTED" && (
          <>
            <button className="btn-primary" disabled={busy} onClick={() => run(async () => (await decideAdvance(id, "approve")))}>{l("Duyệt", "Approve")}</button>
            <button className="btn-danger" disabled={busy} onClick={() => setReason("")}>{l("Từ chối", "Reject")}</button>
          </>
        )}
        {(owner || accountant) && (status === "SUBMITTED" || status === "APPROVED") && (
          <button className="btn" disabled={busy} onClick={() => confirm(l("Hủy đề nghị tạm ứng?", "Cancel this advance?")) && run(async () => (await decideAdvance(id, "cancel")))}>
            {l("Hủy đề nghị", "Cancel request")}
          </button>
        )}
      </div>
      {reason !== null && (
        <div className="flex gap-2">
          <input autoFocus value={reason} onChange={(e) => setReason(e.target.value)} className="input max-w-md" placeholder={l("Lý do từ chối", "Reason")} />
          <button className="btn-danger" disabled={!reason.trim() || busy} onClick={() => run(async () => (await decideAdvance(id, "reject", reason)))}>{l("Từ chối", "Reject")}</button>
        </div>
      )}
      {accountant && status === "APPROVED" && (
        <ActionForm action={issue} className="grid items-end gap-3 rounded-xl bg-slate-50 p-4 dark:bg-slate-800 md:grid-cols-4">
          <input type="hidden" name="id" value={id} />
          <label className="text-xs text-slate-500">{l("Ngày chi", "Issued on")}<input type="date" name="issuedOn" defaultValue={todayIso()} className="input mt-1" /></label>
          <label className="text-xs text-slate-500">{l("Hình thức", "Method")}
            <select name="method" className="input mt-1"><option value="BANK">{l("Chuyển khoản", "Bank transfer")}</option><option value="CASH">{l("Tiền mặt", "Cash")}</option></select>
          </label>
          <label className="text-xs text-slate-500">{l("Mã giao dịch", "Reference")}<input name="reference" className="input mt-1" /></label>
          <button className="btn-primary h-10" disabled={issuing}>{l("Ghi nhận đã chi tạm ứng", "Record advance issued")}</button>
        </ActionForm>
      )}
      {accountant && status === "ISSUED" && (
        <ActionForm action={settle} className="space-y-3 rounded-xl bg-slate-50 p-4 dark:bg-slate-800">
          <input type="hidden" name="id" value={id} />
          <p className="font-semibold">
            {balance > 0
              ? l(`Nhân viên hoàn trả công ty ${fmt(balance)}`, `Employee returns ${fmt(balance)} to the company`)
              : balance < 0
                ? l(`Công ty trả thêm cho nhân viên ${fmt(balance)}`, `Company pays the employee ${fmt(balance)} more`)
                : l("Đã khớp — không phải trả thêm", "Balanced — nothing more to pay")}
          </p>
          {pendingExpenses > 0 && <p className="text-sm text-amber-700">{l("Còn chi phí chờ duyệt — duyệt xong mới quyết toán được.", "Some expenses are still pending — approve them before settling.")}</p>}
          <div className="grid items-end gap-3 md:grid-cols-3">
            <label className="text-xs text-slate-500">{l("Ngày quyết toán", "Settled on")}<input type="date" name="settledOn" defaultValue={todayIso()} className="input mt-1" /></label>
            <label className="text-xs text-slate-500">{l("Ghi chú", "Note")}<input name="note" className="input mt-1" /></label>
            <button className="btn-primary h-10" disabled={settling || pendingExpenses > 0}>{l("Quyết toán & đóng", "Settle & close")}</button>
          </div>
        </ActionForm>
      )}
      {(error || issueState?.error || settleState?.error) && <p className="error">{error || issueState?.error || settleState?.error}</p>}
    </div>
  );
}
