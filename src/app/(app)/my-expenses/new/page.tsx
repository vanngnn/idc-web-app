import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { getLang } from "@/lib/i18n-server";
import { loadSheets, sheetFormData } from "@/lib/sheetServer";
import { SheetForm } from "@/components/sheets/SheetForm";

export const metadata = { title: "Khai báo chi phí" };

export default async function Page() {
  const u = await requireUser();
  if (!(await loadSheets())) redirect("/my-expenses");
  return <SheetForm lang={await getLang()} data={await sheetFormData(u, u.id)} />;
}
