/**
 * One-time copy of the old local app (SQLite file + uploaded files) into Supabase.
 *
 *   npm run db:migrate          # create the tables first
 *   npm run supabase:copy       # then copy everything (reads data/idc.db)
 *   npm run supabase:copy -- path/to/other.db
 *
 * • every table and row, with the same ids, references and creation dates
 * • every user gets a Supabase Auth sign-in with their CURRENT password (the bcrypt
 *   hash is imported, so nobody has to choose a new one)
 * • receipts and job document files are uploaded to the private Storage buckets
 *
 * It refuses to run if the Supabase database already has users, so it can't create
 * duplicates. The local file is only read, never changed.
 */
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import Database from "better-sqlite3";
import { getTableColumns, getTableName, sql, type Table } from "drizzle-orm";
import { db, t } from "../src/db";
import * as schema from "../src/db/schema";
import { createAuthUser } from "../src/lib/authUsers";
import { supabaseAdmin } from "../src/lib/supabase/admin";
import { BUCKETS, ensureBuckets, jobFileKey, receiptKey } from "../src/lib/storage";

const file = path.resolve(process.argv[2] || path.join("data", "idc.db"));
const dataDir = path.dirname(file);

// parents before children, so every foreign key already exists when a row arrives
const ORDER: Table[] = [
  schema.departments,
  schema.users,
  schema.departmentAccess,
  schema.customers,
  schema.customerTrips,
  schema.agencyCalls,
  schema.jobs,
  schema.tasks,
  schema.taskViewers,
  schema.auditLogs,
  schema.records,
  schema.staff,
  schema.preferences,
  schema.advances,
  schema.reimbursements,
  schema.expenses,
  schema.expenseAllocations,
  schema.expenseFiles,
  schema.jobFiles,
];

/** SQLite stored dates as Unix seconds (audit log: milliseconds) and booleans as 0/1. */
function convert(columnType: string, v: unknown) {
  if (v === null || v === undefined) return null;
  switch (columnType) {
    case "PgTimestamp": {
      const n = Number(v);
      if (Number.isFinite(n)) return new Date(n > 1e11 ? n : n * 1000);
      return new Date(String(v));
    }
    case "PgBoolean":
      return Boolean(Number(v));
    case "PgInteger":
    case "PgBigInt53":
    case "PgDoublePrecision":
      return Number(v);
    default:
      return typeof v === "string" ? v : String(v);
  }
}

const ascii = (s: string) =>
  s.normalize("NFD").replace(/[^\x20-\x7e]/g, "").replace(/\s+/g, "_") || "file";

async function main() {
  if (!fs.existsSync(file)) throw new Error(`Local database not found: ${file}`);
  const lite = new Database(file, { readonly: true, fileMustExist: true });
  const liteTables = new Set(
    (lite.prepare("select name from sqlite_master where type='table'").all() as { name: string }[]).map((r) => r.name),
  );

  const [{ n }] = await db.select({ n: sql<number>`count(*)::int` }).from(t.users);
  if (n > 0) {
    throw new Error(
      `Supabase already has ${n} user(s). The copy only runs into an empty database, so nothing is duplicated.\n` +
        "If an earlier copy stopped half-way, empty the tables in Supabase (Table Editor) and run it again.",
    );
  }
  await ensureBuckets();

  // ── 1. rows ────────────────────────────────────────────────────────────────
  const counts: string[] = [];
  const jobFileRenames: { id: string; from: string; to: string; code: string; folder: string }[] = [];
  const jobCodes = new Map<string, string>();
  const usersToLink: { id: string; username: string; hash: string | null }[] = [];

  await db.transaction(async (tx) => {
    for (const table of ORDER) {
      const name = getTableName(table);
      if (!liteTables.has(name)) continue;
      const cols = Object.entries(getTableColumns(table));
      const rows = lite.prepare(`select * from "${name}"`).all() as Record<string, unknown>[];
      const values = rows.map((r) => {
        const out: Record<string, unknown> = {};
        for (const [prop, col] of cols) if (col.name in r) out[prop] = convert(col.columnType, r[col.name]);
        return out;
      });
      if (name === "users")
        for (const u of values) {
          usersToLink.push({ id: String(u.id), username: String(u.username), hash: (u.passwordHash as string) ?? null });
          u.authId = null;
        }
      if (name === "jobs") for (const j of values) jobCodes.set(String(j.id), String(j.code));
      if (name === "job_files")
        for (const f of values) {
          const to = ascii(String(f.storedName));
          jobFileRenames.push({ id: String(f.id), from: String(f.storedName), to, code: jobCodes.get(String(f.jobId)) ?? "", folder: String(f.folder) });
          f.storedName = to;
        }
      for (let i = 0; i < values.length; i += 500)
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        await tx.insert(table as any).values(values.slice(i, i + 500) as any);
      counts.push(`${name}: ${values.length}`);
    }
  });
  console.log("✓ copied rows\n  " + counts.join("\n  "));

  // ── 2. sign-ins (Supabase Auth) ────────────────────────────────────────────
  let withPassword = 0;
  const noPassword: string[] = [];
  for (const u of usersToLink) {
    const secret = u.hash ? { bcryptHash: u.hash } : crypto.randomBytes(18).toString("base64url") + "a1";
    const authId = await createAuthUser(u.username, secret);
    await db.update(t.users).set({ authId, passwordHash: null }).where(sql`${t.users.id} = ${u.id}`);
    if (u.hash) withPassword++;
    else noPassword.push(u.username);
  }
  console.log(`✓ ${usersToLink.length} sign-ins created (${withPassword} keep their current password)`);
  if (noPassword.length)
    console.log(`  ! no password on file for: ${noPassword.join(", ")} — set one with npm run reset-password -- <username> <password>`);

  // ── 3. files ───────────────────────────────────────────────────────────────
  const storage = supabaseAdmin().storage;
  const missing: string[] = [];
  let uploaded = 0;
  const upload = async (bucket: string, key: string, local: string, mime: string | null) => {
    if (!fs.existsSync(local)) return missing.push(path.relative(dataDir, local));
    const { error } = await storage.from(bucket).upload(key, fs.readFileSync(local), {
      contentType: mime || "application/octet-stream",
      upsert: true,
    });
    if (error) throw new Error(`Upload failed for ${local}: ${error.message}`);
    uploaded++;
  };
  const receipts = await db.select().from(t.expenseFiles);
  const seen = new Set<string>();
  for (const r of receipts) {
    const key = receiptKey(r.sha256, r.fileName);
    if (seen.has(key)) continue;
    seen.add(key);
    await upload(BUCKETS.receipts, key, path.join(dataDir, "receipts", key), r.mime);
  }
  const jobFiles = await db.select().from(t.jobFiles);
  for (const f of jobFileRenames) {
    const row = jobFiles.find((x) => x.id === f.id);
    const local = path.join(dataDir, "job-files", f.code.replace(/[^A-Za-z0-9-]/g, "_"), f.folder.replace(/[^a-z0-9-]/gi, "_"), f.from);
    await upload(BUCKETS.jobFiles, jobFileKey(f.code, f.folder, f.to), local, row?.mime ?? null);
  }
  console.log(`✓ ${uploaded} file(s) uploaded to Storage`);
  if (missing.length) console.log(`  ! ${missing.length} file(s) listed in the database were not found on disk:\n    ${missing.join("\n    ")}`);
  lite.close();
  console.log("\nDone. Your local data/idc.db is unchanged and can be kept as a backup.");
}

main().then(() => process.exit(0), (e) => { console.error("✗ " + (e instanceof Error ? e.message : e)); process.exit(1); });
