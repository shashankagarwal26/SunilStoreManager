import { formatScaled, paiseToInput } from "./money";
import type { Customer, ProductDetail } from "./types";

// ---------------------------------------------------------------------------
// Product form
// ---------------------------------------------------------------------------

export type ExtraUnitDraft = {
  unitId: string;
  factor: string;
  defaultPrice: string;
  wholesalePrice: string;
  retailPrice: string;
  allowDecimal: boolean;
};

export type ProductFormInitial = {
  id: string;
  nameHinglish: string;
  nameHindi: string;
  nameEnglish: string;
  code: string;
  categoryId: string;
  brand: string;
  baseUnitId: string;
  purchasePrice: string;
  defaultPrice: string;
  wholesalePrice: string;
  retailPrice: string;
  minStock: string;
  aliases: string;
  extraUnits: ExtraUnitDraft[];
};

export const EMPTY_PRODUCT_FORM: ProductFormInitial = {
  id: "",
  nameHinglish: "",
  nameHindi: "",
  nameEnglish: "",
  code: "",
  categoryId: "",
  brand: "",
  baseUnitId: "",
  purchasePrice: "",
  defaultPrice: "",
  wholesalePrice: "",
  retailPrice: "",
  minStock: "0",
  aliases: "",
  extraUnits: [],
};

export function toProductFormInitial(product: ProductDetail): ProductFormInitial {
  return {
    id: product.id,
    nameHinglish: product.nameHinglish,
    nameHindi: product.nameHindi ?? "",
    nameEnglish: product.nameEnglish ?? "",
    code: product.code,
    categoryId: String(product.categoryId),
    brand: product.brand ?? "",
    baseUnitId: String(product.baseUnitId),
    purchasePrice: paiseToInput(product.purchasePriceMinor),
    defaultPrice: paiseToInput(product.defaultPriceMinor),
    wholesalePrice: paiseToInput(product.wholesalePriceMinor),
    retailPrice: paiseToInput(product.retailPriceMinor),
    minStock: formatScaled(product.minStockLevelE3, 3),
    aliases: product.aliases.join("\n"),
    extraUnits: product.extraUnits.map((unit) => ({
      unitId: String(unit.unitId),
      factor: formatScaled(unit.factorE6, 6),
      defaultPrice: paiseToInput(unit.defaultPriceMinor),
      wholesalePrice: paiseToInput(unit.wholesalePriceMinor),
      retailPrice: paiseToInput(unit.retailPriceMinor),
      allowDecimal: unit.allowDecimal,
    })),
  };
}

// ---------------------------------------------------------------------------
// Customer form
// ---------------------------------------------------------------------------

export type CustomerFormInitial = {
  id: string;
  name: string;
  mobile: string;
  address: string;
  category: string;
  priceTier: string;
  openingBalance: string;
  creditLimit: string;
  paymentTermsDays: string;
};

export const EMPTY_CUSTOMER_FORM: CustomerFormInitial = {
  id: "",
  name: "",
  mobile: "",
  address: "",
  category: "retail",
  priceTier: "retail",
  openingBalance: "",
  creditLimit: "",
  paymentTermsDays: "15",
};

export function toCustomerFormInitial(customer: Customer): CustomerFormInitial {
  return {
    id: customer.id,
    name: customer.name,
    mobile: customer.mobile,
    address: customer.address ?? "",
    category: customer.category,
    priceTier: customer.priceTier,
    openingBalance: paiseToInput(customer.openingBalanceMinor),
    creditLimit: paiseToInput(customer.creditLimitMinor),
    paymentTermsDays: String(customer.paymentTermsDays),
  };
}

/**
 * Merges server-returned raw values (after a validation error) over the
 * initial values so a re-mounted form shows exactly what the user typed.
 */
export function applyRawValues<T extends Record<string, string | boolean>>(
  initial: T,
  raw: Record<string, string> | undefined,
  keys: readonly (keyof T & string)[],
): T {
  if (!raw) return initial;
  const merged = { ...initial };
  for (const key of keys) {
    if (typeof raw[key] === "string") {
      (merged as Record<string, string | boolean>)[key] = raw[key];
    }
  }
  return merged;
}
