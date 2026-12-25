import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";

/** Friendly empty state for lists with no matches yet. */
export function EmptyState({
  icon: Icon,
  title,
  description,
  children,
}: {
  icon?: LucideIcon;
  title: string;
  description?: string;
  children?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 px-6 py-12 text-center">
      {Icon ? (
        <span className="mb-1 flex size-12 items-center justify-center rounded-2xl bg-stone-100 text-slate-500">
          <Icon className="size-6" aria-hidden="true" />
        </span>
      ) : null}
      <p className="text-sm font-semibold text-slate-800">{title}</p>
      {description ? (
        <p className="max-w-sm text-sm leading-relaxed text-slate-500">{description}</p>
      ) : null}
      {children ? <div className="mt-3 flex flex-wrap justify-center gap-2">{children}</div> : null}
    </div>
  );
}
