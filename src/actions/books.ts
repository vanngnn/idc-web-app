"use server";

import { revalidatePath } from "next/cache";
import { eq } from "drizzle-orm";
import { db, t } from "@/db";
import { audit } from "@/lib/audit";
import { requireUser, type CurrentUser } from "@/lib/auth";
import { checkBooks, loadBooks, saveDetails, usableAccount } from "@/lib/books";
import { canApproveFinance } from "@/lib/financeServer";
import { getLang } from "@/lib/i18n-server";
import type { Move } from "@/lib/moveFilter";
import { loadMoves } from "@/lib/moves";

type Result = { ok?: boolean; error?: string };
type L = (a: string, b: string) => string;
const text = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");

async function accounting(fn: (u: CurrentUser, l: L) => Promise<string | void>): Promise<Result> {
  const u = await requireUser(),
    vi = (await getLang()) === "vi",
    l: L = (a, b) => (vi ? a : b);
  if (!canApproveFinance(u)) return { error: l("Chỉ kế toán hoặc quản trị viên được thay đổi", "Only accounting or an admin can change this") };
  if (!(await checkBooks())) return { error: l("Cơ sở dữ liệu chưa có bảng tài khoản ngân hàng", "The bank account tables haven't been added to this database yet") };
  const error = await fn(u, l);
  if (error) return { error };
  revalidatePath("/", "layout");
  return { ok: true };
}

/** Adds one of the company's bank accounts, or changes it. An account no longer used stays for its old transactions. */
export async function saveBankAccount(id: string, x: { name: string; bank: string; currency: string; last4: string; active: boolean }): Promise<Result> {
  return accounting(async (u, l) => {
    const name = text(x?.name, 80),
      currency = x?.currency === "USD" ? ("USD" as const) : ("VND" as const),
      known = (await loadBooks())!;
    if (!name) return l("Nhập tên tài khoản", "Enter the account's name");
    if (known.accounts.some((a) => a.id !== id && a.name.toLowerCase() === name.toLowerCase())) return l("Đã có tài khoản tên này", "There is already an account with this name");
    const old = known.accounts.find((a) => a.id === id);
    if (id && !old) return l("Không tìm thấy tài khoản", "Account not found");
    if (old && old.currency !== currency && [...known.details.values()].some((d) => d.accountId === id || d.toAccountId === id)) return l("Tài khoản đã có giao dịch nên không đổi được loại tiền", "This account has transactions, so its currency can't change");
    const values = { name, bank: text(x.bank, 80) || null, currency, last4: text(x.last4, 40).replace(/\D/g, "").slice(-4) || null, active: !!x.active };
    if (old) await db.update(t.bankAccounts).set(values).where(eq(t.bankAccounts.id, id));
    else await db.insert(t.bankAccounts).values(values);
    await audit(u.id, old ? "bank.update" : "bank.create", "Payment", `${name}; ${currency}`, id || undefined);
  });
}

const find = async (u: CurrentUser, key: string): Promise<Move | undefined> => (await loadMoves(u, true)).moves.find((m) => m.key === key);

/** The bank account and time of a transaction. */
export async function setMoveDetails(key: string, x: { accountId: string; time?: string }): Promise<Result> {
  return accounting(async (u, l) => {
    const m = await find(u, text(key, 80));
    if (!m) return l("Không tìm thấy giao dịch", "Transaction not found");
    if (m.dir === "internal") return l("Xóa rồi nhập lại để đổi tài khoản của giao dịch nội bộ", "Delete it and enter it again to change the accounts of an internal transfer");
    if (!m.bank && x?.accountId) return l("Giao dịch này không qua tài khoản công ty", "This one didn't go through a company account");
    const a = await usableAccount(text(x?.accountId, 60), m.currency);
    if (a === undefined) return l(`Chọn tài khoản ${m.currency}`, `Choose a ${m.currency} account`);
    const time = text(x.time, 8);
    if (time && !/^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/.test(time)) return l("Giờ không hợp lệ", "Invalid time");
    // matched on the statement of another account no longer counts
    await saveDetails(m.key, { accountId: a?.id ?? null, ...(x.time === undefined ? {} : { time: time || null }), ...((a?.id ?? "") !== m.accountId ? { matchedAt: null, matchedById: null } : {}) });
    await audit(u.id, "payment.details", "Payment", `${m.code || m.who}; ${a?.name ?? "—"}${time ? "; " + time : ""}`, m.key);
  });
}

/** Ticks a transaction as seen on the bank statement. It changes no amount. */
export async function setMatched(key: string, matched: boolean): Promise<Result> {
  return accounting(async (u, l) => {
    const m = await find(u, text(key, 80));
    if (!m) return l("Không tìm thấy giao dịch", "Transaction not found");
    if (!m.accountId) return l("Chọn tài khoản trước", "Choose the account first");
    await saveDetails(m.key, matched ? { matchedAt: new Date(), matchedById: u.id } : { matchedAt: null, matchedById: null });
    await audit(u.id, matched ? "bank.match" : "bank.unmatch", "Payment", `${m.code || m.who}; ${m.account}`, m.key);
  });
}
