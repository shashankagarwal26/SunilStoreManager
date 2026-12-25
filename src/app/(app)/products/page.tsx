import type { Metadata } from "next";
import Link from "next/link";
import { Package, Plus, Search } from "lucide-react";
import { AutoSubmitSelect } from "@/components/AutoSubmitSelect";
import { Badge } from "@/components/Badge";
import { EmptyState } from "@/components/EmptyState";
import { PageFlash } from "@/components/PageFlash";
import { PageHeader } from "@/components/PageHeader";
import { btnPrimary, btnSecondary, cardClass, inputClass, tableHeadClass } from "@/components/styles";
import { firstParam, parseIdParam } from "@/lib/actions/helpers";
import { requireUser } from "@/lib/auth/session";
import { getDb } from "@/lib/db";
import { formatPaise } from "@/lib/money";
import { getCategories, listProducts } from "@/lib/services/products";
import { cn } from "@/lib/cn";

export const metadata: Metadata = { title: "Products" };

type SearchParams = Record<string, string | string[] | undefined>;

function parseStatus(value: string): "active" | "inactive" | "all" {
  return value === "inactive" || value === "all" ? value : "active";
}

export default async function ProductsPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  await requireUser();
  const params = await searchParams;
  const q = firstParam(params.q).trim();
  const categoryId = parseIdParam(params.category);
  const status = parseStatus(firstParam(params.status));
  const notice = firstParam(params.notice);
  const error = firstParam(params.error);

  const db = getDb();
  const categories = getCategories(db);
  const products = listProducts(db, { q, categoryId, status });
  const hasFilters = q !== "" || categoryId !== null || status !== "active";

  return (
    <div>
      <PageHeader
        title="Products"
        description="Dukaan ka saara maal — Hinglish naam, unit conversion aur purchase, default, wholesale, retail rates."
        backHref="/dashboard"
        backLabel="Dashboard"
      >
        <Link href="/products/new" className={btnPrimary}>
          <Plus className="size-4" aria-hidden="true" />
          Naya product
        </Link>
      </PageHeader>

      <PageFlash notice={notice} error={error} />

      <form
        method="get"
        action="/products"
        className={cn(cardClass, "mb-5 flex flex-col gap-3 p-4 lg:flex-row lg:items-center")}
      >
        <div className="min-w-0 flex-1">
          <label htmlFor="products-search" className="sr-only">
            Product dhundein
          </label>
          <div className="relative">
            <Search
              className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-slate-400"
              aria-hidden="true"
            />
            <input
              id="products-search"
              name="q"
              type="search"
              defaultValue={q}
              placeholder="Naam, code, brand ya alias se dhundein…"
              className={`${inputClass} pl-10`}
            />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3 sm:flex sm:items-center">
          <AutoSubmitSelect
            name="category"
            defaultValue={categoryId ? String(categoryId) : ""}
            ariaLabel="Category se filter karein"
            className={`${inputClass} sm:w-52`}
            options={[
              { value: "", label: "Sabhi categories" },
              ...categories.map((category) => ({
                value: String(category.id),
                label: category.name,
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
            <Link href="/products" className={btnSecondary}>
              Clear
            </Link>
          ) : null}
        </div>
      </form>

      <p className="mb-3 text-xs font-medium text-slate-500">
        {products.length} product{products.length === 1 ? "" : "s"} mile
        {status === "active" ? " (active)" : status === "inactive" ? " (inactive)" : ""}
        {q ? ` — “${q}”` : ""}
      </p>

      <section className={cn(cardClass, "overflow-hidden")}>
        {products.length === 0 ? (
          <EmptyState
            icon={Package}
            title="Koi product nahi mila"
            description={
              hasFilters
                ? "Filter badal kar dobara try karein, ya naya product add karein."
                : "Pehla product add karein — naam, unit aur rate ke saath."
            }
          >
            {hasFilters ? (
              <Link href="/products" className={btnSecondary}>
                Filters hatayein
              </Link>
            ) : null}
            <Link href="/products/new" className={btnPrimary}>
              <Plus className="size-4" aria-hidden="true" />
              Naya product
            </Link>
          </EmptyState>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[860px] text-sm">
              <thead>
                <tr>
                  <th className={tableHeadClass}>Product</th>
                  <th className={tableHeadClass}>Code</th>
                  <th className={tableHeadClass}>Category</th>
                  <th className={tableHeadClass}>Base unit</th>
                  <th className={cn(tableHeadClass, "text-right")}>Purchase</th>
                  <th className={cn(tableHeadClass, "text-right")}>Default</th>
                  <th className={cn(tableHeadClass, "text-right")}>Wholesale</th>
                  <th className={cn(tableHeadClass, "text-right")}>Retail</th>
                  <th className={tableHeadClass}>Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {products.map((product) => (
                  <tr key={product.id} className="transition hover:bg-stone-50/70">
                    <td className="px-4 py-3">
                      <Link
                        href={`/products/${product.id}`}
                        className="font-semibold text-slate-900 transition hover:text-brand-800"
                      >
                        {product.nameHinglish}
                      </Link>
                      <p className="mt-0.5 text-xs text-slate-500">
                        {product.nameHindi ? (
                          <span className="font-hindi">{product.nameHindi}</span>
                        ) : null}
                        {product.nameHindi && product.brand ? " · " : ""}
                        {product.brand ? product.brand : null}
                      </p>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 font-mono text-xs text-slate-600">
                      {product.code}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-slate-600">
                      {product.categoryName}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-slate-600">
                      {product.baseUnitNameHinglish}{" "}
                      <span className="text-xs text-slate-400">({product.baseUnitCode})</span>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-right tabular-nums text-slate-600">
                      {formatPaise(product.purchasePriceMinor)}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-right font-semibold tabular-nums text-slate-900">
                      {formatPaise(product.defaultPriceMinor)}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-right tabular-nums text-slate-600">
                      {formatPaise(product.wholesalePriceMinor)}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-right tabular-nums text-slate-600">
                      {formatPaise(product.retailPriceMinor)}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3">
                      <Badge tone={product.isActive ? "green" : "slate"}>
                        {product.isActive ? "Active" : "Inactive"}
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
