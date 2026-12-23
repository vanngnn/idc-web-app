/** Labelled filter box: label on top, control underneath, same height everywhere. */
export function FilterField({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block min-w-0">
      <span className="mb-1 block truncate text-xs font-medium text-slate-500 dark:text-slate-400">{label}</span>
      {children}
    </label>
  );
}

/** Grid that lays filters out in equal columns, wrapping as needed. */
// every control gets the same height so labels and boxes line up across the row
export const filterGrid =
  "grid items-end gap-3 [grid-template-columns:repeat(auto-fill,minmax(200px,1fr))] [&_.input]:h-10 [&_.input]:py-0";

/** "Ngày tạo từ / đến" + "Sắp xếp" fields for a GET filter form. */
export function CreatedFilters({
  vi,
  from,
  to,
  sort,
  added,
}: {
  vi: boolean;
  from?: string;
  to?: string;
  sort?: string;
  /** customers say "Ngày thêm" instead of "Ngày tạo" */
  added?: boolean;
}) {
  const what = added ? (vi ? "Ngày thêm" : "Date added") : vi ? "Ngày tạo" : "Date created";
  return (
    <>
      <FilterField label={`${what} ${vi ? "từ" : "from"}`}>
        <input type="date" name="from" defaultValue={from} className="input" />
      </FilterField>
      <FilterField label={`${what} ${vi ? "đến" : "to"}`}>
        <input type="date" name="to" defaultValue={to} className="input" />
      </FilterField>
      <FilterField label={vi ? "Sắp xếp" : "Sort"}>
        <select name="sort" defaultValue={sort ?? ""} className="input">
          <option value="">{vi ? "Mặc định" : "Default"}</option>
          <option value="newest">{vi ? "Mới nhất trước" : "Newest first"}</option>
          <option value="oldest">{vi ? "Cũ nhất trước" : "Oldest first"}</option>
        </select>
      </FilterField>
    </>
  );
}

/** Filter + reset buttons, sized like the fields so they line up on the grid. */
export function FilterButtons({ vi, resetHref, filterLabel }: { vi: boolean; resetHref?: string; filterLabel: string }) {
  return (
    <div className="flex gap-2">
      <button className="btn-primary h-10 flex-1">{filterLabel}</button>
      {resetHref && (
        <a href={resetHref} className="btn h-10">
          {vi ? "Đặt lại" : "Reset"}
        </a>
      )}
    </div>
  );
}
