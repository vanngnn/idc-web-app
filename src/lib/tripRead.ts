// Server and scripts only.
import { getDocumentProxy } from "unpdf";

/** The text of every page, rebuilt line by line from where the words sit on the page. */
export async function pdfPages(buf: Buffer): Promise<string[]> {
  const pdf = await getDocumentProxy(new Uint8Array(buf));
  const out: string[] = [];
  for (let i = 1; i <= pdf.numPages; i++) {
    const { items } = await (await pdf.getPage(i)).getTextContent();
    const words = items.flatMap((x) => ("str" in x && x.str.trim() ? [{ x: x.transform[4] as number, y: x.transform[5] as number, s: x.str }] : [])).sort((a, b) => b.y - a.y);
    const rows: { y: number; w: typeof words }[] = [];
    for (const w of words) {
      const row = rows.at(-1);
      if (row && row.y - w.y < 3) row.w.push(w);
      else rows.push({ y: w.y, w: [w] });
    }
    out.push(rows.map((r) => r.w.sort((a, b) => a.x - b.x).map((w) => w.s).join(" ").replace(/ +/g, " ")).join("\n"));
  }
  return out;
}
