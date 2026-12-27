import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { getLang } from "@/lib/i18n-server";
import { canEditFleet, canViewFleet, loadFleet } from "@/lib/fleetServer";
import { FleetList } from "@/components/fleet/FleetList";
import { FleetSetup } from "@/components/fleet/FleetSetup";

export default async function Page() {
  const u = await requireUser();
  if (!canViewFleet(u)) notFound();
  const lang = await getLang(),
    fleet = await loadFleet();
  if (!fleet) return <FleetSetup vi={lang === "vi"} />;
  return <FleetList key="vessels" lang={lang} tab="vessels" {...fleet} canEdit={canEditFleet(u)} />;
}
