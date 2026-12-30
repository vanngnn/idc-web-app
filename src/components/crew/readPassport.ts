"use client";

import type { Worker } from "tesseract.js";
import { findPassports, joinReads, type PassportRead } from "@/lib/passport";

export type Found = PassportRead & { /** page of the file, from 1 */ page: number };

/*
 * Reads passports in the browser: nothing is uploaded until the crew is saved.
 * The recogniser and its language data come from this site (public/ocr).
 */
const MAX_PAGES = 20;

/** Each page or photo as a picture large enough to read. */
export async function pictures(file: File): Promise<HTMLCanvasElement[]> {
  const canvas = (w: number, h: number) => {
    const c = document.createElement("canvas");
    c.width = Math.round(w);
    c.height = Math.round(h);
    const g = c.getContext("2d", { willReadFrequently: true })!;
    g.fillStyle = "#fff";
    g.fillRect(0, 0, c.width, c.height);
    return [c, g] as const;
  };
  if (file.type !== "application/pdf") {
    const img = await createImageBitmap(file);
    const long = Math.max(img.width, img.height),
      s = Math.min(3, Math.max(2200 / long, Math.min(1, 2800 / long)));
    const [c, g] = canvas(img.width * s, img.height * s);
    g.drawImage(img, 0, 0, c.width, c.height);
    img.close();
    return [c];
  }
  const { getDocumentProxy } = await import("unpdf");
  const pdf = await getDocumentProxy(new Uint8Array(await file.arrayBuffer()));
  const out: HTMLCanvasElement[] = [];
  for (let i = 1; i <= Math.min(pdf.numPages, MAX_PAGES); i++) {
    const page = await pdf.getPage(i),
      size = page.getViewport({ scale: 1 }),
      viewport = page.getViewport({ scale: 2200 / Math.max(size.width, size.height) });
    const [c, g] = canvas(viewport.width, viewport.height);
    await page.render({ canvas: c, canvasContext: g, viewport } as Parameters<typeof page.render>[0]).promise;
    out.push(c);
  }
  return out;
}

/** The picture turned clockwise, on a canvas that still holds all of it. */
function turned(c: HTMLCanvasElement, degrees: number) {
  if (!degrees) return c;
  const o = document.createElement("canvas"),
    a = (degrees * Math.PI) / 180,
    sin = Math.abs(Math.sin(a)),
    cos = Math.abs(Math.cos(a));
  o.width = Math.round(c.width * cos + c.height * sin);
  o.height = Math.round(c.width * sin + c.height * cos);
  const g = o.getContext("2d")!;
  g.fillStyle = "#fff";
  g.fillRect(0, 0, o.width, o.height);
  g.translate(o.width / 2, o.height / 2);
  g.rotate(a);
  g.drawImage(c, -c.width / 2, -c.height / 2);
  return o;
}

/** How far the lines of print slope, in degrees: at the right angle they fall into the sharpest rows. */
function tilt(c: HTMLCanvasElement) {
  const s = 700 / Math.max(c.width, c.height),
    o = document.createElement("canvas"),
    w = (o.width = Math.round(c.width * s)),
    h = (o.height = Math.round(c.height * s)),
    g = o.getContext("2d", { willReadFrequently: true })!;
  g.imageSmoothingQuality = "high";
  g.drawImage(c, 0, 0, w, h);
  const d = g.getImageData(0, 0, w, h).data,
    grey = (x: number, y: number) => d[(y * w + x) * 4] * 0.3 + d[(y * w + x) * 4 + 1] * 0.6 + d[(y * w + x) * 4 + 2] * 0.1;
  const marks: [number, number, number][] = [];
  for (let y = 1; y < h - 1; y++)
    for (let x = 1; x < w - 1; x++) {
      const e = Math.abs(grey(x + 1, y) - grey(x - 1, y)) + Math.abs(grey(x, y + 1) - grey(x, y - 1));
      if (e > 40) marks.push([x - w / 2, y - h / 2, Math.min(e, 120)]);
    }
  const sharp = (degrees: number) => {
    const a = (degrees * Math.PI) / 180,
      sin = Math.sin(a),
      cos = Math.cos(a);
    let best = 0;
    // print may run along the picture or across it
    for (const across of [false, true]) {
      const rows = new Float64Array(2 * (w + h));
      for (const [x, y, e] of marks) rows[Math.round((across ? x * cos + y * sin : y * cos - x * sin) + w + h)] += e;
      let n = 0;
      for (let i = 1; i < rows.length; i++) n += (rows[i] - rows[i - 1]) ** 2;
      best = Math.max(best, n);
    }
    return best;
  };
  let at = 0,
    top = sharp(0) * 1.02;
  const attempt = (x: number) => {
    const n = sharp(x);
    if (n > top) [top, at] = [n, x];
  };
  for (let x = -30; x <= 30; x++) attempt(x);
  const near = at;
  for (const x of [-0.5, 0.5]) attempt(near + x);
  return at;
}

const MRZ_CHARS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789<";
type Box = { x0: number; y0: number; x1: number; y1: number };

const packed = (s: string) => s.replace(/\s/g, "");
/** Is everything the two lines hold certain? */
const settled = (found: PassportRead[]) => found.length > 0 && found.every((x) => !x.check.some((k) => k === "name" || k === "passport" || k === "dob" || k === "expires" || k === "sex"));

/** Everything written on the page: its text, how well it could be read, how far its lines slope, and the two lines if they stand out. */
async function look(w: Worker, c: HTMLCanvasElement) {
  await w.setParameters({ tessedit_char_whitelist: "", tessedit_pageseg_mode: "3" as never });
  const { data } = await w.recognize(c, {}, { text: true, blocks: true });
  const lines = (data.blocks ?? []).flatMap((b) => b.paragraphs.flatMap((p) => p.lines));
  const clear = lines.filter((x) => x.confidence > 45 && x.bbox.x1 - x.bbox.x0 > c.width / 12);
  const slopes = clear.map((x) => (Math.atan2(x.baseline.y1 - x.baseline.y0, x.baseline.x1 - x.baseline.x0) * 180) / Math.PI).sort((a, b) => a - b);
  return {
    text: data.text,
    score: clear.reduce((n, x) => n + x.confidence * packed(x.text).length, 0),
    slope: slopes[slopes.length >> 1] ?? 0,
    strips: groups(lines.filter((x) => packed(x.text).length >= 26 && (/[<«]{2}/.test(x.text) || /\d{6}.{1,2}[MF<]\d{6}/.test(packed(x.text)))).map((x) => x.bbox)),
  };
}

/** The two lines alone, enlarged, with only the characters they can hold. A page that isn't flat is read at a few angles. */
async function readStrip(w: Worker, c: HTMLCanvasElement, box: Box, text: string, found: PassportRead[]) {
  const pad = (box.y1 - box.y0) * 0.25 + 8,
    x0 = Math.max(0, box.x0 - pad * 2),
    y0 = Math.max(0, box.y0 - pad),
    wide = Math.min(c.width, box.x1 + pad * 2) - x0,
    high = Math.min(c.height, box.y1 + pad) - y0,
    s = 1700 / wide;
  await w.setParameters({ tessedit_char_whitelist: MRZ_CHARS, tessedit_pageseg_mode: "6" as never });
  for (const angle of [0, 1.5, -1.5, 0.75, -0.75]) {
    const o = document.createElement("canvas");
    o.width = 1740;
    o.height = Math.round(high * s) + 40;
    const g = o.getContext("2d")!;
    g.fillStyle = "#fff";
    g.fillRect(0, 0, o.width, o.height);
    g.filter = "grayscale(1) contrast(1.4)";
    g.translate(o.width / 2, o.height / 2);
    g.rotate((angle * Math.PI) / 180);
    g.drawImage(c, x0, y0, wide, high, -850, (-high * s) / 2, 1700, high * s);
    found = joinReads(found, findPassports((await w.recognize(o)).data.text, text));
    if (settled(found)) break;
  }
  return found;
}

/** Looks for the two lines from the bottom up, for pages where they weren't recognised as text. */
async function search(w: Worker, c: HTMLCanvasElement): Promise<Box[]> {
  await w.setParameters({ tessedit_char_whitelist: MRZ_CHARS, tessedit_pageseg_mode: "6" as never });
  const high = Math.round(c.height * 0.18);
  for (let y = c.height - high; y > -high / 2; y -= Math.round(high * 0.6)) {
    const top = Math.max(0, y),
      o = document.createElement("canvas");
    o.width = c.width;
    o.height = high;
    o.getContext("2d")!.drawImage(c, 0, -top);
    const { data } = await w.recognize(o, {}, { text: true, blocks: true });
    const lines = (data.blocks ?? []).flatMap((b) => b.paragraphs.flatMap((p) => p.lines));
    const hits = lines.filter((x) => packed(x.text).length >= 28 && (/<{3}/.test(packed(x.text)) || /\d{6}.[MF<]\d{6}/.test(packed(x.text)) || /^.{0,3}P[A-Z<].*<</.test(packed(x.text))));
    if (hits.length) return groups(hits.map(({ bbox: b }) => ({ x0: b.x0, x1: b.x1, y0: b.y0 + top, y1: b.y1 + top })));
  }
  return [];
}

async function readPage(w: Worker, page: HTMLCanvasElement): Promise<PassportRead[]> {
  const straight = turned(page, -tilt(page));
  const seen: { degrees: number; score: number }[] = [];
  // most scans are upright; the others are tried only when nothing was found
  for (const quarter of [0, 90, 270, 180]) {
    const c = turned(straight, quarter),
      x = await look(w, c);
    let found = findPassports(x.text);
    for (const box of x.strips) found = await readStrip(w, c, box, x.text, found);
    if (found.length) return found;
    seen.push({ degrees: quarter - (Math.abs(x.slope) < 20 ? x.slope : 0), score: x.score });
  }
  // the two lines didn't stand out: straightened once more by the slope of the words, then searched for them
  for (const { degrees } of seen.sort((a, b) => b.score - a.score).slice(0, 2)) {
    const c = turned(straight, degrees),
      x = await look(w, c);
    let found = findPassports(x.text);
    for (const box of x.strips.length ? x.strips : await search(w, c)) found = await readStrip(w, c, box, x.text, found);
    if (found.length) return found;
  }
  return [];
}

/** Lines that belong together: one strip per passport on the page. */
function groups(boxes: Box[]): Box[] {
  const out: Box[] = [];
  for (const b of [...boxes].sort((a, z) => a.y0 - z.y0)) {
    const last = out.at(-1);
    if (last && b.y0 - last.y1 < (b.y1 - b.y0) * 2.5 && b.x0 < last.x1 && b.x1 > last.x0) Object.assign(last, { x0: Math.min(last.x0, b.x0), y1: Math.max(last.y1, b.y1), x1: Math.max(last.x1, b.x1) });
    else out.push({ ...b });
  }
  // when only one of the two lines was recognised, take in the space of the other
  return out.map((b) => {
    const h = b.y1 - b.y0,
      w = b.x1 - b.x0;
    return h * 14 < w ? { ...b, y0: Math.max(0, b.y0 - h * 2), y1: b.y1 + h * 2 } : b;
  });
}

/** Reads the files one after the other. `done` is called with what each one holds; null when it can't be opened. */
export async function readPassports(files: File[], done: (file: File, found: Found[] | null) => void) {
  const { createWorker } = await import("tesseract.js");
  const w = await createWorker("eng", 1, {
    workerPath: "/ocr/worker.min.js",
    corePath: "/ocr/tesseract-core-simd-lstm.wasm.js",
    langPath: `${location.origin}/ocr`,
    workerBlobURL: false,
  });
  try {
    for (const file of files) {
      let pages: HTMLCanvasElement[];
      try {
        pages = await pictures(file);
      } catch {
        done(file, null);
        continue;
      }
      const found: Found[] = [];
      for (const [i, page] of pages.entries()) {
        for (const x of await readPage(w, page)) if (!found.some((y) => y.p.passport === x.p.passport)) found.push({ ...x, page: i + 1 });
        page.width = 0; // frees the picture at once
      }
      done(file, found);
    }
  } finally {
    await w.terminate();
  }
}
