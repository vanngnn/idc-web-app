"use client";

import { useActionState } from "react";
import { login } from "./actions";
import { translator, type Lang } from "@/lib/i18n";

export function LoginForm({ lang }: { lang: Lang }) {
  const t = translator(lang);
  const [state, action, pending] = useActionState(login, undefined);
  return (
    <form action={action} className="space-y-4">
      <h2 className="text-xl font-semibold">{t("login.title")}</h2>
      <div>
        <label className="label" htmlFor="username">
          {t("login.username")}
        </label>
        <input
          id="username"
          name="username"
          key={state?.username}
          defaultValue={state?.username ?? ""}
          className="input"
          autoComplete="username"
          required
          autoFocus
        />
      </div>
      <div>
        <label className="label" htmlFor="password">
          {t("login.password")}
        </label>
        <input
          id="password"
          name="password"
          type="password"
          className="input"
          autoComplete="current-password"
          required
        />
      </div>
      {state?.error && <p className="error">{t("login.error")}</p>}
      <button className="btn-primary w-full" disabled={pending}>
        {t("login.submit")}
      </button>
      <p className="muted">{t("login.forgot")}</p>
    </form>
  );
}
