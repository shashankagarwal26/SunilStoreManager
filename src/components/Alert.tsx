import type { ReactNode } from "react";
import { AlertCircle, CheckCircle2, Info, TriangleAlert } from "lucide-react";
import { cn } from "@/lib/cn";

type AlertTone = "success" | "error" | "info" | "warning";

const TONES: Record<
  AlertTone,
  { wrap: string; icon: string; Icon: typeof Info }
> = {
  success: {
    wrap: "border-brand-200 bg-brand-50 text-brand-900",
    icon: "text-brand-600",
    Icon: CheckCircle2,
  },
  error: {
    wrap: "border-red-200 bg-red-50 text-red-800",
    icon: "text-red-500",
    Icon: AlertCircle,
  },
  info: {
    wrap: "border-sky-200 bg-sky-50 text-sky-900",
    icon: "text-sky-500",
    Icon: Info,
  },
  warning: {
    wrap: "border-amber-200 bg-amber-50 text-amber-900",
    icon: "text-amber-600",
    Icon: TriangleAlert,
  },
};

export function Alert({
  tone = "info",
  children,
  className,
}: {
  tone?: AlertTone;
  children: ReactNode;
  className?: string;
}) {
  const { wrap, icon, Icon } = TONES[tone];
  return (
    <div
      role={tone === "error" ? "alert" : "status"}
      className={cn(
        "flex items-start gap-3 rounded-xl border px-4 py-3 text-sm leading-relaxed",
        wrap,
        className,
      )}
    >
      <Icon className={cn("mt-0.5 size-5 shrink-0", icon)} aria-hidden="true" />
      <div className="min-w-0 break-words">{children}</div>
    </div>
  );
}
