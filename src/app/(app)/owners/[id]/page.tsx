import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronRight, Ship } from "lucide-react";
import { requireUser } from "@/lib/auth";
import { getLang } from "@/lib/i18n-server";
import { fmtDay } from "@/lib/dates";
import { canEditFleet, canViewFleet, loadFleet } from "@/lib/fleetServer";
import { FleetSetup } from "@/components/fleet/FleetSetup";
import { AddVessels, EditOwner } from "@/components/fleet/OwnerTools";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const u = await requireUser();
  if (!canViewFleet(u)) notFound();
  const vi = (await getLang()) === "vi",
    l = (a: string, b: string) => (vi ? a : b);
  const fleet = await loadFleet();
  if (!fleet) return <FleetSetup vi={vi} />;
  const { id } = await params,
    o = fleet.owners.find((x) => x.id === id);
  if (!o) notFound();
  const own = fleet.vessels.filter((v) => v.ownerId === id),
    canEdit = canEditFleet(u);
  const facts: [string, string | null][] = [
    [l("Mã số thuế", "Tax code"), o.taxCode],
    [l("Địa chỉ", "Address"), o.address],
    ["PIC", o.pic],
    [l("SĐT", "Phone"), o.phone],
    ["Email", o.email],
    [l("Ngày tạo", "Created"), fmtDay(o.createdAt)],
  ];
  return (
    <section className="card space-y-5">
      <div className="muted">
        <Link className="link" href="/owners">
          {l("Chủ tàu", "Ship owners")}
        </Link>{" "}
        / {o.code}
      </div>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 space-y-1">
          <h1 className="h1 break-words uppercase">{o.name}</h1>
          <p className="muted">
            {l("Mã chủ tàu", "Owner code")}: {o.code}
          </p>
        </div>
        {canEdit && <EditOwner vi={vi} o={o} vessels={own} />}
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
        <div className="row">
          <h2 className="section-title">
            {l("Danh sách tàu", "Vessels")} ({own.length})
          </h2>
          {canEdit && <AddVessels vi={vi} owner={{ id, code: o.code, name: o.name }} free={fleet.vessels.filter((v) => !v.ownerId).map(({ id, name, imo }) => ({ id, name, imo }))} />}
        </div>
        {own.length ? (
          <ul className="divide-y divide-slate-100 dark:divide-slate-800">
            {own.map((v) => (
              <li key={v.id}>
                <Link href={"/vessels/" + v.id} className="flex items-center gap-3 rounded-lg px-1 py-3 hover:bg-slate-50 dark:hover:bg-slate-800">
                  <Ship size={17} aria-hidden className="shrink-0 text-slate-500" />
                  <span className="min-w-0 flex-1 break-words font-medium">{v.name}</span>
                  <span className="muted">{[v.imo && `IMO ${v.imo}`, v.flag].filter(Boolean).join(" · ")}</span>
                  <ChevronRight size={16} aria-hidden className="shrink-0 text-slate-400" />
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <p className="muted">{l("Chưa có tàu nào.", "No vessels yet.")}</p>
        )}
      </div>
    </section>
  );
}
