"use client";

import Link from "next/link";
import { useEffect, useId, useRef, useState, useTransition } from "react";
import { nameKey } from "@/lib/stock";
import { quickAddVendor, vendorNames } from "@/actions/vendors";

type Directory = Awaited<ReturnType<typeof vendorNames>>;
/** One request serves every picker on the page; it is asked again after a minute. */
let cached: { at: number; data: Promise<Directory> } | null = null;
const load = () => {
  if (!cached || Date.now() - cached.at > 60_000) cached = { at: Date.now(), data: vendorNames() };
  return cached.data;
};

/**
 * Text field that suggests suppliers from the directory. Other names may still be typed (a taxi, a
 * restaurant…); those can be added to the directory from here.
 */
export function VendorInput({
  l,
  value,
  onChange,
  /** in tight rows: suggestions only, without the line underneath */
  compact,
  ...input
}: { l: (vi: string, en: string) => string; value: string; onChange: (v: string) => void; compact?: boolean } & Omit<React.InputHTMLAttributes<HTMLInputElement>, "value" | "onChange" | "list">) {
  const list = useId();
  const [dir, setDir] = useState<Directory | null>(null);
  const [error, setError] = useState("");
  const [busy, start] = useTransition();
  useEffect(() => {
    let on = true;
    load().then(
      (d) => on && setDir(d),
      () => {
        // without the directory the name is simply typed
        cached = null;
      },
    );
    return () => {
      on = false;
    };
  }, []);
  const key = nameKey(value);
  const known = !key || !dir || dir.list.some((v) => v.names.includes(key));
  return (
    <>
      <input maxLength={200} autoComplete="off" {...input} list={list} value={value} onChange={(e) => (setError(""), onChange(e.target.value))} />
      <datalist id={list}>
        {dir?.list.map((v) => (
          <option key={v.hint} value={v.name}>
            {v.hint}
          </option>
        ))}
      </datalist>
      {!compact && !known && (
        <span className="mt-1 block text-xs text-slate-500">
          {l("Chưa có trong danh mục nhà cung cấp.", "Not in the supplier directory.")}{" "}
          {dir?.canAdd && (
            <button
              type="button"
              className="link"
              disabled={busy}
              // a label around the field would otherwise take the click
              onClick={(e) => {
                e.preventDefault();
                start(async () => {
                  const r = await quickAddVendor(value);
                  if (r.error) return setError(r.error);
                  cached = null;
                  setDir(await load());
                });
              }}
            >
              {l("Thêm vào danh mục", "Add it")}
            </button>
          )}
        </span>
      )}
      {error && <span className="block text-xs text-red-600 dark:text-red-400">{error}</span>}
    </>
  );
}

/** The same field for plain forms that are cleared after saving. */
export function VendorTitle({ vi, hint }: { vi: boolean; hint: string }) {
  const [value, setValue] = useState("");
  const box = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const form = box.current?.closest("form");
    const clear = () => setValue("");
    form?.addEventListener("reset", clear);
    return () => form?.removeEventListener("reset", clear);
  }, []);
  return (
    <span ref={box}>
      <VendorInput l={(a, b) => (vi ? a : b)} compact name="title" required className="input" placeholder={hint} aria-label={hint} value={value} onChange={setValue} />
    </span>
  );
}

/** A supplier's name, linked to its profile when it is in the directory. */
export function VendorName({ name, id }: { name: string | null | undefined; id: string | undefined }) {
  if (!name) return <>—</>;
  return id ? (
    <Link className="link" href={"/vendors/" + id}>
      {name}
    </Link>
  ) : (
    <>{name}</>
  );
}
