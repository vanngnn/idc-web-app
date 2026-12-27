"use client";

import Link from "next/link";
import { Fragment, useCallback, useRef, useState } from "react";
import { ChevronDown, Download, Ship, Upload } from "lucide-react";
import type { Lang } from "@/lib/i18n";
import type { Owner, Vessel } from "@/lib/fleetServer";
import { nameKey } from "@/lib/stock";
import { importFleet } from "@/actions/fleet";
import { ImportForm } from "../ImportForm";
import { Pick, SearchBox, type L } from "../stock/kit";
import { OwnerForm } from "./OwnerForm";
import { VesselForm } from "./VesselForm";

const digitsOf = (s: string | null) => (s ?? "").replace(/\D/g, "");

/** "Tàu & Chủ tàu": owners and vessels as two tabs of one page. */
export function FleetList({ lang, tab, owners, vessels, canEdit }: { lang: Lang; tab: "owners" | "vessels"; owners: Owner[]; vessels: Vessel[]; canEdit: boolean }) {
  const vi = lang === "vi";
  const l: L = (a, b) => (vi ? a : b);
  const [q, setQ] = useState("");
  const [show, setShow] = useState("");
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const [adding, setAdding] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const picker = useRef<HTMLInputElement>(null);
  const close = useCallback(() => setAdding(false), []);
  const closeImport = useCallback(() => setFile(null), []);

  const k = nameKey(q),
    d = /^[\d\s.+()-]+$/.test(q) ? digitsOf(q) : "";
  const has = (...text: (string | null | undefined)[]) => nameKey(text.filter(Boolean).join(" ")).includes(k);
  const ownerOf = new Map(owners.map((o) => [o.id, o]));
  const fleetOf = (id: string) => vessels.filter((v) => v.ownerId === id);
  const isShip = (v: Vessel) => has(v.name, v.aliases, v.imo);
  const ownerRows = owners
    .map((o) => ({ o, own: fleetOf(o.id), direct: !k || has(o.code, o.name, o.taxCode, o.pic, o.email) || (d.length >= 3 && [o.phone, o.taxCode].some((x) => digitsOf(x).includes(d))) }))
    .filter((x) => x.direct || x.own.some(isShip));
  const free = vessels.filter((v) => !v.ownerId).length;
  const vesselRows = vessels.filter((v) => {
    const o = ownerOf.get(v.ownerId ?? "");
    return (show !== "none" || !v.ownerId) && (!k || isShip(v) || has(v.flag, o?.code, o?.name));
  });
  const tabs = [
    ["owners", l("Chủ tàu", "Ship owners")],
    ["vessels", l("Danh mục tàu", "Vessels")],
  ];
  const isOwners = tab === "owners";

  return (
    <section className="card space-y-4">
      <div className="row">
        <h1 className="h1">{l("Tàu & Chủ tàu", "Vessels & owners")}</h1>
        {canEdit && (
          <button type="button" className="btn-primary !rounded-full px-4" onClick={() => setAdding(true)}>
            + {isOwners ? l("Thêm chủ tàu", "Add owner") : l("Thêm tàu", "Add vessel")}
          </button>
        )}
      </div>
      <nav className="flex gap-1 border-b border-slate-200 pb-4 dark:border-slate-700">
        {tabs.map(([key, name]) => (
          <Link key={key} href={"/" + key} aria-current={tab === key ? "page" : undefined} className={`whitespace-nowrap rounded-full px-4 py-2 text-sm font-medium ${tab === key ? "bg-[#10263e] text-white dark:bg-slate-100 dark:text-slate-900" : "text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"}`}>
            {name}
          </Link>
        ))}
      </nav>
      <div className="flex flex-wrap gap-2">
        <SearchBox value={q} onChange={setQ} hint={isOwners ? l("Tìm mã, chủ tàu, tên tàu, MST…", "Find a code, owner, vessel, tax code…") : l("Tìm tên tàu, IMO, chủ tàu…", "Find a vessel, IMO, owner…")} />
        {canEdit && (
          <>
            <input
              ref={picker}
              type="file"
              accept=".xlsx"
              className="hidden"
              aria-label={l("Tệp Excel", "Excel file")}
              onChange={(e) => {
                setFile(e.target.files?.[0] ?? null);
                e.target.value = "";
              }}
            />
            <button type="button" className="btn !rounded-full px-4" onClick={() => picker.current?.click()}>
              <Upload size={15} /> {l("Nhập Excel", "Import Excel")}
            </button>
          </>
        )}
        <a className="btn !rounded-full px-4" href={"/api/fleet-export?kind=" + tab}>
          <Download size={15} /> {l("Xuất Excel", "Export to Excel")}
        </a>
      </div>

      {isOwners ? (
        <div className="overflow-x-auto">
          <table className="table">
            <thead>
              <tr>
                <th>{l("Mã / Chủ tàu", "Code / Owner")}</th>
                <th className="hidden sm:table-cell">{l("PIC / SĐT", "PIC / Phone")}</th>
                <th className="!text-right">{l("Số tàu", "Vessels")}</th>
                <th className="w-12" />
              </tr>
            </thead>
            <tbody>
              {ownerRows.map(({ o, own, direct }) => {
                // found through one of its vessels: open, so it is clear why it is listed
                const on = open[o.id] ?? !direct;
                return (
                  <Fragment key={o.id}>
                    <tr>
                      <td>
                        <Link className="link font-medium" href={"/owners/" + o.id}>
                          {o.code}
                        </Link>
                        <div className="text-xs text-slate-500">{o.name}</div>
                      </td>
                      <td className="hidden sm:table-cell">
                        {o.pic || (o.phone ? "" : "—")}
                        {o.phone && (
                          <a className="link block whitespace-nowrap text-xs" href={"tel:" + o.phone.replace(/[^\d+]/g, "")}>
                            {o.phone}
                          </a>
                        )}
                      </td>
                      <td className="text-right tabular-nums">{own.length}</td>
                      <td>
                        <button type="button" aria-expanded={on} aria-label={l(`Danh sách tàu của ${o.code}`, `Vessels of ${o.code}`)} className="rounded-full p-2 hover:bg-slate-100 dark:hover:bg-slate-800" onClick={() => setOpen({ ...open, [o.id]: !on })}>
                          <ChevronDown size={16} className={`transition ${on ? "rotate-180" : ""}`} />
                        </button>
                      </td>
                    </tr>
                    {on && (
                      <tr>
                        <td colSpan={4} className="!pt-0">
                          {own.length ? (
                            <ul className="flex flex-wrap gap-2 pb-1">
                              {own.map((v) => (
                                <li key={v.id}>
                                  <Link className={`flex items-center gap-1.5 rounded-full border px-3 py-1 text-sm hover:bg-slate-50 dark:hover:bg-slate-800 ${k && !direct && isShip(v) ? "border-sky-500" : "border-slate-200 dark:border-slate-700"}`} href={"/vessels/" + v.id}>
                                    <Ship size={14} aria-hidden /> {v.name}
                                  </Link>
                                </li>
                              ))}
                            </ul>
                          ) : (
                            <p className="muted">{l("Chưa có tàu nào.", "No vessels yet.")}</p>
                          )}
                        </td>
                      </tr>
                    )}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <>
          <Pick label={l("Chủ tàu", "Owner")} value={show} onChange={setShow} className="sm:max-w-xs">
            <option value="">{l("Tất cả tàu", "All vessels")}</option>
            <option value="none">{l(`Chưa có chủ tàu (${free})`, `Without an owner (${free})`)}</option>
          </Pick>
          <div className="overflow-x-auto">
            <table className="table">
              <thead>
                <tr>
                  <th>{l("Tên tàu / IMO", "Vessel / IMO")}</th>
                  <th>{l("Cờ tàu", "Flag")}</th>
                  <th>{l("Chủ tàu", "Owner")}</th>
                </tr>
              </thead>
              <tbody>
                {vesselRows.map((v) => {
                  const o = ownerOf.get(v.ownerId ?? "");
                  return (
                    <tr key={v.id}>
                      <td>
                        <Link className="link font-medium" href={"/vessels/" + v.id}>
                          {v.name}
                        </Link>
                        {v.imo && <div className="text-xs text-slate-500">IMO {v.imo}</div>}
                      </td>
                      <td>{v.flag || "—"}</td>
                      <td>
                        {o ? (
                          <Link className="link" href={"/owners/" + o.id}>
                            {o.code}
                          </Link>
                        ) : (
                          <span className="text-slate-500">{l("Chưa có", "None")}</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}
      <p className="muted">
        {isOwners
          ? owners.length
            ? l(`Hiển thị ${ownerRows.length} chủ tàu`, `Showing ${ownerRows.length} owners`)
            : l("Chưa có chủ tàu nào.", "No owners yet.")
          : vessels.length
            ? l(`Hiển thị ${vesselRows.length} tàu`, `Showing ${vesselRows.length} vessels`)
            : l("Chưa có tàu nào.", "No vessels yet.")}
      </p>
      {adding && (isOwners ? <OwnerForm l={l} o={null} vessels={vessels} onClose={close} /> : <VesselForm l={l} v={null} owners={owners} onClose={close} />)}
      {file && (
        <ImportForm
          key={file.name + file.lastModified}
          l={l}
          file={file}
          kind={tab}
          action={importFleet}
          heads={isOwners ? [l("Mã", "Code"), l("Chủ tàu", "Owner"), l("Tàu", "Vessels")] : [l("Tên tàu", "Vessel"), "IMO", l("Chủ tàu", "Owner")]}
          noun={isOwners ? [l("chủ tàu", "owner"), l("chủ tàu", "owners")] : [l("tàu", "vessel"), l("tàu", "vessels")]}
          onClose={closeImport}
        />
      )}
    </section>
  );
}
