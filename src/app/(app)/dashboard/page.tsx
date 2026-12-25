import type { Metadata } from "next";
import Link from "next/link";
import {
  ArrowRight,
  IndianRupee,
  Package,
  Plus,
  ScrollText,
  ShieldCheck,
  Tags,
  UsersRound,
  type LucideIcon,
} from "lucide-react";
import { Alert } from "@/components/Alert";
import { Badge } from "@/components/Badge";
import { EmptyState } from "@/components/EmptyState";
import { PageFlash } from "@/components/PageFlash";
import { cardClass, sectionTitleClass } from "@/components/styles";
import { firstParam } from "@/lib/actions/helpers";
import { auditTone } from "@/lib/audit-display";
import { requireUser } from "@/lib/auth/session";
import { formatDateTimeIST, formatLongDateIST } from "@/lib/dates";
import { getDb } from "@/lib/db";
import { PRICING_RULES, ROADMAP, ROLE_LABELS } from "@/lib/labels";
import { getDashboardData } from "@/lib/services/dashboard";
import { firstName } from "@/lib/text";
import { cn } from "@/lib/cn";

export const metadata: Metadata = { title: "Dashboard" };

type StatCardProps = {
  href: string;
  icon: LucideIcon;
  label: string;
  value: string;
  hint: string;
  iconClass: string;
};

function StatCard({ href, icon: Icon, label, value, hint, iconClass }: StatCardProps) {
  return (
    <Link
      href={href}
      className={cn(
        cardClass,
        "group flex items-start gap-4 p-4 transition hover:border-brand-300 hover:shadow-md focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-600/15 sm:p-5",
      )}
    >
      <span className={cn("flex size-11 shrink-0 items-center justify-center rounded-2xl", iconClass)}>
        <Icon className="size-5" aria-hidden="true" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-xs font-semibold uppercase tracking-wider text-slate-500">
          {label}
        </span>
        <span className="mt-1 block text-2xl font-bold leading-none tracking-tight text-slate-900">
          {value}
        </span>
        <span className="mt-1.5 block text-xs leading-relaxed text-slate-500">{hint}</span>
      </span>
      <ArrowRight
        className="mt-1 size-4 shrink-0 text-slate-300 transition group-hover:translate-x-0.5 group-hover:text-brand-700"
        aria-hidden="true"
      />
    </Link>
  );
}

export default async function DashboardPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await requireUser();
  const params = await searchParams;
  const notice = firstParam(params.notice);
  const error = firstParam(params.error);

  const data = getDashboardData(getDb());
  const isOwner = user.role === "owner";

  return (
    <div className="space-y-6">
      <PageFlash notice={notice} error={error} />

      {/* Hero */}
      <section className="hero-surface relative overflow-hidden rounded-3xl p-6 text-white shadow-card sm:p-8">
        <div className="dot-grid pointer-events-none absolute inset-0 opacity-40" aria-hidden="true" />
        <div className="relative">
          <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-saffron-200">
            Aaj ka din
          </p>
          <h1 className="mt-2 text-2xl font-bold tracking-tight sm:text-3xl">
            Namaste, {firstName(user.name)}
          </h1>
          <p className="mt-1.5 text-sm text-white/70">
            {formatLongDateIST()} · {ROLE_LABELS[user.role]} account
          </p>

          <div className="mt-6 flex flex-wrap items-center gap-2.5">
            <Link
              href="/products/new"
              className="inline-flex items-center gap-1.5 rounded-xl bg-white px-3.5 py-2 text-sm font-semibold text-brand-900 shadow-sm transition hover:bg-saffron-50 focus:outline-none focus-visible:ring-4 focus-visible:ring-white/30"
            >
              <Plus className="size-4" aria-hidden="true" />
              Naya product
            </Link>
            <Link
              href="/customers/new"
              className="inline-flex items-center gap-1.5 rounded-xl bg-white/10 px-3.5 py-2 text-sm font-semibold text-white ring-1 ring-inset ring-white/20 transition hover:bg-white/15 focus:outline-none focus-visible:ring-4 focus-visible:ring-white/25"
            >
              <Plus className="size-4" aria-hidden="true" />
              Naya customer
            </Link>
            <Link
              href="/pricing"
              className="inline-flex items-center gap-1.5 rounded-xl bg-white/10 px-3.5 py-2 text-sm font-semibold text-white ring-1 ring-inset ring-white/20 transition hover:bg-white/15 focus:outline-none focus-visible:ring-4 focus-visible:ring-white/25"
            >
              <Tags className="size-4" aria-hidden="true" />
              Rate list dekhein
            </Link>
          </div>
          <p className="mt-4 text-xs text-white/50">
            Data apne aap refresh hota rehta hai — Father aur Somesh dono ke badlav turant dikhte hain.
          </p>
        </div>
      </section>

      {/* Stats */}
      <section aria-label="Summary" className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          href="/products"
          icon={Package}
          label="Products"
          value={String(data.products.active)}
          hint={`${data.products.inactive} inactive · ${data.products.total} total`}
          iconClass="bg-brand-50 text-brand-700"
        />
        <StatCard
          href="/customers"
          icon={UsersRound}
          label="Customers"
          value={String(data.customers.active)}
          hint={`${data.customers.inactive} inactive · ${data.customers.total} total`}
          iconClass="bg-saffron-100 text-saffron-700"
        />
        <StatCard
          href="/pricing"
          icon={IndianRupee}
          label="Customer rates live"
          value={String(data.customerPrices.effectiveToday)}
          hint={`${data.customerPrices.scheduled} scheduled aage · ${data.customerPrices.history} closed`}
          iconClass="bg-violet-50 text-violet-700"
        />
        <StatCard
          href={isOwner ? "/users" : "/account"}
          icon={ShieldCheck}
          label="Team logins"
          value={String(data.users.active)}
          hint={`${data.users.total} accounts · ${isOwner ? "Owner manage karta hai" : "Owner se madad lein"}`}
          iconClass="bg-sky-50 text-sky-700"
        />
      </section>

      {/* Recent activity + reference cards */}
      <div className="grid gap-6 lg:grid-cols-3">
        <section className={cn(cardClass, "lg:col-span-2")}>
          <div className="flex items-center justify-between gap-3 border-b border-stone-100 px-5 py-4">
            <div className="flex items-center gap-2">
              <ScrollText className="size-4 text-brand-700" aria-hidden="true" />
              <h2 className={sectionTitleClass}>Recent activity</h2>
            </div>
            <Link
              href="/audit"
              className="inline-flex items-center gap-1 text-xs font-semibold text-brand-800 transition hover:text-brand-900"
            >
              Poora audit log
              <ArrowRight className="size-3.5" aria-hidden="true" />
            </Link>
          </div>
          {data.recentAudit.length === 0 ? (
            <EmptyState
              icon={ScrollText}
              title="Abhi koi activity nahi"
              description="Jaise hi product, customer ya rate mein badlav hoga, uska record yahan dikhega."
            />
          ) : (
            <ul className="divide-y divide-stone-100">
              {data.recentAudit.map((entry) => (
                <li key={entry.id} className="flex items-start gap-3 px-5 py-3.5">
                  <span className="mt-0.5 shrink-0">
                    <Badge tone={auditTone(entry.action)}>{entry.action.split(".")[0]}</Badge>
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm leading-relaxed text-slate-800">{entry.summary}</p>
                    <p className="mt-1 text-xs text-slate-500">
                      {entry.actorName}
                      {entry.actorRole ? ` · ${entry.actorRole}` : ""} · {formatDateTimeIST(entry.createdAt)}
                    </p>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>

        <div className="space-y-6">
          <section className={cardClass}>
            <div className="border-b border-stone-100 px-5 py-4">
              <h2 className={sectionTitleClass}>Rate kaise tay hota hai?</h2>
              <p className="mt-0.5 text-xs text-slate-500">
                Pehla match jeetta hai — koi guess nahi.
              </p>
            </div>
            <ol className="space-y-3 p-5">
              {PRICING_RULES.map((rule) => (
                <li key={rule.step} className="flex gap-3">
                  <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-brand-50 text-xs font-bold text-brand-800">
                    {rule.step}
                  </span>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-slate-800">{rule.title}</p>
                    <p className="mt-0.5 text-xs leading-relaxed text-slate-500">{rule.detail}</p>
                  </div>
                </li>
              ))}
            </ol>
            <div className="border-t border-stone-100 px-5 py-3.5">
              <p className="text-xs leading-relaxed text-slate-500">
                Agar koi bhi rate na mile, to order line block hoti hai — price kabhi 0 nahi maana
                jata.
              </p>
            </div>
          </section>

          <section className={cardClass}>
            <div className="border-b border-stone-100 px-5 py-4">
              <h2 className={sectionTitleClass}>Aage kya</h2>
              <p className="mt-0.5 text-xs text-slate-500">Milestone plan</p>
            </div>
            <ul className="divide-y divide-stone-100">
              {ROADMAP.map((item) => (
                <li key={item.milestone} className="flex items-center gap-3 px-5 py-2.5">
                  <span className="w-7 shrink-0 text-xs font-bold text-slate-400">
                    {item.milestone}
                  </span>
                  <span
                    className={cn(
                      "min-w-0 flex-1 text-sm",
                      item.status === "done" ? "font-medium text-slate-800" : "text-slate-500",
                    )}
                  >
                    {item.title}
                  </span>
                  <Badge
                    tone={item.status === "done" ? "green" : item.status === "next" ? "amber" : "slate"}
                  >
                    {item.status === "done" ? "Ready" : item.status === "next" ? "Next" : "Later"}
                  </Badge>
                </li>
              ))}
            </ul>
          </section>
        </div>
      </div>

      {!isOwner ? (
        <Alert tone="info">
          Aap Operator account se logged in hain. Opening balance, credit limit, product/customer
          activate-deactivate aur customer rate end karna sirf Owner kar sakta hai. Customer rate
          change karte waqt reason likhna zaroori hai.
        </Alert>
      ) : null}
    </div>
  );
}
