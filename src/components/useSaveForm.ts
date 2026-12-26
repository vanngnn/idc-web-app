"use client";

import { startTransition, useActionState, useEffect, useState } from "react";
import { useRouter } from "next/navigation";

type Result = { ok?: boolean; error?: string };

/** State of a pop-up form: closes once saved, and asks before throwing away typed changes. */
export function useSaveForm(l: (vi: string, en: string) => string, save: (prev: Result | undefined, fd: FormData) => Promise<Result>, onClose: () => void) {
  const router = useRouter();
  const [state, action, pending] = useActionState(save, undefined);
  const [changed, setChanged] = useState(false);
  useEffect(() => {
    if (state?.ok) {
      onClose();
      router.refresh();
    }
  }, [state, onClose, router]);
  const leave = () => {
    if (!changed || confirm(l("Bỏ các thông tin chưa lưu?", "Discard what you haven't saved?"))) onClose();
  };
  const send = (data: FormData | Record<string, string>) => {
    let fd: FormData;
    if (data instanceof FormData) fd = data;
    else {
      fd = new FormData();
      for (const [k, v] of Object.entries(data)) fd.set(k, v);
    }
    startTransition(() => action(fd));
  };
  return { error: state?.error, pending, leave, send, touch: () => setChanged(true) };
}
