/** Finds the details of a transfer in the text of a bank's receipt or screenshot. What isn't clearly there stays empty. */
import { NO_SLIP, type Slip } from "./reportStatus";
import { plainText } from "./vendorCosts";

const BANKS: [name: string, words: string][] = [
  ["Vietcombank", "vietcombank|vcb|ngoai thuong"], ["VietinBank", "vietinbank|vietin|icb|cong thuong"], ["BIDV", "bidv|dau tu va phat trien"], ["Agribank", "agribank|nong nghiep"], ["Techcombank", "techcombank|tcb|ky thuong"], ["MB Bank", "mb ?bank|mbbank|quan doi"], ["ACB", "acb|a chau"], ["Sacombank", "sacombank|sai gon thuong tin"], ["VPBank", "vpbank|viet nam thinh vuong"], ["TPBank", "tpbank|tien phong"], ["VIB", "vib|quoc te viet nam"], ["SHB", "shb|sai gon ?- ?ha noi"], ["HDBank", "hdbank"], ["OCB", "ocb|phuong dong"], ["MSB", "msb|hang hai"], ["Eximbank", "eximbank|xuat nhap khau"], ["SeABank", "seabank"], ["LPBank", "lpbank|lienvietpostbank|buu dien lien viet"], ["Nam A Bank", "nam a bank"], ["ABBANK", "abbank|an binh"], ["Shinhan Bank", "shinhan"], ["HSBC", "hsbc"], ["UOB", "uob"], ["Woori Bank", "woori"],
];
const bankIn = (s: string) => BANKS.find(([, w]) => new RegExp(`(^|[^a-z0-9])(${w})([^a-z0-9]|$)`).test(s))?.[0] ?? "";

const LABEL = {
  payee: "(?:ten )?(?:nguoi|don vi|tai khoan|chu tai khoan|khach hang) ?(?:thu huong|huong|nhan)(?: tien)?|ten nguoi nhan|nguoi nhan|thu huong|beneficiary(?: name)?|receiver|to",
  payer: "(?:ten )?(?:nguoi|don vi|tai khoan) ?(?:chuyen|gui|chuyen tien|tra tien)(?: tien)?|ordering customer|sender|remitter|from",
  account: "(?:so )?(?:tai khoan|tk)(?: (?:thu huong|nhan|huong|nguoi nhan|nguon|chuyen))?|account(?: no\\.?| number)?",
  payeeAccount: "(?:so )?(?:tai khoan|tk) (?:thu huong|nhan|huong|nguoi nhan|dich|den)|(?:to|beneficiary|credit) account(?: no\\.?| number)?",
  payerAccount: "(?:so )?(?:tai khoan|tk) (?:nguon|chuyen|gui|trich no|nguoi chuyen|nguoi gui)|(?:from|debit|source) account(?: no\\.?| number)?",
  bank: "ngan hang(?: (?:thu huong|nhan|huong))?|(?:beneficiary )?bank",
  payerBank: "ngan hang (?:chuyen|gui|nguon|nguoi chuyen|nguoi gui)|(?:sender|ordering|remitting) bank",
  ref: "ma (?:giao dich|tham chieu|gd|lenh)|so (?:giao dich|tham chieu|lenh|but toan)|(?:transaction|reference|trace|ref)(?: (?:id|no|number|code))?\\.?",
  content: "noi dung(?: (?:chuyen (?:khoan|tien)|giao dich|thanh toan))?|dien giai|loi nhan|description|remarks?|details of payment|message",
  amount: "so tien(?: (?:giao dich|chuyen|ghi co|ghi no))?|amount",
  date: "",
};
// the recogniser has no Vietnamese: "người" comes out as "ngudi" or "ngw&i", "số" as "s6"
for (const k of Object.keys(LABEL) as (keyof typeof LABEL)[]) LABEL[k] = LABEL[k].replace(/nguoi/g, "ng[uw]\\w{1,3}").replace(/\bso (tien|tai|tk|giao|tham|lenh|but)/g, "s\\w $1").replace(/noi dung/g, "n\\wi d\\wng").replace(/huong/g, "h\\w{2,3}ng");
const ANY = new RegExp(`^(?:${[LABEL.payee, LABEL.payer, LABEL.payeeAccount, LABEL.payerAccount, LABEL.account, LABEL.payerBank, LABEL.bank, LABEL.ref, LABEL.content, LABEL.amount].join("|")}|phi|thoi gian|ngay|trang thai|fee|time|date|status)(?:[ :.]|$)`);

/** "28.000.000", "1,250.50" or "28000000" as a number. */
function numberOf(s: string, usd: boolean) {
  if (usd) {
    const m = s.match(/^(.*?)(?:[.,](\d{2}))?$/)!;
    return Number(m[1].replace(/\D/g, "") + (m[2] ? "." + m[2] : ""));
  }
  return Number(s.replace(/[.,]\d{2}$/, "").replace(/\D/g, ""));
}

/** Both sides of the transfer are read as they are written; which one is the company is for accounting to say. */
export function readSlip(text: string): Slip {
  const out: Slip = { ...NO_SLIP };
  const lines = text.split("\n").map((x) => x.replace(/[|_~]+/g, " ").replace(/\s+/g, " ").trim()).filter(Boolean);
  // a vowel with two marks is often taken for a symbol; the length stays the same
  const plain = lines.map((x) => plainText(x).replace(/(?<=[a-z])[®©&@°¢](?=[a-z])/g, "o"));
  /** What stands after a label, on its line or the one below. */
  const after = (label: string, from = 0): [value: string, line: number] => {
    const re = new RegExp(`^\\W*(?:${label})\\b\\s*[:.]?\\s*`);
    for (let i = from; i < lines.length; i++) {
      const m = plain[i].match(re);
      if (!m) continue;
      // plain text has the same length as the original only without combining marks
      const rest = plain[i].length === lines[i].length ? lines[i].slice(m[0].length).trim() : lines[i].replace(/^[^:]*:\s*/, "").trim();
      if (rest.length > 1 && rest !== lines[i]) return [rest, i];
      if (lines[i + 1] && !ANY.test(plain[i + 1])) return [lines[i + 1], i + 1];
    }
    return ["", -1];
  };

  // amount: the one with a currency beside it, else the one after its label, else the largest grouped number
  const figures: { n: number; usd: boolean; sure: number }[] = [];
  plain.forEach((s, i) => {
    if (/^(phi|s\w du|fee|balance)\b/.test(s)) return;
    for (const m of s.matchAll(/(usd|\$|vnd)?\s*[-+]?\s*(\d{1,3}(?:[.,]\d{3})+(?:[.,]\d{2})?|\d{4,13}|\d+[.,]\d{2})\s*(vnd|vnđ|dong|usd|d\b|₫)?/g)) {
      const mark = (m[1] ?? "") + (m[3] ?? ""),
        usd = /usd|\$/.test(mark),
        n = numberOf(m[2], usd);
      if (!mark && !/[.,]/.test(m[2])) continue;
      const labelled = /s\w tien|amount/.test(s) || /^(s\w tien|amount)\W*$/.test(plain[i - 1] ?? "");
      if (n > 0) figures.push({ n, usd, sure: (mark ? 2 : 0) + (labelled ? 2 : 0) });
    }
  });
  const best = figures.sort((a, b) => b.sure - a.sure || b.n - a.n)[0];
  if (best && (best.sure || best.n >= 10_000)) [out.amount, out.currency] = [best.n, best.usd ? "USD" : "VND"];

  const all = plain.join("\n");
  for (const m of all.matchAll(/\b(\d{1,2})[/.-](\d{1,2})[/.-](20\d\d)\b|\b(20\d\d)-(\d\d)-(\d\d)\b/g)) {
    const [y, mo, d] = m[4] ? [m[4], m[5], m[6]] : [m[3], m[2].padStart(2, "0"), m[1].padStart(2, "0")],
      iso = `${y}-${mo}-${d}`;
    if (!Number.isNaN(Date.parse(iso)) && new Date(iso).toISOString().startsWith(iso)) {
      out.date = iso;
      break;
    }
  }
  const time = all.match(/\b([01]?\d|2[0-3])[:h]([0-5]\d)(?::([0-5]\d))?\b/);
  if (time) out.time = `${time[1].padStart(2, "0")}:${time[2]}${time[3] ? ":" + time[3] : ""}`;

  const person = (label: string): [name: string, line: number] => {
    const [x, i] = after(label);
    return i >= 0 && /\p{L}{2}/u.test(x) && !/^\W*\d[\d\s]{5,}/.test(x) ? [x.replace(/\s*[-–(]?\s*\d{6,}.*$/, "").slice(0, 200), i] : ["", -1];
  };
  const [payee, payeeAt] = person(LABEL.payee),
    [payer, payerAt] = person(LABEL.payer);
  Object.assign(out, { payee, payer });
  // a side's bank and account stand under its name, before the other side starts
  const under = (at: number, other: number): [number, number] => (at < 0 ? [0, 0] : [at, Math.min(plain.length, other > at ? other : at + 6)]);
  const digits = (s: string) => (s.match(/(?:[\dx*•.]{2,}\s?)*[x*•.]{2,}\s?(\d{3,4})\b/)?.[1] ?? s.match(/\b\d[\d ]{6,18}\d\b/)?.[0] ?? s.match(/^\W[^\s\d]{0,6}(\d{4})$/)?.[1] ?? "").replace(/\D/g, "").slice(-4);
  const account = (label: string, [from, to]: [number, number]) => {
    const own = digits(after(label)[0]);
    if (own) return own;
    for (let i = from; i < to; i++) if (/[x*•.]{2,}\s?\d{3,4}\b/.test(plain[i]) || new RegExp(`(${LABEL.account})`).test(plain[i] + " " + (plain[i - 1] ?? ""))) { const n = digits(plain[i]); if (n) return n; }
    return "";
  };
  const bankUnder = ([from, to]: [number, number]) => plain.slice(from, to).map(bankIn).find(Boolean) ?? "";
  const [there, here] = [under(payeeAt, payerAt), under(payerAt, payeeAt)];
  out.payeeAccount = account(LABEL.payeeAccount, there);
  out.payerAccount = account(LABEL.payerAccount, here);
  out.payerBank = bankIn(plainText(after(LABEL.payerBank)[0])) || bankUnder(here);
  out.payeeBank = bankUnder(there) || bankIn(plainText(after(LABEL.bank)[0]));
  // the app or letterhead belongs to the bank of whoever's receipt it is: the payer's, unless only the payer is named
  const head = plain.slice(0, 4).map(bankIn).find(Boolean) ?? "";
  if (head && payee && !out.payerBank) out.payerBank = head;
  else if (head && payer && !payee && !out.payeeBank) out.payeeBank = head;
  const [ref] = after(LABEL.ref);
  out.bankRef = ref.match(/[A-Z0-9][A-Z0-9./-]{3,}/i)?.[0] ?? all.match(/#\s?([a-z0-9]{3,})/)?.[1]?.toUpperCase() ?? "";
  if (!/\d/.test(out.bankRef)) out.bankRef = "";
  out.content = after(LABEL.content)[0].slice(0, 300);
  return out;
}
