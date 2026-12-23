"use server";

import fs from "node:fs";
import path from "node:path";
import { revalidatePath } from "next/cache";
import { and, eq, ne } from "drizzle-orm";
import { db, t, first, one } from "@/db";
import { requireUser, canByCode, assert } from "@/lib/auth";
import type { LoadType } from "@/db/schema";
import { audit, diff } from "@/lib/audit";
import { parseMoney, str } from "@/lib/format";
import { nextAgyRef } from "@/lib/numbering";
import {
  readTripAccountPdf,
  type TripAccountFields,
} from "@/lib/tripAccountPdf";
import {
  agyVoyageRel,
  agyYearDir,
  ensureDir,
  isLocalRequest,
  listSubdirs,
  oneDriveRoot,
  openOnServer,
  resolveInRoot,
  safeName,
  voyageFolderName,
} from "@/lib/folders";
import { getT } from "@/lib/i18n-server";

export type ActionResult = { ok?: boolean; error?: string; message?: string };

async function requireAgencyEditor() {
  const user = await requireUser();
  assert(canByCode(user, "AGENCY", "FULL"));
  return user;
}

const AUDITED = [
  "ref",
  "vesselName",
  "owner",
  "port",
  "arrivalDate",
  "departureDate",
  "cargo",
  "quantity",
  "loadType",
  "broker",
  "pic",
  "folderName",
  "currency",
  "advanceDate",
  "advanceAmount",
  "tripAccount",
  "payment1Date",
  "payment1Amount",
  "payment2Date",
  "payment2Amount",
] as const;

export async function saveVoyage(
  _prev: ActionResult | undefined,
  fd: FormData,
): Promise<ActionResult> {
  const user = await requireAgencyEditor();
  const { t: tr } = await getT();
  const id = str(fd.get("id"));
  const year = Number(fd.get("year"));
  const vesselName = str(fd.get("vesselName"));
  if (!vesselName || !year) return { error: tr("err.required") };

  const existing = id
    ? (await first(db.select().from(t.agencyCalls).where(eq(t.agencyCalls.id, id))))
    : undefined;
  const ref = (existing?.ref ?? (await nextAgyRef(year))).toUpperCase();
  const clash = (await first(db
      .select({ id: t.agencyCalls.id })
      .from(t.agencyCalls)
      .where(
        id
          ? and(eq(t.agencyCalls.ref, ref), ne(t.agencyCalls.id, id))
          : eq(t.agencyCalls.ref, ref),
      )));
  if (clash) return { error: tr("err.refTaken") };

  const loadType = str(fd.get("loadType"));
  const values = {
    year: existing?.year ?? year,
    ref,
    vesselName: vesselName.toUpperCase(),
    owner: str(fd.get("owner")),
    port: str(fd.get("port")),
    arrivalDate: str(fd.get("arrivalDate")),
    departureDate: str(fd.get("departureDate")),
    cargo: str(fd.get("cargo")),
    quantity: str(fd.get("quantity")),
    loadType:
      loadType === "LOAD" || loadType === "DISCHARGE"
        ? (loadType as LoadType)
        : null,
    broker: str(fd.get("broker")),
    pic: str(fd.get("pic")),
    folderName:
      str(fd.get("folderName")) ??
      existing?.folderName ??
      voyageFolderName(ref, vesselName.toUpperCase()),
    currency:
      fd.get("currency") === "VND" ? ("VND" as const) : ("USD" as const),
    advanceDate: str(fd.get("advanceDate")),
    advanceAmount: parseMoney(fd.get("advanceAmount")),
    tripAccount: parseMoney(fd.get("tripAccount")),
    payment1Date: str(fd.get("payment1Date")),
    payment1Amount: parseMoney(fd.get("payment1Amount")),
    payment2Date: str(fd.get("payment2Date")),
    payment2Amount: parseMoney(fd.get("payment2Amount")),
  };

  // Store the Trip Account PDF in the voyage folder, when one was attached.
  let pdfNote = "";
  const pdf = fd.get("pdf");
  let tripAccountPdf = existing?.tripAccountPdf ?? null;
  if (pdf instanceof File && pdf.size > 0) {
    const dir = ensureDir(agyVoyageRel(values.year, values.folderName));
    if (dir) {
      const name = safeName(`${ref} - ${values.vesselName} - TRIP ACCOUNT.pdf`);
      fs.writeFileSync(
        path.join(dir, name),
        Buffer.from(await pdf.arrayBuffer()),
      );
      tripAccountPdf = name;
      pdfNote = `PDF: ${name}`;
    } else {
      pdfNote = "PDF not stored (ONEDRIVE_ROOT not set)";
    }
  }

  if (existing) {
    await db.update(t.agencyCalls)
            .set({ ...values, tripAccountPdf })
            .where(eq(t.agencyCalls.id, existing.id));
    const changes = diff(existing as Record<string, unknown>, values, [
      ...AUDITED,
    ]);
    (await audit(
            user.id,
            "agy.update",
            "AgencyCall",
            [ref, changes, pdfNote].filter(Boolean).join("; "),
            existing.id,
          ));
  } else {
    const row = (await one(db
          .insert(t.agencyCalls)
          .values({ ...values, tripAccountPdf })
          .returning({ id: t.agencyCalls.id })));
    (await audit(user.id, "agy.create", "AgencyCall", ref, row.id));
    if (pdfNote)
      (await audit(user.id, "agy.update", "AgencyCall", `${ref}; ${pdfNote}`, row.id));
  }
  revalidatePath("/agy");
  return { ok: true };
}

export async function updatePic(
  id: string,
  pic: string,
): Promise<ActionResult> {
  const user = await requireAgencyEditor();
  const row = (await first(db
      .select()
      .from(t.agencyCalls)
      .where(eq(t.agencyCalls.id, id))));
  if (!row) return { error: "Not found" };
  await db.update(t.agencyCalls)
        .set({ pic: pic || null })
        .where(eq(t.agencyCalls.id, id));
  (await audit(
        user.id,
        "agy.update",
        "AgencyCall",
        `${row.ref}; PIC: ${pic || "-"}`,
        id,
      ));
  revalidatePath("/agy");
  return { ok: true };
}

export async function parseTripAccount(
  fd: FormData,
): Promise<{ fields?: TripAccountFields; error?: string }> {
  await requireAgencyEditor();
  const file = fd.get("pdf");
  if (!(file instanceof File) || file.size === 0) return { error: "No file" };
  try {
    const { fields } = await readTripAccountPdf(await file.arrayBuffer());
    return { fields };
  } catch (e) {
    return { error: e instanceof Error ? e.message : String(e) };
  }
}

/** Creates a voyage for every "AGY27-001 - VESSEL" folder in the year's AGY folder that isn't in the database yet. */
export async function importVoyagesFromFolder(
  year: number,
): Promise<ActionResult> {
  const user = await requireAgencyEditor();
  const { t: tr } = await getT();
  if (!oneDriveRoot()) return { error: tr("err.noRoot") };
  let n = 0;
  for (const name of listSubdirs(agyYearDir(year))) {
    const m = name.match(/^(AGY\s?\d{2}-\d{3})\s*[-–]\s*(.+)$/i);
    if (!m) continue;
    const ref = m[1].replace(/\s/g, "").toUpperCase();
    if (
      (await first(db
                .select({ id: t.agencyCalls.id })
                .from(t.agencyCalls)
                .where(eq(t.agencyCalls.ref, ref))))
    )
      continue;
    await db.insert(t.agencyCalls)
            .values({
              year,
              ref,
              vesselName: m[2].trim().toUpperCase(),
              folderName: name,
            });
    n++;
  }
  (await audit(user.id, "agy.import", "AgencyCall", `${n} tàu từ thư mục`));
  revalidatePath("/agy");
  return { ok: true, message: tr("agy.imported", { n }) };
}

export async function openVoyageFolder(id: string): Promise<ActionResult> {
  const user = await requireUser();
  assert(canByCode(user, "AGENCY", "VIEW"));
  const { t: tr } = await getT();
  if (!(await isLocalRequest()))
    return { error: tr("c.importFolderLocalOnly") };
  const row = (await first(db
      .select()
      .from(t.agencyCalls)
      .where(eq(t.agencyCalls.id, id))));
  if (!row) return { error: "Not found" };
  const abs = resolveInRoot(
    agyVoyageRel(
      row.year,
      row.folderName ?? voyageFolderName(row.ref, row.vesselName),
    ),
  );
  if (!abs) return { error: tr("err.noRoot") };
  openOnServer(abs);
  return { ok: true };
}
