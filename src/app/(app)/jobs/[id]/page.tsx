import { notFound, redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { getLang } from "@/lib/i18n-server";
import { isHub, jobPath, withQuery } from "@/lib/jobPath";
import { portfolio } from "@/lib/portfolio";
import { JobHub } from "@/components/JobHub";

/** A job, or an older voyage with one card per service. Older links (internal id, ?tab=…) are sent to the page they mean. */
export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | undefined>> }) {
  const [sp, u, { id }] = await Promise.all([searchParams, requireUser(), params]);
  const all = await portfolio(u),
    ref = decodeURIComponent(id),
    j = all.find((x) => x.code === ref) ?? all.find((x) => x.id === ref);
  if (!j) notFound();
  const path = jobPath(j, all, !!sp.tab);
  if (path !== "/jobs/" + encodeURIComponent(ref)) redirect(withQuery(path, sp));
  return <JobHub j={j} u={u} lang={await getLang()} tab={sp.tab} sp={sp} hub={isHub(j, all)} />;
}
