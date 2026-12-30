/** The letters in front of a customer's job numbers: LP in LP27-001. Shared by the forms and the server. */

/** Letters that already number something else in the app. */
const TAKEN = new Set(["AGY", "CC", "DN", "SPP", "SP", "VS", "CTM", "EXP", "RMB", "ADV", "IDC", "NCC", "VT", "NK", "XK", "CK", "KK", "DO"]);

const plain = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[đĐ]/g, "D").toUpperCase();
export const tidyRefCode = (s: string | null | undefined) => plain(s ?? "").replace(/[^A-Z]/g, "").slice(0, 6);
export const validRefCode = (s: string) => /^[A-Z]{2,6}$/.test(s) && !TAKEN.has(s);

/** BLUE SEA → BS, ABC → ABC, MS. HOA → HOA; the next free variant when somebody else has it. */
export function suggestRefCode(name: string, used: Set<string>): string {
  const words = plain(name).replace(/\b(MR|MS|MRS)\b\.?/g, " ").split(/[^A-Z]+/).filter(Boolean),
    all = words.join(""),
    free = (s: string) => validRefCode(s) && !used.has(s);
  const tries = [
    words.length > 1 ? words.map((w) => w[0]).join("").slice(0, 6) : all.length <= 5 ? all : all.slice(0, 3),
    ...(words.length > 1 ? [words[0].slice(0, 2) + words.slice(1).map((w) => w[0]).join(""), words[0][0] + words[1].slice(0, 2)] : []),
    ...[3, 4, 5, 6].map((n) => all.slice(0, n)),
  ].map((s) => s.slice(0, 6));
  const found = tries.find(free);
  if (found) return found;
  for (const a of "ABCDEFGHIJKLMNOPQRSTUVWXYZ") for (const b of "ABCDEFGHIJKLMNOPQRSTUVWXYZ") if (free((all.slice(0, 3) || "K") + a + b)) return (all.slice(0, 3) || "K") + a + b;
  return "";
}

/** One customer as the job form needs it. */
export type RefCustomer = { id: string; name: string; /** letters of its Refs */ code: string; /** chosen already; otherwise only proposed */ saved: boolean; /** number its next job gets */ next: string };
