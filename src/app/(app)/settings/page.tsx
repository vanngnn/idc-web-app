import { cookies } from "next/headers";
import { requireUser } from "@/lib/auth";
import { getT } from "@/lib/i18n-server";
import { SettingsForms } from "./SettingsForms";

export const metadata = { title: "Settings" };

export default async function SettingsPage() {
  const user = await requireUser();
  const { t: tr, lang } = await getT();
  return (
    <div className="max-w-2xl space-y-4">
      <h1 className="h1">{tr("set.title")}</h1>
      {user.mustChangePassword && (
        <p className="error">{tr("set.mustChange")}</p>
      )}
      <SettingsForms
        alerts={(await cookies()).get("alerts_" + user.id)?.value !== "off"}
        lang={lang}
        user={{
          username: user.username,
          fullName: user.fullName,
          email: user.email,
        }}
      />
    </div>
  );
}
