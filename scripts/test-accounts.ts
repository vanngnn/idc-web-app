/**
 * Creates one test account per service: full access to its own department, plus view-only
 * access to Agency for the Crew Change / Dunnage / Spare Parts accounts (they must pick a master AGY).
 * Safe to run more than once (existing accounts are reset to the test password).
 *
 *   npm run test-accounts
 */
import bcrypt from "bcryptjs";
import { eq } from "drizzle-orm";
import { db, t } from "../src/db";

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
  const hash = await bcrypt.hash(PASSWORD, 10);
  for (const a of ACCOUNTS) {
    const dept = db.select().from(t.departments).where(eq(t.departments.code, a.dept)).get();
    if (!dept) {
      console.error(`Department ${a.dept} missing — run "npm run setup" first.`);
      process.exit(1);
    }
    let user = db.select().from(t.users).where(eq(t.users.username, a.username)).get();
    if (user) {
      db.update(t.users)
        .set({ passwordHash: hash, active: true, mustChangePassword: false, role: a.role ?? "MEMBER" })
        .where(eq(t.users.id, user.id))
        .run();
    } else {
      user = db
        .insert(t.users)
        .values({ username: a.username, fullName: a.fullName, role: a.role ?? "MEMBER", passwordHash: hash, mustChangePassword: false })
        .returning()
        .get();
    }
    db.delete(t.departmentAccess).where(eq(t.departmentAccess.userId, user.id)).run();
    db.insert(t.departmentAccess).values({ userId: user.id, departmentId: dept.id, level: "FULL" }).run();
    for (const code of a.view ?? (a.dept === "AGENCY" ? [] : ["AGENCY"])) {
      const d = db.select().from(t.departments).where(eq(t.departments.code, code)).get();
      if (d) db.insert(t.departmentAccess).values({ userId: user.id, departmentId: d.id, level: "VIEW" }).run();
    }
    db.insert(t.auditLogs)
      .values({ actorId: null, action: "user.create", entityType: "User", entityId: user.id, detail: `${a.username} (${a.role ?? "MEMBER"}) access: ${a.dept}=FULL${(a.view ?? (a.dept === "AGENCY" ? [] : ["AGENCY"])).map((c) => `, ${c}=VIEW`).join("")} (test account)` })
      .run();
    console.log(`✓ ${a.username.padEnd(11)} / ${PASSWORD}   → ${a.dept} full${(a.view ?? (a.dept === "AGENCY" ? [] : ["AGENCY"])).map((c) => ", " + c + " view").join("")}`);
  }
}

main().then(() => process.exit(0), (e) => { console.error(e); process.exit(1); });
