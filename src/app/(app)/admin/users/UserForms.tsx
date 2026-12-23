"use client";

import { ActionForm } from "@/components/ActionForm";
import { useActionState, useEffect, useState, useTransition } from "react";
import { translator, type Lang } from "@/lib/i18n";
import { Field, Modal } from "@/components/Modal";
import { resetPassword, saveUser, toggleActive } from "./actions";

type Dept = { id: string; code: string; name: string };
type Level = "NONE" | "VIEW" | "FULL";
type UserLite = {
  id: string;
  username: string;
  fullName: string;
  email: string | null;
  role: string;
  active: boolean;
  access: Record<string, string>;
};

export function AddUserButton({ lang, depts }: { lang: Lang; depts: Dept[] }) {
  const t = translator(lang);
  const [open, setOpen] = useState(false);
  return (
    <>
      <button className="btn-primary" onClick={() => setOpen(true)}>
        {t("usr.add")}
      </button>
      {open && (
        <UserForm
          lang={lang}
          depts={depts}
          user={null}
          onClose={() => setOpen(false)}
        />
      )}
    </>
  );
}

export function UserButtons({
  lang,
  depts,
  user,
  isSelf,
}: {
  lang: Lang;
  depts: Dept[];
  user: UserLite;
  isSelf: boolean;
}) {
  const t = translator(lang);
  const [mode, setMode] = useState<"edit" | "reset" | null>(null);
  const [pending, start] = useTransition();
  return (
    <div className="flex flex-wrap gap-2">
      <button className="btn btn-sm" onClick={() => setMode("edit")}>
        {t("c.edit")}
      </button>
      <button className="btn btn-sm" onClick={() => setMode("reset")}>
        {t("usr.resetPw")}
      </button>
      {!isSelf && (
        <button
          className="btn btn-sm"
          disabled={pending}
          onClick={() => start(async () => (await toggleActive(user.id)))}
        >
          {user.active ? t("usr.deactivate") : t("usr.activate")}
        </button>
      )}
      {mode === "edit" && (
        <UserForm
          lang={lang}
          depts={depts}
          user={user}
          onClose={() => setMode(null)}
        />
      )}
      {mode === "reset" && (
        <ResetForm lang={lang} user={user} onClose={() => setMode(null)} />
      )}
    </div>
  );
}

function UserForm({
  lang,
  depts,
  user,
  onClose,
}: {
  lang: Lang;
  depts: Dept[];
  user: UserLite | null;
  onClose: () => void;
}) {
  const t = translator(lang);
  const [state, action, pending] = useActionState(saveUser, undefined);
  const [role, setRole] = useState(user?.role ?? "MEMBER");
  const [access, setAccess] = useState<Record<string, Level>>(() =>
    Object.fromEntries(
      depts.map((d) => [d.id, (user?.access[d.id] as Level) ?? "NONE"]),
    ),
  );
  useEffect(() => {
    if (state?.ok) onClose();
  }, [state, onClose]);

  const setAll = (fn: (d: Dept) => Level) =>
    setAccess(Object.fromEntries(depts.map((d) => [d.id, fn(d)])));

  return (
    <Modal
      title={user ? t("usr.editTitle") : t("usr.newTitle")}
      onClose={onClose}
      wide
    >
      <ActionForm action={action} className="space-y-4">
        <input type="hidden" name="id" value={user?.id ?? ""} />
        <div className="grid gap-3 md:grid-cols-2">
          <Field label={t("usr.fullName")}>
            <input
              name="fullName"
              defaultValue={user?.fullName ?? ""}
              className="input"
              required
            />
          </Field>
          <Field label={t("usr.username")}>
            <input
              name="username"
              defaultValue={user?.username ?? ""}
              className="input"
              required
              autoComplete="off"
            />
          </Field>
          <Field label={t("usr.email")}>
            <input
              name="email"
              type="email"
              defaultValue={user?.email ?? ""}
              className="input"
            />
          </Field>
          <Field label={t("usr.role")}>
            <select
              name="role"
              value={role}
              onChange={(e) => {
                const next = e.target.value;
                setRole(next);
                if (next === "ACCOUNTANT")
                  setAll((d) =>
                    d.code === "ACCOUNTING"
                      ? "FULL"
                      : d.code === "ADMIN"
                        ? "NONE"
                        : "VIEW",
                  );
                if (next === "MANAGER")
                  setAll((d) =>
                    ["ACCOUNTING", "ADMIN"].includes(d.code) ? "NONE" : "FULL",
                  );
                if (next === "MEMBER") setAll(() => "NONE");
              }}
              className="input"
            >
              <option value="ADMIN">{t("role.ADMIN")}</option>
              <option value="MANAGER">{t("role.MANAGER")}</option>
              <option value="ACCOUNTANT">{t("role.ACCOUNTANT")}</option>
              <option value="MEMBER">{t("role.MEMBER")}</option>
            </select>
          </Field>
        </div>

        <fieldset
          className={`space-y-2 ${role === "ADMIN" ? "opacity-50" : ""}`}
          disabled={role === "ADMIN"}
        >
          <legend className="label">{t("usr.access")}</legend>
          <p className="help">{t("usr.accessHelp")}</p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => setAll(() => "FULL")}
            >
              {t("usr.allFull")}
            </button>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() =>
                setAll((d) => (d.code === "ACCOUNTING" ? "NONE" : "FULL"))
              }
            >
              {t("usr.allButAcc")}
            </button>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => setAll(() => "NONE")}
            >
              {t("usr.clear")}
            </button>
          </div>
          <div className="divide-y divide-slate-100 rounded-lg border border-slate-200 dark:divide-slate-800 dark:border-slate-800">
            {depts.map((d) => (
              <div
                key={d.id}
                className="flex flex-wrap items-center justify-between gap-2 px-3 py-2"
              >
                <span className="font-medium">{d.name}</span>
                <div className="flex gap-3 text-sm">
                  {(["NONE", "VIEW", "FULL"] as const).map((l) => (
                    <label key={l} className="flex items-center gap-1">
                      <input
                        type="radio"
                        name={`access_${d.id}`}
                        value={l}
                        checked={access[d.id] === l}
                        onChange={() => setAccess((a) => ({ ...a, [d.id]: l }))}
                      />
                      {t(`lvl.${l}`)}
                    </label>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </fieldset>

        {!user && (
          <div className="grid gap-3 md:grid-cols-2">
            <Field label={t("login.password")} help={t("set.pwRule")}>
              <input
                name="password"
                type="password"
                className="input"
                required
                minLength={8}
                autoComplete="new-password"
              />
            </Field>
            <label className="flex items-center gap-2 pt-6 text-sm">
              <input type="checkbox" name="mustChange" defaultChecked />
              {t("usr.forceChange")}
            </label>
          </div>
        )}

        {state?.error && <p className="error">{state.error}</p>}
        <div className="flex justify-end">
          <button className="btn-primary" disabled={pending}>
            {user ? t("c.save") : t("c.create")}
          </button>
        </div>
      </ActionForm>
    </Modal>
  );
}

function ResetForm({
  lang,
  user,
  onClose,
}: {
  lang: Lang;
  user: UserLite;
  onClose: () => void;
}) {
  const t = translator(lang);
  const [state, action, pending] = useActionState(resetPassword, undefined);
  useEffect(() => {
    if (state?.ok) onClose();
  }, [state, onClose]);
  return (
    <Modal title={`${t("usr.resetPw")}: ${user.username}`} onClose={onClose}>
      <ActionForm action={action} className="space-y-3">
        <input type="hidden" name="id" value={user.id} />
        <Field label={t("set.newPw")} help={t("set.pwRule")}>
          <input
            name="password"
            type="password"
            className="input"
            required
            minLength={8}
            autoComplete="new-password"
          />
        </Field>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" name="mustChange" defaultChecked />
          {t("usr.forceChange")}
        </label>
        {state?.error && <p className="error">{state.error}</p>}
        <div className="flex justify-end">
          <button className="btn-primary" disabled={pending}>
            {t("c.save")}
          </button>
        </div>
      </ActionForm>
    </Modal>
  );
}
