import type { Metadata } from "next";
import Link from "next/link";
import { Plus, Search, UsersRound } from "lucide-react";
import { AutoSubmitSelect } from "@/components/AutoSubmitSelect";
import { Badge } from "@/components/Badge";
import { EmptyState } from "@/components/EmptyState";
import { PageFlash } from "@/components/PageFlash";
import { PageHeader } from "@/components/PageHeader";
import { btnPrimary, btnSecondary, cardClass, inputClass, tableHeadClass } from "@/components/styles";
import { firstParam } from "@/lib/actions/helpers";
import { requireUser } from "@/lib/auth/session";
import { cn } from "@/lib/cn";
import { getDb } from "@/lib/db";
import {
  CUSTOMER_CATEGORY_LABELS,
  CUSTOMER_CATEGORY_OPTIONS,
  PRICE_TIER_LABELS,
} from "@/lib/labels";
import { formatPaise } from "@/lib/money";
import { listCustomers } from "@/lib/services/customers";
import { formatMobile } from "@/lib/text";
import type { CustomerCategory } from "@/lib/types";

export const metadata: Metadata = { title: "Customers" };

type SearchParams = Record<string, string | string[] | undefined>;

function parseStatus(value: string): "active" | "inactive" | "all" {
  return value === "inactive" || value === "all" ? value : "active";
}

function parseCategory(value: string): CustomerCategory | null {
  return Object.prototype.hasOwnProperty.call(CUSTOMER_CATEGORY_LABELS, value)
    ? (value as CustomerCategory)
    : null;
}

export default async function CustomersPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  await requireUser();
  const params = await searchParams;
  const q = firstParam(params.q).trim();
  const category = parseCategory(firstParam(params.category));
  const status = parseStatus(firstParam(params.status));
  const notice = firstParam(params.notice);
  const error = firstParam(params.error);

  const customers = listCustomers(getDb(), { q, category, status });
  const hasFilters = q !== "" || category !== null || status !== "active";

  return (
    <div>
      <PageHeader
        title="Customers"
        description="Dukaan ke pakke grahak — mobile, category, price tier aur khata settings. Har customer ke apne rates alag ho sakte hain."
        backHref="/dashboard"
        backLabel="Dashboard"
      >
        <Link href="/customers/new" className={btnPrimary}>
          <Plus className="size-4" aria-hidden="true" />
          Naya customer
        </Link>
      </PageHeader>

      <PageFlash notice={notice} error={error} />

      <form
        method="get"
        action="/customers"
        className={cn(cardClass, "mb-5 flex flex-col gap-3 p-4 lg:flex-row lg:items-center")}
      >
        <div className="min-w-0 flex-1">
          <label htmlFor="customers-search" className="sr-only">
            Customer dhundein
          </label>
          <div className="relative">
            <Search
              className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-slate-400"
              aria-hidden="true"
            />
            <input
              id="customers-search"
              name="q"
              type="search"
              defaultValue={q}
              placeholder="Naam, mobile ya address se dhundein…"
              className={`${inputClass} pl-10`}
            />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3 sm:flex sm:items-center">
          <AutoSubmitSelect
            name="category"
            defaultValue={category ?? ""}
            ariaLabel="Category se filter karein"
            className={`${inputClass} sm:w-44`}
            options={[
              { value: "", label: "Sabhi categories" },
              ...CUSTOMER_CATEGORY_OPTIONS.map((option) => ({
                value: option.value,
                label: option.label,
              })),
            ]}
          />
          <AutoSubmitSelect
            name="status"
            defaultValue={status}
            ariaLabel="Status se filter karein"
            className={`${inputClass} sm:w-40`}
            options={[
              { value: "active", label: "Active" },
              { value: "inactive", label: "Inactive" },
              { value: "all", label: "Sabhi" },
            ]}
          />
        </div>

        <div className="flex items-center gap-2">
          <button type="submit" className={btnPrimary}>
            <Search className="size-4" aria-hidden="true" />
            Dhundein
          </button>
          {hasFilters ? (
            <Link href="/customers" className={btnSecondary}>
              Clear
            </Link>
          ) : null}
        </div>
      </form>

      <p className="mb-3 text-xs font-medium text-slate-500">
        {customers.length} customer{customers.length === 1 ? "" : "s"} mile
        {status === "active" ? " (active)" : status === "inactive" ? " (inactive)" : ""}
        {q ? ` — “${q}”` : ""}
      </p>

      <section className={cn(cardClass, "overflow-hidden")}>
        {customers.length === 0 ? (
          <EmptyState
            icon={UsersRound}
            title="Koi customer nahi mila"
            description={
              hasFilters
                ? "Filter badal kar dobara try karein, ya naya customer add karein."
                : "Pehla customer add karein — naam, mobile aur price tier ke saath."
            }
          >
            {hasFilters ? (
              <Link href="/customers" className={btnSecondary}>
                Filters hatayein
              </Link>
            ) : null}
            <Link href="/customers/new" className={btnPrimary}>
              <Plus className="size-4" aria-hidden="true" />
              Naya customer
            </Link>
          </EmptyState>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[860px] text-sm">
              <thead>
                <tr>
                  <th className={tableHeadClass}>Customer</th>
                  <th className={tableHeadClass}>Mobile</th>
                  <th className={tableHeadClass}>Category</th>
                  <th className={tableHeadClass}>Price tier</th>
                  <th className={cn(tableHeadClass, "text-right")}>Credit limit</th>
                  <th className={tableHeadClass}>Payment terms</th>
                  <th className={tableHeadClass}>Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {customers.map((customer) => (
                  <tr key={customer.id} className="transition hover:bg-stone-50/70">
                    <td className="px-4 py-3">
                      <Link
                        href={`/customers/${customer.id}`}
                        className="font-semibold text-slate-900 transition hover:text-brand-800"
                      >
                        {customer.name}
                      </Link>
                      {customer.address ? (
                        <p className="mt-0.5 max-w-xs truncate text-xs text-slate-500">
                          {customer.address}
                        </p>
                      ) : null}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 tabular-nums text-slate-600">
                      {formatMobile(customer.mobile)}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-slate-600">
                      {CUSTOMER_CATEGORY_LABELS[customer.category]}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-slate-600">
                      {PRICE_TIER_LABELS[customer.priceTier]}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-right tabular-nums text-slate-600">
                      {customer.creditLimitMinor == null
                        ? "No limit"
                        : formatPaise(customer.creditLimitMinor)}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-slate-600">
                      {customer.paymentTermsDays === 0
                        ? "Turant"
                        : `${customer.paymentTermsDays} din`}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3">
                      <Badge tone={customer.isActive ? "green" : "slate"}>
                        {customer.isActive ? "Active" : "Inactive"}
                      </Badge>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
