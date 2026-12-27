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
async function pictures(file: File): Promise<HTMLCanvasElement[]> {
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
    const s = Math.min(3, 2200 / Math.max(img.width, img.height));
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

function turned(c: HTMLCanvasElement, quarter: number) {
  if (!quarter) return c;
  const o = document.createElement("canvas"),
    side = quarter % 2;
  o.width = side ? c.height : c.width;
  o.height = side ? c.width : c.height;
  const g = o.getContext("2d")!;
  g.translate(o.width / 2, o.height / 2);
  g.rotate((quarter * Math.PI) / 2);
  g.drawImage(c, -c.width / 2, -c.height / 2);
  return o;
}

const MRZ_CHARS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789<";
type Box = { x0: number; y0: number; x1: number; y1: number };

async function readPage(w: Worker, page: HTMLCanvasElement): Promise<PassportRead[]> {
  // most scans are upright; the others are tried only when nothing was found
  for (const quarter of [0, 1, 3, 2]) {
    const c = turned(page, quarter);
    await w.setParameters({ tessedit_char_whitelist: "", tessedit_pageseg_mode: "3" as never });
    const { data } = await w.recognize(c, {}, { text: true, blocks: true });
    const lines = (data.blocks ?? []).flatMap((b) => b.paragraphs.flatMap((p) => p.lines));
    const strips = lines.filter((x) => x.text.replace(/\s/g, "").length >= 26 && (/[<«]{2}/.test(x.text) || /\d{6}.{1,2}[MF<]\d{6}/.test(x.text.replace(/\s/g, "")))).map((x) => x.bbox);
    let best = findPassports(data.text);
    for (const box of groups(strips)) {
      // the two lines alone, enlarged, with only the characters they can hold
      const pad = (box.y1 - box.y0) * 0.25 + 8,
        x0 = Math.max(0, box.x0 - pad * 2),
        y0 = Math.max(0, box.y0 - pad),
        wide = Math.min(c.width, box.x1 + pad * 2) - x0,
        high = Math.min(c.height, box.y1 + pad) - y0,
        s = 1700 / wide;
      const o = document.createElement("canvas");
      o.width = 1740;
      o.height = Math.round(high * s) + 40;
      const g = o.getContext("2d")!;
      g.fillStyle = "#fff";
      g.fillRect(0, 0, o.width, o.height);
      g.filter = "grayscale(1) contrast(1.4)";
      g.drawImage(c, x0, y0, wide, high, 20, 20, 1700, high * s);
      await w.setParameters({ tessedit_char_whitelist: MRZ_CHARS, tessedit_pageseg_mode: "6" as never });
      best = joinReads(best, findPassports((await w.recognize(o)).data.text, data.text));
    }
    if (best.length) return best;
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
