import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { getT } from "@/lib/i18n-server";
import { Prefs } from "@/components/Prefs";
import { LoginForm } from "./LoginForm";

export const metadata = { title: "Đăng nhập / Sign in" };

export default async function LoginPage() {
  if (await getCurrentUser()) redirect("/dashboard");
  const { t, lang } = await getT();
  const theme = (await cookies()).get("theme")?.value ?? "system";
  return (
    <main className="grid min-h-screen md:grid-cols-2">
      <section className="flex flex-col justify-between bg-brand p-10 text-white">
        <div>
          <div className="text-4xl font-black tracking-tight">IDC</div>
          <div className="mt-2 text-lg font-medium">{t("brand.company")}</div>
          <div className="mt-1 text-sky-200">{t("brand.tagline")}</div>
        </div>
        <div className="mt-10 text-sm text-sky-200">{t("brand.depts")}</div>
        <div className="mt-6 text-xs text-sky-300">© {t("brand.company")}</div>
      </section>
      <section className="flex flex-col p-6">
        <div className="flex justify-end">
          <Prefs lang={lang} theme={theme} />
        </div>
        <div className="m-auto w-full max-w-sm">
          <LoginForm lang={lang} />
        </div>
      </section>
    </main>
  );
}
