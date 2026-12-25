import type { Metadata } from "next";
import { KeyRound, ShieldCheck } from "lucide-react";
import { Badge } from "@/components/Badge";
import { ChangePasswordForm } from "@/components/account/ChangePasswordForm";
import { PageHeader } from "@/components/PageHeader";
import { cardClass, sectionTitleClass } from "@/components/styles";
import { requireUser } from "@/lib/auth/session";
import { cn } from "@/lib/cn";
import { formatDateTimeIST } from "@/lib/dates";
import { getDb } from "@/lib/db";
import { ROLE_LABELS } from "@/lib/labels";
import { findUserAuthById } from "@/lib/services/users";

export const metadata: Metadata = { title: "Account" };

const PERMISSIONS: Record<"owner" | "operator", string[]> = {
  owner: [
    "Naye users banayein, password reset karein, accounts activate/deactivate karein",
    "Opening balance aur credit limit set ya badal sakein",
    "Products aur customers ko activate ya deactivate karein",
    "Customer-specific rates end ya remove karein",
    "Permanent rate changes aur reversals (aage ke milestones mein)",
  ],
  operator: [
    "Products aur customers add ya edit karein",
    "Customer-specific rates set ya override karein — reason likhna zaroori hai",
    "Daily operations, billing aur dispatch (aage ke milestones mein)",
    "Opening balance, credit limit, activate/deactivate aur rate end karna Owner-only hai",
  ],
};

export default async function AccountPage() {
  const user = await requireUser();
  const db = getDb();
  const account = findUserAuthById(db, user.id);
  const isOwner = user.role === "owner";

  return (
    <div>
      <PageHeader
        title="Account"
        description="Apni login jaankari dekhein aur password badlein."
        backHref="/dashboard"
        backLabel="Dashboard"
      />

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_360px]">
        <div className="min-w-0 space-y-6">
          <section className={cn(cardClass, "overflow-hidden")}>
            <div className="grid gap-px bg-stone-100 sm:grid-cols-2">
              <div className="bg-white px-5 py-4">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  Naam
                </p>
                <p className="mt-1 text-sm font-semibold text-slate-900">{user.name}</p>
              </div>
              <div className="bg-white px-5 py-4">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  Role
                </p>
                <div className="mt-1">
                  <Badge tone={isOwner ? "amber" : "blue"}>{ROLE_LABELS[user.role]}</Badge>
                </div>
              </div>
              <div className="bg-white px-5 py-4">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  Email
                </p>
                <p className="mt-1 break-all text-sm font-semibold text-slate-900">
                  {user.email}
                </p>
              </div>
              <div className="bg-white px-5 py-4">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  Last login
                </p>
                <p className="mt-1 text-sm font-semibold text-slate-900">
                  {account?.lastLoginAt ? formatDateTimeIST(account.lastLoginAt) : "—"}
                </p>
              </div>
            </div>
          </section>

          <section className={cardClass}>
            <div className="border-b border-stone-100 px-5 py-4">
              <div className="flex items-center gap-2">
                <KeyRound className="size-4 text-brand-700" aria-hidden="true" />
                <h2 className={sectionTitleClass}>Password badlein</h2>
              </div>
              <p className="mt-0.5 text-xs leading-relaxed text-slate-500">
                Pehle current password, phir naya password do baar likhein.
              </p>
            </div>
            <div className="p-5">
              <ChangePasswordForm />
            </div>
          </section>
        </div>

        <aside className="min-w-0">
          <section className={cardClass}>
            <div className="border-b border-stone-100 px-5 py-4">
              <div className="flex items-center gap-2">
                <ShieldCheck className="size-4 text-brand-700" aria-hidden="true" />
                <h2 className={sectionTitleClass}>
                  {ROLE_LABELS[user.role]} ke permissions
                </h2>
              </div>
              <p className="mt-0.5 text-xs text-slate-500">
                Har action server par role check karta hai.
              </p>
            </div>
            <ul className="space-y-2.5 p-5">
              {PERMISSIONS[user.role].map((line) => (
                <li key={line} className="flex items-start gap-2 text-sm leading-relaxed text-slate-700">
                  <span
                    className={cn(
                      "mt-1.5 size-1.5 shrink-0 rounded-full",
                      isOwner ? "bg-saffron-500" : "bg-brand-600",
                    )}
                    aria-hidden="true"
                  />
                  {line}
                </li>
              ))}
            </ul>
          </section>
        </aside>
      </div>
    </div>
  );
}
