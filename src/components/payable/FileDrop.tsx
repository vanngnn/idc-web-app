"use client";

import { useRef } from "react";
import { Paperclip, X } from "lucide-react";

/** Files to send with a form: click or drop. */
export function FileDrop({ title, hint, remove, files, onChange }: { title: string; hint: string; remove: string; files: File[]; onChange: (files: File[]) => void }) {
  const picker = useRef<HTMLInputElement>(null);
  const add = (list: FileList | null) => list?.length && onChange([...files, ...Array.from(list)]);
  return (
    <div onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); add(e.dataTransfer.files); }} className="rounded-xl border border-dashed border-slate-300 p-4 text-center dark:border-slate-600">
      <button type="button" className="inline-flex items-center gap-2 text-sm font-medium" onClick={() => picker.current?.click()}><Paperclip size={15} aria-hidden /> {title}</button>
      <p className="muted">{hint}</p>
      <input ref={picker} type="file" multiple hidden accept=".pdf,.jpg,.jpeg,.png" onChange={(e) => { add(e.target.files); e.target.value = ""; }} />
      {files.map((f, i) => (
        <div key={i} className="mt-2 flex items-center gap-2 text-left text-sm"><span className="min-w-0 flex-1 truncate">{f.name}</span><button type="button" aria-label={`${remove} ${f.name}`} onClick={() => onChange(files.filter((_, j) => j !== i))}><X size={15} /></button></div>
      ))}
    </div>
  );
}
