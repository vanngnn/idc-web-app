import { paidParts } from "@/lib/payrollBooks";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { getLang } from "@/lib/i18n-server";
import { canApproveFinance } from "@/lib/financeServer";
import { sheetFormData, sheetsForEdit } from "@/lib/sheetServer";
import { SheetForm } from "@/components/sheets/SheetForm";

export const metadata = { title: "Khai báo chi phí" };

export default async function Page({ searchParams }: { searchParams: Promise<{ id?: string }> }) {
  const u = await requireUser();
  const { id = "" } = await searchParams;
  const found = id ? await sheetsForEdit(id) : null;
  if (!found?.items.length) notFound();
  const { main, items } = found;
  const open = main.status === "DRAFT" || main.status === "RETURNED";
  const mine = main.createdById === u.id || main.employeeId === u.id;
  if (!((mine && open) || (canApproveFinance(u) && !["DRAFT", "REJECTED"].includes(main.status) && !main.reimbursementId && !(await paidParts()).has(main.id)))) notFound();
  return <SheetForm key={id} lang={await getLang()} data={await sheetFormData(u, main.employeeId ?? u.id, items.map((x) => x.jobId))} edit={items} />;
}
