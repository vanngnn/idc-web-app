import Link from "next/link";
import { notFound } from "next/navigation";
import { db, t } from "@/db";
import { canByCode, requireUser } from "@/lib/auth";
import { getLang } from "@/lib/i18n-server";
import { fmtDate } from "@/lib/format";
import { nameKey } from "@/lib/stock";

/** Ship owners, gathered from the AGY ledger: nothing is entered here. */
export default async function Page({ searchParams }: { searchParams: Promise<{ q?: string; name?: string }> }) {
  const u = await requireUser();
  if (!canByCode(u, "AGENCY", "VIEW")) notFound();
  const vi = (await getLang()) === "vi",
    l = (a: string, b: string) => (vi ? a : b),
    sp = await searchParams;
  const a = t.agencyCalls;
  type Call = { id: string; year: number; ref: string; vessel: string; owner: string | null; port: string | null; arrival: string | null };
  const calls: Call[] = await db.select({ id: a.id, year: a.year, ref: a.ref, vessel: a.vesselName, owner: a.owner, port: a.port, arrival: a.arrivalDate }).from(a);
  type Owner = { name: string; vessels: Map<string, string>; calls: Call[] };
  const owners = new Map<string, Owner>();
  for (const c of calls) {
    const k = nameKey(c.owner ?? "");
    if (!k) continue;
    const o: Owner = owners.get(k) ?? { name: c.owner!.trim(), vessels: new Map(), calls: [] };
    o.vessels.set(nameKey(c.vessel), c.vessel);
    o.calls.push(c);
    owners.set(k, o);
  }
  for (const o of owners.values()) o.calls.sort((x, y) => y.year - x.year || y.ref.localeCompare(x.ref));
  const last = (o: { calls: Call[] }) => o.calls.reduce((d, c) => ((c.arrival ?? "") > d ? c.arrival! : d), "");

  const one = sp.name ? owners.get(nameKey(sp.name)) : undefined;
  if (sp.name && !one) notFound();
  if (one)
    return (
      <section className="card space-y-4">
        <div className="muted">
          <Link className="link" href="/owners">
            {l("Chủ tàu", "Ship owners")}
          </Link>{" "}
          / {one.name}
        </div>
        <h1 className="h1">{one.name}</h1>
        <p>
          {one.vessels.size} {l("tàu", "vessels")}: {[...one.vessels.values()].sort().join(", ")}
        </p>
        <div className="overflow-x-auto">
          <table className="table">
            <thead>
              <tr>
                <th>AGY</th>
                <th>{l("Tàu", "Vessel")}</th>
                <th>{l("Cảng", "Port")}</th>
                <th>{l("Ngày đến", "Arrival")}</th>
              </tr>
            </thead>
            <tbody>
              {one.calls.map((c) => (
                <tr key={c.id}>
                  <td>
                    <Link className="link font-medium" href={`/agy?year=${c.year}&q=${encodeURIComponent(c.ref)}`}>
                      {c.ref}
                    </Link>
                  </td>
                  <td>{c.vessel}</td>
                  <td>{c.port || "—"}</td>
                  <td>{c.arrival ? fmtDate(c.arrival) : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    );

  const q = nameKey(sp.q ?? "");
  const list = [...owners.values()].filter((o) => !q || nameKey([o.name, ...o.vessels.values()].join(" ")).includes(q)).sort((x, y) => x.name.localeCompare(y.name, "vi"));
  return (
    <section className="card space-y-4">
      <div>
        <h1 className="h1">{l("Chủ tàu", "Ship owners")}</h1>
        <p className="muted">{l("Tổng hợp từ cột Chủ tàu trong sổ AGY.", "Gathered from the Owner column of the AGY ledger.")}</p>
      </div>
      <form className="flex gap-2">
        <input type="search" name="q" defaultValue={sp.q} className="input" aria-label={l("Tìm kiếm", "Search")} placeholder={l("Tìm chủ tàu, tên tàu…", "Find an owner or vessel…")} />
        <button className="btn">{l("Tìm", "Search")}</button>
      </form>
      <div className="overflow-x-auto">
        <table className="table">
          <thead>
            <tr>
              <th className="w-10">#</th>
              <th>{l("Chủ tàu", "Owner")}</th>
              <th>{l("Tàu", "Vessels")}</th>
              <th className="!text-right">{l("Số chuyến AGY", "AGY calls")}</th>
              <th>{l("Lần đến gần nhất", "Latest arrival")}</th>
            </tr>
          </thead>
          <tbody>
            {list.map((o, i) => (
              <tr key={o.name}>
                <td className="tabular-nums text-slate-500">{i + 1}</td>
                <td>
                  <Link className="link font-medium" href={"/owners?name=" + encodeURIComponent(o.name)}>
                    {o.name}
                  </Link>
                </td>
                <td className="text-sm">
                  {[...o.vessels.values()].sort().slice(0, 4).join(", ")}
                  {o.vessels.size > 4 && ` +${o.vessels.size - 4}`}
                </td>
                <td className="text-right tabular-nums">{o.calls.length}</td>
                <td className="whitespace-nowrap">{last(o) ? fmtDate(last(o)) : "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {!list.length && <p className="muted">{owners.size ? l("Không tìm thấy chủ tàu nào.", "Nothing found.") : l("Sổ AGY chưa ghi chủ tàu nào.", "No owners in the AGY ledger yet.")}</p>}
    </section>
  );
}
