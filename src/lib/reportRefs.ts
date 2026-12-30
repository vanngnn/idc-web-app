import "server-only";
import type { CurrentUser } from "./auth";
import { portfolio } from "./portfolio";

export type RefChoice = { id: string; code: string; vessel: string };
/** The jobs this person can see, to choose from under "Ref liên quan". */
export const reportRefs = async (u: CurrentUser): Promise<RefChoice[]> => (await portfolio(u)).map((j) => ({ id: j.id, code: j.code, vessel: j.vesselName ?? "" }));
