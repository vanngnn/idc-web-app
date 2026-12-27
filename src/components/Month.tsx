import Link from "next/link";
export function Month({
  month,
  vi,
  items,
  keep = "?",
}: {
  month: string;
  vi: boolean;
  items: { date: string | null; title: string; href: string }[];
  /** rest of the address, kept when the month changes */
  keep?: string;
}) {
  const [y, m] = month.split("-").map(Number),
    days = new Date(y, m, 0).getDate(),
    shift = (new Date(y, m - 1, 1).getDay() + 6) % 7;
  const href = (n: number) =>
    keep + (keep === "?" ? "" : "&") + "month=" + new Date(Date.UTC(y, m - 1 + n, 1)).toISOString().slice(0, 7);
  return (
    <section className="card stack overflow-auto">
      <div className="row">
        <Link href={href(-1)} className="btn">
          ←
        </Link>
        <b>
          {month.slice(5)}/{y}
        </b>
        <Link href={href(1)} className="btn">
          →
        </Link>
      </div>
      <div className="grid min-w-[680px] grid-cols-7 gap-px bg-slate-200 dark:bg-slate-700">
        {(vi ? "T2 T3 T4 T5 T6 T7 CN" : "Mon Tue Wed Thu Fri Sat Sun")
          .split(" ")
          .map((k) => (
            <div
              key={k}
              className="bg-slate-100 p-2 text-center text-xs dark:bg-slate-800"
            >
              {k}
            </div>
          ))}
        {Array.from({ length: Math.ceil((days + shift) / 7) * 7 }, (_, i) => {
          const day = i - shift + 1,
            key = month + "-" + String(day).padStart(2, "0");
          return (
            <div
              key={i}
              className="min-h-24 bg-white p-2 text-xs dark:bg-slate-900"
            >
              {day > 0 && day <= days && (
                <>
                  <b>{day}</b>
                  {items
                    .filter((x) => x.date === key)
                    .map((x, k) => (
                      <Link
                        className="mt-1 block break-words rounded bg-sky-100 p-1 text-sky-900 hover:underline"
                        key={k}
                        href={x.href}
                      >
                        {x.title}
                      </Link>
                    ))}
                </>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}
