"use client";

import { forwardRef, startTransition } from "react";

/**
 * <form> that submits through a useActionState dispatcher WITHOUT React 19's automatic
 * form reset, so a validation error doesn't wipe what the user typed.
 */
export const ActionForm = forwardRef<
  HTMLFormElement,
  Omit<React.FormHTMLAttributes<HTMLFormElement>, "action" | "onSubmit"> & {
    action: (fd: FormData) => void;
  }
>(function ActionForm({ action, ...props }, ref) {
  return (
    <form
      ref={ref}
      {...props}
      onSubmit={(e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        startTransition(() => action(fd));
      }}
    />
  );
});
