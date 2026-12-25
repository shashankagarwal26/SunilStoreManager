"use client";

import type { ReactNode } from "react";
import { useFormStatus } from "react-dom";
import { Loader2 } from "lucide-react";

/**
 * Submit button that disables itself and shows a spinner while its form's
 * server action is running. Works inside <form action={serverAction}>.
 */
export function SubmitButton({
  children,
  pendingLabel = "Saving…",
  className,
  title,
  confirmMessage,
  name,
  value,
}: {
  children: ReactNode;
  pendingLabel?: string;
  className?: string;
  title?: string;
  confirmMessage?: string;
  name?: string;
  value?: string;
}) {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      name={name}
      value={value}
      disabled={pending}
      title={title}
      className={className}
      onClick={(event) => {
        if (confirmMessage && !window.confirm(confirmMessage)) {
          event.preventDefault();
        }
      }}
    >
      {pending ? (
        <>
          <Loader2 className="size-4 animate-spin" aria-hidden="true" />
          {pendingLabel}
        </>
      ) : (
        children
      )}
    </button>
  );
}
