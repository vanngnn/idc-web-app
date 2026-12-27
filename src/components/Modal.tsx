"use client";

import { useEffect } from "react";

export function Modal({
  title,
  subtitle,
  icon,
  hideClose,
  onClose,
  children,
  wide,
  full,
}: {
  title: string;
  subtitle?: string;
  icon?: React.ReactNode;
  /** for forms that have their own Cancel button */
  hideClose?: boolean;
  onClose: () => void;
  children: React.ReactNode;
  wide?: boolean;
  /** room for a document beside the form */
  full?: boolean;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-50 !m-0 flex items-start justify-center overflow-y-auto bg-black/40 p-4"
      onMouseDown={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={`card my-8 w-full ${full ? "max-w-7xl" : wide ? "max-w-3xl" : "max-w-lg"}`}
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="mb-4 flex items-center justify-between">
          <div className="flex items-center gap-2">
            {icon}
            <div>
            <h2 className="text-lg font-semibold">{title}</h2>
            {subtitle && <p className="muted">{subtitle}</p>}
            </div>
          </div>
          {!hideClose && (
          <button
            type="button"
            aria-label="Đóng"
            className="btn btn-sm"
            onClick={onClose}
          >
            ✕
          </button>
          )}
        </div>
        {children}
      </div>
    </div>
  );
}

/** Small labelled field wrapper. */
export function Field({
  label,
  help,
  children,
  className,
}: {
  label: string;
  help?: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={className}>
      <label className="label">{label}</label>
      {children}
      {help && <p className="help">{help}</p>}
    </div>
  );
}
