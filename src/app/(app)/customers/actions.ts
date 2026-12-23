"use server";

import { revalidatePath } from "next/cache";
import { and, eq, ne } from "drizzle-orm";
import { db, t, first, one } from "@/db";
import {
  requireUser,
  canEditOtherServices,
  assert,
} from "@/lib/auth";
import { audit, diff } from "@/lib/audit";
import { str } from "@/lib/format";
import { getT } from "@/lib/i18n-server";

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
