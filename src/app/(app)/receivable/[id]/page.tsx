import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { db, t, first } from "@/db";
import { requireUser } from "@/lib/auth";
import { getLang } from "@/lib/i18n-server";
import { seesAllFinance } from "@/lib/financeServer";
import { AccountPage, type AccountQuery } from "@/components/finance/AccountPage";

export const metadata = { title: "Phải thu" };

export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<AccountQuery> }) {
  const u = await requireUser();
  if (!seesAllFinance(u)) redirect("/dashboard");
  const id = decodeURIComponent((await params).id);
  const c = await first(db.select().from(t.customers).where(eq(t.customers.id, id)));
  return <AccountPage side="IN" id={id} u={u} lang={await getLang()} sp={await searchParams} partner={c && { name: c.name, profile: "/customers/" + c.id }} />;
}
