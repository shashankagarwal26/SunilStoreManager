import type { Metadata } from "next";
import Link from "next/link";
import { History, PackageX } from "lucide-react";
import { Alert } from "@/components/Alert";
import { Badge } from "@/components/Badge";
import { EmptyState } from "@/components/EmptyState";
import { PageFlash } from "@/components/PageFlash";
import { PageHeader } from "@/components/PageHeader";
import { ProductForm } from "@/components/products/ProductForm";
import { SubmitButton } from "@/components/SubmitButton";
import {
  btnPrimary,
  btnSecondary,
  cardClass,
  sectionTitleClass,
} from "@/components/styles";
import { toggleProductActiveAction } from "@/lib/actions/products";
import { firstParam } from "@/lib/actions/helpers";
import { requireUser } from "@/lib/auth/session";
import { cn } from "@/lib/cn";
import { formatDateTimeIST } from "@/lib/dates";
import { getDb } from "@/lib/db";
import { toProductFormInitial } from "@/lib/form-initial";
import { formatPaise, formatPaiseCompact, formatScaled } from "@/lib/money";
import {
  getCategories,
  getProductDetail,
  getProductPriceHistory,
  getUnits,
} from "@/lib/services/products";

export const metadata: Metadata = { title: "Product" };

type SearchParams = Record<string, string | string[] | undefined>;

function Fact({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="bg-white px-5 py-4">
      <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">{label}</p>
      <p className="mt-1 text-sm font-semibold text-slate-900">{value}</p>
      {sub ? <p className="mt-0.5 text-xs text-slate-500">{sub}</p> : null}
    </div>
  );
}

export default async function ProductDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<SearchParams>;
}) {
  const user = await requireUser();
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  const notice = firstParam(sp.notice);
  const error = firstParam(sp.error);

  const db = getDb();
  const product = getProductDetail(db, id);

  if (!product) {
    return (
      <div>
        <PageHeader title="Product nahi mila" backHref="/products" backLabel="Products" />
        <Alert tone="warning">
          Ye product maujood nahi hai. Ho sakta hai link galat ho ya product hata diya gaya ho.
        </Alert>
        <div className="mt-5">
          <Link href="/products" className={btnPrimary}>
            Products list par jayein
          </Link>
        </div>
      </div>
    );
  }

  const categories = getCategories(db);
  const units = getUnits(db);
  const history = getProductPriceHistory(db, product.id);
  const initial = toProductFormInitial(product);
  const isOwner = user.role === "owner";

  return (
    <div>
      <PageHeader
        title={product.nameHinglish}
        description={`${product.code} · ${product.categoryName}${product.brand ? ` · ${product.brand}` : ""}`}
        backHref="/products"
        backLabel="Products"
      >
        <Badge tone={product.isActive ? "green" : "slate"}>
          {product.isActive ? "Active" : "Inactive"}
        </Badge>
        {isOwner ? (
          <form action={toggleProductActiveAction}>
            <input type="hidden" name="id" value={product.id} />
            <input type="hidden" name="isActive" value={product.isActive ? "0" : "1"} />
            <SubmitButton
              pendingLabel="Ho raha hai…"
              className={product.isActive ? `${btnSecondary} px-3.5 py-2 text-xs` : `${btnPrimary} px-3.5 py-2 text-xs`}
              confirmMessage={
                product.isActive
                  ? `${product.nameHinglish} ko deactivate karein? Naye orders mein nahi dikhega; purana record safe rahega.`
                  : undefined
              }
            >
              {product.isActive ? "Deactivate karein" : "Reactivate karein"}
            </SubmitButton>
          </form>
        ) : null}
      </PageHeader>

      <PageFlash notice={notice} error={error} />

      {!product.isActive && !isOwner ? (
        <div className="mb-5">
          <Alert tone="warning">
            Ye product inactive hai — naye orders mein nahi dikhega. Reactivate karne ke liye Owner
            se kahein.
          </Alert>
        </div>
      ) : null}

      {/* At a glance */}
      <section className={cn(cardClass, "mb-6 overflow-hidden")}>
        <div className="grid gap-px bg-stone-100 sm:grid-cols-2 lg:grid-cols-4">
          <Fact
            label="Base unit"
            value={`${product.baseUnitNameHinglish} (${product.baseUnitCode})`}
            sub={product.baseUnitAllowDecimal ? "Decimal quantity allowed" : "Whole quantity only"}
          />
          <Fact
            label="Minimum stock"
            value={`${formatScaled(product.minStockLevelE3, 3)} ${product.baseUnitNameHinglish}`}
            sub="Stock kam hone par yaad dilayega"
          />
          <Fact
            label="Purchase rate"
            value={formatPaise(product.purchasePriceMinor)}
            sub={`Per ${product.baseUnitNameHinglish}`}
          />
          <Fact
            label="Default rate"
            value={formatPaise(product.defaultPriceMinor)}
            sub={`Per ${product.baseUnitNameHinglish}`}
          />
          <Fact
            label="Wholesale rate"
            value={formatPaise(product.wholesalePriceMinor)}
            sub={product.wholesalePriceMinor == null ? "Set nahi hai" : `Per ${product.baseUnitNameHinglish}`}
          />
          <Fact
            label="Retail rate"
            value={formatPaise(product.retailPriceMinor)}
            sub={product.retailPriceMinor == null ? "Set nahi hai" : `Per ${product.baseUnitNameHinglish}`}
          />
          <Fact
            label="Hindi naam"
            value={product.nameHindi ?? "—"}
            sub={product.nameHindi ? undefined : "Set nahi hai"}
          />
          <Fact
            label="English / Tally naam"
            value={product.nameEnglish ?? "—"}
            sub={product.nameEnglish ? undefined : "Set nahi hai"}
          />
        </div>

        <div className="grid gap-6 border-t border-stone-100 p-5 lg:grid-cols-2">
          <div>
            <h2 className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              Pack sizes / extra units
            </h2>
            {product.extraUnits.length === 0 ? (
              <p className="mt-2 text-sm text-slate-500">
                Koi extra unit nahi — sirf {product.baseUnitNameHinglish} se bikri hoti hai.
              </p>
            ) : (
              <ul className="mt-2 space-y-2">
                {product.extraUnits.map((unit) => (
                  <li
                    key={unit.id}
                    className="rounded-xl border border-stone-200 bg-stone-50/70 px-3.5 py-2.5 text-sm"
                  >
                    <p className="font-semibold text-slate-800">
                      1 {unit.unitNameHinglish} = {formatScaled(unit.factorE6, 6)}{" "}
                      {product.baseUnitNameHinglish}
                      {unit.allowDecimal ? (
                        <span className="ml-2 text-xs font-normal text-slate-500">
                          decimal allowed
                        </span>
                      ) : null}
                    </p>
                    <p className="mt-1 text-xs text-slate-600">
                      Default {formatPaiseCompact(unit.defaultPriceMinor)} · Wholesale{" "}
                      {formatPaiseCompact(unit.wholesalePriceMinor)} · Retail{" "}
                      {formatPaiseCompact(unit.retailPriceMinor)}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div>
            <h2 className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              Search aliases
            </h2>
            {product.aliases.length === 0 ? (
              <p className="mt-2 text-sm text-slate-500">
                Koi alias nahi — search sirf naam, code, brand se hoga.
              </p>
            ) : (
              <div className="mt-2 flex flex-wrap gap-1.5">
                {product.aliases.map((alias) => (
                  <span
                    key={alias}
                    className="inline-flex items-center rounded-full bg-stone-100 px-2.5 py-1 text-xs font-medium text-slate-700 ring-1 ring-inset ring-stone-200"
                  >
                    {alias}
                  </span>
                ))}
              </div>
            )}
            <p className="mt-3 text-xs leading-relaxed text-slate-500">
              इन नामों से भी product search mein milega. Aliases mein Hindi aur Hinglish dono likh
              sakte hain.
            </p>
          </div>
        </div>
      </section>

      {/* Edit form + price history */}
      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_360px]">
        <div className="min-w-0">
          <ProductForm initial={initial} categories={categories} units={units} />
        </div>

        <aside className="min-w-0 space-y-6">
          <section className={cardClass}>
            <div className="flex items-center gap-2 border-b border-stone-100 px-5 py-4">
              <History className="size-4 text-brand-700" aria-hidden="true" />
              <div>
                <h2 className={sectionTitleClass}>Rate history</h2>
                <p className="mt-0.5 text-xs text-slate-500">
                  Permanent audit snapshots se — naya sabse upar.
                </p>
              </div>
            </div>
            {history.length === 0 ? (
              <EmptyState
                icon={PackageX}
                title="Abhi koi rate record nahi"
                description="Product save hone ke baad yahan rate changes dikhenge."
              />
            ) : (
              <ol className="divide-y divide-stone-100">
                {history.map((entry, index) => (
                  <li key={`${entry.at}-${index}`} className="px-5 py-3.5">
                    <p className="text-sm leading-relaxed text-slate-800">{entry.summary}</p>
                    <p className="mt-1 text-xs text-slate-500">
                      {entry.actorName} · {formatDateTimeIST(entry.at)}
                    </p>
                  </li>
                ))}
              </ol>
            )}
            <div className="border-t border-stone-100 px-5 py-3">
              <Link
                href={`/audit?q=${encodeURIComponent(product.code)}`}
                className="text-xs font-semibold text-brand-800 transition hover:text-brand-900"
              >
                Is product ka poora audit log →
              </Link>
            </div>
          </section>
        </aside>
      </div>
    </div>
  );
}
