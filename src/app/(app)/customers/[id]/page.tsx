import type { Metadata } from "next";
import type { ReactNode } from "react";
import Link from "next/link";
import { Calculator, IndianRupee, Trash2 } from "lucide-react";
import { Alert } from "@/components/Alert";
import { Badge } from "@/components/Badge";
import { CustomerForm } from "@/components/customers/CustomerForm";
import {
  CustomerPriceForm,
  type OverrideProductOption,
} from "@/components/customers/CustomerPriceForm";
import { PricePreview, type PreviewProductOption } from "@/components/customers/PricePreview";
import { EmptyState } from "@/components/EmptyState";
import { PageFlash } from "@/components/PageFlash";
import { PageHeader } from "@/components/PageHeader";
import { SubmitButton } from "@/components/SubmitButton";
import {
  btnDangerGhost,
  btnPrimary,
  btnSecondary,
  cardClass,
  sectionTitleClass,
} from "@/components/styles";
import { endCustomerPriceAction } from "@/lib/actions/customer-prices";
import { toggleCustomerActiveAction } from "@/lib/actions/customers";
import { firstParam } from "@/lib/actions/helpers";
import { requireUser } from "@/lib/auth/session";
import { cn } from "@/lib/cn";
import { formatDateOnly, formatDateTimeIST, todayIST } from "@/lib/dates";
import { getDb } from "@/lib/db";
import { toCustomerFormInitial } from "@/lib/form-initial";
import {
  CUSTOMER_CATEGORY_LABELS,
  PRICE_TIER_LABELS,
  PRICING_RULES,
  type BadgeTone,
} from "@/lib/labels";
import { formatPaise } from "@/lib/money";
import {
  canEditOpeningBalance,
  canEndCustomerPrice,
  canToggleActive,
} from "@/lib/permissions";
import { getCustomerById } from "@/lib/services/customers";
import { buildCustomerRateSheet, listAllCustomerPrices } from "@/lib/services/prices";
import { formatMobile } from "@/lib/text";
import type { CustomerPrice } from "@/lib/types";

export const metadata: Metadata = { title: "Customer" };

type SearchParams = Record<string, string | string[] | undefined>;

function priceStatus(price: CustomerPrice, today: string): { label: string; tone: BadgeTone } {
  if (price.effectiveTo != null) return { label: "Ended", tone: "slate" };
  if (price.effectiveFrom > today) return { label: "Scheduled", tone: "amber" };
  return { label: "Live", tone: "green" };
}

function Stat({
  label,
  value,
  sub,
}: {
  label: string;
  value: ReactNode;
  sub?: string;
}) {
  return (
    <div className="px-5 py-4">
      <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">{label}</p>
      <div className="mt-1 text-sm font-semibold text-slate-900">{value}</div>
      {sub ? <p className="mt-0.5 text-xs text-slate-500">{sub}</p> : null}
    </div>
  );
}

export default async function CustomerDetailPage({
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
  const customer = getCustomerById(db, id);

  if (!customer) {
    return (
      <div>
        <PageHeader title="Customer nahi mila" backHref="/customers" backLabel="Customers" />
        <Alert tone="warning">
          Ye customer maujood nahi hai. Ho sakta hai link galat ho ya customer hata diya gaya ho.
        </Alert>
        <div className="mt-5">
          <Link href="/customers" className={btnPrimary}>
            Customers list par jayein
          </Link>
        </div>
      </div>
    );
  }

  const today = todayIST();
  const isOwner = user.role === "owner";
  const canEditAccounting = canEditOpeningBalance(user);
  const canEndPrices = canEndCustomerPrice(user);

  const allPrices = listAllCustomerPrices(db, customer.id);
  const rateSheet = buildCustomerRateSheet(db, customer, today);

  const liveCount = allPrices.filter(
    (price) => price.effectiveTo == null && price.effectiveFrom <= today,
  ).length;
  const scheduledCount = allPrices.filter(
    (price) => price.effectiveTo == null && price.effectiveFrom > today,
  ).length;
  const endedCount = allPrices.filter((price) => price.effectiveTo != null).length;

  const overrideProducts: OverrideProductOption[] = rateSheet.map((entry) => ({
    id: entry.productId,
    name: entry.productName,
    units: entry.units.map((unit) => ({
      unitId: unit.unitId,
      code: unit.unitCode,
      name: unit.unitName,
      factorE6: unit.factorE6,
      isBase: unit.isBase,
      currentPriceMinor: unit.resolved.priceMinor,
      currentLabel: unit.resolved.label,
      currentResolved: unit.resolved.resolved,
    })),
  }));

  const previewProducts: PreviewProductOption[] = rateSheet.map((entry) => ({
    id: entry.productId,
    name: entry.productName,
    units: entry.units.map((unit) => ({
      unitId: unit.unitId,
      code: unit.unitCode,
      name: unit.unitName,
      isBase: unit.isBase,
    })),
  }));

  return (
    <div>
      <PageHeader
        title={customer.name}
        description={`${CUSTOMER_CATEGORY_LABELS[customer.category]} · ${PRICE_TIER_LABELS[customer.priceTier]} tier · ${formatMobile(customer.mobile)}`}
        backHref="/customers"
        backLabel="Customers"
      >
        <Badge tone={customer.isActive ? "green" : "slate"}>
          {customer.isActive ? "Active" : "Inactive"}
        </Badge>
        {canToggleActive(user) ? (
          <form action={toggleCustomerActiveAction}>
            <input type="hidden" name="id" value={customer.id} />
            <input type="hidden" name="isActive" value={customer.isActive ? "0" : "1"} />
            <SubmitButton
              pendingLabel="Ho raha hai…"
              className={
                customer.isActive
                  ? `${btnSecondary} px-3.5 py-2 text-xs`
                  : `${btnPrimary} px-3.5 py-2 text-xs`
              }
              confirmMessage={
                customer.isActive
                  ? `${customer.name} ko deactivate karein? Naye orders mein nahi dikhega; purana record aur rates safe rahenge.`
                  : undefined
              }
            >
              {customer.isActive ? "Deactivate karein" : "Reactivate karein"}
            </SubmitButton>
          </form>
        ) : null}
      </PageHeader>

      <PageFlash notice={notice} error={error} />

      {!customer.isActive ? (
        <div className="mb-5">
          <Alert tone={isOwner ? "info" : "warning"}>
            Ye customer inactive hai — naye orders mein nahi dikhega.
            {isOwner
              ? " Upar diye Reactivate button se wapas active karein."
              : " Reactivate karne ke liye Owner se kahein."}
          </Alert>
        </div>
      ) : null}

      {/* Key facts */}
      <section className={cn(cardClass, "mb-6 overflow-hidden")}>
        <div className="grid gap-px bg-stone-100 sm:grid-cols-2 lg:grid-cols-3">
          <Stat
            label="Mobile"
            value={
              <a
                href={`tel:+91${customer.mobile}`}
                className="tabular-nums text-brand-800 hover:underline"
              >
                +91 {formatMobile(customer.mobile)}
              </a>
            }
            sub={customer.address ?? "Address set nahi hai"}
          />
          <Stat
            label="Category & price tier"
            value={CUSTOMER_CATEGORY_LABELS[customer.category]}
            sub={`Price tier: ${PRICE_TIER_LABELS[customer.priceTier]}`}
          />
          <Stat
            label="Opening balance"
            value={formatPaise(customer.openingBalanceMinor)}
            sub="Purana bakaya (Owner set karta hai)"
          />
          <Stat
            label="Credit limit"
            value={customer.creditLimitMinor == null ? "No limit" : formatPaise(customer.creditLimitMinor)}
            sub={customer.creditLimitMinor == null ? "Abhi koi seema set nahi" : "Udhaar ki seema"}
          />
          <Stat
            label="Payment terms"
            value={customer.paymentTermsDays === 0 ? "Turant" : `${customer.paymentTermsDays} din`}
            sub={customer.paymentTermsDays === 0 ? "Payment turant" : "Bill ke baad kitne din mein payment"}
          />
          <Stat
            label="Customer rates"
            value={`${liveCount} live${scheduledCount > 0 ? ` · ${scheduledCount} scheduled` : ""}`}
            sub={`${endedCount} ended (history)`}
          />
        </div>
      </section>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_370px]">
        {/* Left: rate form, rates list, profile */}
        <div className="min-w-0 space-y-6">
          <section className={cardClass}>
            <div className="border-b border-stone-100 px-5 py-4">
              <h2 className={sectionTitleClass}>Rate set karein / badlein</h2>
              <p className="mt-0.5 text-xs leading-relaxed text-slate-500">
                Sirf is customer ke liye special rate. Effective date se hi lagu hoga aur purane
                rate ki history safe rahegi.
              </p>
            </div>
            <div className="p-5">
              <CustomerPriceForm
                customerId={customer.id}
                products={overrideProducts}
                defaultDate={today}
                isOperator={!isOwner}
              />
            </div>
          </section>

          <section className={cardClass}>
            <div className="flex items-center justify-between gap-3 border-b border-stone-100 px-5 py-4">
              <div>
                <h2 className={sectionTitleClass}>Customer ke rates</h2>
                <p className="mt-0.5 text-xs text-slate-500">
                  Live aur scheduled pehle, band ho chuke rates history ke roop mein neeche.
                </p>
              </div>
              <span className={cn("hidden sm:inline-flex")}>
                <Badge tone="slate">{allPrices.length} total</Badge>
              </span>
            </div>

            {allPrices.length === 0 ? (
              <EmptyState
                icon={IndianRupee}
                title="Koi customer-specific rate nahi"
                description="Is customer par abhi product ke tier (wholesale/retail) ya default rates lagte hain. Upar form se special rate set karein."
              />
            ) : (
              <ul className="divide-y divide-stone-100">
                {allPrices.map((price) => {
                  const status = priceStatus(price, today);
                  const isOpen = price.effectiveTo == null;
                  const startsInFuture = price.effectiveFrom >= today;
                  return (
                    <li key={price.id} className="px-5 py-4">
                      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <Link
                              href={`/products/${price.productId}`}
                              className="text-sm font-semibold text-slate-900 transition hover:text-brand-800"
                            >
                              {price.productNameHinglish}
                            </Link>
                            <span className="rounded-full bg-stone-100 px-2 py-0.5 text-[11px] font-semibold text-slate-600 ring-1 ring-inset ring-stone-200">
                              per {price.unitNameHinglish} ({price.unitCode})
                            </span>
                            <Badge tone={status.tone}>{status.label}</Badge>
                          </div>

                          <p className="mt-1.5 text-sm text-slate-700">
                            <span className="font-semibold text-slate-900">
                              {formatPaise(price.priceMinor)}
                            </span>{" "}
                            per {price.unitNameHinglish}
                            {price.note ? (
                              <span className="text-slate-500"> · “{price.note}”</span>
                            ) : null}
                          </p>

                          <p className="mt-1 text-xs leading-relaxed text-slate-500">
                            Effective {formatDateOnly(price.effectiveFrom)} →{" "}
                            {price.effectiveTo
                              ? `${formatDateOnly(price.effectiveTo)} tak`
                              : price.effectiveFrom > today
                                ? "aage tak (scheduled)"
                                : "Open (aaj tak)"}
                            {" · "}
                            {price.createdByName} · {formatDateTimeIST(price.createdAt)}
                            {price.effectiveTo && price.closedByName ? (
                              <>
                                {" "}
                                · Band kiya: {price.closedByName}
                                {price.closedAt ? ` (${formatDateTimeIST(price.closedAt)})` : ""}
                              </>
                            ) : null}
                          </p>
                        </div>

                        {isOpen && canEndPrices ? (
                          <form action={endCustomerPriceAction} className="shrink-0">
                            <input type="hidden" name="customerId" value={customer.id} />
                            <input type="hidden" name="priceId" value={price.id} />
                            <SubmitButton
                              pendingLabel="Ho raha hai…"
                              className={btnDangerGhost}
                              confirmMessage={
                                startsInFuture
                                  ? "Ye scheduled rate hata dein? Record audit log mein rahega."
                                  : "Aaj se ye customer rate band karein? Iske baad tier ya default rate lagega."
                              }
                            >
                              <Trash2 className="size-3.5" aria-hidden="true" />
                              {startsInFuture ? "Remove karein" : "Aaj se end karein"}
                            </SubmitButton>
                          </form>
                        ) : null}
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}

            {!isOwner && allPrices.some((price) => price.effectiveTo == null) ? (
              <div className="border-t border-stone-100 px-5 py-3">
                <p className="text-xs leading-relaxed text-slate-500">
                  Rate end ya remove karna sirf Owner kar sakta hai. Rate badalne ke liye upar naya
                  rate (reason ke saath) set karein.
                </p>
              </div>
            ) : null}
          </section>

          <div>
            <h2 className="mb-3 text-base font-semibold text-slate-900">Customer profile</h2>
            <CustomerForm
              initial={toCustomerFormInitial(customer)}
              canEditAccounting={canEditAccounting}
            />
          </div>
        </div>

        {/* Right: quick price check + rules */}
        <aside className="min-w-0 space-y-6">
          <section className={cardClass}>
            <div className="border-b border-stone-100 px-5 py-4">
              <div className="flex items-center gap-2">
                <Calculator className="size-4 text-brand-700" aria-hidden="true" />
                <h2 className={sectionTitleClass}>Quick price check</h2>
              </div>
              <p className="mt-0.5 text-xs leading-relaxed text-slate-500">
                Product, unit aur quantity chunein — kaunsa rate lagega aur kaunsa rule chala,
                turant dekhein.
              </p>
            </div>
            <div className="p-5">
              <PricePreview customerId={customer.id} products={previewProducts} />
            </div>
          </section>

          <section className={cardClass}>
            <div className="border-b border-stone-100 px-5 py-4">
              <h2 className={sectionTitleClass}>Rate lagne ka order</h2>
              <p className="mt-0.5 text-xs text-slate-500">Pehla match jeetta hai.</p>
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
          </section>
        </aside>
      </div>
    </div>
  );
}
