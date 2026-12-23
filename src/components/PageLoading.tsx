/** Placeholder shown while a page's data loads. */
export function PageLoading() {
  return (
    <div className="stack animate-pulse" role="status" aria-label="Đang tải / Loading">
      <div className="h-8 w-56 rounded-lg bg-slate-200 dark:bg-slate-800" />
      <div className="card h-24" />
      <div className="card space-y-4">
        {[0, 1, 2, 3, 4].map((i) => (
          <div key={i} className="h-4 rounded bg-slate-200 dark:bg-slate-800" />
        ))}
      </div>
    </div>
  );
}
