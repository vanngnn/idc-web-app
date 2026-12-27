// Server and scripts only (uses the service-role key).
import crypto from "node:crypto";
import path from "node:path";
import { supabaseAdmin } from "./supabase/admin";

/**
 * Private Supabase Storage buckets. Files are only ever read through the app's own
 * /api/receipts and /api/job-files routes, which check permissions first.
 *   receipts   <sha256><ext>                 (one copy per file content)
 *   job-files  <JOB CODE>/<folder>/<stored>  (one folder set per job)
 */
export const BUCKETS = { receipts: "receipts", jobFiles: "job-files" } as const;

/** Folder (inside the voyage's ref) that holds Trip Account PDFs in the job-files bucket. */
export const TRIP_ACCOUNT_FOLDER = "trip-account";
/** Folder with the invoices and receipts a Trip Account is made from. */
export const TRIP_DOCS_FOLDER = "trip-docs";

export const safeExt = (name: string) => {
  const ext = path.extname(name).toLowerCase();
  return /^\.[a-z0-9]{1,6}$/.test(ext) ? ext : "";
};
export const receiptKey = (sha256: string, name: string) => sha256 + safeExt(name);
export const jobFileKey = (code: string, folder: string, stored: string) =>
  `${code.replace(/[^A-Za-z0-9-]/g, "_")}/${folder.replace(/[^a-z0-9-]/gi, "_")}/${stored}`;

async function put(bucket: string, key: string, buf: Buffer, mime?: string | null, upsert = false) {
  const { error } = await supabaseAdmin()
    .storage.from(bucket)
    .upload(key, buf, { contentType: mime || "application/octet-stream", upsert });
  // the same receipt content is stored once: "already exists" is fine
  if (error && !/exists|duplicate/i.test(error.message)) throw new Error(`Storage upload failed: ${error.message}`);
}

export async function storeReceipt(buf: Buffer, name: string, mime?: string | null) {
  const sha256 = crypto.createHash("sha256").update(buf).digest("hex");
  await put(BUCKETS.receipts, receiptKey(sha256, name), buf, mime);
  return { sha256 };
}

export async function storeJobFile(code: string, folder: string, buf: Buffer, name: string, mime?: string | null) {
  const clean = name.replace(/[\\/:*?"<>|]/g, "-").trim() || "file";
  // Storage keys must be plain ASCII; the original name is kept in the database
  const asciiName = clean.normalize("NFD").replace(/[^\x20-\x7e]/g, "").replace(/\s+/g, "_") || "file";
  const stored = `${Date.now()}-${crypto.randomBytes(3).toString("hex")}-${asciiName}`;
  await put(BUCKETS.jobFiles, jobFileKey(code, folder, stored), buf, mime);
  return stored;
}

/** File bytes, or null when the object does not exist. */
export async function readStored(bucket: string, key: string): Promise<Buffer | null> {
  const { data, error } = await supabaseAdmin().storage.from(bucket).download(key);
  if (error || !data) return null;
  return Buffer.from(await data.arrayBuffer());
}

/** Create the private buckets if they are missing (used by the setup script too). */
export async function ensureBuckets() {
  const sb = supabaseAdmin();
  const { data } = await sb.storage.listBuckets();
  for (const name of Object.values(BUCKETS)) {
    if (data?.some((b) => b.name === name)) continue;
    const { error } = await sb.storage.createBucket(name, { public: false, fileSizeLimit: "25MB" });
    if (error && !/exists/i.test(error.message)) throw new Error(`Could not create bucket ${name}: ${error.message}`);
  }
}
