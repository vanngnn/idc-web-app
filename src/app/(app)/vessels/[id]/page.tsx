import Link from "next/link";
import { notFound } from "next/navigation";
import { db, t } from "@/db";
import { requireUser } from "@/lib/auth";
import { getLang } from "@/lib/i18n-server";
import { fmtDate } from "@/lib/format";
import { fmtDay } from "@/lib/dates";
import { findVessel, ownerText } from "@/lib/fleet";
import { canEditFleet, canViewFleet, loadFleet } from "@/lib/fleetServer";
import { FleetSetup } from "@/components/fleet/FleetSetup";
import { EditVessel } from "@/components/fleet/OwnerTools";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const u = await requireUser();
  if (!canViewFleet(u)) notFound();
  const vi = (await getLang()) === "vi",
    l = (a: string, b: string) => (vi ? a : b);
  const fleet = await loadFleet();
  if (!fleet) return <FleetSetup vi={vi} />;
  const { id } = await params,
    v = fleet.vessels.find((x) => x.id === id);
  if (!v) notFound();
  const o = fleet.owners.find((x) => x.id === v.ownerId);
  const a = t.agencyCalls;
  const calls = (await db.select({ id: a.id, year: a.year, ref: a.ref, vessel: a.vesselName, port: a.port, arrival: a.arrivalDate, departure: a.departureDate }).from(a))
    .filter((c) => findVessel(fleet.vessels, c.vessel)?.id === id)
    .sort((x, y) => y.year - x.year || y.ref.localeCompare(x.ref));
  const facts: [string, React.ReactNode][] = [
    ["IMO", v.imo],
    [l("Cờ tàu", "Flag"), v.flag],
    [
      l("Chủ tàu", "Owner"),
      o && (
        <Link className="link" href={"/owners/" + o.id}>
          {ownerText(o)}
        </Link>
      ),
    ],
    [l("Ngày tạo", "Created"), fmtDay(v.createdAt)],
  ];
  if (v.aliases) facts.push([l("Tên cũ", "Earlier names"), v.aliases.split("\n").join(", ")]);
  if (v.note) facts.push([l("Ghi chú", "Notes"), <span key="n" className="whitespace-pre-wrap">{v.note}</span>]);
  return (
    <section className="card space-y-5">
      <div className="muted">
        <Link className="link" href="/vessels">
          {l("Danh mục tàu", "Vessels")}
        </Link>{" "}
        / {v.name}
      </div>
      <div className="flex items-start justify-between gap-3">
        <h1 className="h1 min-w-0 break-words">{v.name}</h1>
        {canEditFleet(u) && <EditVessel vi={vi} v={v} owners={fleet.owners.map(({ id, code, name }) => ({ id, code, name }))} />}
      </div>
      <dl className="grid gap-4 sm:grid-cols-2">
        {facts.map(([name, value]) => (
          <div key={name} className="min-w-0">
            <dt className="muted">{name}</dt>
            <dd className="break-words font-medium">{value || "—"}</dd>
          </div>
        ))}
      </dl>
      <div className="space-y-3 border-t border-slate-200 pt-5 dark:border-slate-700">
        <h2 className="section-title">
          {l("Chuyến AGY", "AGY calls")} ({calls.length})
        </h2>
        {calls.length ? (
          <div className="overflow-x-auto">
            <table className="table">
              <thead>
                <tr>
                  <th>AGY</th>
                  <th>{l("Cảng", "Port")}</th>
                  <th>{l("Ngày đến", "Arrival")}</th>
                  <th>{l("Ngày rời", "Departure")}</th>
                </tr>
              </thead>
              <tbody>
                {calls.map((c) => (
                  <tr key={c.id}>
                    <td>
                      <Link className="link font-medium" href={`/agy?year=${c.year}&q=${encodeURIComponent(c.ref)}`}>
                        {c.ref}
                      </Link>
                    </td>
                    <td>{c.port || "—"}</td>
                    <td className="whitespace-nowrap">{c.arrival ? fmtDate(c.arrival) : "—"}</td>
                    <td className="whitespace-nowrap">{c.departure ? fmtDate(c.departure) : "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="muted">{l("Chưa có chuyến nào.", "No calls yet.")}</p>
        )}
      </div>
    </section>
  );
}
