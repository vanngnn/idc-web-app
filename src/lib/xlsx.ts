/** Writes a small one-sheet .xlsx (an uncompressed zip of XML parts), so no library is needed. */
import { inflateRawSync } from "node:zlib";

const TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc32 = (b: Buffer) => {
  let c = 0xffffffff;
  for (const x of b) c = TABLE[(c ^ x) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};
const esc = (s: string) => s.replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g, "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
const column = (i: number): string => (i >= 26 ? column(Math.floor(i / 26) - 1) : "") + String.fromCharCode(65 + (i % 26));

/** `bold`: rows in bold, from 0. A cell can be a link with the text to show. */
export function xlsx(sheet: string, rows: (string | number | { href: string; text: string })[][], widths: number[], bold: number[] = [0]): Buffer {
  const quoted = (s: string) => esc(`"${s.replace(/"/g, '""')}"`);
  const ns = "http://schemas.openxmlformats.org";
  const head = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
  const cells = rows
    .map(
      (r, y) =>
        `<row r="${y + 1}">${r
          .map((v, x) => {
            const at = `r="${column(x)}${y + 1}"${bold.includes(y) ? ' s="1"' : ""}`;
            if (typeof v === "object") return `<c ${at} t="str"><f>HYPERLINK(${quoted(v.href)},${quoted(v.text)})</f><v>${esc(v.text)}</v></c>`;
            return typeof v === "number" ? `<c ${at}><v>${v}</v></c>` : `<c ${at} t="inlineStr"><is><t xml:space="preserve">${esc(v)}</t></is></c>`;
          })
          .join("")}</row>`,
    )
    .join("");
  const parts: [string, string][] = [
    ["[Content_Types].xml", `<Types xmlns="${ns}/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>`],
    ["_rels/.rels", `<Relationships xmlns="${ns}/package/2006/relationships"><Relationship Id="rId1" Type="${ns}/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
    ["xl/workbook.xml", `<workbook xmlns="${ns}/spreadsheetml/2006/main" xmlns:r="${ns}/officeDocument/2006/relationships"><sheets><sheet name="${esc(sheet)}" sheetId="1" r:id="rId1"/></sheets></workbook>`],
    ["xl/_rels/workbook.xml.rels", `<Relationships xmlns="${ns}/package/2006/relationships"><Relationship Id="rId1" Type="${ns}/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="${ns}/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`],
    ["xl/styles.xml", `<styleSheet xmlns="${ns}/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="2"><xf xfId="0"/><xf xfId="0" fontId="1" applyFont="1"/></cellXfs></styleSheet>`],
    ["xl/worksheets/sheet1.xml", `<worksheet xmlns="${ns}/spreadsheetml/2006/main"><cols>${widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join("")}</cols><sheetData>${cells}</sheetData></worksheet>`],
  ];
  const body: Buffer[] = [],
    index: Buffer[] = [];
  let at = 0;
  for (const [name, xml] of parts) {
    const n = Buffer.from(name),
      data = Buffer.from(head + xml);
    const common = Buffer.alloc(26);
    common.writeUInt16LE(20, 0); // version, flags 0, method 0 (stored)
    common.writeUInt16LE(0x21, 8); // 1980-01-01
    common.writeUInt32LE(crc32(data), 10);
    common.writeUInt32LE(data.length, 14);
    common.writeUInt32LE(data.length, 18);
    common.writeUInt16LE(n.length, 22);
    body.push(Buffer.from("PK\x03\x04", "latin1"), common, n, data);
    const tail = Buffer.alloc(14);
    tail.writeUInt32LE(at, 10);
    index.push(Buffer.from("PK\x01\x02\x14\x00", "latin1"), common, tail.subarray(0, 14), n);
    at += 30 + n.length + data.length;
  }
  const dir = Buffer.concat(index),
    end = Buffer.alloc(18);
  end.writeUInt16LE(parts.length, 4);
  end.writeUInt16LE(parts.length, 6);
  end.writeUInt32LE(dir.length, 8);
  end.writeUInt32LE(at, 12);
  return Buffer.concat([...body, dir, Buffer.from("PK\x05\x06", "latin1"), end]);
}

const unescape = (s: string) =>
  s.replace(/&(?:#x([0-9a-f]+)|#(\d+)|(\w+));/gi, (all, hex, dec, name) => {
    const code = hex ? parseInt(hex, 16) : dec ? Number(dec) : 0;
    if (code) return code <= 0x10ffff ? String.fromCodePoint(code) : "";
    return ({ amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" } as Record<string, string>)[name] ?? all;
  });
/** Text of a string item, without phonetic hints. */
const textOf = (xml: string) => [...xml.replace(/<rPh[\s\S]*?<\/rPh>/g, "").matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)].map((m) => unescape(m[1])).join("");

/** Cell texts of the first sheet of an .xlsx file. Throws when it isn't one. */
export function readXlsx(file: Buffer): string[][] {
  let end = -1;
  for (let i = file.length - 22; i >= 0 && i > file.length - 66000; i--)
    if (file.readUInt32LE(i) === 0x06054b50) {
      end = i;
      break;
    }
  if (end < 0) throw new Error("not a zip file");
  const parts = new Map<string, () => string>();
  let at = file.readUInt32LE(end + 16);
  for (let n = file.readUInt16LE(end + 10); n > 0; n--) {
    if (file.readUInt32LE(at) !== 0x02014b50) throw new Error("damaged zip file");
    const method = file.readUInt16LE(at + 10),
      size = file.readUInt32LE(at + 20),
      nameLen = file.readUInt16LE(at + 28),
      local = file.readUInt32LE(at + 42);
    parts.set(file.toString("utf8", at + 46, at + 46 + nameLen), () => {
      const start = local + 30 + file.readUInt16LE(local + 26) + file.readUInt16LE(local + 28);
      const data = file.subarray(start, start + size);
      // the limit stops a small file from unpacking into gigabytes
      return (method === 0 ? data : inflateRawSync(data, { maxOutputLength: 60 * 1024 * 1024 })).toString("utf8");
    });
    at += 46 + nameLen + file.readUInt16LE(at + 30) + file.readUInt16LE(at + 32);
  }
  const attr = (tag: string, name: string) => tag.match(new RegExp(`\\s${name}="([^"]*)"`))?.[1] ?? "";
  const tags = (xml: string, name: string) => xml.match(new RegExp(`<(?:\\w+:)?${name}\\s[^>]*>`, "g")) ?? [];
  const book = parts.get("xl/workbook.xml")?.() ?? "";
  const rel = attr(tags(book, "sheet")[0] ?? "", "r:id");
  const target = attr(tags(parts.get("xl/_rels/workbook.xml.rels")?.() ?? "", "Relationship").find((x) => attr(x, "Id") === rel) ?? "", "Target");
  const sheet = parts.get(target.startsWith("/") ? target.slice(1) : "xl/" + target)?.();
  if (!sheet) throw new Error("no sheet");
  const shared = [...(parts.get("xl/sharedStrings.xml")?.() ?? "").matchAll(/<si>([\s\S]*?)<\/si>/g)].map((m) => textOf(m[1]));
  const rows: string[][] = [];
  for (const [, attrs, body] of sheet.matchAll(/<row((?:\s[^>]*?)?)(?:\/>|>([\s\S]*?)<\/row>)/g)) {
    const row: string[] = [];
    for (const [, head, inner = ""] of (body ?? "").matchAll(/<c((?:\s[^>]*?)?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const letters = attr(head, "r").replace(/\d/g, "");
      const x = letters ? [...letters].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0) - 1 : row.length;
      if (x > 200) continue;
      const type = attr(head, "t"),
        v = unescape(inner.match(/<v(?:\s[^>]*)?>([\s\S]*?)<\/v>/)?.[1] ?? "");
      row[x] = type === "s" ? (shared[Number(v)] ?? "") : type === "inlineStr" ? textOf(inner) : type === "e" ? "" : !type && /e/i.test(v) ? String(Number(v)) : v;
    }
    // blank rows are left out of the file, but row numbers should match what Excel shows
    const y = Number(attr(attrs, "r")) - 1;
    if (y > rows.length && y < 100000) while (rows.length < y) rows.push([]);
    rows.push(Array.from(row, (x) => (x ?? "").trim()));
  }
  return rows;
}
