"use client";
import { useActionState } from "react";
import { recordAction } from "@/actions/records";
export function RecordForm({
  kind,
  id,
  caption,
  children,
}: {
  kind: string;
  id?: string;
  caption: string;
  children?: React.ReactNode;
}) {
  const [state, action, pending] = useActionState(recordAction, null);
  return (
    <form
      action={action}
      className="flex flex-wrap items-end gap-2 [&_.input]:w-auto [&_.input]:max-w-full"
    >
      <input type="hidden" name="kind" value={kind} />
      <input type="hidden" name="id" value={id || ""} />
      {children}
      <button className="btn btn-sm" disabled={pending}>
        {caption}
      </button>
      {state && (
        <small
          role="status"
          className={state.ok ? "text-teal-600" : "text-red-600"}
        >
          {state.message}
        </small>
      )}
    </form>
  );
}
