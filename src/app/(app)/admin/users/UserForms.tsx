"use client";

import { useState } from "react";
import { ShieldCheck } from "lucide-react";
import type { AccessLevel } from "@/db/schema";
import { translator, type Lang } from "@/lib/i18n";
import { defaultAccess, POSITION, POSITIONS, type Position } from "@/lib/people";
import { Modal } from "@/components/Modal";
import { caption } from "@/components/ServiceFormParts";
import { Pick, field, type L } from "@/components/stock/kit";
import { useSaveForm } from "@/components/useSaveForm";
import { resetPassword, saveUser } from "./actions";
import { AccessBadges, approverText, levelName, type Dept, type Person } from "./people";

const LEVELS: AccessLevel[] = ["NONE", "VIEW", "FULL"];
const rule = "space-y-3 border-t border-slate-200 pt-4 dark:border-slate-700";
const check = "h-4 w-4 accent-slate-700 dark:accent-slate-300";

export function UserForm({
  lang,
  ready,
  depts,
  users,
  user,
  self,
  openAccess,
  onCreated,
  onClose,
}: {
  lang: Lang;
  /** main departments can be saved */
  ready: boolean;
  depts: Dept[];
  users: Person[];
  user?: Person;
  self?: boolean;
  openAccess?: boolean;
  onCreated: (x: { name: string; username: string; dept: string }) => void;
  onClose: () => void;
}) {
  const vi = lang === "vi";
  const l: L = (a, b) => (vi ? a : b);
  const t = translator(lang);
  const [x, setX] = useState({
    fullName: user?.fullName ?? "",
    username: user?.username ?? "",
    email: user?.email ?? "",
    role: user?.role ?? "MEMBER",
    deptId: user?.deptId ?? "",
    position: (user?.position ?? "STAFF") as Position,
    password: "",
    mustChange: true,
  });
  const usual = defaultAccess(x.role, x.deptId, depts);
  // an existing user keeps exactly what they have until somebody changes it here
  const [custom, setCustom] = useState(() => !!user && user.role !== "ADMIN" && (!!openAccess || depts.some((d) => (user.access[d.id] ?? "NONE") !== usual[d.id])));
  const [access, setAccess] = useState<Record<string, AccessLevel>>(() => (user ? user.access : {}));
  const f = useSaveForm(
    l,
    async (prev, fd) => {
      const r = await saveUser(prev, fd);
      if (r.ok && !user) onCreated({ name: x.fullName.trim(), username: x.username.trim(), dept: depts.find((d) => d.id === x.deptId)?.name ?? "" });
      return r;
    },
    onClose,
  );
  const set = (p: Partial<typeof x>) => {
    f.touch();
    setX((old) => ({ ...old, ...p }));
  };
  const admin = x.role === "ADMIN";
  const given = custom ? access : usual;

  return (
    <Modal title={user ? t("usr.editTitle") : t("usr.newTitle")} wide onClose={f.leave}>
      <form
        className="space-y-5"
        onSubmit={(e) => {
          e.preventDefault();
          const fd = new FormData();
          for (const [k, v] of Object.entries({ id: user?.id ?? "", fullName: x.fullName, username: x.username, email: x.email, role: x.role, deptId: x.deptId, position: x.position, password: x.password })) fd.set(k, v);
          if (x.mustChange) fd.set("mustChange", "on");
          if (custom && !admin) {
            fd.set("custom", "on");
            for (const d of depts) fd.set("access_" + d.id, access[d.id] ?? "NONE");
          }
          f.send(fd);
        }}
      >
        <section className={rule}>
          <h3 className="font-semibold">{l("Thông tin cá nhân", "Personal details")}</h3>
          <label className="block">
            <span className={caption}>{t("usr.fullName")} *</span>
            <input className={field} required maxLength={120} value={x.fullName} placeholder={l("Nhập họ và tên", "Enter full name")} onChange={(e) => set({ fullName: e.target.value })} />
          </label>
          <div className="grid gap-3 sm:grid-cols-2">
            <label>
              <span className={caption}>{t("usr.username")} *</span>
              <input className={field} required maxLength={60} autoComplete="off" autoCapitalize="none" value={x.username} placeholder="ten.nguoidung" onChange={(e) => set({ username: e.target.value })} />
            </label>
            <label>
              <span className={caption}>{t("usr.email")}</span>
              <input className={field} type="email" maxLength={200} value={x.email} placeholder={l("Email công ty", "Company email")} onChange={(e) => set({ email: e.target.value })} />
            </label>
          </div>
        </section>

        <section className={rule}>
          <h3 className="font-semibold">{l("Phòng ban & Vai trò", "Department & role")}</h3>
          <div className={`grid gap-3 ${ready ? "sm:grid-cols-3" : ""}`}>
            {ready && (
              <div>
                <span className={caption}>{l("Phòng ban chính", "Main department")}</span>
                <Pick label={l("Phòng ban chính", "Main department")} value={x.deptId} onChange={(v) => set({ deptId: v, ...(v ? {} : { position: "STAFF" as const }) })}>
                  <option value="">{l("Chọn phòng ban", "Choose a department")}</option>
                  {depts.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name}
                    </option>
                  ))}
                </Pick>
              </div>
            )}
            <div>
              <span className={caption}>{t("usr.role")}</span>
              <Pick label={t("usr.role")} value={x.role} onChange={(v) => set({ role: v })}>
                {(self ? (["ADMIN"] as const) : (["MEMBER", "ACCOUNTANT", "MANAGER", "ADMIN"] as const)).map((r) => (
                  <option key={r} value={r}>
                    {t(`role.${r}`)}
                  </option>
                ))}
              </Pick>
            </div>
            {ready && (
              <div>
                <span className={caption}>{l("Chức vụ", "Position")}</span>
                <Pick label={l("Chức vụ", "Position")} value={x.position} onChange={(v) => set({ position: v as Position })}>
                  {POSITIONS.map((p) => (
                    <option key={p} value={p} disabled={!x.deptId && p !== "STAFF"}>
                      {l(...POSITION[p])}
                    </option>
                  ))}
                </Pick>
              </div>
            )}
          </div>
          <div className="space-y-2 rounded-xl bg-slate-100 p-3 text-sm dark:bg-slate-800">
            <p className="flex items-center gap-2 font-medium">
              <ShieldCheck size={16} aria-hidden /> {custom && !admin ? l("Quyền tùy chỉnh", "Custom access") : l("Quyền mặc định theo phòng ban và vai trò", "Default access for this department and role")}
            </p>
            <AccessBadges l={l} depts={depts} user={{ role: x.role, access: given }} />
            {ready && (
              <p className="text-slate-600 dark:text-slate-400">
                {l("Người duyệt chi phí được xác định theo trưởng nhóm và phó nhóm của phòng ban", "Expenses are approved by the department's lead and deputy")}: <b className="font-medium">{approverText(l, depts, users, { id: user?.id, deptId: x.deptId })}</b>
              </p>
            )}
          </div>
          {!admin && (
            <>
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  className={check}
                  checked={custom}
                  onChange={(e) => {
                    f.touch();
                    // start from what they would have had
                    if (e.target.checked) setAccess(usual);
                    setCustom(e.target.checked);
                  }}
                />
                {l("Tùy chỉnh quyền truy cập", "Customise access")}
              </label>
              {custom && (
                <div className="divide-y divide-slate-100 rounded-xl border border-slate-200 dark:divide-slate-800 dark:border-slate-700">
                  {depts.map((d) => (
                    <fieldset key={d.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-sm">
                      <legend className="sr-only">{d.name}</legend>
                      <span aria-hidden className="font-medium">
                        {d.name}
                      </span>
                      <span className="flex flex-wrap gap-x-4 gap-y-1">
                        {LEVELS.map((v) => (
                          <label key={v} className="flex items-center gap-1.5">
                            <input
                              type="radio"
                              className="accent-slate-700 dark:accent-slate-300"
                              name={"access_" + d.id}
                              checked={(access[d.id] ?? "NONE") === v}
                              onChange={() => {
                                f.touch();
                                setAccess((old) => ({ ...old, [d.id]: v }));
                              }}
                            />
                            {levelName(v, l)}
                          </label>
                        ))}
                      </span>
                    </fieldset>
                  ))}
                </div>
              )}
            </>
          )}
        </section>

        {!user && (
          <section className={rule}>
            <h3 className="font-semibold">{l("Tài khoản", "Account")}</h3>
            <Password l={l} label={l("Mật khẩu tạm thời", "Temporary password")} help={t("set.pwRule")} force={t("usr.forceChange")} value={x.password} must={x.mustChange} onChange={set} />
          </section>
        )}
        <End l={l} f={f} text={user ? l("Lưu", "Save") : l("Tạo người dùng", "Create user")} />
      </form>
    </Modal>
  );
}

function Password({ l, label, help, force, value, must, onChange }: { l: L; label: string; help: string; force: string; value: string; must: boolean; onChange: (p: { password?: string; mustChange?: boolean }) => void }) {
  return (
    <>
      <label className="block">
        <span className={caption}>{label} *</span>
        <input className={field} type="password" required minLength={8} autoComplete="new-password" value={value} placeholder={l("Nhập mật khẩu", "Enter a password")} onChange={(e) => onChange({ password: e.target.value })} />
        <span className="help block">{help}</span>
      </label>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" className={check} checked={must} onChange={(e) => onChange({ mustChange: e.target.checked })} />
        {force}
      </label>
    </>
  );
}

function End({ l, f, text }: { l: L; f: ReturnType<typeof useSaveForm>; text: string }) {
  return (
    <>
      {f.error && (
        <p className="error" role="alert">
          {f.error}
        </p>
      )}
      <div className="flex justify-end gap-2 border-t border-slate-200 pt-4 dark:border-slate-700">
        <button type="button" className="btn !rounded-full px-5" onClick={f.leave}>
          {l("Hủy", "Cancel")}
        </button>
        <button className="btn-primary !rounded-full px-5" disabled={f.pending}>
          {f.pending ? l("Đang lưu…", "Saving…") : text}
        </button>
      </div>
    </>
  );
}

export function ResetForm({ lang, user, onClose }: { lang: Lang; user: Person; onClose: () => void }) {
  const l: L = (a, b) => (lang === "vi" ? a : b);
  const t = translator(lang);
  const f = useSaveForm(l, resetPassword, onClose);
  const [x, setX] = useState({ password: "", mustChange: true });
  return (
    <Modal title={t("usr.resetPw")} subtitle={`${user.fullName} · ${user.username}`} onClose={f.leave}>
      <form
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          f.send({ id: user.id, password: x.password, ...(x.mustChange ? { mustChange: "on" } : {}) });
        }}
      >
        <Password
          l={l}
          label={t("set.newPw")}
          help={t("set.pwRule")}
          force={t("usr.forceChange")}
          value={x.password}
          must={x.mustChange}
          onChange={(p) => {
            f.touch();
            setX((old) => ({ ...old, ...p }));
          }}
        />
        <End l={l} f={f} text={l("Lưu", "Save")} />
      </form>
    </Modal>
  );
}
