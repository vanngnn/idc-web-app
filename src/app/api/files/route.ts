import fs from "node:fs";
import path from "node:path";
import { NextResponse, type NextRequest } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { canBrowse } from "@/lib/fileAccess";
import { resolveInRoot } from "@/lib/folders";

const TYPES: Record<string, string> = {
  ".pdf": "application/pdf",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".txt": "text/plain; charset=utf-8",
  ".xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  ".xls": "application/vnd.ms-excel",
  ".docx":
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  ".doc": "application/msword",
};

/** GET /api/files?path=<relative path of a file under ONEDRIVE_ROOT>[&download=1] */
export async function GET(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return new NextResponse("Unauthorized", { status: 401 });
  const rel = req.nextUrl.searchParams.get("path") ?? "";
  if (!canBrowse(user, rel))
    return new NextResponse("Forbidden", { status: 403 });
  const abs = resolveInRoot(rel);
  if (!abs || !fs.existsSync(abs) || !fs.statSync(abs).isFile())
    return new NextResponse("Not found", { status: 404 });

  const name = path.basename(abs);
  const type =
    TYPES[path.extname(name).toLowerCase()] ?? "application/octet-stream";
  const inline =
    req.nextUrl.searchParams.get("download") !== "1" &&
    (type.startsWith("application/pdf") ||
      type.startsWith("image/") ||
      type.startsWith("text/"));
  return new NextResponse(fs.readFileSync(abs), {
    headers: {
      "Content-Type": type,
      "Content-Disposition": `${inline ? "inline" : "attachment"}; filename*=UTF-8''${encodeURIComponent(name)}`,
      "Cache-Control": "private, no-store",
    },
  });
}
