import { crewCount } from "./crew";
import { detailValues, hasItems, itemsOf } from "./workspace";

/** What was ordered, in a few words: "2 ON · 4 OFF", "150 cuộn cót", "0,5 kg". Until crew or materials are listed, the text typed when the job was made. */
export function jobContent(j: { service: string | null; instructions: string | null }): string {
  const v = detailValues(j.instructions);
  if (j.service === "CC") {
    const on = crewCount("crewOn", v),
      off = crewCount("crewOff", v);
    return [on && `${on} ON`, off && `${off} OFF`].filter(Boolean).join(" · ") || v.extra || "";
  }
  if (hasItems(j.service)) return itemsOf(j.service, v).map((x) => [x.quantity, x.quantity && x.unit, x.name].filter(Boolean).join(" ")).join(", ") || v.extra || "";
  return "";
}
