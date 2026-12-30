"use client";

import { useActionState, useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ChevronDown, Laptop, Smartphone } from "lucide-react";
import { ActionForm } from "@/components/ActionForm";
import { Field } from "@/components/Modal";
import { translator, type Lang } from "@/lib/i18n";
import { changePassword, setAlerts, signOutDevices, updateProfile } from "./actions";

type Props = {
  lang: Lang;
  alerts: boolean;
  user: { username: string; fullName: string; email: string | null };
  devices: { id: string; name: string; phone: boolean; since: string; seen: string; current: boolean }[] | null;
};

export function SettingsForms({ lang, alerts, user, devices }: Props) {
  const l = (a: string, b: string) => (lang === "vi" ? a : b);
  return (
    <>
      <Account lang={lang} user={user} />
      <Password lang={lang} />
      <details className="card">
        <summary className="flex cursor-pointer list-none items-center justify-between font-semibold">{l("Thông báo & thiết bị đang đăng nhập", "Notifications & signed-in devices")}<ChevronDown size={16} aria-hidden /></summary>
        <div className="mt-4 space-y-5">
          <Alerts lang={lang} alerts={alerts} />
          <Devices lang={lang} devices={devices} />
        </div>
      </details>
    </>
  );
}

function Account({ lang, user }: Pick<Props, "lang" | "user">) {
  const t = translator(lang);
  const [r, action, busy] = useActionState(updateProfile, undefined);
  return (
    <ActionForm action={action} className="card space-y-4">
      <h2 className="text-lg font-semibold">{t("set.account")}</h2>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t("usr.username")}><input name="username" aria-label={t("usr.username")} defaultValue={user.username} className="input" required maxLength={60} autoComplete="username" /></Field>
        <Field label={t("set.fullName")}><input name="fullName" aria-label={t("set.fullName")} defaultValue={user.fullName} className="input" required maxLength={100} autoComplete="name" /></Field>
        <Field label={t("set.email")} className="sm:col-span-2"><input name="email" type="email" aria-label={t("set.email")} defaultValue={user.email ?? ""} className="input" maxLength={200} autoComplete="email" /></Field>
      </div>
      {r?.error && <p role="alert" className="error">{r.error}</p>}
      {r?.ok && <p role="status" className="notice">{t("c.saved")}</p>}
      <button className="btn-primary" disabled={busy}>{t("c.save")}</button>
    </ActionForm>
  );
}

function Password({ lang }: { lang: Lang }) {
  const t = translator(lang);
  const router = useRouter(),
    form = useRef<HTMLFormElement>(null);
  const [r, action, busy] = useActionState(changePassword, undefined);
  useEffect(() => {
    if (!r?.ok) return;
    form.current?.reset();
    router.refresh();
  }, [r, router]);
  return (
    <ActionForm ref={form} action={action} className="card space-y-4">
      <h2 className="text-lg font-semibold">{t("set.changePw")}</h2>
      <Field label={t("set.currentPw")} className="max-w-md"><input name="current" type="password" aria-label={t("set.currentPw")} className="input" required autoComplete="current-password" /></Field>
      <Field label={t("set.newPw")} help={t("set.pwRule")} className="max-w-md"><input name="next" type="password" aria-label={t("set.newPw")} className="input" required minLength={8} autoComplete="new-password" /></Field>
      <Field label={t("set.newPw2")} className="max-w-md"><input name="next2" type="password" aria-label={t("set.newPw2")} className="input" required minLength={8} autoComplete="new-password" /></Field>
      {r?.error && <p role="alert" className="error">{r.error}</p>}
      {r?.ok && <p role="status" className="notice">{t("set.pwChanged")}</p>}
      <button className="btn-primary" disabled={busy}>{t("c.save")}</button>
    </ActionForm>
  );
}

function Alerts({ lang, alerts }: Pick<Props, "lang" | "alerts">) {
  const router = useRouter();
  const [show, setShow] = useState(alerts),
    [, start] = useTransition();
  return (
    <label className="flex items-center gap-2 text-sm">
      <input type="checkbox" checked={show} onChange={(e) => { const on = e.target.checked; setShow(on); start(async () => { await setAlerts(on); router.refresh(); }); }} />
      {lang === "vi" ? "Hiện số thông báo hạn chót trên thanh bên" : "Show deadline notification count in sidebar"}
    </label>
  );
}

function Devices({ lang, devices }: Pick<Props, "lang" | "devices">) {
  const l = (a: string, b: string) => (lang === "vi" ? a : b);
  const router = useRouter();
  const [message, setMessage] = useState<{ ok?: string; error?: string }>({}),
    [busy, start] = useTransition();
  if (!devices) return <p className="notice">{l("Chưa đọc được danh sách thiết bị. Thử lại sau.", "The list of devices can't be read right now. Try again later.")}</p>;
  const others = devices.filter((d) => !d.current);
  const end = (id?: string) => {
    if (!confirm(id ? l("Đăng xuất thiết bị này?", "Sign out this device?") : l("Đăng xuất tất cả thiết bị khác?", "Sign out all other devices?"))) return;
    start(async () => {
      const r = await signOutDevices(id).catch(() => ({ error: l("Không đăng xuất được, thử lại", "Couldn't sign out, try again") }));
      setMessage("error" in r && r.error ? { error: r.error } : { ok: l("Đã đăng xuất", "Signed out") });
      router.refresh();
    });
  };
  return (
    <div className="space-y-4">
      <h3 className="font-medium">{l("Thiết bị đang đăng nhập", "Signed-in devices")}</h3>
      <ul className="divide-y divide-slate-200 dark:divide-slate-700">
        {devices.map((d) => (
          <li key={d.id} className="flex flex-wrap items-center gap-3 py-3">
            {d.phone ? <Smartphone size={20} aria-hidden className="text-slate-500" /> : <Laptop size={20} aria-hidden className="text-slate-500" />}
            <div className="min-w-0 flex-1 basis-48">
              <p className="font-medium">{d.name || l("Thiết bị chưa rõ", "Unknown device")} {d.current && <span className="pill ml-1 bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300">{l("Thiết bị này", "This device")}</span>}</p>
              <p className="muted">{l("Đăng nhập", "Signed in")} {d.since}{!d.current && ` · ${l("hoạt động gần nhất", "last active")} ${d.seen}`}</p>
            </div>
            {!d.current && <button type="button" className="btn btn-sm" disabled={busy} onClick={() => end(d.id)}>{l("Đăng xuất", "Sign out")}</button>}
          </li>
        ))}
      </ul>
      {!others.length && <p className="muted">{l("Không có thiết bị nào khác.", "No other devices.")}</p>}
      {message.error && <p role="alert" className="error">{message.error}</p>}
      {message.ok && <p role="status" className="notice">{message.ok}</p>}
      {others.length > 1 && <div className="flex justify-end"><button type="button" className="btn-danger" disabled={busy} onClick={() => end()}>{l("Đăng xuất tất cả thiết bị khác", "Sign out all other devices")}</button></div>}
    </div>
  );
}
