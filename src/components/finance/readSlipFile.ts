"use client";

import { readSlip } from "@/lib/bankSlip";
import { NO_SLIP, type Slip } from "@/lib/reportStatus";
import { pictures } from "../crew/readPassport";

/** Fingerprint of a picture: whether each spot is brighter than the one beside it, on an 9 × 8 copy. Survives resizing and saving again. */
function hashOf(page: HTMLCanvasElement) {
  const c = document.createElement("canvas");
  [c.width, c.height] = [9, 8];
  const g = c.getContext("2d", { willReadFrequently: true })!;
  g.imageSmoothingQuality = "high";
  g.drawImage(page, 0, 0, 9, 8);
  const { data } = g.getImageData(0, 0, 9, 8),
    light = (x: number, y: number) => { const i = (y * 9 + x) * 4; return data[i] * 0.3 + data[i + 1] * 0.59 + data[i + 2] * 0.11; };
  let bits = "";
  for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) bits += light(x, y) > light(x + 1, y) ? "1" : "0";
  return BigInt("0b" + bits).toString(16).padStart(16, "0");
}

/** Reads a transfer's receipt in the browser, with the recogniser kept in public/ocr. Everything it isn't sure of stays empty. */
export async function readSlipFile(file: File): Promise<{ slip: Slip; hash: string }> {
  if (file.type === "application/pdf") {
    const { extractText, getDocumentProxy } = await import("unpdf");
    const { text } = await extractText(await getDocumentProxy(new Uint8Array(await file.arrayBuffer())), { mergePages: false });
    const all = text.join("\n");
    if (/\d{4}/.test(all)) return { slip: readSlip(all), hash: "" };
  }
  const [page] = await pictures(file);
  if (!page) return { slip: NO_SLIP, hash: "" };
  const hash = hashOf(page);
  const { createWorker } = await import("tesseract.js");
  const w = await createWorker("eng", 1, { workerPath: "/ocr/worker.min.js", corePath: "/ocr/tesseract-core-simd-lstm.wasm.js", langPath: `${location.origin}/ocr`, workerBlobURL: false });
  try {
    const { data } = await w.recognize(page);
    return { slip: /\d{4}/.test(data.text) ? readSlip(data.text) : NO_SLIP, hash };
  } finally {
    page.width = 0;
    await w.terminate();
  }
}
