import { db, t } from "@/db";
import { requireAdmin } from "@/lib/auth";
import { agencyPics } from "@/lib/config";
import { getT } from "@/lib/i18n-server";
import { audit } from "@/lib/audit";
import { revalidatePath } from "next/cache";
import { label } from "@/lib/workspace";
export default async function Configuration() {
  await requireAdmin();
  const { lang, t: tr } = await getT(),
    vi = lang === "vi";
  async function save(fd: FormData) {
    "use server";
    const admin = await requireAdmin();
    const year = String(fd.get("year") || ""),
      pics = String(fd.get("pics") || "").trim();
    if (year && !/^20\d{2}$/.test(year)) return;
    for (const [key, value] of Object.entries({ year, pics }))
      await db.insert(t.preferences)
                .values({ key, value })
                .onConflictDoUpdate({ target: t.preferences.key, set: { value } });
    (await audit(admin.id, "configuration.update", "Preferences", year + " " + pics));
    revalidatePath("/", "layout");
  }
  return (
    <div className="stack max-w-xl">
      <h1 className="h1">{label(lang, "admin/configuration")}</h1>
      <form action={save} className="card stack">
        <label className="block">
          {vi ? "Năm mặc định cho thư mục" : "Default folder year"}
          <input
            className="input"
            name="year"
            type="number"
            min="2001"
            max="2099"
            placeholder={vi ? "Tự động" : "Automatic"}
            defaultValue={
              (await db
                                .select()
                                .from(t.preferences))
                .find((p) => p.key === "year")?.value
            }
          />
        </label>
        <label className="block">
          {vi
            ? "Người phụ trách đại lý (phân cách bằng dấu phẩy)"
            : "Agency PICs (comma-separated)"}
          <input
            className="input"
            name="pics"
            defaultValue={(await agencyPics()).join(", ")}
          />
        </label>
        <button className="btn-primary">{tr("c.save")}</button>
      </form>
    </div>
  );
}
