import "server-only";
import { eq, isNull, like } from "drizzle-orm";
import { db, t } from "@/db";
import { missingTable } from "./stockServer";
import { storeReceipt } from "./storage";

/**
 * Null before the tables exist in this database. That is remembered for a moment, because asking again
 * inside a transaction would break the transaction.
 */
let missingAt = 0;
async function tolerant<T>(read: () => Promise<T>): Promise<T | null> {
  if (Date.now() - missingAt < 15_000) return null;
  try {
    return await read();
  } catch (e) {
    if (!missingTable(e)) throw e;
    missingAt = Date.now();
    return null;
  }
}
export const loadVendorEntries = () => tolerant(() => db.select().from(t.vendorEntries).where(isNull(t.vendorEntries.deletedAt)));
/** Asks again whether the tables exist: do this right before a transaction. */
export async function checkLedger() {
  missingAt = 0;
  return (await loadSlips()) !== null;
}
/** PAY26-0082 by batch. */
export const loadSlips = () => tolerant(async () => new Map((await db.select().from(t.paymentSlips)).map((x) => [x.batch, x.ref])));
export const loadLedgerFiles = async (owner: string) => (await tolerant(() => db.select().from(t.ledgerFiles).where(eq(t.ledgerFiles.owner, owner)))) ?? [];

/** Numbers a payment to a vendor (PAY) from a client (REM), by a client straight to a vendor (DIR), other money in (THU) and out (CHI), transfers between own accounts (NB), payroll (BL) and refunds either way (HT). Call `checkLedger` before starting the transaction. */
export async function numberPayment(batch: string, date: string, kind: "PAY" | "REM" | "DIR" | "THU" | "CHI" | "NB" | "BL" | "HT" = "PAY") {
  const prefix = `${kind}${date.slice(2, 4)}-`;
  const used = await tolerant(() => db.select({ ref: t.paymentSlips.ref }).from(t.paymentSlips).where(like(t.paymentSlips.ref, prefix + "%")));
  if (!used) return "";
  const ref = prefix + String(used.reduce((m, x) => Math.max(m, Number(x.ref.slice(prefix.length)) || 0), 0) + 1).padStart(4, "0");
  await db.insert(t.paymentSlips).values({ batch, ref });
  return ref;
}

export type StoredFile = { fileName: string; mime: string; size: number; sha256: string };
/** Files of everything, for finding the same one twice. */
export const loadAllLedgerFiles = async () => (await tolerant(() => db.select().from(t.ledgerFiles))) ?? [];
/** Puts the attached files in storage. A string is the reason they were refused. */
export async function storeFiles(fd: FormData | undefined): Promise<StoredFile[] | string> {
  const out: StoredFile[] = [];
  for (const f of fd?.getAll("files") ?? []) {
    if (!(f instanceof File) || !f.size) continue;
    if (f.size > 20 * 1024 * 1024) return `${f.name} > 20 MB`;
    out.push({ fileName: f.name, mime: f.type, size: f.size, sha256: (await storeReceipt(Buffer.from(await f.arrayBuffer()), f.name, f.type)).sha256 });
  }
  return out;
}
