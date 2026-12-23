import "server-only";
import fs from "node:fs";
import { NextResponse } from "next/server";

const INLINE = /^(application\/pdf|image\/(png|jpe?g|gif|webp)|text\/plain)/;

export function serveFile(file: string, name: string, mime: string | null, download: boolean) {
  if (!fs.existsSync(file)) return new NextResponse("Not found", { status: 404 });
  const type = mime || "application/octet-stream";
  const inline = !download && INLINE.test(type);
  return new NextResponse(fs.readFileSync(file), {
    headers: {
      "Content-Type": inline ? type : "application/octet-stream",
      "Content-Disposition": `${inline ? "inline" : "attachment"}; filename*=UTF-8''${encodeURIComponent(name)}`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
