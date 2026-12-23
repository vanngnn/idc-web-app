"use server";
import { requireUser } from "@/lib/auth";
import { approver } from "@/lib/portfolio";
import { str } from "@/lib/format";
import { db, t } from "@/db";
import { audit } from "@/lib/audit";
import { revalidatePath } from "next/cache";
export async function saveStaff(fd: FormData) {
  const u = await requireUser(),
    id = str(fd.get("id")),
    capacity = Number(fd.get("capacity")),
    manager = str(fd.get("manager"));
  if (
    !approver(u) ||
    !id ||
    id === manager ||
    !Number.isInteger(capacity) ||
    capacity < 1
  )
    return;
  const values = {
    capacity,
    manager,
    responsibility: str(fd.get("responsibility")),
    away: str(fd.get("away")),
  };
  await db.insert(t.staff)
        .values({ id, ...values })
        .onConflictDoUpdate({ target: t.staff.id, set: values });
  (await audit(u.id, "staff.update", "User", values.responsibility, id));
  revalidatePath("/employees");
  revalidatePath("/workload");
}
