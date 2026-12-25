import type { Metadata } from "next";
import Link from "next/link";
import { ChevronDown, Info, UserRoundPlus, UsersRound } from "lucide-react";
import { Alert } from "@/components/Alert";
import { Badge } from "@/components/Badge";
import { EmptyState } from "@/components/EmptyState";
import { PageFlash } from "@/components/PageFlash";
import { PageHeader } from "@/components/PageHeader";
import { SubmitButton } from "@/components/SubmitButton";
import { CreateUserForm } from "@/components/users/CreateUserForm";
import { ResetPasswordForm } from "@/components/users/ResetPasswordForm";
import {
  btnDangerGhost,
  btnSecondary,
  cardClass,
  sectionTitleClass,
} from "@/components/styles";
import { setUserActiveAction } from "@/lib/actions/users";
import { firstParam } from "@/lib/actions/helpers";
import { requireOwner } from "@/lib/auth/session";
import { cn } from "@/lib/cn";
import { formatDateTimeIST } from "@/lib/dates";
import { getDb } from "@/lib/db";
import { ROLE_LABELS } from "@/lib/labels";
import { isUserLocked, listUsers } from "@/lib/services/users";

export const metadata: Metadata = { title: "Users" };

const btnActivateSmall =
  "inline-flex items-center justify-center gap-1.5 rounded-lg border border-brand-200 bg-brand-50 px-2.5 py-1.5 text-xs font-semibold text-brand-800 transition hover:bg-brand-100 focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-600/15 disabled:opacity-60";

export default async function UsersPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const currentUser = await requireOwner();
  const params = await searchParams;
  const notice = firstParam(params.notice);
  const error = firstParam(params.error);

  const db = getDb();
  const users = listUsers(db);

  return (
    <div>
      <PageHeader
        title="Users"
        description="Sirf Owner naye login bana sakta hai, password reset kar sakta hai aur accounts ko activate/deactivate kar sakta hai. Public signup nahi hai."
        backHref="/dashboard"
        backLabel="Dashboard"
      />

      <PageFlash notice={notice} error={error} />

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_370px]">
        {/* User list */}
        <section className={cn(cardClass, "overflow-hidden")}>
          <div className="flex items-center justify-between gap-3 border-b border-stone-100 px-5 py-4">
            <div className="flex items-center gap-2">
              <UsersRound className="size-4 text-brand-700" aria-hidden="true" />
              <h2 className={sectionTitleClass}>Team accounts</h2>
            </div>
            <Badge tone="slate">{users.length} total</Badge>
          </div>

          {users.length === 0 ? (
            <EmptyState icon={UsersRound} title="Koi user nahi hai" />
          ) : (
            <ul className="divide-y divide-stone-100">
              {users.map((account) => {
                const isSelf = account.id === currentUser.id;
                const isLocked = isUserLocked(account);
                return (
                  <li key={account.id} className="px-5 py-4">
                    <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="text-sm font-semibold text-slate-900">{account.name}</p>
                          {isSelf ? <Badge tone="blue">Aap</Badge> : null}
                          <Badge tone={account.role === "owner" ? "amber" : "blue"}>
                            {ROLE_LABELS[account.role]}
                          </Badge>
                          <Badge tone={account.isActive ? "green" : "slate"}>
                            {account.isActive ? "Active" : "Inactive"}
                          </Badge>
                          {isLocked ? (
                            <Badge tone="red">
                              Locked till {formatDateTimeIST(account.lockedUntil)}
                            </Badge>
                          ) : null}
                        </div>
                        <p className="mt-1 break-all text-sm text-slate-600">{account.email}</p>
                        <p className="mt-1 text-xs leading-relaxed text-slate-500">
                          Last login:{" "}
                          {account.lastLoginAt
                            ? formatDateTimeIST(account.lastLoginAt)
                            : "Kabhi nahi"}{" "}
                          · Account banaya: {formatDateTimeIST(account.createdAt)}
                        </p>
                      </div>

                      <div className="flex shrink-0 flex-wrap items-center gap-2">
                        {isSelf ? (
                          <Link
                            href="/account"
                            className={`${btnSecondary} px-3 py-1.5 text-xs`}
                          >
                            Password badlein
                          </Link>
                        ) : (
                          <form action={setUserActiveAction}>
                            <input type="hidden" name="userId" value={account.id} />
                            <input
                              type="hidden"
                              name="isActive"
                              value={account.isActive ? "0" : "1"}
                            />
                            <SubmitButton
                              pendingLabel="Ho raha hai…"
                              className={
                                account.isActive ? btnDangerGhost : btnActivateSmall
                              }
                              confirmMessage={
                                account.isActive
                                  ? `${account.name} ko deactivate karein? Wo turant logout ho jayenge aur login nahi kar payenge.`
                                  : undefined
                              }
                            >
                              {account.isActive ? "Deactivate karein" : "Activate karein"}
                            </SubmitButton>
                          </form>
                        )}
                      </div>
                    </div>

                    {!isSelf ? (
                      <details className="group mt-3">
                        <summary className="inline-flex cursor-pointer items-center gap-1 text-xs font-semibold text-brand-800 transition hover:text-brand-900">
                          Password reset karein
                          <ChevronDown
                            className="size-3.5 transition group-open:rotate-180"
                            aria-hidden="true"
                          />
                        </summary>
                        <ResetPasswordForm userId={account.id} userName={account.name} />
                      </details>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        {/* Create user */}
        <aside className="min-w-0 space-y-6">
          <section className={cardClass}>
            <div className="border-b border-stone-100 px-5 py-4">
              <div className="flex items-center gap-2">
                <UserRoundPlus className="size-4 text-brand-700" aria-hidden="true" />
                <h2 className={sectionTitleClass}>Naya user banayein</h2>
              </div>
              <p className="mt-0.5 text-xs leading-relaxed text-slate-500">
                Temporary password dein — user use &ldquo;Account&rdquo; page se badal sakta hai.
              </p>
            </div>
            <div className="p-5">
              <CreateUserForm />
            </div>
          </section>

          <Alert tone="info">
            <p className="font-semibold">Kaise kaam karta hai?</p>
            <ul className="mt-1.5 list-disc space-y-1 pl-4 text-xs leading-relaxed">
              <li>Deactivate karne par user ke saare sessions turant band ho jate hain.</li>
              <li>Password reset karne par bhi user ko naye password se dobara login karna hoga.</li>
              <li>Aap apna account deactivate nahi kar sakte.</li>
              <li>5 galat password ke baad account 15 minute ke liye lock ho jata hai.</li>
            </ul>
          </Alert>

          <p className="flex items-start gap-2 px-1 text-xs leading-relaxed text-slate-500">
            <Info className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
            Login page sirf bane hue accounts ke liye hai. Naya login sirf yahin se banta hai.
          </p>
        </aside>
      </div>
    </div>
  );
}
