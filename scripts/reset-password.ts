/**
 * Reset a user's password from the server (e.g. when the admin is locked out).
 *
 *   npm run reset-password -- <username> <new-password>
 */
import { eq } from "drizzle-orm";
import { db, t, first } from "../src/db";
import { validPassword } from "../src/lib/password";
import { createAuthUser, setAuthActive, setAuthPassword } from "../src/lib/authUsers";

async function main() {
  const [username, password] = process.argv.slice(2);
  if (!username || !password) {
    console.error("Usage: npm run reset-password -- <username> <new-password>");
    process.exit(1);
  }
  if (!validPassword(password)) {
    console.error("Password must be at least 8 characters and contain letters and numbers.");
    process.exit(1);
  }
  const user = await first(db.select().from(t.users).where(eq(t.users.username, username)));
  if (!user) {
    console.error(`No user "${username}".`);
    process.exit(1);
  }
  let authId = user.authId;
  if (authId) {
    await setAuthPassword(authId, password);
    await setAuthActive(authId, true);
  } else authId = await createAuthUser(username, password);
  await db.update(t.users)
    .set({ authId, passwordHash: null, mustChangePassword: true, active: true })
    .where(eq(t.users.id, user.id));
  await db.insert(t.auditLogs).values({ actorId: null, action: "user.password_reset", entityType: "User", entityId: user.id, detail: `${username} (dat lai tu may chu)` });
  console.log(`✓ Password reset for ${username}. They'll be asked to change it at next login.`);
}

main().then(() => process.exit(0), (e) => { console.error(e); process.exit(1); });
