"use server";

import { revalidatePath } from "next/cache";
import { eq } from "drizzle-orm";
import { db, t, first } from "@/db";
import { requireAdmin } from "@/lib/auth";
import { audit, diff } from "@/lib/audit";
import { str } from "@/lib/format";

export async function renameDepartment(fd: FormData) {
  const admin = await requireAdmin();
  const id = String(fd.get("id"));
  const nameVi = str(fd.get("nameVi"));
  const nameEn = str(fd.get("nameEn"));
  if (!nameVi || !nameEn) return;
  const before = (await first(db
      .select()
      .from(t.departments)
      .where(eq(t.departments.id, id))));
  if (!before) return;
  await db.update(t.departments)
        .set({ nameVi, nameEn })
        .where(eq(t.departments.id, id));
  const d = diff(before, { nameVi, nameEn }, ["nameVi", "nameEn"]);
  if (d)
    (await audit(
            admin.id,
            "department.update",
            "Department",
            `${before.code}; ${d}`,
            id,
          ));
  revalidatePath("/", "layout");
}
