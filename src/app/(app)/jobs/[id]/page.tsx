import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { getLang } from "@/lib/i18n-server";
import { portfolio } from "@/lib/portfolio";
import { JobHub } from "@/components/JobHub";
export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const sp = await searchParams;
  const u = await requireUser(),
    { id } = await params,
    j = (await portfolio(u)).find((x) => x.id === id);
  if (!j) notFound();
  return (
    <JobHub j={j} u={u} lang={await getLang()} tab={sp.tab} sp={sp} />
  );
}
