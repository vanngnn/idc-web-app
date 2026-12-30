import type { Client } from "@/components/finance/RemittanceForm";
import { debtsOf, type Account } from "./accounts";

type Customer = { id: string; code: string | null; name: string; shortName: string; hidden: boolean };
/** Clients to choose from, with what each still owes; also those who owe nothing yet, as they can pay in advance. */
export function clientChoices(accounts: Account[], customers: Customer[]): Client[] {
  const out = new Map<string, Client>(customers.filter((c) => c.id !== "pending-client" && !c.hidden).map((c) => [c.id, { id: c.id, text: c.shortName && c.shortName !== c.name ? `${c.name} (${c.shortName})` : c.name, accounts: {} }]));
  for (const a of accounts) {
    const c = out.get(a.id) ?? { id: a.id, text: a.name, accounts: {} };
    c.accounts[a.currency] = { left: a.left, debts: debtsOf(a) };
    out.set(a.id, c);
  }
  return [...out.values()].sort((a, b) => a.text.localeCompare(b.text, "vi"));
}
