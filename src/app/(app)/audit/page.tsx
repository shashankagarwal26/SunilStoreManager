import type { Metadata } from "next";
import Link from "next/link";
import { ChevronLeft, ChevronRight, ScrollText, Search } from "lucide-react";
import { AutoSubmitSelect } from "@/components/AutoSubmitSelect";
import { Badge } from "@/components/Badge";
import { EmptyState } from "@/components/EmptyState";
import { PageFlash } from "@/components/PageFlash";
import { PageHeader } from "@/components/PageHeader";
import { btnPrimary, btnSecondary, cardClass, inputClass } from "@/components/styles";
import { firstParam } from "@/lib/actions/helpers";
import { auditActionLabel, auditTone } from "@/lib/audit-display";
import { requireUser } from "@/lib/auth/session";
import { cn } from "@/lib/cn";
import { formatDateTimeIST } from "@/lib/dates";
import { getDb } from "@/lib/db";
import {
  getAuditEntityTypes,
  listAuditLogs,
} from "@/lib/services/audit";

export const metadata: Metadata = { title: "Audit Log" };

type SearchParams = Record<string, string | string[] | undefined>;

function parsePage(value: string): number {
  const n = Number(value);
  return Number.isSafeInteger(n) && n > 0 ? n : 1;
}

function prettyJson(value: string | null): string | null {
  if (!value) return null;
  try {
    return JSON.stringify(JSON.parse(value), null, 2);
  } catch {
    return value;
  }
}

const ENTITY_LABELS: Record<string, string> = {
  product: "Product",
  customer: "Customer",
  customer_price: "Customer rate",
  user: "User",
  order: "Order",
  stock: "Stock",
};

function entityLabel(entityType: string): string {
  return ENTITY_LABELS[entityType] ?? entityType.replace(/_/g, " ");
}

export default async function AuditPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const user = await requireUser();
  const params = await searchParams;
  const q = firstParam(params.q).trim();
  const entity = firstParam(params.entity).trim();
  const pageParam = parsePage(firstParam(params.page));
  const notice = firstParam(params.notice);
  const error = firstParam(params.error);

  const db = getDb();
  const entityTypes = getAuditEntityTypes(db);
  const entityFilter = entityTypes.includes(entity) ? entity : "";
  const result = listAuditLogs(db, {
    q,
    entityType: entityFilter || undefined,
    page: pageParam,
  });

  const hasFilters = q !== "" || entityFilter !== "";

  const pageHref = (targetPage: number): string => {
    const query = new URLSearchParams();
    if (q) query.set("q", q);
    if (entityFilter) query.set("entity", entityFilter);
    if (targetPage > 1) query.set("page", String(targetPage));
    const qs = query.toString();
    return qs ? `/audit?${qs}` : "/audit";
  };

  return (
    <div>
      <PageHeader
        title="Audit Log"
        description="Har badlav ka permanent record — kisne, kab, kya badla. Entries append-only hain: koi edit ya delete nahi kar sakta."
        backHref="/dashboard"
        backLabel="Dashboard"
      />

      <PageFlash notice={notice} error={error} />

      <form
        method="get"
        action="/audit"
        className={cn(cardClass, "mb-5 flex flex-col gap-3 p-4 lg:flex-row lg:items-center")}
      >
        <div className="min-w-0 flex-1">
          <label htmlFor="audit-search" className="sr-only">
            Audit log dhundein
          </label>
          <div className="relative">
            <Search
              className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-slate-400"
              aria-hidden="true"
            />
            <input
              id="audit-search"
              name="q"
              type="search"
              defaultValue={q}
              placeholder="Summary, action, actor ya entity id se dhundein…"
              className={`${inputClass} pl-10`}
            />
          </div>
        </div>

        <AutoSubmitSelect
          name="entity"
          defaultValue={entityFilter}
          ariaLabel="Entity type se filter karein"
          className={`${inputClass} lg:w-48`}
          options={[
            { value: "", label: "Sabhi entity types" },
            ...entityTypes.map((type) => ({
              value: type,
              label: entityLabel(type),
            })),
          ]}
        />

        <div className="flex items-center gap-2">
          <button type="submit" className={btnPrimary}>
            <Search className="size-4" aria-hidden="true" />
            Dhundein
          </button>
          {hasFilters ? (
            <Link href="/audit" className={btnSecondary}>
              Clear
            </Link>
          ) : null}
        </div>
      </form>

      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-xs font-medium text-slate-500">
        <span>
          {result.total} entr{result.total === 1 ? "y" : "ies"} · page {result.page} of{" "}
          {result.totalPages}
        </span>
        {hasFilters ? <span>Filter laga hua hai</span> : null}
      </div>

      <section className={cn(cardClass, "overflow-hidden")}>
        {result.rows.length === 0 ? (
          <EmptyState
            icon={ScrollText}
            title="Koi audit entry nahi mili"
            description={
              hasFilters
                ? "Filter badal kar dobara try karein."
                : "Jaise hi koi badlav hoga, uska record yahan aayega."
            }
          >
            {hasFilters ? (
              <Link href="/audit" className={btnSecondary}>
                Filters hatayein
              </Link>
            ) : null}
          </EmptyState>
        ) : (
          <ul className="divide-y divide-stone-100">
            {result.rows.map((entry) => {
              const before = prettyJson(entry.beforeJson);
              const after = prettyJson(entry.afterJson);
              const metadata = prettyJson(entry.metadataJson);
              const hasDetails = Boolean(before || after || metadata);
              const entityLink =
                entry.entityType === "product" || entry.entityType === "customer"
                  ? entry.entityId
                    ? `/${entry.entityType === "product" ? "products" : "customers"}/${entry.entityId}`
                    : null
                  : entry.entityType === "user" && user.role === "owner"
                    ? "/users"
                    : null;

              return (
                <li key={entry.id} className="px-5 py-4">
                  <div className="flex flex-col gap-1.5 sm:flex-row sm:items-start sm:justify-between sm:gap-4">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge tone={auditTone(entry.action)}>
                          {auditActionLabel(entry.action)}
                        </Badge>
                        <span className="text-xs font-medium text-slate-500">
                          {entry.actorName}
                          {entry.actorRole ? ` · ${entry.actorRole}` : ""}
                        </span>
                      </div>
                      <p className="mt-1.5 text-sm leading-relaxed text-slate-800">
                        {entry.summary}
                      </p>
                      <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-400">
                        {entityLink ? (
                          <Link
                            href={entityLink}
                            className="font-semibold text-brand-800 transition hover:text-brand-900"
                          >
                            {entityLabel(entry.entityType)} kholein →
                          </Link>
                        ) : entry.entityId ? (
                          <span>
                            {entityLabel(entry.entityType)}: {entry.entityId}
                          </span>
                        ) : null}
                        <span className="font-mono">{entry.action}</span>
                      </div>
                    </div>
                    <time
                      dateTime={entry.createdAt}
                      className="shrink-0 text-xs tabular-nums text-slate-500"
                    >
                      {formatDateTimeIST(entry.createdAt)}
                    </time>
                  </div>

                  {hasDetails ? (
                    <details className="group mt-2">
                      <summary className="inline-flex cursor-pointer items-center gap-1 text-xs font-semibold text-slate-500 transition hover:text-brand-800">
                        Pehle / baad ka record
                      </summary>
                      <div className="mt-2 grid gap-3 lg:grid-cols-2">
                        {before ? (
                          <div>
                            <p className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                              Pehle
                            </p>
                            <pre className="max-h-72 overflow-auto rounded-xl bg-slate-950 p-3 text-[11px] leading-relaxed text-slate-100">
                              {before}
                            </pre>
                          </div>
                        ) : null}
                        {after ? (
                          <div>
                            <p className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                              Baad mein
                            </p>
                            <pre className="max-h-72 overflow-auto rounded-xl bg-slate-950 p-3 text-[11px] leading-relaxed text-slate-100">
                              {after}
                            </pre>
                          </div>
                        ) : null}
                        {metadata ? (
                          <div className="lg:col-span-2">
                            <p className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                              Metadata
                            </p>
                            <pre className="max-h-60 overflow-auto rounded-xl bg-slate-900 p-3 text-[11px] leading-relaxed text-slate-100">
                              {metadata}
                            </pre>
                          </div>
                        ) : null}
                      </div>
                    </details>
                  ) : null}
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {result.totalPages > 1 ? (
        <nav
          aria-label="Audit log pagination"
          className="mt-5 flex items-center justify-between gap-3"
        >
          {result.page > 1 ? (
            <Link href={pageHref(result.page - 1)} className={btnSecondary}>
              <ChevronLeft className="size-4" aria-hidden="true" />
              Pichla page
            </Link>
          ) : (
            <span />
          )}
          <span className="text-xs font-medium text-slate-500">
            Page {result.page} / {result.totalPages}
          </span>
          {result.page < result.totalPages ? (
            <Link href={pageHref(result.page + 1)} className={btnSecondary}>
              Agla page
              <ChevronRight className="size-4" aria-hidden="true" />
            </Link>
          ) : (
            <span />
          )}
        </nav>
      ) : null}
    </div>
  );
}
