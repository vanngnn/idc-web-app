import "server-only";
import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";
import { headers } from "next/headers";

/** Root of the locally synced OneDrive folder. */
export function oneDriveRoot(): string | null {
  const r = process.env.ONEDRIVE_ROOT;
  if (!r) return null;
  const abs = path.resolve(r.replace(/^~(?=$|\/)/, process.env.HOME || "~"));
  return fs.existsSync(abs) ? abs : null;
}

const tpl = (s: string | undefined, fallback: string, year: number) =>
  (s || fallback).replaceAll("{year}", String(year));

/** Paths returned by these helpers are RELATIVE to the OneDrive root. */
export const agyYearDir = (year: number) =>
  tpl(process.env.AGY_DIR_TEMPLATE, "AGY {year}", year);
export const customersYearDir = (year: number) =>
  tpl(process.env.CUSTOMERS_DIR_TEMPLATE, "OTHER SERVICES {year}", year);

/** Characters macOS/Windows/OneDrive don't accept in names. */
export function safeName(s: string) {
  return s
    .replace(/[\\/:*?"<>|]/g, "-")
    .replace(/\s+/g, " ")
    .trim();
}

export const voyageFolderName = (ref: string, vessel: string) =>
  safeName(`${ref} - ${vessel}`);
export const customerFolderName = (code: string | null, name: string) =>
  safeName(code ? `${code}. ${name}` : name);

export function agyVoyageRel(year: number, folderName: string) {
  return path.join(agyYearDir(year), folderName);
}
export function customerRel(year: number, folderName: string) {
  return path.join(customersYearDir(year), folderName);
}

/** Resolve a relative path inside the root; returns null if it escapes the root. */
export function resolveInRoot(rel: string): string | null {
  const root = oneDriveRoot();
  if (!root) return null;
  const abs = path.resolve(root, rel);
  if (abs !== root && !abs.startsWith(root + path.sep)) return null;
  return abs;
}

export function listSubdirs(rel: string): string[] {
  const abs = resolveInRoot(rel);
  if (!abs || !fs.existsSync(abs)) return [];
  return fs
    .readdirSync(abs, { withFileTypes: true })
    .filter((e) => e.isDirectory() && !e.name.startsWith("."))
    .map((e) => e.name)
    .sort((a, b) => a.localeCompare(b));
}

export type FileEntry = {
  name: string;
  isDir: boolean;
  size: number;
  mtime: Date;
};

export function listEntries(rel: string): FileEntry[] | null {
  const abs = resolveInRoot(rel);
  if (!abs || !fs.existsSync(abs) || !fs.statSync(abs).isDirectory())
    return null;
  return fs
    .readdirSync(abs, { withFileTypes: true })
    .filter((e) => !e.name.startsWith(".") && !e.name.startsWith("~$"))
    .map((e) => {
      const st = fs.statSync(path.join(abs, e.name));
      return {
        name: e.name,
        isDir: e.isDirectory(),
        size: st.size,
        mtime: st.mtime,
      };
    })
    .sort(
      (a, b) =>
        Number(b.isDir) - Number(a.isDir) || a.name.localeCompare(b.name),
    );
}

export function ensureDir(rel: string): string | null {
  const abs = resolveInRoot(rel);
  if (!abs) return null;
  fs.mkdirSync(abs, { recursive: true });
  return abs;
}

/** True when the browser is on the server machine itself (not through the tunnel). */
export async function isLocalRequest() {
  const h = await headers();
  if (h.get("cf-connecting-ip") || h.get("x-forwarded-for")) return false;
  const host = (h.get("host") || "").split(":")[0];
  return (
    host === "localhost" ||
    host === "127.0.0.1" ||
    host === "::1" ||
    host === "[::1]"
  );
}

/** Open a folder in Finder / Explorer on the server machine. */
export function openOnServer(abs: string) {
  fs.mkdirSync(abs, { recursive: true });
  const cmd =
    process.platform === "darwin"
      ? "open"
      : process.platform === "win32"
        ? "explorer"
        : "xdg-open";
  spawn(cmd, [abs], { detached: true, stdio: "ignore" }).unref();
}

/** Which part of the OneDrive tree a relative path belongs to. */
export function areaOf(rel: string): "agy" | "customers" | null {
  const norm = path.normalize(rel).replace(/^\/+/, "");
  const re = (tplStr: string | undefined, fallback: string) =>
    new RegExp(
      "^" +
        (tplStr || fallback)
          .replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
          .replace("\\{year\\}", "\\d{4}") +
        "(/|$)",
    );
  if (re(process.env.AGY_DIR_TEMPLATE, "AGY {year}").test(norm)) return "agy";
  if (
    re(process.env.CUSTOMERS_DIR_TEMPLATE, "OTHER SERVICES {year}").test(norm)
  )
    return "customers";
  return null;
}
