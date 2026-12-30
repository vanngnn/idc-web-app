import { cookies } from "next/headers";
import {
  requireUser,
  isAdmin,
  canByCode,
  canViewOtherServices,
} from "@/lib/auth";
import { getT } from "@/lib/i18n-server";
import { PasswordGate } from "@/components/PasswordGate";
import { Shell } from "@/components/Shell";
import { codes, services } from "@/lib/workspace";
import { loadVisibleTasks } from "@/lib/taskQueries";
import { addDaysIso, todayIso } from "@/lib/format";
import { canViewStock } from "@/lib/stockServer";
import { canApproveFinance, seesAllFinance } from "@/lib/financeServer";
import { inTeam, teamOf } from "@/lib/peopleServer";
import { db, t as tables } from "@/db";
import { eq } from "drizzle-orm";
import { loadReports } from "@/lib/reportsMoney";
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
  const accountant = canApproveFinance(user);
  const [visible, team] = await Promise.all([loadVisibleTasks(user), accountant ? new Set<string>() : teamOf(user)]);
  const count = visible.filter(
    (x) =>
      x.assigneeId === user.id &&
      x.status !== "DONE" &&
      x.dueDate &&
      x.dueDate <= until,
  ).length;
  const seesFinance = seesAllFinance(user);
  // for accounting: transfers to confirm; for everyone else: their own that need more details
  const reports = ((await loadReports()) ?? []).filter((r) => (seesFinance ? r.status === "PENDING" : r.status === "MORE" && r.submittedById === user.id)).length;
  return (
    <Shell
      lang={lang}
      theme={theme}
      admin={isAdmin(user)}
      clients={canViewOtherServices(user)}
      finance={seesFinance}
      reports={reports}
      stock={canViewStock(user)}
      allowed={codes.filter((k) => canByCode(user, services[k], "VIEW"))}
      role={t(`role.${user.role}`)}
      count={
        (await cookies()).get("alerts_" + user.id)?.value === "off" ? 0 : count
      }
      userName={user.fullName}
      approver={accountant}
      teamApprover={team.size > 0}
      approvals={
        accountant || team.size
          ? (await db.select({ employeeId: tables.expenses.employeeId, createdById: tables.expenses.createdById, status: tables.expenses.status }).from(tables.expenses).where(eq(tables.expenses.status, "SUBMITTED"))).filter((e) => accountant || inTeam(team, user, e)).length
          : 0
      }
    >
      {user.mustChangePassword ? <PasswordGate form={<SettingsPage />}>{children}</PasswordGate> : children}
    </Shell>
  );
}
