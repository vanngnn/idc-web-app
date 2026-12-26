export const ActiveBadge = ({ active, vi }: { active: boolean; vi: boolean }) => (
  <span className={`pill whitespace-nowrap ${active ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300" : "bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300"}`}>
    {active ? (vi ? "Hoạt động" : "Active") : vi ? "Ngừng dùng" : "Inactive"}
  </span>
);
