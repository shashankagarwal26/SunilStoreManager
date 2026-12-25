import type { CustomerCategory, PriceSource, PriceTier, Role } from "./types";

export const ROLE_LABELS: Record<Role, string> = {
  owner: "Owner",
  operator: "Operator",
};

export const ROLE_OPTIONS: Array<{ value: Role; label: string; description: string }> = [
  {
    value: "owner",
    label: "Owner",
    description:
      "Full access — users, opening balances, credit limits, permanent price changes and reversals.",
  },
  {
    value: "operator",
    label: "Operator",
    description:
      "Daily operations — masters, billing and customer rates (override ke liye reason zaroori hai).",
  },
];

export const CUSTOMER_CATEGORY_LABELS: Record<CustomerCategory, string> = {
  retail: "Retail",
  wholesale: "Wholesale",
  hotel: "Hotel",
  restaurant: "Restaurant",
  caterer: "Caterer",
  other: "Other",
};

export const CUSTOMER_CATEGORY_OPTIONS = (
  Object.keys(CUSTOMER_CATEGORY_LABELS) as CustomerCategory[]
).map((value) => ({ value, label: CUSTOMER_CATEGORY_LABELS[value] }));

export const PRICE_TIER_LABELS: Record<PriceTier, string> = {
  default: "Default list",
  retail: "Retail",
  wholesale: "Wholesale",
};

export const PRICE_TIER_OPTIONS: Array<{ value: PriceTier; label: string }> = [
  { value: "retail", label: "Retail" },
  { value: "wholesale", label: "Wholesale" },
  { value: "default", label: "Default list" },
];

export const PRICE_SOURCE_LABELS: Record<PriceSource, string> = {
  customer_unit: "Customer rate",
  customer_base_derived: "Customer rate × conversion",
  tier_unit: "Tier rate",
  tier_base_derived: "Tier rate × conversion",
  default_unit: "Unit list price",
  default_base: "Default rate",
};

export type BadgeTone = "green" | "amber" | "red" | "slate" | "blue" | "violet";

export const PRICE_SOURCE_TONE: Record<PriceSource, BadgeTone> = {
  customer_unit: "violet",
  customer_base_derived: "violet",
  tier_unit: "blue",
  tier_base_derived: "blue",
  default_unit: "slate",
  default_base: "slate",
};

/** The documented pricing precedence, shown in the UI. */
export const PRICING_RULES: Array<{ step: number; title: string; detail: string }> = [
  {
    step: 1,
    title: "Customer rate for this unit",
    detail: "Customer-specific effective-dated price for the product + exact unit.",
  },
  {
    step: 2,
    title: "Customer rate from base unit",
    detail: "Customer-specific price on the base unit, converted (× factor) to the chosen unit.",
  },
  {
    step: 3,
    title: "Price tier rate for this unit",
    detail: "Wholesale or Retail tier price for the product + exact unit (if customer has a tier).",
  },
  {
    step: 4,
    title: "Price tier rate from base unit",
    detail: "Wholesale / Retail base-unit price converted (× factor) to the chosen unit.",
  },
  {
    step: 5,
    title: "Default product price",
    detail: "Unit list price, otherwise the product's default base-unit price.",
  },
];

export const ROADMAP: Array<{ milestone: string; title: string; status: "done" | "next" | "later" }> = [
  { milestone: "M1", title: "Login, dashboard, products, customers, pricing", status: "done" },
  { milestone: "M2", title: "Sales orders & kachha billing slips", status: "next" },
  { milestone: "M3", title: "AI handwritten slip digitization", status: "later" },
  { milestone: "M4", title: "Inventory, batches & dispatch", status: "later" },
  { milestone: "M5", title: "Khata, payments & daily cash", status: "later" },
  { milestone: "M6", title: "Suppliers & purchases", status: "later" },
  { milestone: "M7", title: "Reports & Tally export", status: "later" },
  { milestone: "M8", title: "AI business assistant", status: "later" },
];
