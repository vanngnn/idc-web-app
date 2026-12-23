import { notFound } from "next/navigation";
import { serviceBySlug, serviceName } from "@/lib/workspace";
import { ServicePage, type ServiceFilters } from "@/components/ServicePage";
import { getLang } from "@/lib/i18n-server";

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
  const code = serviceBySlug((await params).slug);
  return { title: code ? serviceName(code, await getLang()) : "Services" };
}

/** /operations/services/agency | crew-change | dunnage | spare-parts */
export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<ServiceFilters>;
}) {
  const code = serviceBySlug((await params).slug);
  if (!code) notFound();
  return <ServicePage service={code} sp={await searchParams} />;
}
