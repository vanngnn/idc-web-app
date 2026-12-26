"use client";

import { usePathname } from "next/navigation";

/**
 * Until a required password change is done, every page shows the settings form instead.
 * This is not a redirect in the layout: the layout re-renders after every save, so a
 * redirect there threw people out of their forms and then looped on /settings.
 */
export function PasswordGate({ form, children }: { form: React.ReactNode; children: React.ReactNode }) {
  return usePathname() === "/settings" ? children : form;
}
