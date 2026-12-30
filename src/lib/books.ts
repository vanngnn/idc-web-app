import "server-only";
import { db, t } from "@/db";
import { missingTable } from "./stockServer";

export type BankAccount = typeof t.bankAccounts.$inferSelect;
export type MoveDetail = typeof t.transactionDetails.$inferSelect;
export type Books = { accounts: BankAccount[]; details: Map<string, MoveDetail>; /** payment -> code of the Ref it is meant for, "" when none */ advances: Map<string, string> };

let missingAt = 0;
/** Bank accounts, what is known about each transaction, and which payments are advances. Null before the tables exist; remembered for a moment, so asking inside a transaction can't break it. */
export async function loadBooks(): Promise<Books | null> {
  if (Date.now() - missingAt < 15_000) return null;
  try {
    const [accounts, details, advances, jobs] = await Promise.all([db.select().from(t.bankAccounts), db.select().from(t.transactionDetails), db.select().from(t.paymentAdvances), db.select({ id: t.jobs.id, code: t.jobs.code }).from(t.jobs)]);
    const code = new Map(jobs.map((j) => [j.id, j.code]));
    return { accounts: accounts.sort((a, b) => a.name.localeCompare(b.name, "vi")), details: new Map(details.map((x) => [x.key, x])), advances: new Map(advances.map((x) => [x.paymentId, code.get(x.jobId ?? "") ?? ""])) };
  } catch (e) {
    if (!missingTable(e)) throw e;
    missingAt = Date.now();
    return null;
  }
}
/** Asks again whether the tables exist: do this right before a transaction. */
export async function checkBooks() {
  missingAt = 0;
  return (await loadBooks()) !== null;
}
/** Bank accounts to choose from in a form. */
export type AccountChoice = { id: string; name: string; currency: "USD" | "VND"; last4: string };
export const accountChoices = async (): Promise<AccountChoice[]> => ((await loadBooks())?.accounts ?? []).filter((a) => a.active).map((a) => ({ id: a.id, name: a.name, currency: a.currency, last4: a.last4 ?? "" }));

export async function saveDetails(key: string, set: Partial<Pick<MoveDetail, "accountId" | "toAccountId" | "time" | "matchedAt" | "matchedById">>) {
  if (!(await loadBooks())) return;
  await db.insert(t.transactionDetails).values({ key, ...set }).onConflictDoUpdate({ target: t.transactionDetails.key, set });
}
/** The account chosen in a form, when it exists and holds that currency. Undefined when it can't be used. */
export async function usableAccount(id: string, currency: string): Promise<BankAccount | null | undefined> {
  if (!id) return null;
  return (await loadBooks())?.accounts.find((a) => a.id === id && a.currency === currency);
}
