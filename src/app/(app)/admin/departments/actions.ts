"use server";

import { revalidatePath } from "next/cache";
import { eq } from "drizzle-orm";
import { db, t } from "@/db";
import { requireAdmin } from "@/lib/auth";
import { audit, diff } from "@/lib/audit";
import { str } from "@/lib/format";

export async function renameDepartment(fd: FormData) {
  const admin = await requireAdmin();
  const id = String(fd.get("id"));
  const nameVi = str(fd.get("nameVi"));
  const nameEn = str(fd.get("nameEn"));
  if (!nameVi || !nameEn) return;
  const before = db
    .select()
    .from(t.departments)
    .where(eq(t.departments.id, id))
    .get();
  if (!before) return;
  db.update(t.departments)
    .set({ nameVi, nameEn })
    .where(eq(t.departments.id, id))
    .run();
  const d = diff(before, { nameVi, nameEn }, ["nameVi", "nameEn"]);
  if (d)
    audit(
      admin.id,
      "department.update",
      "Department",
      `${before.code}; ${d}`,
      id,
    );
  revalidatePath("/", "layout");
}
