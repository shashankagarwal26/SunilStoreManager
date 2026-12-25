import { derivePriceMinor, formatScaled } from "./money";
import type { PriceTier, ResolvedPrice } from "./types";

export type ResolvePriceInput = {
  product: {
    baseUnitId: number;
    defaultPriceMinor: number;
    wholesalePriceMinor: number | null;
    retailPriceMinor: number | null;
  };
  unitId: number;
  extraUnits: Array<{
    unitId: number;
    factorE6: number;
    allowDecimal: boolean;
    defaultPriceMinor: number | null;
    wholesalePriceMinor: number | null;
    retailPriceMinor: number | null;
  }>;
  /** Display metadata for units (code / names). Optional; used for labels. */
  unitMeta?: {
    code: string;
    nameHinglish: string;
    allowDecimalDefault: boolean;
  } | null;
  /**
   * Customer context. `overrides` must already be filtered to prices that are
   * effective on the business date. Pass null/undefined for walk-in default pricing.
   */
  customer?: {
    priceTier: PriceTier;
    overrides: Array<{ id: string; unitId: number; priceMinor: number }>;
  } | null;
};

function unresolved(
  reason: string,
  unitId: number,
  meta: ResolvePriceInput["unitMeta"],
): ResolvedPrice {
  return {
    resolved: false,
    priceMinor: null,
    source: null,
    label: "No rate — line blocked",
    detail: reason,
    unitId,
    unitCode: meta?.code ?? null,
    unitName: meta?.nameHinglish ?? null,
    factorE6: null,
    allowDecimal: true,
    overrideId: null,
  };
}

/**
 * Sunil Store Manager pricing precedence (never guesses, never returns 0):
 *  1. Customer-specific price for the exact unit
 *  2. Customer-specific base-unit price × unit conversion factor
 *  3. Customer price-tier price for the exact unit
 *  4. Customer price-tier base-unit price × unit conversion factor
 *  5. Unit list (default) price, else default base-unit price × conversion
 *  6. Unresolved -> the caller must block the order line
 */
export function resolvePrice(input: ResolvePriceInput): ResolvedPrice {
  const { product, unitId, extraUnits, unitMeta } = input;
  const isBase = unitId === product.baseUnitId;
  const extra = isBase ? undefined : extraUnits.find((u) => u.unitId === unitId);

  if (!isBase && !extra) {
    return unresolved(
      "This unit is not linked to the product. Add it under product units first.",
      unitId,
      unitMeta,
    );
  }

  const factorE6 = isBase ? 1_000_000 : extra!.factorE6;
  const allowDecimal = isBase
    ? (unitMeta?.allowDecimalDefault ?? true)
    : extra!.allowDecimal;
  const factorText = formatScaled(factorE6, 6);

  const make = (
    priceMinor: number,
    source: NonNullable<ResolvedPrice["source"]>,
    label: string,
    detail: string,
    overrideId: string | null = null,
  ): ResolvedPrice => ({
    resolved: true,
    priceMinor,
    source,
    label,
    detail,
    unitId,
    unitCode: unitMeta?.code ?? null,
    unitName: unitMeta?.nameHinglish ?? null,
    factorE6,
    allowDecimal,
    overrideId,
  });

  const customer = input.customer;
  if (customer) {
    // 1. Customer-specific price for the exact unit.
    const exact = customer.overrides.find((o) => o.unitId === unitId);
    if (exact) {
      return make(
        exact.priceMinor,
        "customer_unit",
        "Customer rate",
        isBase
          ? "Special rate agreed with this customer for the product's base unit."
          : "Special rate agreed with this customer for this exact unit.",
        exact.id,
      );
    }

    // 2. Customer-specific price for the base unit, converted to this unit.
    if (!isBase) {
      const baseOverride = customer.overrides.find((o) => o.unitId === product.baseUnitId);
      if (baseOverride) {
        const derived = derivePriceMinor(baseOverride.priceMinor, factorE6);
        return make(
          derived,
          "customer_base_derived",
          "Customer rate × conversion",
          `Customer's base-unit rate converted for this unit (1 unit = ${factorText} base units).`,
          baseOverride.id,
        );
      }
    }

    // 3 & 4. Customer's price tier.
    if (customer.priceTier === "wholesale" || customer.priceTier === "retail") {
      const tierLabel = customer.priceTier === "wholesale" ? "Wholesale" : "Retail";
      const tierUnitPrice = isBase
        ? customer.priceTier === "wholesale"
          ? product.wholesalePriceMinor
          : product.retailPriceMinor
        : customer.priceTier === "wholesale"
          ? extra!.wholesalePriceMinor
          : extra!.retailPriceMinor;

      if (tierUnitPrice != null) {
        return make(
          tierUnitPrice,
          "tier_unit",
          `${tierLabel} rate`,
          `${tierLabel} tier rate for this ${isBase ? "base unit" : "unit"}.`,
        );
      }

      if (!isBase) {
        const tierBasePrice =
          customer.priceTier === "wholesale"
            ? product.wholesalePriceMinor
            : product.retailPriceMinor;
        if (tierBasePrice != null) {
          return make(
            derivePriceMinor(tierBasePrice, factorE6),
            "tier_base_derived",
            `${tierLabel} rate × conversion`,
            `${tierLabel} base-unit rate converted for this unit (1 unit = ${factorText} base units).`,
          );
        }
      }
    }
  }

  // 5. Default product prices.
  const unitListPrice = isBase ? product.defaultPriceMinor : extra!.defaultPriceMinor;
  if (unitListPrice != null) {
    return make(
      unitListPrice,
      isBase ? "default_base" : "default_unit",
      isBase ? "Default rate" : "Unit list price",
      isBase
        ? "Product's default selling price per base unit."
        : "Default list price set for this unit.",
    );
  }

  if (!isBase) {
    return make(
      derivePriceMinor(product.defaultPriceMinor, factorE6),
      "default_base",
      "Default rate × conversion",
      `Derived from the product's default base-unit price (1 unit = ${factorText} base units).`,
    );
  }

  // 6. Nothing resolved — never guess a price.
  return unresolved(
    "No customer rate, tier rate or default price is available for this unit.",
    unitId,
    unitMeta,
  );
}
