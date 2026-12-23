"use server";

import { revalidatePath } from "next/cache";
import { and, eq, ne, sql } from "drizzle-orm";
import { db, t, first, one } from "@/db";
import {
  requireUser,
  canEditOtherServices,
  canViewOtherServices,
  assert,
} from "@/lib/auth";
import { audit, diff } from "@/lib/audit";
import { str } from "@/lib/format";
import { getT } from "@/lib/i18n-server";
import {
  customerFolderName,
  customerRel,
  customersYearDir,
  ensureDir,
  isLocalRequest,
  listSubdirs,
  oneDriveRoot,
  openOnServer,
  resolveInRoot,
  safeName,
} from "@/lib/folders";

export type ActionResult = { ok?: boolean; error?: string; message?: string };

async function requireEditor() {
  const user = await requireUser();
  assert(canEditOtherServices(user));
  return user;
}

export async function saveCustomer(
  _prev: ActionResult | undefined,
  fd: FormData,
): Promise<ActionResult> {
  const user = await requireEditor();
  const { t: tr } = await getT();
  const id = str(fd.get("id"));
  const name = str(fd.get("name"));
  if (!name) return { error: tr("err.required") };
  const code = str(fd.get("code"));
  if (code) {
    const clash = (await first(db
          .select({ id: t.customers.id })
          .from(t.customers)
          .where(
            id
              ? and(eq(t.customers.code, code), ne(t.customers.id, id))
              : eq(t.customers.code, code),
          )));
    if (clash) return { error: tr("err.codeTaken") };
  }
  const values = {
    code,
    name,
    contact: str(fd.get("contact")),
    address: str(fd.get("address")),
    shortName: str(fd.get("shortName")) ?? name,
    note: str(fd.get("note")),
    folderName: str(fd.get("folderName")),
  };
  if (id) {
    const before = (await first(db
          .select()
          .from(t.customers)
          .where(eq(t.customers.id, id))));
    if (!before) return { error: "Not found" };
    await db.update(t.customers).set(values).where(eq(t.customers.id, id));
    (await audit(
            user.id,
            "customer.update",
            "Customer",
            [
              name,
              diff(before, values, [
                "code",
                "name",
                "shortName",
                "contact",
                "address",
                "note",
                "folderName",
              ]),
            ]
              .filter(Boolean)
              .join("; "),
            id,
          ));
  } else {
    const row = (await one(db
          .insert(t.customers)
          .values({ ...values, createdById: user.id })
          .returning({ id: t.customers.id })));
    (await audit(user.id, "customer.create", "Customer", name, row.id));
  }
  revalidatePath("/customers");
  return { ok: true };
}

export async function toggleCustomerHidden(id: string) {
  const user = await requireEditor();
  const c = (await first(db.select().from(t.customers).where(eq(t.customers.id, id))));
  if (!c) return;
  await db.update(t.customers)
        .set({ hidden: !c.hidden })
        .where(eq(t.customers.id, id));
  (await audit(
        user.id,
        c.hidden ? "customer.unhide" : "customer.hide",
        "Customer",
        c.name,
        id,
      ));
  revalidatePath("/customers");
}

/** Creates customers for folders named "05. DUC THO" (or just "NAM PHAT") in the year's OTHER SERVICES folder. */
export async function importCustomersFromFolder(
  year: number,
): Promise<ActionResult> {
  const user = await requireEditor();
  const { t: tr } = await getT();
  if (!oneDriveRoot()) return { error: tr("err.noRoot") };
  let n = 0;
  for (const folder of listSubdirs(customersYearDir(year))) {
    const m = folder.match(/^([0-9]{1,3}[A-Z]?)\s*[.\-]\s*(.+)$/i);
    const code = m ? m[1].toUpperCase() : null;
    const name = (m ? m[2] : folder).trim();
    const existing = (await first(db
          .select()
          .from(t.customers)
          .where(sql`lower(${t.customers.name}) = lower(${name})`)));
    if (existing) {
      if (!existing.folderName)
        await db.update(t.customers)
                    .set({ folderName: folder })
                    .where(eq(t.customers.id, existing.id));
      continue;
    }
    await db.insert(t.customers)
            .values({ code, name, shortName: name, folderName: folder, createdById: user.id });
    n++;
  }
  (await audit(
        user.id,
        "customer.create",
        "Customer",
        `${n} khách từ thư mục ${year}`,
      ));
  revalidatePath("/customers");
  return { ok: true, message: tr("cus.imported", { n }) };
}

function folderFor(c: typeof t.customers.$inferSelect) {
  return c.folderName ?? customerFolderName(c.code, c.name);
}

export async function deleteTrip(id: string) {
  const user = await requireEditor();
  const trip = (await first(db
      .select()
      .from(t.customerTrips)
      .where(eq(t.customerTrips.id, id))));
  if (!trip) return;
  await db.delete(t.customerTrips).where(eq(t.customerTrips.id, id));
  (await audit(
        user.id,
        "trip.delete",
        "CustomerTrip",
        `${trip.ref} - ${trip.vessel}`,
        id,
      ));
  revalidatePath(`/customers/${trip.customerId}`);
}

/** Trips = sub-folders "REF - Vessel" inside the customer's folder for the year. */
export async function importTripsFromFolder(
  customerId: string,
  year: number,
): Promise<ActionResult> {
  const user = await requireEditor();
  const { t: tr } = await getT();
  if (!oneDriveRoot()) return { error: tr("err.noRoot") };
  const c = (await first(db
      .select()
      .from(t.customers)
      .where(eq(t.customers.id, customerId))));
  if (!c) return { error: "Not found" };
  let n = 0;
  for (const folder of listSubdirs(customerRel(year, folderFor(c)))) {
    const m = folder.match(/^(.+?)\s+[-–]\s+(.+)$/);
    const ref = (m ? m[1] : folder).trim();
    const vessel = (m ? m[2] : folder).trim();
    const svc = ref.match(/\b(CC|VS|DN|SPP|SP)\b/i)?.[1]?.toUpperCase() ?? null;
    const exists = (await first(db
          .select({ id: t.customerTrips.id })
          .from(t.customerTrips)
          .where(
            and(
              eq(t.customerTrips.customerId, customerId),
              eq(t.customerTrips.year, year),
              eq(t.customerTrips.ref, ref),
            ),
          )));
    if (exists) continue;
    await db.insert(t.customerTrips)
            .values({
              customerId,
              year,
              ref,
              vessel,
              service: svc,
              folderName: folder,
            });
    n++;
  }
  (await audit(
        user.id,
        "trip.import",
        "CustomerTrip",
        `${c.shortName}: ${n} chuyến từ thư mục ${year}`,
      ));
  revalidatePath(`/customers/${customerId}`);
  return { ok: true, message: tr("cus.imported", { n }) };
}

export async function openCustomerFolder(
  customerId: string,
  year: number,
  sub?: string,
): Promise<ActionResult> {
  const user = await requireUser();
  assert(canViewOtherServices(user));
  const { t: tr } = await getT();
  if (!(await isLocalRequest()))
    return { error: tr("c.importFolderLocalOnly") };
  const c = (await first(db
      .select()
      .from(t.customers)
      .where(eq(t.customers.id, customerId))));
  if (!c) return { error: "Not found" };
  const abs = resolveInRoot(
    customerRel(year, folderFor(c)) + (sub ? `/${sub}` : ""),
  );
  if (!abs) return { error: tr("err.noRoot") };
  openOnServer(abs);
  return { ok: true };
}
