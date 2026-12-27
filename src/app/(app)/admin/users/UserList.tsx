"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, KeyRound, Lock, MoreHorizontal, PanelRight, Pencil, Unlock, X } from "lucide-react";
import { translator, type Lang } from "@/lib/i18n";
import { POSITION } from "@/lib/people";
import { Modal } from "@/components/Modal";
import { GREEN, GREY, Pick, SearchBox, type L } from "@/components/stock/kit";
import { setActive } from "./actions";
import { ResetForm, UserForm } from "./UserForms";
import { AccessBadges, approverText, levelName, levelOf, type Dept, type Person } from "./people";

const ROLES = ["ADMIN", "MANAGER", "ACCOUNTANT", "MEMBER"] as const;
const plain = (s: string) => s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/g, "d");
const initials = (name: string) => name.trim().split(/\s+/).slice(-2).map((w) => w[0]).join("").toUpperCase();

type Open = { kind: "edit"; id: string; access?: boolean } | { kind: "add" } | { kind: "reset"; id: string } | null;

export function UserList({ lang, me, ready, depts, users }: { lang: Lang; me: string; ready: boolean; depts: Dept[]; users: Person[] }) {
  const vi = lang === "vi";
  const l: L = (a, b) => (vi ? a : b);
  const t = translator(lang);
  const router = useRouter();
  const [q, setQ] = useState("");
  const [role, setRole] = useState("");
  const [panel, setPanel] = useState<string | null>(null);
  const [menu, setMenu] = useState<{ id: string; top: number; right: number } | null>(null);
  const [form, setForm] = useState<Open>(null);
  const [created, setCreated] = useState<{ name: string; username: string; dept: string } | null>(null);
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  const closeForm = useCallback(() => setForm(null), []);
  const closePanel = useCallback(() => setPanel(null), []);
  const closeMenu = useCallback(() => setMenu(null), []);

  const words = plain(q).split(/\s+/).filter(Boolean);
  const shown = users.filter((u) => (!role || u.role === role) && words.every((w) => plain(`${u.fullName} ${u.username} ${u.email ?? ""}`).includes(w)));
  const person = users.find((u) => u.id === panel);
  const target = form && form.kind !== "add" ? users.find((u) => u.id === form.id) : undefined;
  const menuUser = users.find((u) => u.id === menu?.id);

  const lock = (u: Person) => {
    if (!confirm(u.active ? l(`Khóa tài khoản ${u.fullName}? Người này sẽ không đăng nhập được nữa.`, `Lock ${u.fullName}'s account? They will no longer be able to sign in.`) : l(`Mở khóa tài khoản ${u.fullName}?`, `Unlock ${u.fullName}'s account?`))) return;
    setError("");
    start(async () => {
      const r = await setActive(u.id, !u.active);
      if (r.error) setError(r.error);
      router.refresh();
    });
  };

  return (
    <div className="space-y-4">
      <div className="card space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="h1">{l("Người dùng", "Users")}</h1>
          <button type="button" className="btn-primary !rounded-full px-5" onClick={() => setForm({ kind: "add" })}>
            {t("usr.add")}
          </button>
        </div>
        {!ready && <p className="notice">{l("Phòng ban chính sẽ dùng được sau khi cập nhật cơ sở dữ liệu.", "Main departments become available once the database is updated.")}</p>}
        <div className="flex flex-wrap gap-2">
          <SearchBox value={q} onChange={setQ} hint={l("Tìm tên, tài khoản…", "Search name or account…")} />
          <Pick label={t("usr.role")} value={role} onChange={setRole} className="w-full sm:w-56">
            <option value="">{l("Tất cả vai trò", "All roles")}</option>
            {ROLES.map((r) => (
              <option key={r} value={r}>
                {t(`role.${r}`)}
              </option>
            ))}
          </Pick>
        </div>
        {error && !person && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <div className="-mx-5 overflow-x-auto">
          <table className="table">
            <thead>
              <tr>
                <th className="!pl-5">{l("Người dùng", "User")}</th>
                <th className="hidden sm:table-cell">{t("usr.role")}</th>
                <th>{l("Quyền truy cập", "Access")}</th>
                <th className="hidden sm:table-cell">{t("usr.status")}</th>
                <th className="!pr-5">
                  <span className="sr-only">{t("c.actions")}</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {shown.map((u) => (
                <tr key={u.id} className="cursor-pointer" onClick={() => setPanel(u.id)}>
                  <td className="!pl-5">
                    <span className="flex items-center gap-3">
                      <span className="hidden sm:block">
                        <Avatar name={u.fullName} />
                      </span>
                      <span className="min-w-0">
                        <button
                          type="button"
                          className="block text-left font-medium hover:underline"
                          onClick={(e) => {
                            e.stopPropagation();
                            setPanel(u.id);
                          }}
                        >
                          {u.fullName}
                        </button>
                        <span className="muted block break-all">{u.username}</span>
                        <span className="muted block sm:hidden">
                          {t(`role.${u.role}` as "role.ADMIN")}
                          {!u.active && ` · ${l("Đã khóa", "Locked")}`}
                        </span>
                      </span>
                    </span>
                  </td>
                  <td className="hidden sm:table-cell">{t(`role.${u.role}` as "role.ADMIN")}</td>
                  <td>
                    <AccessBadges l={l} depts={depts} user={u} />
                  </td>
                  <td className="hidden sm:table-cell">
                    <State l={l} active={u.active} />
                  </td>
                  <td className="!pr-5 text-right" onClick={(e) => e.stopPropagation()}>
                    <button
                      type="button"
                      className="rounded-md p-2 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                      aria-haspopup="menu"
                      aria-expanded={menu?.id === u.id}
                      aria-label={`${t("c.actions")}: ${u.fullName}`}
                      onClick={(e) => {
                        const r = e.currentTarget.getBoundingClientRect();
                        // opens upwards near the bottom of the screen
                        setMenu(menu?.id === u.id ? null : { id: u.id, top: r.bottom + 190 > innerHeight ? Math.max(8, r.top - 184) : r.bottom + 4, right: document.documentElement.clientWidth - r.right });
                      }}
                    >
                      <MoreHorizontal size={18} aria-hidden />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {!shown.length && <p className="muted px-5 py-6 text-center">{l("Không tìm thấy người dùng nào.", "No users found.")}</p>}
        </div>
      </div>

      {menu && menuUser && (
        <Menu at={menu} onClose={closeMenu}>
          <MenuItem icon={PanelRight} text={l("Xem chi tiết", "View details")} onClick={() => setPanel(menuUser.id)} />
          <MenuItem icon={Pencil} text={l("Sửa thông tin", "Edit details")} onClick={() => setForm({ kind: "edit", id: menuUser.id })} />
          <MenuItem icon={KeyRound} text={t("usr.resetPw")} onClick={() => setForm({ kind: "reset", id: menuUser.id })} />
          {menuUser.id !== me && <MenuItem red={menuUser.active} icon={menuUser.active ? Lock : Unlock} text={menuUser.active ? l("Khóa tài khoản", "Lock account") : l("Mở khóa tài khoản", "Unlock account")} onClick={() => lock(menuUser)} />}
        </Menu>
      )}

      {person && (
        <Panel name={person.fullName} busy={!!form} closeText={t("c.close")} onClose={closePanel}>
          <header className="flex items-start gap-3 pr-10">
            <Avatar name={person.fullName} big />
            <div className="min-w-0">
              <h2 className="text-lg font-semibold">{person.fullName}</h2>
              <p className="muted break-all">{person.username}</p>
              <div className="mt-2">
                <State l={l} active={person.active} />
              </div>
            </div>
          </header>
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
          <dl className={`${line} grid grid-cols-2 gap-x-4 gap-y-3 text-sm`}>
            {(
              [
                [t("usr.role"), t(`role.${person.role}` as "role.ADMIN")],
                [l("Phòng ban chính", "Main department"), depts.find((d) => d.id === person.deptId)?.name],
                [t("usr.email"), person.email],
                [l("Chức vụ", "Position"), person.deptId && l(...POSITION[person.position])],
                [t("usr.lastLogin"), person.lastLogin || l("Chưa đăng nhập", "Never")],
                [l("Người duyệt chi phí", "Expense approver"), approverText(l, depts, users, person)],
              ] as [string, string | null | undefined][]
            ).map(([k, v]) => (
              <div key={k} className="min-w-0">
                <dt className="muted">{k}</dt>
                <dd className="break-words font-medium">{v || "—"}</dd>
              </div>
            ))}
          </dl>
          <section className={line}>
            <div className="mb-2 flex items-center justify-between gap-2">
              <h3 className="font-semibold">{l("Quyền truy cập", "Access")}</h3>
              {person.role !== "ADMIN" && (
                <button type="button" className="btn btn-sm !rounded-full !px-3 !py-1.5" onClick={() => setForm({ kind: "edit", id: person.id, access: true })}>
                  {l("Chỉnh sửa", "Edit")}
                </button>
              )}
            </div>
            <ul className="space-y-2.5 text-sm">
              {depts.map((d) => {
                const v = levelOf(person, d.id);
                const odd = d.code === "ADMIN" && person.role !== "ADMIN" && person.deptId !== d.id && v !== "NONE";
                return (
                  <li key={d.id} className="flex items-start justify-between gap-3">
                    <span>{d.name}</span>
                    <span className="text-right">
                      <span className={v === "FULL" ? "text-emerald-700 dark:text-emerald-400" : v === "VIEW" ? "text-sky-700 dark:text-sky-400" : "text-slate-500"}>{levelName(v, l)}</span>
                      {odd && <span className="block text-xs text-orange-700 dark:text-orange-400">{l("Cần xác minh: không thuộc phòng ban này", "Check this: not in this department")}</span>}
                    </span>
                  </li>
                );
              })}
            </ul>
          </section>
          <div className={`${line} space-y-2`}>
            <button type="button" className="btn w-full !rounded-full" onClick={() => setForm({ kind: "edit", id: person.id })}>
              <Pencil size={14} aria-hidden /> {l("Sửa thông tin", "Edit details")}
            </button>
            <button type="button" className="btn w-full !rounded-full" onClick={() => setForm({ kind: "reset", id: person.id })}>
              <KeyRound size={14} aria-hidden /> {t("usr.resetPw")}
            </button>
            {person.id !== me && (
              <button type="button" className={`${person.active ? "btn-danger" : "btn"} w-full !rounded-full`} disabled={pending} onClick={() => lock(person)}>
                {person.active ? <Lock size={14} aria-hidden /> : <Unlock size={14} aria-hidden />} {person.active ? l("Khóa tài khoản", "Lock account") : l("Mở khóa tài khoản", "Unlock account")}
              </button>
            )}
          </div>
        </Panel>
      )}

      {(form?.kind === "add" || (form?.kind === "edit" && target)) && <UserForm lang={lang} ready={ready} depts={depts} users={users} user={target} self={target?.id === me} openAccess={form.kind === "edit" && form.access} onCreated={setCreated} onClose={closeForm} />}
      {form?.kind === "reset" && target && <ResetForm lang={lang} user={target} onClose={closeForm} />}
      {created && (
        <Modal title={l("Đã tạo người dùng", "User created")} onClose={() => setCreated(null)}>
          <div className="space-y-5">
            <div role="status" className="flex flex-col items-center gap-1 text-center">
              <CheckCircle2 size={44} strokeWidth={1.6} className="text-emerald-600 dark:text-emerald-400" aria-hidden />
              <p className="text-xl font-semibold">{created.name}</p>
              <p className="muted">{[created.username, created.dept].filter(Boolean).join(" · ")}</p>
            </div>
            <div className="grid gap-2 sm:grid-cols-2">
              <Link className="btn !rounded-full" href="/dashboard">
                {l("Về trang chủ", "Back to home page")}
              </Link>
              <button type="button" autoFocus className="btn-primary !rounded-full" onClick={() => setCreated(null)}>
                {l("Xong", "Done")}
              </button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}

const line = "border-t border-slate-200 pt-4 dark:border-slate-700";

function Avatar({ name, big }: { name: string; big?: boolean }) {
  return (
    <span aria-hidden className={`flex shrink-0 items-center justify-center rounded-full bg-slate-100 font-semibold dark:bg-slate-800 ${big ? "h-12 w-12" : "h-9 w-9 text-xs"}`}>
      {initials(name)}
    </span>
  );
}

const State = ({ l, active }: { l: L; active: boolean }) => <span className={`pill whitespace-nowrap ${active ? GREEN : GREY}`}>{active ? l("Hoạt động", "Active") : l("Đã khóa", "Locked")}</span>;

/** Side panel on the right; the form opened from it handles Escape first. */
function Panel({ name, busy, closeText, onClose, children }: { name: string; busy: boolean; closeText: string; onClose: () => void; children: React.ReactNode }) {
  const close = useRef<HTMLButtonElement>(null);
  useEffect(() => close.current?.focus(), []);
  useEffect(() => {
    if (busy) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [busy, onClose]);
  return (
    <div className="fixed inset-0 z-40 !m-0 bg-black/40" onMouseDown={onClose}>
      <div role="dialog" aria-modal="true" aria-label={name} className="absolute inset-y-0 right-0 w-full max-w-md space-y-4 overflow-y-auto border-l border-slate-200 bg-white p-5 shadow-xl dark:border-slate-800 dark:bg-slate-900" onMouseDown={(e) => e.stopPropagation()}>
        <button ref={close} type="button" aria-label={closeText} className="absolute right-4 top-4 rounded-md p-2 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800" onClick={onClose}>
          <X size={18} />
        </button>
        {children}
      </div>
    </div>
  );
}

function Menu({ at, onClose, children }: { at: { top: number; right: number }; onClose: () => void; children: React.ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    box.current?.querySelector("button")?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") return onClose();
      if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
      e.preventDefault();
      const all = [...(box.current?.querySelectorAll("button") ?? [])];
      const i = all.indexOf(document.activeElement as HTMLButtonElement);
      all[(i + (e.key === "ArrowDown" ? 1 : -1) + all.length) % all.length]?.focus();
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("resize", onClose);
    window.addEventListener("scroll", onClose, true);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("resize", onClose);
      window.removeEventListener("scroll", onClose, true);
    };
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-30 !m-0" onClick={onClose}>
      <div ref={box} role="menu" style={at} className="absolute w-52 rounded-xl border border-slate-200 bg-white p-1 shadow-lg dark:border-slate-700 dark:bg-slate-900">
        {children}
      </div>
    </div>
  );
}

function MenuItem({ icon: Icon, text, red, onClick }: { icon: typeof Lock; text: string; red?: boolean; onClick: () => void }) {
  return (
    <button type="button" role="menuitem" className={`flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm hover:bg-slate-100 dark:hover:bg-slate-800 ${red ? "text-red-600 dark:text-red-400" : ""}`} onClick={onClick}>
      <Icon size={15} aria-hidden /> {text}
    </button>
  );
}
