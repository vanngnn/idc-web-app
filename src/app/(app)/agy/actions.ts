"use server";

import { revalidatePath } from "next/cache";
import { and, eq, ne } from "drizzle-orm";
import { db, t, first, one } from "@/db";
import { requireUser, canByCode, assert } from "@/lib/auth";
import type { LoadType } from "@/db/schema";
import { audit, diff } from "@/lib/audit";
import { paidOn } from "@/lib/paymentsServer";
import { parseMoney, str } from "@/lib/format";
import { nextAgyRef } from "@/lib/numbering";
import {
  readTripAccountPdf,
  type TripAccountFields,
} from "@/lib/tripAccountPdf";
import { tripAccountName } from "@/lib/agy";
import { TRIP_ACCOUNT_FOLDER, storeJobFile } from "@/lib/storage";
import { getT } from "@/lib/i18n-server";
import { ensureVessel, loadFleet } from "@/lib/fleetServer";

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

  const currency = fd.get("currency") === "VND" ? "VND" : "USD";
  if (existing && existing.currency !== currency && (await paidOn("call", existing.id)).length)
    return { error: (await getT()).lang === "vi" ? "Phải thu đã ghi nhận thanh toán cho hồ sơ này nên không đổi được loại tiền." : "Payments were already recorded for this job, so its currency can't change." };

  const loadType = str(fd.get("loadType"));
  const owner = (await loadFleet()) && (await db.transaction(() => ensureVessel(vesselName, user.id)));
  const values = {
    year: existing?.year ?? year,
    ref,
    vesselName: vesselName.toUpperCase(),
    // a new call takes the owner from the vessel list unless one was typed
    owner: str(fd.get("owner")) ?? (existing ? null : (owner?.code ?? null)),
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

  // Store the Trip Account PDF in Supabase Storage, when one was attached.
  let pdfNote = "";
  const pdf = fd.get("pdf");
  let tripAccountPdf = existing?.tripAccountPdf ?? null;
  if (pdf instanceof File && pdf.size > 0) {
    const name = tripAccountName(values);
    try {
      tripAccountPdf = await storeJobFile(
        ref,
        TRIP_ACCOUNT_FOLDER,
        Buffer.from(await pdf.arrayBuffer()),
        name,
        "application/pdf",
      );
    } catch (e) {
      console.error(e);
      return { error: tr("agy.pdfSaveFail") };
    }
    pdfNote = `PDF: ${name}`;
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
