import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { accountChoices } from "@/lib/books";
import { canApproveFinance } from "@/lib/financeServer";
import { todayIso } from "@/lib/format";
import { getLang } from "@/lib/i18n-server";
import { isMonth, monthName } from "@/lib/payroll";
import { payrollMonth } from "@/lib/payrollServer";
import { PayEmployee } from "@/components/payroll/PayEmployee";

export const metadata = { title: "Ghi nhận thanh toán nhân viên" };

export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ month?: string }> }) {
  const u = await requireUser();
  if (!canApproveFinance(u)) redirect("/dashboard");
  const vi = (await getLang()) === "vi",
    l = (a: string, b: string) => (vi ? a : b),
    { id } = await params,
    asked = (await searchParams).month,
    month = isMonth(asked) ? asked : todayIso().slice(0, 7);
  const [{ rows, ready }, accounts] = await Promise.all([payrollMonth(month, vi), accountChoices()]);
  const r = rows.find((x) => x.id === id);
  if (!r || !ready) notFound();
  return (
    <section className="card mx-auto max-w-3xl space-y-5">
      <div className="muted"><Link className="link" href={"/payroll?month=" + month}>{l("Bảng lương", "Payroll")}</Link> / <Link className="link" href={`/payroll/${id}?month=${month}`}>{r.name}</Link> / {l("Thanh toán", "Payment")}</div>
      <h1 className="h1">{l("Ghi nhận thanh toán nhân viên", "Record an employee payment")}</h1>
      <PayEmployee key={`${id} ${month} ${r.left}`} vi={vi} month={month} monthName={monthName(month, vi)} today={todayIso()} accounts={accounts}
        who={{ id: r.id, listed: r.listed, left: r.left, salaryLeft: r.salaryLeft, expenseLeft: r.expenseLeft, over: r.over }}
        people={rows.map((x) => ({ id: x.id, name: x.name }))} />
    </section>
  );
}
