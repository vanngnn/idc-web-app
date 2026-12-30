import { cash } from "@/lib/accounts";
import type { Move, MoveDir } from "@/lib/moveFilter";
import { good, owed } from "./look";

export const signed = (m: Pick<Move, "dir" | "amount" | "currency">) => `${m.dir === "in" ? "+" : m.dir === "out" ? "−" : ""}${cash(m.amount, m.currency)}`;
export const tone = (d: MoveDir) => (d === "in" ? good : d === "out" ? owed.IN : "");
