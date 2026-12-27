"use client";

import { useState } from "react";
import type { TripResult } from "@/actions/trip";
import type { TripData, TripStatus } from "@/lib/trip";
import type { L } from "../stock/kit";

export type TripState = { rev: number; status: TripStatus; data: TripData };

/** The stored Trip Account, and a way to run server steps on it one at a time. */
export function useTrip(start: TripState, l: L) {
  const [saved, setSaved] = useState(start);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [note, setNote] = useState("");
  /** Runs one server step and takes over what it stored. Null when it was refused. */
  const step = async (label: string, act: () => Promise<TripResult>): Promise<TripState | null> => {
    setBusy(label);
    setError("");
    setNote("");
    try {
      const r = await act();
      if (!r.ok) {
        setError(r.error);
        return null;
      }
      const now = { rev: r.rev, status: r.status, data: r.data };
      setSaved(now);
      if (r.note) setNote(r.note);
      return now;
    } catch {
      setError(l("Không kết nối được máy chủ. Kiểm tra mạng rồi thử lại.", "Couldn't reach the server. Check your connection and try again."));
      return null;
    } finally {
      setBusy("");
    }
  };
  return { saved, busy, error, setError, note, step };
}
