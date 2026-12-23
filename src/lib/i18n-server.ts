import "server-only";
import { cookies } from "next/headers";
import { translator, type Lang } from "./i18n";

export async function getLang(): Promise<Lang> {
  const v = (await cookies()).get("lang")?.value;
  return v === "en" ? "en" : "vi";
}

export async function getT() {
  const lang = await getLang();
  return { t: translator(lang), lang };
}

export function deptName(d: { nameVi: string; nameEn: string }, lang: Lang) {
  return lang === "en" ? d.nameEn : d.nameVi;
}
