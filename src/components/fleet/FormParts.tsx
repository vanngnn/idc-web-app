"use client";

import { useState } from "react";
import type { L } from "../stock/kit";
import type { useSaveForm } from "../useSaveForm";

/** Error line and buttons under an owner or vessel form. */
export function FormEnd({ l, f, remove }: { l: L; f: ReturnType<typeof useSaveForm>; /** asks this, then deletes */ remove?: { id: string; ask: string } }) {
  return (
    <>
      {f.error && (
        <p className="error sm:col-span-2" role="alert">
          {f.error}
        </p>
      )}
      <div className="flex flex-wrap justify-end gap-2 sm:col-span-2">
        {remove && (
          <button type="button" className="btn mr-auto !rounded-full px-5 text-red-600 dark:text-red-400" disabled={f.pending} onClick={() => confirm(remove.ask) && f.send({ id: remove.id, remove: "1" })}>
            {l("Xóa", "Delete")}
          </button>
        )}
        <button type="button" className="btn !rounded-full px-5" onClick={f.leave}>
          {l("Hủy", "Cancel")}
        </button>
        <button className="btn-primary !rounded-full px-5" disabled={f.pending}>
          {f.pending ? l("Đang lưu…", "Saving…") : l("Lưu", "Save")}
        </button>
      </div>
    </>
  );
}

/** Text values of a form, marking it as changed on every edit. */
export function useValues<K extends string>(start: Record<K, string>, touch: () => void) {
  const [x, setX] = useState(start);
  const set = (k: K, value: string) => {
    touch();
    setX((old) => ({ ...old, [k]: value }));
  };
  return [x, set] as const;
}
