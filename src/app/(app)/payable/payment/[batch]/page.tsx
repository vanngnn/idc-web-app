import { redirect } from "next/navigation";
import { moveHref } from "@/lib/moveFilter";

/** Payments have one page now, whoever they are with. */
export default async function Page({ params, searchParams }: { params: Promise<{ batch: string }>; searchParams: Promise<{ view?: string }> }) {
  redirect(moveHref({ key: decodeURIComponent((await params).batch) }) + ((await searchParams).view === "slip" ? "?view=slip" : ""));
}
