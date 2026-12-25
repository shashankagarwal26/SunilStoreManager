import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, IndianRupee, Search, Tags } from "lucide-react";
import { Alert } from "@/components/Alert";
import { AutoSubmitSelect } from "@/components/AutoSubmitSelect";
import { Badge } from "@/components/Badge";
import { EmptyState } from "@/components/EmptyState";
import { PageFlash } from "@/components/PageFlash";
import { PageHeader } from "@/components/PageHeader";
import { PriceBadge } from "@/components/PriceBadge";
import {
  btnPrimary,
  btnSecondary,
  cardClass,
  inputClass,
  tableHeadClass,
} from "@/components/styles";
import { firstParam } from "@/lib/actions/helpers";
import { requireUser } from "@/lib/auth/session";
import { cn } from "@/lib/cn";
import { formatDateOnly, todayIST } from "@/lib/dates";
import { getDb } from "@/lib/db";
import { CUSTOMER_CATEGORY_LABELS, PRICE_TIER_LABELS } from "@/lib/labels";
import { formatPaise } from "@/lib/money";
import { getCustomerById, listCustomers } from "@/lib/services/customers";
import { buildResolvedPriceList, type PricingCustomer } from "@/lib/services/prices";
import type { Customer } from "@/lib/types";

export const metadata: Metadata = { title: "Rate List" };

type SearchParams = Record<string, string | string[] | undefined>;

export default async function PricingPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  await requireUser();
  const params = await searchParams;
  const view = firstParam(params.view).trim();
  const q = firstParam(params.q).trim();
  const notice = firstParam(params.notice);
  const error = firstParam(params.error);
  const today = todayIST();

  const db = getDb();
  const activeCustomers = listCustomers(db, { status: "active" });

  let selectedCustomer: Customer | null = null;
  let pricingCustomer: PricingCustomer | null = null;
  let heading = "Walk-in / Default list";
  let subheading = "Bina customer ke sirf product ke default rates lagte hain.";
  let staleView = false;

  if (view.startsWith("tier:")) {
    const tier = view.slice(5);
    if (tier === "wholesale" || tier === "retail") {
      pricingCustomer = {
        id: `__tier_${tier}__`,
        name: tier === "wholesale" ? "Wholesale tier" : "Retail tier",
        priceTier: tier,
      };
      heading = pricingCustomer.name;
      subheading = `${PRICE_TIER_LABELS[tier]} tier ke saare customers ko yahi rates milte hain (jab tak unka apna rate na ho).`;
    } else {
      staleView = true;
    }
  } else if (view) {
    selectedCustomer = getCustomerById(db, view);
    if (selectedCustomer) {
      pricingCustomer = {
        id: selectedCustomer.id,
        name: selectedCustomer.name,
        priceTier: selectedCustomer.priceTier,
      };
      heading = selectedCustomer.name;
      subheading = `${CUSTOMER_CATEGORY_LABELS[selectedCustomer.category]} · ${PRICE_TIER_LABELS[selectedCustomer.priceTier]} tier${selectedCustomer.isActive ? "" : " · Inactive"} — customer ke apne rate pehle lagte hain.`;
    } else {
      staleView = true;
    }
  }

  const list = buildResolvedPriceList(db, pricingCustomer, today);
  const qLower = q.toLowerCase();
  const rows = qLower
    ? list.rows.filter((row) => row.product.nameHinglish.toLowerCase().includes(qLower))
    : list.rows;

  const viewValue = selectedCustomer
    ? selectedCustomer.id
    : pricingCustomer
      ? `tier:${pricingCustomer.priceTier}`
      : "";
  const hasFilters = view !== "" || q !== "";

  const customerOptions = [
    ...(selectedCustomer && !activeCustomers.some((c) => c.id === selectedCustomer!.id)
      ? [selectedCustomer]
      : []),
    ...activeCustomers,
  ];

  return (
    <div>
      <PageHeader
        title="Rate List"
        description="Aaj ke hisaab se har product ka final rate — customer-specific rate, price tier ya default, jo pehle mile."
        backHref="/dashboard"
        backLabel="Dashboard"
      >
        <Link href="/customers" className={btnSecondary}>
          Customers kholein
        </Link>
      </PageHeader>

      <PageFlash notice={notice} error={error} />
      {staleView ? (
        <div className="mb-5">
          <Alert tone="warning">
            Ye customer ya tier nahi mila — isliye default list dikha rahe hain.
          </Alert>
        </div>
      ) : null}

      <form
        method="get"
        action="/pricing"
        className={cn(cardClass, "mb-5 flex flex-col gap-3 p-4 lg:flex-row lg:items-center")}
      >
        <div className="min-w-0 lg:w-80">
          <label htmlFor="pricing-view" className="sr-only">
            Customer ya tier chunein
          </label>
          <AutoSubmitSelect
            name="view"
            defaultValue={viewValue}
            ariaLabel="Customer ya tier chunein"
            className={inputClass}
            groups={[
              {
                label: "Default",
                options: [{ value: "", label: "Walk-in / Default list" }],
              },
              {
                label: "Price tiers",
                options: [
                  { value: "tier:wholesale", label: "Wholesale tier" },
                  { value: "tier:retail", label: "Retail tier" },
                ],
              },
              {
                label: "Customers",
                options: customerOptions.map((customer) => ({
                  value: customer.id,
                  label: `${customer.name} (${PRICE_TIER_LABELS[customer.priceTier]})`,
                })),
              },
            ]}
          />
        </div>

        <div className="min-w-0 flex-1">
          <label htmlFor="pricing-search" className="sr-only">
            Product dhundein
          </label>
          <div className="relative">
            <Search
              className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-slate-400"
              aria-hidden="true"
            />
            <input
              id="pricing-search"
              name="q"
              type="search"
              defaultValue={q}
              placeholder="Product dhundein…"
              className={`${inputClass} pl-10`}
            />
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button type="submit" className={btnPrimary}>
            <Search className="size-4" aria-hidden="true" />
            Dhundein
          </button>
          {hasFilters ? (
            <Link href="/pricing" className={btnSecondary}>
              Clear
            </Link>
          ) : null}
        </div>
      </form>

      {/* Current view summary */}
      <section className="mb-5 flex flex-col gap-4 rounded-2xl border border-stone-200/80 bg-white p-5 shadow-sm sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <IndianRupee className="size-4 text-brand-700" aria-hidden="true" />
            <h2 className="text-base font-semibold text-slate-900">{heading}</h2>
            {selectedCustomer ? (
              <Badge tone="violet">{PRICE_TIER_LABELS[selectedCustomer.priceTier]} tier</Badge>
            ) : null}
          </div>
          <p className="mt-1 text-xs leading-relaxed text-slate-500">{subheading}</p>
          <p className="mt-1 text-xs text-slate-400">
            List {formatDateOnly(today)} (aaj) ke hisaab se — future-dated rates aaj lagu nahi hain.
          </p>
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-2">
          <Badge tone="green">{list.resolvedCount} rates resolved</Badge>
          {list.unresolvedCount > 0 ? (
            <Badge tone="red">{list.unresolvedCount} blocked</Badge>
          ) : null}
          {selectedCustomer ? (
            <Link
              href={`/customers/${selectedCustomer.id}`}
              className="inline-flex items-center gap-1 text-xs font-semibold text-brand-800 transition hover:text-brand-900"
            >
              Customer profile
              <ArrowRight className="size-3.5" aria-hidden="true" />
            </Link>
          ) : null}
        </div>
      </section>

      {list.unresolvedCount > 0 ? (
        <div className="mb-5">
          <Alert tone="warning">
            {list.unresolvedCount} product{list.unresolvedCount === 1 ? "" : "s"} ka koi rate resolve
            nahi hota — aise product ki order line block hogi. Product ka default rate ya customer
            rate set karein.
          </Alert>
        </div>
      ) : null}

      <section className={cn(cardClass, "overflow-hidden")}>
        {rows.length === 0 ? (
          <EmptyState
            icon={Tags}
            title="Koi product nahi mila"
            description={
              qLower
                ? `“${q}” se milkar koi active product nahi. Doosra naam try karein.`
                : "Abhi koi active product nahi hai. Pehle product add karein."
            }
          >
            {qLower ? (
              <Link href={`/pricing?view=${encodeURIComponent(viewValue)}`} className={btnSecondary}>
                Search hatayein
              </Link>
            ) : (
              <Link href="/products/new" className={btnPrimary}>
                Naya product
              </Link>
            )}
          </EmptyState>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[820px] text-sm">
              <thead>
                <tr>
                  <th className={tableHeadClass}>Product</th>
                  <th className={tableHeadClass}>Base unit</th>
                  <th className={cn(tableHeadClass, "text-right")}>Aaj ka rate</th>
                  <th className={tableHeadClass}>Source</th>
                  <th className={tableHeadClass}>Kyun</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {rows.map(({ product, resolved }) => (
                  <tr key={product.id} className="transition hover:bg-stone-50/70">
                    <td className="px-4 py-3">
                      <Link
                        href={`/products/${product.id}`}
                        className="font-semibold text-slate-900 transition hover:text-brand-800"
                      >
                        {product.nameHinglish}
                      </Link>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-slate-600">
                      {product.baseUnitName}{" "}
                      <span className="text-xs text-slate-400">({product.baseUnitCode})</span>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-right text-base font-bold tabular-nums text-slate-900">
                      {resolved.resolved && resolved.priceMinor != null
                        ? formatPaise(resolved.priceMinor)
                        : "—"}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3">
                      <PriceBadge resolved={resolved} />
                    </td>
                    <td className="max-w-xs px-4 py-3 text-xs leading-relaxed text-slate-500">
                      {resolved.detail ?? "—"}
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
