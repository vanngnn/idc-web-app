import { notFound, redirect } from "next/navigation";
import { codes, serviceHref, type Service } from "@/lib/workspace";

/** Old /services/CC style links now go to the dedicated service pages. */
export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ code: string }>;
  searchParams: Promise<Record<string, string>>;
}) {
  const code = (await params).code.toUpperCase() as Service;
  if (!codes.includes(code)) notFound();
  const qs = new URLSearchParams(await searchParams).toString();
  redirect(serviceHref(code) + (qs ? "?" + qs : ""));
}
