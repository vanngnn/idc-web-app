import "server-only";
import { readStored } from "./storage";
import { NextResponse } from "next/server";

const INLINE = /^(application\/pdf|image\/(png|jpe?g|gif|webp)|text\/plain)/;

/** Streams a private Storage object to a user who has already passed the permission check. */
export async function serveFile(bucket: string, key: string, name: string, mime: string | null, download: boolean) {
  const buf = await readStored(bucket, key);
  if (!buf) return new NextResponse("Not found", { status: 404 });
  const type = mime || "application/octet-stream";
  const inline = !download && INLINE.test(type);
  return new NextResponse(new Uint8Array(buf), {
    headers: {
      "Content-Type": inline ? type : "application/octet-stream",
      "Content-Disposition": `${inline ? "inline" : "attachment"}; filename*=UTF-8''${encodeURIComponent(name)}`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
