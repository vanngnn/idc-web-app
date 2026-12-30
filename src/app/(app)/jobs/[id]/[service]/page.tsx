import { notFound, redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { getLang } from "@/lib/i18n-server";
import { findOrder, isHub, withQuery } from "@/lib/jobPath";
import { portfolio } from "@/lib/portfolio";
import { serviceBySlug } from "@/lib/workspace";
import { JobHub } from "@/components/JobHub";

/** One service of a voyage: /jobs/AGY27-009/crew-change, or …/crew-change/CC27-002 for a further order. */
export default async function Page({ params, searchParams }: { params: Promise<{ id: string; service: string; order?: string }>; searchParams: Promise<Record<string, string | undefined>> }) {
  const [sp, u, { id, service, order }] = await Promise.all([searchParams, requireUser(), params]);
  const all = await portfolio(u),
    { voyage, job } = findOrder(all, id, service, order);
  if (!voyage || !serviceBySlug(service)) notFound();
  if (job === voyage && !isHub(voyage, all)) redirect(withQuery("/jobs/" + encodeURIComponent(voyage.code), sp));
  // the service isn't on this voyage yet: its card there offers to add it
  if (!job) redirect("/jobs/" + encodeURIComponent(voyage.code));
  return <JobHub j={job} u={u} lang={await getLang()} tab={sp.tab} sp={sp} />;
}
