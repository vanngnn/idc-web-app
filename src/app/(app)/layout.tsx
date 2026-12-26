import { cookies } from "next/headers";
import {
  requireUser,
  isAdmin,
  canByCode,
  canViewOtherServices,
} from "@/lib/auth";
import { getT } from "@/lib/i18n-server";
import { financeAccess } from "@/lib/portfolio";
import { PasswordGate } from "@/components/PasswordGate";
import { Shell } from "@/components/Shell";
import { codes, services } from "@/lib/workspace";
import { loadVisibleTasks } from "@/lib/taskQueries";
import { addDaysIso, todayIso } from "@/lib/format";
import { canViewStock } from "@/lib/stockServer";
import { canApproveFinance } from "@/lib/financeServer";
import { db, t as tables } from "@/db";
import { eq } from "drizzle-orm";
import SettingsPage from "./settings/page";
export default async function AppLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const user = await requireUser();

  const { t, lang } = await getT();
  const theme = (await cookies()).get("theme")?.value ?? "system";
  const until = addDaysIso(todayIso(), 3);
  const count = (await loadVisibleTasks(user)).filter(
    (x) =>
      x.assigneeId === user.id &&
      x.status !== "DONE" &&
      x.dueDate &&
      x.dueDate <= until,
  ).length;
  return (
    <Shell
      lang={lang}
      theme={theme}
      admin={isAdmin(user)}
      clients={canViewOtherServices(user)}
      finance={financeAccess(user)}
      stock={canViewStock(user)}
      allowed={codes.filter((k) => canByCode(user, services[k], "VIEW"))}
      role={t(`role.${user.role}`)}
      count={
        (await cookies()).get("alerts_" + user.id)?.value === "off" ? 0 : count
      }
      userName={user.fullName}
      approver={canApproveFinance(user)}
      approvals={
        canApproveFinance(user)
          ? (await db.select({ id: tables.expenses.id }).from(tables.expenses).where(eq(tables.expenses.status, "SUBMITTED"))).length
          : 0
      }
    >
      {user.mustChangePassword ? <PasswordGate form={<SettingsPage />}>{children}</PasswordGate> : children}
    </Shell>
  );
}
