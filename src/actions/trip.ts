"use server";

import crypto from "node:crypto";
import { and, eq, isNull } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { PDFDocument } from "pdf-lib";
import { db, t, one } from "@/db";
import { balanceBefore } from "@/lib/accountsServer";
import { audit } from "@/lib/audit";
import { canEditJobDept, requireUser } from "@/lib/auth";
import { INVOICE_FOLDER } from "@/lib/crew";
import { canApproveFinance } from "@/lib/financeServer";
import { getT } from "@/lib/i18n-server";
import { BUCKETS, TRIP_ACCOUNT_FOLDER, TRIP_DOCS_FOLDER, jobFileKey, readStored, storeJobFile } from "@/lib/storage";
import { CREW_RULES, DEFAULT_RULES, SECTIONS, bankReady, blankLine, fileUsed, isCounted, placeLines, tripProblems, tripTotals, show, type Currency, type Remittance, type TripBalance, type Section, type TripBank, type TripData, type TripLine, type TripRule, type TripStatus } from "@/lib/trip";
import { pagesToLines } from "@/lib/tripParse";
import { buildTripPdf } from "@/lib/tripPdf";
import { pdfPages } from "@/lib/tripRead";
import { loadBank, loadRules, loadTripRates, openTrip, storeBank, storeRules, storeTripRates, tripFiles } from "@/lib/tripServer";

export type TripResult = { ok: true; rev: number; status: TripStatus; data: TripData; note?: string } | { ok?: false; error: string };
type Open = Exclude<Awaited<ReturnType<typeof openTrip>>, null | "missing">;
type L = (vi: string, en: string) => string;

const MAX = 25 * 1024 * 1024;
const newId = () => crypto.randomBytes(6).toString("hex");
class Refused extends Error {}
/** Someone else saved first. */
class Conflict extends Refused {}
/** The very same file is already there, so the second one was not kept. */
class Twice extends Refused {}

/** Opens the Trip Account, checks nobody saved it in the meantime, and turns refusals into messages. */
async function run(jobId: string, rev: number, work: (o: Open, l: L, u: Awaited<ReturnType<typeof requireUser>>) => Promise<TripResult>): Promise<TripResult> {
  const u = await requireUser();
  const { lang } = await getT();
  const l: L = (vi, en) => (lang === "vi" ? vi : en);
  try {
    const o = await openTrip(u, jobId);
    if (o === "missing") throw new Refused(l("Chưa tạo bảng dữ liệu Trip Account", "The Trip Account table hasn't been created yet"));
    if (!o) throw new Refused(l("Không tìm thấy hồ sơ hoặc bạn không có quyền xem", "Job not found, or you can't view it"));
    if (o.rev !== rev) throw new Refused(conflict(l));
    return await work(o, l, u);
  } catch (e) {
    if (e instanceof Refused) return { error: e.message };
    throw e;
  }
}
const conflict = (l: L) => l("Người khác vừa sửa Trip Account này. Tải lại trang rồi thử lại.", "Someone else just changed this Trip Account. Reload the page and try again.");

/** Writes only when the revision is still the one that was read. */
async function store(o: Open, l: L, data: TripData, status: TripStatus, preparedById?: string): Promise<TripResult> {
  const json = JSON.stringify(data);
  const rows = o.row
    ? await db
        .update(t.tripAccounts)
        .set({ data: json, status, rev: o.rev + 1, updatedAt: new Date(), ...(preparedById ? { preparedById } : {}) })
        .where(and(eq(t.tripAccounts.jobId, o.j.id), eq(t.tripAccounts.rev, o.rev)))
        .returning({ rev: t.tripAccounts.rev })
    : await db.insert(t.tripAccounts).values({ jobId: o.j.id, data: json, status, rev: 1, preparedById }).onConflictDoNothing().returning({ rev: t.tripAccounts.rev });
  if (!rows[0]) throw new Conflict(conflict(l));
  return { ok: true, rev: rows[0].rev, status, data };
}
function editable(o: Open, l: L) {
  if (!o.canEdit) throw new Refused(l("Bạn không có quyền sửa hồ sơ này", "You can't edit this job"));
  if (o.status !== "DRAFT") throw new Refused(l("Trip Account đã gửi duyệt. Mở lại để sửa.", "This Trip Account was sent for approval. Reopen it to edit."));
}

// ───────── files ─────────

/** The chosen PDF or photo as a PDF that can be joined into the final one, with the text of each page. */
async function readUpload(o: Open, l: L, fd: FormData) {
  const file = fd.get("file");
  if (!(file instanceof File) || !file.size) throw new Refused(l("Chưa chọn tệp", "No file chosen"));
  if (file.size > MAX) throw new Refused(l(`${file.name} lớn hơn 25 MB`, `${file.name} is over 25 MB`));
  return readBytes(o, l, file.name, Buffer.from(await file.arrayBuffer()));
}
async function readBytes(o: Open, l: L, fileName: string, buf: Buffer) {
  const sha = crypto.createHash("sha256").update(buf).digest("hex");
  const same = o.data.files.find((f) => f.sha === sha);
  if (same) throw new Refused(l(`${fileName} đã được tải lên rồi (${same.name})`, `${fileName} is already uploaded (${same.name})`));

  let name = fileName.normalize("NFC");
  const png = buf.subarray(0, 4).toString("hex") === "89504e47",
    jpg = buf.subarray(0, 2).toString("hex") === "ffd8";
  let texts: string[];
  try {
    if (png || jpg) {
      // a photographed receipt becomes one A4 page
      const doc = await PDFDocument.create(),
        img = await (png ? doc.embedPng(buf) : doc.embedJpg(buf)),
        s = Math.min(555 / img.width, 802 / img.height);
      doc.addPage([595, 842]).drawImage(img, { x: (595 - img.width * s) / 2, y: 822 - img.height * s, width: img.width * s, height: img.height * s });
      buf = Buffer.from(await doc.save());
      name = name.replace(/\.[^.]+$/, "") + ".pdf";
    } else await PDFDocument.load(buf); // refuses protected files, which can't be joined into the final PDF
    texts = await pdfPages(buf);
  } catch {
    throw new Refused(l(`Không mở được ${fileName}. Tệp phải là PDF không đặt mật khẩu, hoặc ảnh JPG/PNG.`, `Can't open ${fileName}. It must be a PDF without a password, or a JPG/PNG photo.`));
  }

  return { buf, name, texts, sha };
}

/** Stores one PDF or photo and adds the documents found in it. */
export async function uploadTripFile(jobId: string, rev: number, fd: FormData): Promise<TripResult> {
  return run(jobId, rev, async (o, l, u) => {
    editable(o, l);
    const { buf, name, texts, sha } = await readUpload(o, l, fd);
    const [rules, rates] = await Promise.all([loadRules(), loadTripRates()]);
    const stored = await storeJobFile(o.j.code, TRIP_DOCS_FOLDER, buf, name, "application/pdf");
    const saved = await db.transaction(async () => {
      const row = await one(db.insert(t.jobFiles).values({ jobId, folder: TRIP_DOCS_FOLDER, fileName: name, storedName: stored, mime: "application/pdf", size: buf.length, uploadedById: u.id }).returning({ id: t.jobFiles.id }));
      const { lines, covers } = pagesToLines(texts, { fileId: row.id, fileName: name, job: o.job, rules, rates, newId });
      const d: TripData = {
        ...o.data,
        files: [...o.data.files, { id: row.id, name, pages: texts.length, sha }],
        covers: [...o.data.covers, ...covers.map((page) => ({ fileId: row.id, page }))],
        lines: placeLines(o.data.lines, lines, rules),
      };
      d.agencyVoucher ||= lines.find((x) => x.section === "AGENCY")?.voucher ?? "";
      const r = await store(o, l, d, "DRAFT");
      await audit(u.id, "trip.upload", "Job", `${o.j.code} / ${name}: ${lines.length} chứng từ`, jobId);
      return r;
    });
    revalidatePath(`/jobs/${jobId}`);
    return saved;
  });
}

export async function removeTripFile(jobId: string, rev: number, fileId: string): Promise<TripResult> {
  return run(jobId, rev, async (o, l, u) => {
    editable(o, l);
    const file = o.data.files.find((f) => f.id === fileId);
    if (!file) throw new Refused(l("Không tìm thấy tệp", "File not found"));
    const r = await db.transaction(async () => {
      const saved = await store(o, l, withoutFile(o.data, fileId), "DRAFT");
      await binFile(jobId, fileId, u.id);
      await audit(u.id, "trip.remove", "Job", `${o.j.code} / ${file.name}`, jobId);
      return saved;
    });
    revalidatePath(`/jobs/${jobId}`);
    return r;
  });
}

/** The Trip Account without one file and what was read from it; a hand-typed line only loses its receipt. */
const withoutFile = (d: TripData, fileId: string): TripData => ({
  ...d,
  files: d.files.filter((f) => f.id !== fileId),
  covers: d.covers.filter((x) => x.fileId !== fileId),
  lines: d.lines.filter((x) => x.manual || x.fileId !== fileId).map((x) => (x.fileId === fileId ? { ...x, fileId: "", pages: [], checked: false } : x)),
  receipts: Object.fromEntries(Object.entries(d.receipts ?? {}).filter(([, id]) => id !== fileId)),
});

const binFile = (jobId: string, fileId: string, userId: string) =>
  db.update(t.jobFiles).set({ deletedAt: new Date(), deletedById: userId }).where(and(eq(t.jobFiles.id, fileId), eq(t.jobFiles.jobId, jobId), isNull(t.jobFiles.deletedAt)));

/** Takes a file off the list once nothing refers to it any more. */
function tidy(d: TripData, fileId: string | undefined): { data: TripData; gone: string } {
  if (!fileId || fileUsed(d, fileId)) return { data: d, gone: "" };
  return { data: { ...d, files: d.files.filter((f) => f.id !== fileId), covers: d.covers.filter((c) => c.fileId !== fileId) }, gone: fileId };
}

// ───────── invoices of a crew change ─────────

type Done = { ok?: boolean; error?: string; /** the file was not kept */ dropped?: boolean };
/** Runs `work` on one invoice of a crew change, with the voyage's Trip Account when there is one; tries again when someone else saved in between. */
async function crewInvoice(crewId: string, fileId: string, work: (x: { cc: typeof t.jobs.$inferSelect; file: typeof t.jobFiles.$inferSelect; o: Open | null; l: L; userId: string }) => Promise<void>): Promise<Done> {
  const u = await requireUser();
  const { lang } = await getT();
  const l: L = (vi, en) => (lang === "vi" ? vi : en);
  try {
    const [cc] = await db.select().from(t.jobs).where(eq(t.jobs.id, String(crewId)));
    if (!cc || cc.service !== "CC" || !canEditJobDept(u, cc.departmentId)) throw new Refused(l("Bạn không có quyền sửa hồ sơ này", "You can't edit this job"));
    const [file] = await db.select().from(t.jobFiles).where(and(eq(t.jobFiles.id, String(fileId)), eq(t.jobFiles.jobId, cc.id), eq(t.jobFiles.folder, INVOICE_FOLDER), isNull(t.jobFiles.deletedAt)));
    if (!file) throw new Refused(l("Không tìm thấy tệp", "File not found"));
    for (let left = 4; ; left--)
      try {
        const o = cc.masterId ? await openTrip(u, cc.masterId, true) : null;
        await work({ cc, file, o: o === "missing" ? null : o, l, userId: u.id });
        break;
      } catch (e) {
        if (!(e instanceof Conflict) || !left) throw e;
      }
    revalidatePath("/", "layout");
    return { ok: true };
  } catch (e) {
    if (e instanceof Refused) return { error: e.message, dropped: e instanceof Twice };
    throw e;
  }
}
const sent = (l: L) => l("Trip Account của tàu đã gửi duyệt hoặc đã duyệt. Mở lại Trip Account rồi thử lại.", "The ship's Trip Account was already sent for approval or approved. Reopen it and try again.");

/** Reads an invoice of a crew change and adds a copy, with its amounts, to the voyage's draft Trip Account. */
export async function addCrewInvoice(crewId: string, fileId: string): Promise<Done> {
  return crewInvoice(crewId, fileId, async ({ cc, file, o, l, userId }) => {
    if (!o) throw new Refused(l("Tàu này chưa có dịch vụ Đại lý nên chưa có Trip Account", "This ship has no Agency service, so there is no Trip Account"));
    if (o.data.files.some((f) => f.src === file.id)) return;
    const bytes = await readStored(BUCKETS.jobFiles, jobFileKey(cc.code, INVOICE_FOLDER, file.storedName));
    if (!bytes) throw new Refused(l(`Không đọc được ${file.fileName} trong kho lưu trữ. Thử lại sau.`, `${file.fileName} couldn't be read from storage. Try again later.`));
    const sha = crypto.createHash("sha256").update(bytes).digest("hex");
    if (o.data.files.some((f) => f.sha === sha && f.from === cc.code)) {
      await binFile(cc.id, file.id, userId);
      throw new Twice(l(`${file.fileName} đã được tải lên rồi`, `${file.fileName} is already uploaded`));
    }
    if (o.status !== "DRAFT") throw new Refused(sent(l));
    // the Agency may have uploaded the same file already: it is linked, not counted twice
    const same = o.data.files.find((f) => f.sha === sha && !f.src);
    if (same) {
      await store(o, l, { ...o.data, files: o.data.files.map((f) => (f === same ? { ...f, src: file.id, from: cc.code, kept: true } : f)) }, "DRAFT");
      return;
    }
    const { buf, name, texts } = await readBytes(o, l, file.fileName, bytes);
    const [rules, rates] = await Promise.all([loadRules(), loadTripRates()]);
    const stored = await storeJobFile(o.j.code, TRIP_DOCS_FOLDER, buf, name, "application/pdf");
    await db.transaction(async () => {
      const row = await one(db.insert(t.jobFiles).values({ jobId: o.j.id, folder: TRIP_DOCS_FOLDER, fileName: name, storedName: stored, mime: "application/pdf", size: buf.length, uploadedById: file.uploadedById ?? userId }).returning({ id: t.jobFiles.id }));
      const { lines, covers } = pagesToLines(texts, { fileId: row.id, fileName: name, job: o.job, rules, rates, newId, crew: true });
      await store(o, l, {
        ...o.data,
        files: [...o.data.files, { id: row.id, name, pages: texts.length, sha, src: file.id, from: cc.code }],
        covers: [...o.data.covers, ...covers.map((page) => ({ fileId: row.id, page }))],
        lines: placeLines(o.data.lines, lines, [...rules, ...CREW_RULES]),
      }, "DRAFT");
      await audit(userId, "trip.upload", "Job", `${o.j.code} / ${name} (${cc.code}): ${lines.length} chứng từ`, o.j.id);
    });
  });
}

/** Deletes an invoice of a crew change together with its copy in the Trip Account. */
export async function deleteCrewInvoice(crewId: string, fileId: string): Promise<Done> {
  return crewInvoice(crewId, fileId, async ({ cc, file, o, l, userId }) => {
    const copy = o?.data.files.find((f) => f.src === file.id);
    if (copy && o!.status !== "DRAFT") throw new Refused(sent(l));
    await db.transaction(async () => {
      if (copy) {
        const { src: _src, from: _from, kept, ...own } = copy;
        await store(o!, l, kept ? { ...o!.data, files: o!.data.files.map((f) => (f === copy ? own : f)) } : withoutFile(o!.data, copy.id), "DRAFT");
        if (!kept) {
          await binFile(o!.j.id, copy.id, userId);
          await audit(userId, "trip.remove", "Job", `${o!.j.code} / ${copy.name} (${cc.code})`, o!.j.id);
        }
      }
      await binFile(cc.id, file.id, userId);
      await audit(userId, "document.delete", "Job", `${cc.code} / ${INVOICE_FOLDER} / ${file.fileName}`, cc.id);
    });
  });
}

// ───────── single rows ─────────

/** Attaches a receipt to a row typed by hand, in place of the one it had. `key`: a line, "agency", "outstanding" or a remittance. */
export async function attachReceipt(jobId: string, rev: number, key: string, fd: FormData): Promise<TripResult> {
  return run(jobId, rev, async (o, l, u) => {
    editable(o, l);
    const line = o.data.lines.find((x) => x.id === key && x.manual);
    if (!line && key !== "agency" && key !== "outstanding" && !o.data.remittances.some((r) => r.id === key)) throw new Refused(l("Không tìm thấy dòng này", "Row not found"));
    const { buf, name, texts, sha } = await readUpload(o, l, fd);
    const stored = await storeJobFile(o.j.code, TRIP_DOCS_FOLDER, buf, name, "application/pdf");
    const saved = await db.transaction(async () => {
      const row = await one(db.insert(t.jobFiles).values({ jobId, folder: TRIP_DOCS_FOLDER, fileName: name, storedName: stored, mime: "application/pdf", size: buf.length, uploadedById: u.id }).returning({ id: t.jobFiles.id }));
      const { data, gone } = tidy(
        {
          ...o.data,
          files: [...o.data.files, { id: row.id, name, pages: texts.length, sha }],
          ...(line
            ? { lines: o.data.lines.map((x) => (x === line ? { ...x, fileId: row.id, pages: texts.map((_, i) => i + 1) } : x)) }
            : { receipts: { ...o.data.receipts, [key]: row.id } }),
        },
        line ? line.fileId : o.data.receipts?.[key],
      );
      const r = await store(o, l, data, "DRAFT");
      if (gone) await binFile(jobId, gone, u.id);
      await audit(u.id, "trip.upload", "Job", `${o.j.code} / ${name}: ${line ? labelOf(line) : key}`, jobId);
      return r;
    });
    revalidatePath(`/jobs/${jobId}`);
    return saved;
  });
}

/** Deletes one row for good; its file goes too when no other row uses it. */
export async function deleteTripRow(jobId: string, rev: number, key: string): Promise<TripResult> {
  return run(jobId, rev, async (o, l, u) => {
    editable(o, l);
    const line = o.data.lines.find((x) => x.id === key),
      paid = o.data.remittances.find((r) => r.id === key);
    if (!line && !paid && key !== "agency" && key !== "outstanding") throw new Refused(l("Không tìm thấy dòng này", "Row not found"));
    const next: TripData = { ...o.data };
    let fileId = line?.fileId;
    if (line) {
      next.lines = o.data.lines.filter((x) => x !== line);
      // the invoice number was filled in from this document
      if (line.section === "AGENCY" && o.data.agencyFee === null && o.data.agencyVoucher === line.voucher) next.agencyVoucher = "";
    } else {
      fileId = o.data.receipts?.[key];
      next.receipts = Object.fromEntries(Object.entries(o.data.receipts ?? {}).filter(([k]) => k !== key));
      if (paid) next.remittances = o.data.remittances.filter((r) => r !== paid);
      else if (key === "agency") Object.assign(next, { agencyFee: null, agencyVoucher: "" });
      else Object.assign(next, { outstanding: null, outstandingNote: "" });
    }
    const { data, gone } = tidy(next, fileId);
    const r = await db.transaction(async () => {
      const saved = await store(o, l, data, "DRAFT");
      if (gone) await binFile(jobId, gone, u.id);
      const what = line ? `${labelOf(line)} ${line.currency} ${line.amount ?? "-"}` : paid ? `remittance ${paid.date} ${paid.currency ?? "USD"} ${paid.amount ?? "-"}` : `${key} ${key === "agency" ? o.data.agencyFee : o.data.outstanding}`;
      await audit(u.id, "trip.delete", "Job", `${o.j.code}: ${what}`, jobId);
      return saved;
    });
    revalidatePath(`/jobs/${jobId}`);
    return r;
  });
}

// ───────── what people type ─────────

const text = (v: unknown, max: number) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, max);
const day = (v: unknown) => (/^\d{4}-\d{2}-\d{2}$/.test(String(v)) && !Number.isNaN(Date.parse(String(v))) ? String(v) : "");
const money = (v: unknown, signed = false) => (typeof v === "number" && Number.isFinite(v) && (signed || v >= 0) && Math.abs(v) < 1e12 ? v : null);
const rateOf = (v: unknown) => (typeof v === "number" && v >= 1000 && v < 100_000 ? v : null);

const cur = (v: unknown): Currency => (v === "VND" ? "VND" : "USD");

/** Takes only what the form may change; files, old summary pages and versions stay as stored. */
function merge(old: TripData, sent: TripData, l: L): TripData {
  const bad = () => new Refused(l("Dữ liệu không hợp lệ. Tải lại trang.", "Invalid data. Reload the page."));
  if (!Array.isArray(sent?.lines) || !Array.isArray(sent.remittances) || sent.lines.length > 500 || sent.remittances.length > 50) throw bad();
  const known = new Map(old.lines.map((x) => [x.id, x]));
  const seen = new Set<string>();
  const lines = sent.lines.map((x): TripLine => {
    const fresh = x.manual === true && !known.has(x.id) && !x.fileId && /^[\w-]{1,40}$/.test(x.id);
    const was = known.get(x.id) ?? (fresh ? blankLine(x.id, "", "USD") : undefined) ?? old.lines.find((y) => y.fileId === x.fileId && y.pages.includes(x.pages?.[0]));
    if (!was || !Array.isArray(x.pages) || x.fileId !== was.fileId) throw bad();
    if (was.manual ? String(x.pages) !== String(was.pages) || !isCounted(x.section) : !x.pages.length) throw bad();
    for (const p of x.pages) {
      if (seen.has(x.fileId + p)) throw bad();
      seen.add(x.fileId + p);
    }
    const section: Section = x.section in SECTIONS ? x.section : "";
    const currency = x.currency === "USD" ? "USD" : "VND",
      rate = rateOf(x.rate);
    // "printed on the invoice" is only true of the rate that was read
    const rateFrom = !rate ? "" : x.rateFrom === "invoice" && was.rateFrom === "invoice" && was.rate === rate ? "invoice" : x.rateFrom === "date" ? "date" : "manual";
    return {
      ...was,
      id: text(x.id, 40), pages: x.pages, section, currency, rate, rateFrom, amount: money(x.amount), checked: x.checked === true,
      description: text(x.description, 160), nameVi: text(x.nameVi, 160) || undefined, voucher: text(x.voucher, 40), series: text(x.series, 20), supplier: text(x.supplier, 160), supplierTax: text(x.supplierTax, 20), date: day(x.date),
    };
  });
  // every page stays accounted for: leaving one out is a choice ("Bỏ qua"), never an accident
  if (old.lines.some((x) => x.manual && !lines.some((y) => y.id === x.id))) throw bad();
  if (seen.size !== old.lines.reduce((n, x) => n + x.pages.length, 0) || old.lines.some((x) => x.pages.some((p) => !seen.has(x.fileId + p))) || new Set(lines.map((x) => x.id)).size !== lines.length) throw bad();
  const ids = new Set(["agency", "outstanding", ...sent.remittances.map((r) => r.id)]);
  if (Object.keys(old.receipts ?? {}).some((k) => !ids.has(k)) || sent.remittances.some((r) => r.id === "agency" || r.id === "outstanding")) throw bad();
  return {
    ...old,
    lines,
    lang: sent.lang === "vi" ? "vi" : "en", currency: cur(sent.currency), fx: rateOf(sent.fx), agencyCurrency: cur(sent.agencyCurrency), outstandingCurrency: cur(sent.outstandingCurrency),
    voyageNo: text(sent.voyageNo, 40), cargo: text(sent.cargo, 120), port: text(sent.port, 80), date: day(sent.date),
    agencyFee: money(sent.agencyFee), agencyVoucher: text(sent.agencyVoucher, 40),
    outstanding: money(sent.outstanding, true), outstandingNote: text(sent.outstandingNote, 160),
    remittances: sent.remittances.map((r): Remittance => ({ id: text(r.id, 40) || newId(), date: day(r.date), amount: money(r.amount), note: text(r.note, 200), currency: cur(r.currency), rate: rateOf(r.rate) })),
  };
}

const labelOf = (x: TripLine) => `${x.description || "?"} ${x.voucher}`.trim();
/** Short record of what changed, for the activity tab. */
function changes(a: TripData, b: TripData) {
  const out: string[] = [];
  const say = (k: string, x: unknown, y: unknown) => String(x ?? "") !== String(y ?? "") && out.push(`${k}: ${x || "-"} -> ${y || "-"}`);
  for (const k of ["lang", "currency", "fx", "agencyCurrency", "outstandingCurrency", "voyageNo", "cargo", "port", "date", "agencyFee", "agencyVoucher", "outstanding", "outstandingNote"] as const) say(k, a[k], b[k]);
  const sum = (d: TripData) => d.remittances.map((r) => `${r.date} ${r.currency ?? "USD"} ${r.amount}${r.rate ? " @" + r.rate : ""}`).join(", ");
  say("remittances", sum(a), sum(b));
  const was = new Map(a.lines.map((x) => [x.id, x]));
  for (const y of b.lines) {
    const x = was.get(y.id);
    if (!x) out.push(`${y.manual ? "thêm" : "tách"} ${labelOf(y)}`);
    else for (const k of ["section", "description", "nameVi", "voucher", "supplier", "date", "currency", "amount", "rate", "checked"] as const) say(`${labelOf(y)} ${k}`, x[k], y[k]);
  }
  for (const x of a.lines) if (!b.lines.some((y) => y.id === x.id)) out.push(`gộp ${labelOf(x)}`);
  return out.join("; ").slice(0, 2000);
}

export async function saveTrip(jobId: string, rev: number, sent: TripData): Promise<TripResult> {
  return run(jobId, rev, async (o, l, u) => {
    editable(o, l);
    const data = merge(o.data, sent, l);
    const what = changes(o.data, data);
    const r = await store(o, l, data, "DRAFT");
    // a rate typed for a date is offered for the next invoices of that date
    const rates = await loadTripRates();
    const fresh = data.lines.filter((x) => x.rateFrom === "date" && x.date && x.rate && rates[x.date] !== x.rate);
    if (fresh.length) await storeTripRates({ ...rates, ...Object.fromEntries(fresh.map((x) => [x.date, x.rate!])) });
    if (what) await audit(u.id, "trip.update", "Job", `${o.j.code}: ${what}`, jobId);
    revalidatePath(`/jobs/${jobId}`);
    return r;
  });
}

// ───────── approval ─────────

export async function submitTrip(jobId: string, rev: number): Promise<TripResult> {
  return run(jobId, rev, async (o, l, u) => {
    editable(o, l);
    const p = tripProblems(o.data, o.elsewhere);
    if (p.length) throw new Refused(p.map((x) => l(...x)).join(". "));
    const r = await store(o, l, { ...o.data, returnNote: "" }, "SUBMITTED", u.id);
    await audit(u.id, "trip.submit", "Job", `${o.j.code}: ${o.data.currency} ${show(tripTotals(o.data).grand, o.data.currency)}`, jobId);
    revalidatePath(`/jobs/${jobId}`);
    return r;
  });
}

/** Back to draft: returned by the approver, withdrawn by the preparer, or reopened for a new version. */
export async function reopenTrip(jobId: string, rev: number, reason: string): Promise<TripResult> {
  return run(jobId, rev, async (o, l, u) => {
    if (o.status === "DRAFT") throw new Refused(l("Trip Account đang là bản nháp", "This Trip Account is already a draft"));
    if (!o.canEdit && !o.canApprove) throw new Refused(l("Bạn không có quyền", "Permission denied"));
    const note = text(reason, 500);
    const r = await store(o, l, { ...o.data, returnNote: note }, "DRAFT");
    await audit(u.id, o.status === "APPROVED" ? "trip.reopen" : "trip.return", "Job", `${o.j.code}${note ? ": " + note : ""}`, jobId);
    revalidatePath(`/jobs/${jobId}`);
    return r;
  });
}

/** Makes the final PDF, keeps it as a new version and fills the total in on the AGY list. */
export async function approveTrip(jobId: string, rev: number): Promise<TripResult> {
  return run(jobId, rev, async (o, l, u) => {
    if (!o.canApprove) throw new Refused(l("Chỉ kế toán hoặc quản trị viên được duyệt", "Only accounting or an admin can approve"));
    if (o.status !== "SUBMITTED") throw new Refused(l("Trip Account chưa được gửi duyệt", "This Trip Account hasn't been sent for approval"));
    const p = tripProblems(o.data, o.elsewhere);
    if (p.length) throw new Refused(p.map((x) => l(...x)).join(". "));
    if (!o.job.customer) throw new Refused(l("Hồ sơ AGY chưa có khách hàng", "The AGY job has no customer yet"));
    const [bank, files, preparer] = await Promise.all([loadBank(), tripFiles(o), db.select({ name: t.users.fullName }).from(t.users).where(eq(t.users.id, o.row!.preparedById ?? ""))]);
    const sums = tripTotals(o.data);
    if (sums.balance > 0 && !bankReady(bank)) throw new Refused(l('Chưa nhập tài khoản ngân hàng nhận tiền. Mở "Cài đặt" để nhập.', 'The bank account for payment is missing. Open "Settings" to add it.'));
    if (!files) throw new Refused(l("Không đọc được một tệp chứng từ trong kho lưu trữ. Thử lại sau.", "One of the documents couldn't be read from storage. Try again later."));
    const preparedBy = preparer[0]?.name ?? "";
    const pdf = Buffer.from(await buildTripPdf({ data: o.data, job: o.job, bank, preparedBy, approvedBy: u.fullName, files, draft: false }));
    if (pdf.length > MAX) throw new Refused(l("Tệp PDF tổng hợp lớn hơn 25 MB. Giảm dung lượng chứng từ scan rồi thử lại.", "The combined PDF is over 25 MB. Make the scanned documents smaller and try again."));
    const no = Math.max(0, ...o.data.versions.map((v) => v.no)) + 1;
    const name = `${o.j.code} MV. ${o.job.vessel} - TRIP ACCOUNT${no > 1 ? ` (v${no})` : ""}.pdf`;
    const stored = await storeJobFile(o.j.code, TRIP_ACCOUNT_FOLDER, pdf, name, "application/pdf");
    // the AGY list has one currency per job, so a total in the other one isn't written there
    const ledger = o.ledger && o.ledger.currency === o.data.currency ? o.ledger : null,
      total = o.data.currency === "USD" ? sums.grand / 100 : sums.grand;
    const r = await db.transaction(async () => {
      const row = await one(db.insert(t.jobFiles).values({ jobId, folder: TRIP_ACCOUNT_FOLDER, fileName: name, storedName: stored, mime: "application/pdf", size: pdf.length, uploadedById: u.id }).returning({ id: t.jobFiles.id }));
      const version = { no, fileId: row.id, name, at: new Date().toISOString(), preparedBy, approvedBy: u.fullName, grand: sums.grand, balance: sums.balance, currency: o.data.currency, lines: o.data.lines, carried: sums.outstanding, parts: { PORT: sums.port, CARGO: sums.cargo, VESSEL: sums.vessel, AGENCY: sums.agency } };
      const saved = await store(o, l, { ...o.data, versions: [version, ...o.data.versions] }, "APPROVED");
      if (o.ledger) await db.update(t.agencyCalls).set({ tripAccountPdf: stored, ...(ledger ? { tripAccount: total } : {}) }).where(eq(t.agencyCalls.id, o.ledger.id));
      await audit(u.id, "trip.approve", "Job", `${o.j.code} v${no}: ${o.data.currency} ${show(sums.grand, o.data.currency)}${ledger ? `; tripAccount: ${ledger.tripAccount ?? "-"} -> ${total}` : ""}`, jobId);
      return saved;
    });
    revalidatePath("/", "layout");
    return ledger ? r : { ...r, note: l(`Danh sách AGY không có dòng ${o.data.currency} cho hồ sơ này, nên tổng tiền chưa được ghi vào đó.`, `The AGY list has no ${o.data.currency} row for this job, so the total wasn't filled in there.`) };
  });
}

/** The client's balance before this voyage and the money received for it, as Phải thu has them now. */
export async function tripBalance(jobId: string, currency: Currency): Promise<{ balance?: TripBalance; error?: string }> {
  const u = await requireUser();
  const { lang } = await getT();
  const l: L = (vi, en) => (lang === "vi" ? vi : en);
  const o = await openTrip(u, jobId);
  if (!o || o === "missing" || !o.canEdit) return { error: l("Bạn không có quyền sửa hồ sơ này", "You can't edit this job") };
  if (!o.j.customerId || o.j.customerId === "pending-client") return { error: l("Hồ sơ AGY chưa có khách hàng", "The AGY job has no customer yet") };
  const c = currency === "VND" ? "VND" : "USD";
  return { balance: { currency: c, ...(await balanceBefore(u, o.j.customerId, o.j.code, c)) } };
}

// ───────── settings (accounting and admin) ─────────

export async function saveTripSettings(bank: TripBank, rules: TripRule[]): Promise<{ ok?: boolean; error?: string }> {
  const u = await requireUser();
  const { lang } = await getT();
  const l: L = (vi, en) => (lang === "vi" ? vi : en);
  if (!canApproveFinance(u)) return { error: l("Chỉ kế toán hoặc quản trị viên được sửa", "Only accounting or an admin can change this") };
  if (!Array.isArray(rules) || rules.length > 100) return { error: l("Dữ liệu không hợp lệ", "Invalid data") };
  const clean = rules
    .map((r): TripRule => ({ find: text(r.find, 300), description: text(r.description, 160), section: r.section === "CARGO" || r.section === "VESSEL" || r.section === "AGENCY" ? r.section : "PORT" }))
    .filter((r) => r.find || r.description);
  if (clean.some((r) => !r.find || !r.description)) return { error: l("Mỗi quy tắc cần từ khóa và diễn giải", "Each rule needs words to look for and a description") };
  const b: TripBank = { bank: text(bank.bank, 200), swift: text(bank.swift, 20), beneficiary: text(bank.beneficiary, 160), usdAccount: text(bank.usdAccount, 60), vndAccount: text(bank.vndAccount, 60) };
  const old = await loadBank();
  await storeBank(b);
  await storeRules(clean.length ? clean : DEFAULT_RULES);
  // account numbers themselves are not written to the activity log
  const changed = (Object.keys(b) as (keyof TripBank)[]).filter((k) => b[k] !== old[k]);
  await audit(u.id, "trip.settings", "Preferences", `${changed.length ? "bank: " + changed.join(", ") + "; " : ""}${clean.length} rules`);
  revalidatePath("/", "layout");
  return { ok: true };
}
