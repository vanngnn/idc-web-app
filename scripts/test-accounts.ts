/**
 * Creates one test account per service: full access to its own department, plus view-only
 * access to Agency for the Crew Change / Dunnage / Spare Parts accounts (they must pick a master AGY).
 * Safe to run more than once (existing accounts are reset to the test password).
 *
 *   npm run test-accounts
 */
import { eq } from "drizzle-orm";
import { db, t, first, one } from "../src/db";
import { createAuthUser, setAuthActive, setAuthPassword } from "../src/lib/authUsers";

const PASSWORD = process.env.TEST_PASSWORD || "Test1234";

const ACCOUNTS: { username: string; fullName: string; dept: string; role?: "ACCOUNTANT"; view?: string[] }[] = [
  { username: "agency", fullName: "Test Agency (AGY)", dept: "AGENCY" },
  { username: "crewchange", fullName: "Test Crew Change (CC)", dept: "CREW" },
  { username: "dunnage", fullName: "Test Dunnage (DN)", dept: "DUNNAGE" },
  { username: "spareparts", fullName: "Test Spare Parts (SPP)", dept: "SPARE" },
  // approves expenses, pays reimbursements, issues and settles advances; can view every service
  { username: "accountant", fullName: "Test Kế toán", dept: "ACCOUNTING", role: "ACCOUNTANT" as const, view: ["AGENCY", "CREW", "DUNNAGE", "SPARE"] },
];

async function main() {
  for (const a of ACCOUNTS) {
    const dept = await first(db.select().from(t.departments).where(eq(t.departments.code, a.dept)));
    if (!dept) {
      console.error(`Department ${a.dept} missing — run "npm run setup" first.`);
      process.exit(1);
    }
    let user = await first(db.select().from(t.users).where(eq(t.users.username, a.username)));
    if (user) {
      let authId = user.authId;
      if (authId) {
        await setAuthPassword(authId, PASSWORD);
        await setAuthActive(authId, true);
      } else authId = await createAuthUser(a.username, PASSWORD);
      await db.update(t.users)
        .set({ authId, passwordHash: null, active: true, mustChangePassword: false, role: a.role ?? "MEMBER" })
        .where(eq(t.users.id, user.id));
    } else {
      const authId = await createAuthUser(a.username, PASSWORD);
      user = await one(db
        .insert(t.users)
        .values({ username: a.username, fullName: a.fullName, role: a.role ?? "MEMBER", authId, mustChangePassword: false })
        .returning());
    }
    const view = a.view ?? (a.dept === "AGENCY" ? [] : ["AGENCY"]);
    await db.delete(t.departmentAccess).where(eq(t.departmentAccess.userId, user.id));
    await db.insert(t.departmentAccess).values({ userId: user.id, departmentId: dept.id, level: "FULL" });
    for (const code of view) {
      const d = await first(db.select().from(t.departments).where(eq(t.departments.code, code)));
      if (d) await db.insert(t.departmentAccess).values({ userId: user.id, departmentId: d.id, level: "VIEW" });
    }
    await db.insert(t.auditLogs).values({
      actorId: null,
      action: "user.create",
      entityType: "User",
      entityId: user.id,
      detail: `${a.username} (${a.role ?? "MEMBER"}) access: ${a.dept}=FULL${view.map((c) => `, ${c}=VIEW`).join("")} (test account)`,
    });
    console.log(`✓ ${a.username.padEnd(11)} / ${PASSWORD}   → ${a.dept} full${view.map((c) => ", " + c + " view").join("")}`);
  }
}

main().then(() => process.exit(0), (e) => { console.error(e); process.exit(1); });
