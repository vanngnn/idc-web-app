"use client";

import { startTransition, useActionState, useRef } from "react";
import { useRouter } from "next/navigation";
import { Modal } from "./Modal";
import { BLUE, GREEN, GREY, ORANGE, type L } from "./stock/kit";

export type ImportRow = { row: number; cells: string[]; state: "new" | "update" | "exists" | "error"; why: string };
export type ImportResult = { error?: string; rows?: ImportRow[]; added?: number };

/** Shows what an Excel file would add, then adds it. */
export function ImportForm({
  l,
  file,
  kind,
  action: run,
  heads,
  noun,
  onClose,
}: {
  l: L;
  file: File;
  /** sent with the file, when one action reads several lists */
  kind?: string;
  action: (prev: ImportResult | undefined, fd: FormData) => Promise<ImportResult>;
  /** column names for ImportRow.cells */
  heads: string[];
  noun: [one: string, many: string];
  onClose: () => void;
}) {
  const router = useRouter();
  const [state, action, pending] = useActionState(run, undefined as ImportResult | undefined);
  const send = (confirm: boolean) => {
    const fd = new FormData();
    fd.set("file", file);
    if (kind) fd.set("kind", kind);
    if (confirm) fd.set("confirm", "1");
    startTransition(() => action(fd));
  };
  const started = useRef(false);
  const begin = (el: HTMLElement | null) => {
    if (el && !started.current) {
      started.current = true;
      send(false);
    }
  };
  const rows = state?.rows ?? [];
  const count = (s: ImportRow["state"]) => rows.filter((r) => r.state === s).length;
  const names = { new: [l("Thêm mới", "New"), GREEN], update: [l("Bổ sung", "Fills in"), BLUE], exists: [l("Đã có", "Exists"), GREY], error: [l("Lỗi", "Error"), ORANGE] } as const;
  const close = () => {
    onClose();
    if (state?.added) router.refresh();
  };
  const ready = count("new") + count("update");
  const amount = (n: number) => `${n} ${n === 1 ? noun[0] : noun[1]}`;
  return (
    <Modal title={l("Nhập Excel", "Import Excel")} subtitle={file.name} wide hideClose onClose={close}>
      <div ref={begin} className="space-y-4">
        {pending && <p className="muted">{l("Đang đọc tệp…", "Reading the file…")}</p>}
        {state?.error && (
          <p className="error" role="alert">
            {state.error}
          </p>
        )}
        {state?.added !== undefined && <p role="status">{l(`Đã lưu ${amount(state.added)}.`, `Saved ${amount(state.added)}.`)}</p>}
        {rows.length > 0 && (
          <>
            <p>
              <strong>{count("new")}</strong> {l("thêm mới", "new")}
              {count("update") > 0 && (
                <>
                  {" "}
                  · <strong>{count("update")}</strong> {l("bổ sung thông tin còn trống", "fill in blanks")}
                </>
              )}{" "}
              · <strong>{count("exists")}</strong> {l("đã có, bỏ qua", "already there, skipped")} · <strong>{count("error")}</strong> {l("lỗi, bỏ qua", "errors, skipped")}
            </p>
            <div className="max-h-96 overflow-auto">
              <table className="table">
                <thead>
                  <tr>
                    <th>{l("Dòng", "Row")}</th>
                    {heads.map((h) => (
                      <th key={h}>{h}</th>
                    ))}
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.row}>
                      <td className="tabular-nums text-slate-500">{r.row}</td>
                      {r.cells.map((c, i) => (
                        <td key={i}>{c || "—"}</td>
                      ))}
                      <td>
                        <span className={`pill whitespace-nowrap ${names[r.state][1]}`}>{names[r.state][0]}</span>
                        {r.why && <div className="text-xs text-slate-500">{r.why}</div>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
        {state?.rows && !rows.length && <p className="muted">{l("Tệp không có dòng nào.", "The file has no rows.")}</p>}
        <div className="flex justify-end gap-2">
          <button type="button" className="btn !rounded-full px-5" onClick={close}>
            {state?.added !== undefined ? l("Đóng", "Close") : l("Hủy", "Cancel")}
          </button>
          {ready > 0 && (
            <button type="button" className="btn-primary !rounded-full px-5" disabled={pending} onClick={() => send(true)}>
              {l(`Lưu ${amount(ready)}`, `Save ${amount(ready)}`)}
            </button>
          )}
        </div>
      </div>
    </Modal>
  );
}
