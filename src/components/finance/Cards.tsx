export function Cards({ items }: { items: [label: string, value: string, className?: string][] }) {
  return (
    <div className="grid gap-3 sm:grid-cols-3">
      {items.map(([k, v, cls]) => (
        <div key={k} className="card !p-4">
          <div className="text-sm text-slate-500 dark:text-slate-400">{k}</div>
          <div className={`mt-1 text-xl font-bold tabular-nums ${cls ?? ""}`}>{v}</div>
        </div>
      ))}
    </div>
  );
}
