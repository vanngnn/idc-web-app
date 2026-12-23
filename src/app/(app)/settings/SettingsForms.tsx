"use client";

import { ActionForm } from "@/components/ActionForm";
import { useActionState, useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { translator, type Lang } from "@/lib/i18n";
import { Field } from "@/components/Modal";
import { changePassword, updateProfile } from "./actions";

export function SettingsForms({
  lang,
  user,
  alerts,
}: {
  alerts: boolean;
  lang: Lang;
  user: { username: string; fullName: string; email: string | null };
}) {
  const t = translator(lang);
  const router = useRouter();
  const [p, profileAction, p1] = useActionState(updateProfile, undefined);
  const [pw, pwAction, p2] = useActionState(changePassword, undefined);
  const pwForm = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (pw?.ok) {
      pwForm.current?.reset();
      router.refresh();
    }
  }, [pw, router]);

  return (
    <>
      <ActionForm action={profileAction} className="card space-y-3">
        <h2 className="text-lg font-semibold">{t("set.account")}</h2>
        <Field label={t("usr.username")}>
          <input
            name="username"
            defaultValue={user.username}
            className="input"
            required
            autoComplete="username"
          />
        </Field>
        <Field label={t("set.fullName")}>
          <input
            name="fullName"
            defaultValue={user.fullName}
            className="input"
            required
          />
        </Field>
        <Field label={t("set.email")}>
          <input
            name="email"
            type="email"
            defaultValue={user.email ?? ""}
            className="input"
          />
        </Field>
        <label className="flex items-center gap-2 text-sm">
          <input name="alerts" type="checkbox" defaultChecked={alerts} />
          {lang === "vi"
            ? "Hiện số thông báo hạn chót trên thanh bên"
            : "Show deadline notification count in sidebar"}
        </label>
        {p?.error && <p className="error">{p.error}</p>}
        {p?.ok && <p className="notice">{t("c.saved")}</p>}
        <button className="btn-primary" disabled={p1}>
          {t("c.save")}
        </button>
      </ActionForm>

      <ActionForm ref={pwForm} action={pwAction} className="card space-y-3">
        <h2 className="text-lg font-semibold">{t("set.changePw")}</h2>
        <Field label={t("set.currentPw")}>
          <input
            name="current"
            type="password"
            className="input"
            required
            autoComplete="current-password"
          />
        </Field>
        <Field label={t("set.newPw")} help={t("set.pwRule")}>
          <input
            name="next"
            type="password"
            className="input"
            required
            minLength={8}
            autoComplete="new-password"
          />
        </Field>
        <Field label={t("set.newPw2")}>
          <input
            name="next2"
            type="password"
            className="input"
            required
            minLength={8}
            autoComplete="new-password"
          />
        </Field>
        {pw?.error && <p className="error">{pw.error}</p>}
        {pw?.ok && <p className="notice">{t("set.pwChanged")}</p>}
        <button className="btn-primary" disabled={p2}>
          {t("c.save")}
        </button>
      </ActionForm>
    </>
  );
}
