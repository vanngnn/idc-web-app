"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { addAgencyService } from "@/actions/agy";

/** "+ Thêm" for the Agency service on a master AGY job that was created without it. */
export function AddAgencyButton({ jobId, vi }: { jobId: string; vi: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <button
      className="btn btn-sm"
      disabled={pending}
      onClick={() =>
        start(async () => {
          await addAgencyService(jobId);
          router.refresh();
        })
      }
    >
      + {vi ? "Thêm" : "Add"}
    </button>
  );
}
