/** Finds the details of a passport in recognised text. The two printed lines at the bottom (MRZ) come first: they carry check digits. */
export type Passport = {
  name: string;
  sex: "" | "M" | "F";
  dob: string;
  nationality: string;
  passport: string;
  issued: string;
  expires: string;
  birthPlace: string;
};
export type PassportRead = { p: Passport; /** what should be compared with the picture */ check: (keyof Passport)[] };
export const EMPTY_PASSPORT: Passport = { name: "", sex: "", dob: "", nationality: "", passport: "", issued: "", expires: "", birthPlace: "" };

const value = (c: string) => (c === "<" ? 0 : c >= "A" ? c.charCodeAt(0) - 55 : Number(c));
export const checkDigit = (s: string) => String([...s].reduce((n, c, i) => n + value(c) * [7, 3, 1][i % 3], 0) % 10);
const DIGIT: Record<string, string> = { O: "0", Q: "0", D: "0", U: "0", I: "1", L: "1", T: "1", Z: "2", A: "4", S: "5", G: "6", B: "8" };
const LETTER: Record<string, string> = { "0": "O", "1": "I", "2": "Z", "5": "S", "6": "G", "8": "B" };
const digits = (s: string) => s.replace(/[A-Z]/g, (c) => DIGIT[c] ?? c);
const letters = (s: string) => s.replace(/\d/g, (c) => LETTER[c] ?? c);
const tidy = (s: string) => s.toUpperCase().replace(/[«‹({\[]/g, "<").replace(/[^A-Z0-9<]/g, "");

/** 6 digits as a date; a birthday is never in the future. */
function date(s: string, birth: boolean) {
  if (!/^\d{6}$/.test(s)) return "";
  const yy = Number(s.slice(0, 2)),
    year = birth && 2000 + yy > new Date().getFullYear() - 14 ? 1900 + yy : 2000 + yy;
  return real(year, Number(s.slice(2, 4)), Number(s.slice(4)));
}
function real(y: number, m: number, d: number) {
  const x = new Date(Date.UTC(y, m - 1, d));
  return x.getUTCMonth() === m - 1 && x.getUTCDate() === d ? x.toISOString().slice(0, 10) : "";
}

const COUNTRIES = new Set("AFG ALB DZA AND AGO ATG ARG ARM AUS AUT AZE BHS BHR BGD BRB BLR BEL BLZ BEN BTN BOL BIH BWA BRA BRN BGR BFA BDI CPV KHM CMR CAN CAF TCD CHL CHN COL COM COG COD CRI CIV HRV CUB CYP CZE DNK DJI DMA DOM ECU EGY SLV GNQ ERI EST SWZ ETH FJI FIN FRA GAB GMB GEO D GHA GRC GRD GTM GIN GNB GUY HTI HND HKG HUN ISL IND IDN IRN IRQ IRL ISR ITA JAM JPN JOR KAZ KEN KIR PRK KOR KWT KGZ LAO LVA LBN LSO LBR LBY LIE LTU LUX MAC MDG MWI MYS MDV MLI MLT MHL MRT MUS MEX FSM MDA MCO MNG MNE MAR MOZ MMR NAM NRU NPL NLD NZL NIC NER NGA MKD NOR OMN PAK PLW PSE PAN PNG PRY PER PHL POL PRT QAT ROU RUS RWA KNA LCA VCT WSM SMR STP SAU SEN SRB SYC SLE SGP SVK SVN SLB SOM ZAF SSD ESP LKA SDN SUR SWE CHE SYR TWN TJK TZA THA TLS TGO TON TTO TUN TUR TKM TUV UGA UKR ARE GBR USA URY UZB VUT VAT VEN VNM YEM ZMB ZWE".split(" "));
/** One spelling for characters that look alike. */
const alike = (s: string) => [...s].map((c) => DIGIT[c] ?? c).join("");

/** A passport number whose check digit fits, trying the letters and digits that look alike. */
function numberOf(raw: string, check: string, words: string[]) {
  const c = digits(check);
  // the number is printed at the top of the page as well
  const top = words.map((w) => w.padEnd(9, "<")).find((w) => alike(w) === alike(raw) && checkDigit(w) === c);
  if (top) return top;
  if (checkDigit(raw) === c) return raw;
  const swap = (x: string) => [...new Set([x, DIGIT[x], LETTER[x]].filter(Boolean))] as string[];
  const found = new Set<string>();
  for (let i = 0; i < raw.length; i++)
    for (const a of swap(raw[i])) {
      const one = raw.slice(0, i) + a + raw.slice(i + 1);
      if (checkDigit(one) === c) found.add(one);
    }
  // only a single possible correction counts as one
  return found.size === 1 ? [...found][0] : "";
}

type Second = { passport: string; nationality: string; dob: string; sex: Passport["sex"]; expires: string; good: number; bad: (keyof Passport)[] };
function secondLine(row: string, words: string[], days: string[]): Second | null {
  let best: Second | null = null;
  // a mark at the start or a lost character shifts the line a little
  for (let at = 0; at <= Math.min(6, row.length - 28); at++) {
    const s = row.slice(at);
    const nationality = letters(s.slice(10, 13)).replace(/<+$/, "");
    // a date that fails its check digit is replaced by the one printed above, when that one fits
    const day = (six: string, check: string, birth: boolean) => {
      const fits = (x: string) => checkDigit(x) === digits(check);
      const d = date(six, birth);
      if (d && fits(six)) return [d, true] as const;
      const top = [...new Set(days)].filter((x) => {
        const y = x.slice(2).replace(/-/g, "");
        return fits(y) && [...y].filter((c, i) => c !== six[i]).length === 1;
      });
      return top.length === 1 ? ([top[0], true] as const) : ([d, false] as const);
    };
    const [dob, okDob] = day(digits(s.slice(13, 19)), s[19], true),
      [expires, okExp] = day(digits(s.slice(21, 27)), s[27] ?? "", false);
    const raw = s.slice(0, 9),
      number = numberOf(raw, s[9], words);
    const good = Number(okDob) + Number(okExp) + Number(!!number);
    if (good < 2 || !COUNTRIES.has(nationality) || (best && best.good >= good)) continue;
    const sex = s[20] === "M" || s[20] === "F" ? s[20] : "";
    best = {
      passport: (number || raw).replace(/<+$/, "").replace(/</g, ""), nationality, dob, sex, expires, good,
      bad: [...(number ? [] : (["passport"] as const)), ...(okDob ? [] : (["dob"] as const)), ...(okExp ? [] : (["expires"] as const)), ...(sex ? [] : (["sex"] as const))],
    };
  }
  return best;
}

/** Countries that write the family name first. */
const FAMILY_FIRST = ["VNM", "CHN", "KOR", "PRK", "JPN", "TWN", "HKG", "MAC", "HUN", "KHM"];
const FILLER = /^[KLCESXG]$/;
/** Splits a word of the bottom line into words printed on the page: the "<" between names is easily read as a letter. */
function split(word: string, words: Set<string>): string[] | null {
  if (words.has(word)) return [word];
  for (const skip of [1, 2]) if (word.length > skip && [...word.slice(0, skip)].every((c) => FILLER.test(c))) {
    const rest = split(word.slice(skip), words);
    if (rest) return rest;
  }
  for (let i = word.length - 1; i >= 2; i--) {
    if (!words.has(word.slice(0, i))) continue;
    const rest = word.slice(i);
    if (rest.length <= 3 && [...rest].every((c) => FILLER.test(c))) return [word.slice(0, i)];
    const more = split(rest, words);
    if (more) return [word.slice(0, i), ...more];
  }
  return null;
}
function nameOf(row: string, nationality: string, page: string[], lines: string[]): { name: string; sure: boolean } {
  const words = new Set(page.filter((w) => w.length > 1)),
    none = { name: "", sure: false };
  const start = row.search(/P[A-Z<][A-Z0-9<]{3}[A-Z]/);
  if (start < 0) return none;
  const [family = "", given = ""] = letters(row.slice(start + 5)).split(/<{2,}/);
  const clean = (s: string) => s.replace(/<+/g, " ").trim();
  // fillers misread as letters: a run of the same letter at the end
  const cut = (s: string) => clean(s).replace(/\s*([KLCESX])\1{2,}.*$/, "").trim();
  let sure = true;
  const part = (s: string) =>
    cut(s).split(" ").filter(Boolean).flatMap((w) => {
      const known = split(w, words);
      if (known) return known;
      if (FILLER.test(w) || /^[KLC]{3,}$/.test(w)) return [];
      sure = false;
      return [w];
    }).join(" ");
  let parts = [part(family), part(given)].filter(Boolean);
  if (!parts.length) return none;
  if (parts.length === 1 && parts[0].includes(" ")) {
    // the mark between family and given names was lost: the family name has a line of its own on the page
    const all = parts[0].split(" "),
      n = all.findIndex((_, i) => i < all.length - 1 && lines.some((t) => t === all.slice(0, i + 1).join(" "))) + 1;
    if (n) parts = [all.slice(0, n).join(" "), all.slice(n).join(" ")];
    else sure = false;
  }
  return { name: (FAMILY_FIRST.includes(nationality) ? parts : parts.reverse()).join(" "), sure };
}

const MONTHS = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];
/** Every date printed on the page; the month may be in two languages, as in "12 JAN /JAN 20". */
function dates(text: string) {
  const out: { at: number; day: string }[] = [];
  for (const m of text.matchAll(/\b(\d{1,2})\s?[\/.\- ]\s?(\d{1,2})\s?[\/.\- ]\s?((?:19|20)\d{2})\b/g)) out.push({ at: m.index, day: real(Number(m[3]), Number(m[2]), Number(m[1])) });
  for (const m of text.matchAll(/\b(\d{1,2})\s?[\/.\- ]?\s?(JAN|FEB|MAR|APR|MAY|JUN|JUL|AUG|SEP|OCT|NOV|DEC)[A-Z]*\.?(?:\s?\/\s?\p{L}{3,5}\.?)?\s?[\/.\- ]?\s?((?:19|20)?\d{2})\b/gu)) {
    const y = Number(m[3]);
    out.push({ at: m.index, day: real(y < 100 ? (y > 60 ? 1900 : 2000) + y : y, MONTHS.indexOf(m[2]) + 1, Number(m[1])) });
  }
  return out.filter((x) => x.day).sort((a, b) => a.at - b.at);
}

/** Issue date and place of birth are only in the upper part of the page. */
function printed(text: string, dob: string, expires: string) {
  const T = text.toUpperCase();
  // issued before today and at most ten years (and a few days) before it runs out
  const today = new Date().toISOString().slice(0, 10);
  const possible = [...new Set(dates(T).map((x) => x.day))].filter((d) => d !== dob && d !== expires && d <= today && d > dob && (!expires || (d < expires && Date.parse(expires) - Date.parse(d) < 10.2 * 365.25 * 864e5)));
  let birthPlace = "";
  const rows = T.split("\n").map((s) => s.trim());
  const at = rows.findIndex((s) => /PLACE\s*OF\s*BIRTH|N[OƠ]I\s*SINH|LIEU\s*DE\s*NAIS/.test(s));
  if (at >= 0) {
    const same = rows[at].split(/PLACE\s*OF\s*BIRTH|LIEU\s*DE\s*NAISSANCE/).pop()!;
    birthPlace = [same, rows[at + 1] ?? "", rows[at + 2] ?? ""].map(place).find((s) => s.length > 2) ?? "";
  }
  return { issued: possible.length === 1 ? possible[0] : "", birthPlace };
}
const LABELS = /PASSPORT|DATE|ISSUE|EXPIR|SEX|NATIONAL|SURNAME|GIVEN|AUTHORITY|PLACE|BIRTH|SIGNATURE|HOLDER/;
function place(s: string) {
  const t = s.replace(/\d.*$/, "").replace(/[^\p{L},.\-() ]/gu, " ").replace(/\s+/g, " ").replace(/^[\s,.\-()]+|[\s,\-(]+$/g, "");
  return LABELS.test(t) || !/\p{L}{3}/u.test(t) ? "" : t.replace(/(^| )\p{L}{1}(?= |$)/gu, " ").replace(/\s+/g, " ").trim().slice(0, 80);
}

const looksMrz = (s: string) => s.length >= 28 && s.length <= 56;
/** Every passport on one page. `mrz` is the text of its machine-readable lines, `text` of the whole page. */
export function findPassports(mrz: string, text = mrz): PassportRead[] {
  const rows = mrz.split("\n").map(tidy).filter(Boolean);
  // words of the page itself, without the machine-readable lines
  const words = text.toUpperCase().split("\n").filter((s) => !/[<«]{2}|\d{6}\d[MF<]\d{6}/.test(s)).join(" ").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/Đ/g, "D").split(/[^A-Z0-9]+/);
  const out: PassportRead[] = [];
  rows.forEach((row, i) => {
    if (!looksMrz(row)) return;
    const b = secondLine(row, words, dates(text.toUpperCase()).map((x) => x.day));
    if (!b || out.some((x) => x.p.passport === b.passport)) return;
    const above = [rows[i - 1], rows[i - 2]].find((s) => s && /P[A-Z<][A-Z0-9<]{3}/.test(s) && s.includes("<")) ?? "";
    const { name, sure } = nameOf(above, b.nationality, words, text.toUpperCase().split("\n").map((t) => t.replace(/[^A-Z ]+/g, " ").replace(/\s+/g, " ").trim()));
    const { good: _good, bad, ...rest } = b;
    const extra = printed(text, b.dob, b.expires);
    const p: Passport = { ...rest, name, ...extra };
    const check = new Set<keyof Passport>(bad);
    // no check digit protects these
    if (!sure) check.add("name");
    if (!p.issued) check.add("issued");
    if (!p.birthPlace) check.add("birthPlace");
    out.push({ p, check: [...check] });
  });
  return out;
}

/** Two readings of one page joined: each detail from the reading that was sure of it. */
export function joinReads(a: PassportRead[], b: PassportRead[]): PassportRead[] {
  const share = (x: string, y: string) => [...x].some((_, i) => i + 6 <= x.length && y.includes(x.slice(i, i + 6)));
  const out = [...a];
  for (const y of b) {
    const i = out.findIndex((x) => x.p.passport === y.p.passport || (x.p.expires === y.p.expires && (x.p.dob === y.p.dob || share(x.p.passport, y.p.passport))));
    if (i < 0) {
      out.push(y);
      continue;
    }
    const x = out[i],
      [main, other] = y.check.length < x.check.length ? [y, x] : [x, y];
    const p = { ...main.p },
      check = main.check.filter((k) => {
        if (other.check.includes(k) && (p[k] || !other.p[k])) return true;
        Object.assign(p, { [k]: other.p[k] });
        return other.check.includes(k);
      });
    out[i] = { p, check };
  }
  if (out.length < 2) return out;
  // with two passports on one page the upper parts can't be told apart
  return out.map((x) => ({ p: { ...x.p, issued: "", birthPlace: "" }, check: [...new Set([...x.check, "issued" as const, "birthPlace" as const])] }));
}
