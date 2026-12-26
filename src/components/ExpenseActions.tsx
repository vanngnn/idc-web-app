"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import type { Lang } from "@/lib/i18n";
import type { ExpenseEdit, ExpenseFormData } from "@/lib/expenseOptions";
import { decideExpense, deleteDraftExpense, markSupplierPaid } from "@/actions/finance";
import { ExpenseForm } from "./ExpenseForm";

/** Buttons on an expense: edit, approve / return / reject (accounting), mark supplier paid, delete draft. */
export function ExpenseActions({
  lang,
  data,
  expense,
  canEdit,
  canDecide,
  canPaySupplier,
  canDelete,
  editHref,
}: {
  lang: Lang;
  data: ExpenseFormData;
  expense: ExpenseEdit;
  canEdit: boolean;
  canDecide: boolean;
  canPaySupplier: boolean;
  canDelete: boolean;
  /** expenses entered from a template are edited on their own page */
  editHref?: string;
}) {
  const vi = lang === "vi";
  const l = (a: string, b: string) => (vi ? a : b);
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [asking, setAsking] = useState<"reject" | "return" | null>(null);
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const run = (fn: () => Promise<{ ok?: boolean; error?: string }>, after?: () => void) =>
    start(async () => {
      const r = await fn();
      if (r.error) return setError(r.error);
      setAsking(null);
      setNote("");
      after ? after() : router.refresh();
    });

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-2">
        {canDecide && (
          <>
            <button className="btn-primary" disabled={pending} onClick={() => run(async () => (await decideExpense(expense.id, "approve")))}>
              {l("Duyệt", "Approve")}
            </button>
            <button className="btn" disabled={pending} onClick={() => setAsking("return")}>{l("Trả lại để sửa", "Return for changes")}</button>
            <button className="btn-danger" disabled={pending} onClick={() => setAsking("reject")}>{l("Từ chối", "Reject")}</button>
          </>
        )}
        {canPaySupplier && (
          <button className="btn" disabled={pending} onClick={() => run(async () => (await markSupplierPaid(expense.id)))}>
            {l("Đánh dấu đã trả nhà cung cấp", "Mark supplier paid")}
          </button>
        )}
        {canEdit && (
          <button className="btn" onClick={() => (editHref ? router.push(editHref) : setEditing(true))}>
            {expense.status === "DRAFT" || expense.status === "RETURNED" ? l("Sửa & gửi duyệt", "Edit & submit") : l("Sửa", "Edit")}
          </button>
        )}
        {canDelete && (
          <button
            className="btn-danger"
            disabled={pending}
            onClick={() => confirm(l("Xóa bản nháp này?", "Delete this draft?")) && run(async () => (await deleteDraftExpense(expense.id)), () => router.push("/my-expenses"))}
          >
            {l("Xóa nháp", "Delete draft")}
          </button>
        )}
      </div>
      {asking && (
        <div className="flex flex-wrap items-center gap-2">
          <input
            autoFocus
            value={note}
            onChange={(e) => setNote(e.target.value)}
            className="input max-w-md"
            placeholder={asking === "reject" ? l("Lý do từ chối", "Reason for rejecting") : l("Cần sửa gì?", "What needs changing?")}
          />
          <button className="btn-primary" disabled={!note.trim() || pending} onClick={() => run(async () => (await decideExpense(expense.id, asking, note)))}>
            {asking === "reject" ? l("Xác nhận từ chối", "Confirm rejection") : l("Gửi trả lại", "Send back")}
          </button>
          <button className="btn" onClick={() => setAsking(null)}>{l("Hủy", "Cancel")}</button>
        </div>
      )}
      {error && <p className="error">{error}</p>}
      {editing && <ExpenseForm lang={lang} data={data} expense={expense} onClose={() => setEditing(false)} />}
    </div>
  );
}
