/** The expense templates used per Ref. Shared by the form and the server. */
import { crewCount } from "./crew";
import { deliveriesOf, sortDeliveries } from "./dunnage";
import { detailValues } from "./workspace";

export const TEMPLATES = ["AGY", "CC", "SPP", "DN", "OTHER"] as const;
export type Template = (typeof TEMPLATES)[number];
export const isTemplate = (v: unknown): v is Template => TEMPLATES.includes(v as Template);
/** Other costs belong to no Ref: they are company overhead. Every other template is named after its service. */
export const needsRef = (t: Template) => t !== "OTHER";

type Text = [vi: string, en: string];
export type Field = { key: string; name: Text };
type Def = { tab: string; title: string; info: (Field & { hint?: Text; required?: boolean; /** explains the extra costs to accounting; asked after the amounts */ account?: boolean })[]; groups: { name: Text; fields: Field[] }[] };

const EXTRA = { name: ["Chi phí phát sinh", "Extra costs"] as Text, fields: [{ key: "extra", name: ["CP phát sinh", "Extra costs"] as Text }] };
const f = (key: string, vi: string, en: string): Field => ({ key, name: [vi, en] });
const ACCOUNT = { ...f("accountNote", "Ghi chú (Account)", "Note (Account)"), account: true, hint: ["CP phát sinh cho việc gì, số HĐ. VD: Xăng xe (HĐ. 715851)", "What the extra cost was for, invoice no."] as Text };

export const TEMPLATE: Record<Template, Def> = {
  AGY: {
    tab: "Agency",
    title: "Agency",
    info: [{ ...f("procedure", "Thủ tục", "Procedure"), hint: ["VD: Nhập cảnh cảng, Xuất cảnh cảng, Kiểm dịch", "E.g. port entry, port exit, quarantine"] }, ACCOUNT],
    groups: [{ name: ["Thủ tục hiện trường", "On-site formalities"], fields: [f("ctp", "CTP", "Travel allowance (CTP)"), f("site", "Chi phí", "On-site cost")] }, EXTRA],
  },
  CC: {
    tab: "Crew Change",
    title: "Crew Change",
    info: [f("area", "KV", "Area"), f("agent", "Đại lý", "Agent"), f("on", "ON", "ON"), f("off", "OFF", "OFF"), f("offDns", "OFF VS DNS", "OFF VS DNS"), ACCOUNT],
    groups: [
      { name: ["Công văn & dấu", "Letters & stamps"], fields: [f("letterBp", "Công văn BP", "Border guard letter"), f("letterCv", "Công văn CV", "Port authority letter"), f("stampOut", "Dấu xuất", "Exit stamps"), f("stampIn", "Dấu nhập", "Entry stamps")] },
      { name: ["Hiện trường", "On site"], fields: [f("ctp", "CTP", "Travel allowance (CTP)"), f("transfer", "Đưa đón", "Transfers"), f("hotel", "Khách sạn", "Hotel"), f("portBp", "BP cảng", "Port border guard"), f("meals", "Ăn uống TV", "Crew meals")] },
      EXTRA,
    ],
  },
  SPP: {
    tab: "Spare Parts",
    title: "Spare Parts",
    info: [f("port", "Cảng", "Port"), ACCOUNT],
    groups: [
      { name: ["Hải quan & kho", "Customs & storage"], fields: [f("hqTk", "HQ TK", "Customs TK"), f("hqKh", "HQ KH", "Customs KH"), f("hqIn", "HQ GS nhập", "Customs supervision, in"), f("storage", "Lưu kho", "Storage"), f("hqOut", "HQ GS xuất", "Customs supervision, out")] },
      { name: ["Cảng & hiện trường", "Port & on site"], fields: [f("transport", "Vận chuyển", "Transport"), f("handover", "Giao nhận", "Handover"), f("portFee", "Cảng phí", "Port fees"), f("ctp", "CTP", "Travel allowance (CTP)"), f("portBp", "BP cảng", "Port border guard")] },
      EXTRA,
    ],
  },
  DN: {
    tab: "Dunnage",
    title: "Dunnage",
    info: [f("boatRef", "Ref đò", "Boat ref"), f("position", "Vị trí tàu", "Vessel position"), ACCOUNT],
    groups: [{ name: ["Hiện trường", "On site"], fields: [f("borderGuard", "Biên phòng", "Border guard"), f("crane", "Móc cẩu", "Crane hook")] }, { name: EXTRA.name, fields: [f("other", "CP phát sinh", "Extra costs")] }],
  },
  OTHER: {
    tab: "Chi phí khác",
    title: "Chi phí khác",
    info: [{ ...f("procedure", "Nội dung chi", "What it was for"), required: true, hint: ["VD: In ấn, chuyển phát…", "E.g. printing, courier…"] }],
    groups: [{ name: ["Chi phí", "Costs"], fields: [f("extra", "Số tiền", "Amount")] }],
  },
};
export const fieldsOf = (t: Template) => TEMPLATE[t].groups.flatMap((g) => g.fields);

/** An amount: typed directly, or a quantity times a fixed rate. */
export type Amount = { vnd: number; qty?: number; rate?: number };
export type SheetData = { info: Record<string, string>; amounts: Record<string, Amount> };
/** Fixed rates set by accounting, by "TEMPLATE.field". */
export type Rates = Record<string, number>;

export function readSheet(json: string): SheetData {
  try {
    const x = JSON.parse(json);
    return { info: x?.info ?? {}, amounts: x?.amounts ?? {} };
  } catch {
    return { info: {}, amounts: {} };
  }
}

/** The rate a field uses: what was saved on the expense wins over today's setting. */
export const rateFor = (t: Template, key: string, rates: Rates, saved?: SheetData): number | undefined => {
  const old = saved?.amounts[key];
  return old ? old.rate : rates[`${t}.${key}`];
};

const whole = (v: string | undefined) => Number((v ?? "").replace(/\D/g, "").slice(0, 12)) || 0;
/** Amounts from what was typed (money, or a quantity where a rate applies). */
export function computeAmounts(t: Template, typed: Record<string, string>, rates: Rates, saved?: SheetData) {
  const out: Record<string, Amount> = {};
  for (const x of fieldsOf(t)) {
    const n = whole(typed[x.key]);
    if (!n) continue;
    const rate = rateFor(t, x.key, rates, saved);
    out[x.key] = rate ? { vnd: n * rate, qty: n, rate } : { vnd: n };
  }
  return out;
}
export const sheetTotal = (a: Record<string, Amount>) => Object.values(a).reduce((n, x) => n + x.vnd, 0);

/** Short description for lists. */
export function sheetTitle(t: Template, d: SheetData) {
  if (d.info.procedure) return d.info.procedure;
  const names = fieldsOf(t).filter((x) => d.amounts[x.key]).map((x) => x.name[0]);
  if (t === "OTHER") return TEMPLATE[t].title;
  if (t === "AGY" && names.length !== 1) return "Thủ tục hiện trường";
  return names.slice(0, 3).join(", ") + (names.length > 3 ? ` +${names.length - 3}` : "") || TEMPLATE[t].title;
}

type JobFacts = { service: string | null; port: string | null; instructions: string | null };

/** What the job already knows, for the template of its service. */
export function jobInfo(job: JobFacts): Partial<Record<Template, Record<string, string>>> {
  const v = detailValues(job.instructions);
  const port = job.port ?? "";
  if (job.service === "CC") {
    const people = (kind: "crewOn" | "crewOff") => String(crewCount(kind, v) || "");
    return { CC: { area: port, agent: v.agent ?? "", on: people("crewOn"), off: people("crewOff") } };
  }
  if (job.service === "SPP") return { SPP: { port } };
  if (job.service === "DN") {
    const d = sortDeliveries(deliveriesOf(v)).at(-1);
    return { DN: { boatRef: d?.ref ?? "", position: d?.buoy || v.terminal || port } };
  }
  return { AGY: {} };
}

/** The template a Ref opens with. */
export const templateFor = (job: JobFacts): Template => (job.service === "CC" || job.service === "SPP" || job.service === "DN" ? job.service : "AGY");
