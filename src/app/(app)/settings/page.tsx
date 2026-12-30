import { cookies } from "next/headers";
import { requireUser } from "@/lib/auth";
import { fmtStamp } from "@/lib/dates";
import { deviceName, isPhone } from "@/lib/device";
import { loadDevices } from "@/lib/devices";
import { getT } from "@/lib/i18n-server";
import { SettingsForms } from "./SettingsForms";

export const metadata = { title: "Cài đặt cá nhân" };

export default async function SettingsPage() {
  const user = await requireUser();
  const [{ t: tr, lang }, store, devices] = await Promise.all([getT(), cookies(), loadDevices(user.id, user.authId, user.sessionId)]);
  return (
    <div className="max-w-4xl space-y-5">
      <h1 className="h1">{tr("set.title")}</h1>
      {user.mustChangePassword && <p className="error">{tr("set.mustChange")}</p>}
      <SettingsForms
        lang={lang}
        alerts={store.get("alerts_" + user.id)?.value !== "off"}
        user={{ username: user.username, fullName: user.fullName, email: user.email }}
        devices={devices?.map((d) => ({ id: d.id, name: deviceName(d.agent), phone: isPhone(d.agent), since: fmtStamp(d.since), seen: fmtStamp(d.seen), current: d.current })) ?? null}
      />
    </div>
  );
}
