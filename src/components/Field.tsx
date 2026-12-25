import type { ReactNode } from "react";
import { cn } from "@/lib/cn";
import { labelClass } from "./styles";

/**
 * Label + control + hint/error wrapper used by every form in the app.
 * Server-safe: no hooks, so both server and client components can use it.
 */
export function Field({
  label,
  htmlFor,
  error,
  hint,
  required,
  children,
  className,
  labelExtra,
}: {
  label: string;
  htmlFor?: string;
  error?: string;
  hint?: string;
  required?: boolean;
  children: ReactNode;
  className?: string;
  labelExtra?: ReactNode;
}) {
  return (
    <div className={cn("space-y-1.5", className)}>
      <div className="flex items-baseline justify-between gap-3">
        <label htmlFor={htmlFor} className={labelClass}>
          {label}
          {required ? <span className="text-red-600"> *</span> : null}
        </label>
        {labelExtra}
      </div>
      {children}
      {error ? (
        <p className="text-sm font-medium text-red-600" role="alert">
          {error}
        </p>
      ) : hint ? (
        <p className="text-xs leading-relaxed text-slate-500">{hint}</p>
      ) : null}
    </div>
  );
}
