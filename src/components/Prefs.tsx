"use client";

import { useRouter } from "next/navigation";
import { translator, type Lang } from "@/lib/i18n";

export function setCookie(name: string, value: string) {
  document.cookie = `${name}=${value}; path=/; max-age=${60 * 60 * 24 * 365}; samesite=lax`;
}

/** Remembers the theme and shows it at once. */
export function showTheme(theme: string) {
  setCookie("theme", theme);
  document.documentElement.classList.toggle("dark", theme === "dark" || (theme === "system" && matchMedia("(prefers-color-scheme: dark)").matches));
}

/** Theme selector + VI/EN toggle shown in the header and on the login page. */
export function Prefs({ lang, theme }: { lang: Lang; theme: string }) {
  const router = useRouter();
  const t = translator(lang);
  return (
    <div className="flex items-center gap-2">
      <select
        aria-label="Theme"
        className="input min-w-0 w-auto py-1.5"
        defaultValue={theme}
        onChange={(e) => {
          showTheme(e.target.value);
          router.refresh();
        }}
      >
        <option value="system">{t("theme.system")}</option>
        <option value="light">{t("theme.light")}</option>
        <option value="dark">{t("theme.dark")}</option>
      </select>
      <div className="flex overflow-hidden rounded-lg border border-slate-300 text-sm dark:border-slate-700">
        {(["vi", "en"] as const).map((l) => (
          <button
            key={l}
            type="button"
            className={`px-2 py-1.5 font-semibold ${l === lang ? "bg-brand text-white dark:bg-sky-800" : "text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"}`}
            onClick={() => {
              setCookie("lang", l);
              router.refresh();
            }}
          >
            {l.toUpperCase()}
          </button>
        ))}
      </div>
    </div>
  );
}
