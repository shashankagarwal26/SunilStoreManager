export type Role = "owner" | "operator";

export type AuthUser = {
  id: string;
  name: string;
  email: string;
  role: Role;
  isActive: boolean;
};

export type UserRow = AuthUser & {
  lastLoginAt: string | null;
  lockedUntil: string | null;
  createdAt: string;
  updatedAt: string;
};

export type Category = {
  id: number;
  name: string;
  slug: string;
};

export type Unit = {
  id: number;
  code: string;
  nameHinglish: string;
  nameHindi: string;
  allowDecimalDefault: boolean;
};

export type PriceTier = "default" | "retail" | "wholesale";

export type CustomerCategory =
  | "retail"
  | "wholesale"
  | "hotel"
  | "restaurant"
  | "caterer"
  | "other";

export type ProductUnit = {
  id: string;
  productId: string;
  unitId: number;
  unitCode: string;
  unitNameHinglish: string;
  unitNameHindi: string;
  /** How many base units make 1 of this unit, scaled by 1,000,000. */
  factorE6: number;
  allowDecimal: boolean;
  defaultPriceMinor: number | null;
  wholesalePriceMinor: number | null;
  retailPriceMinor: number | null;
};

export type Product = {
  id: string;
  code: string;
  nameHinglish: string;
  nameHindi: string | null;
  nameEnglish: string | null;
  categoryId: number;
  categoryName: string;
  brand: string | null;
  baseUnitId: number;
  baseUnitCode: string;
  baseUnitNameHinglish: string;
  baseUnitNameHindi: string;
  baseUnitAllowDecimal: boolean;
  purchasePriceMinor: number;
  defaultPriceMinor: number;
  wholesalePriceMinor: number | null;
  retailPriceMinor: number | null;
  minStockLevelE3: number;
  isActive: boolean;
  version: number;
  createdBy: string | null;
  updatedBy: string | null;
  createdAt: string;
  updatedAt: string;
};

export type ProductDetail = Product & {
  extraUnits: ProductUnit[];
  aliases: string[];
};

export type Customer = {
  id: string;
  name: string;
  mobile: string;
  address: string | null;
  category: CustomerCategory;
  priceTier: PriceTier;
  openingBalanceMinor: number;
  creditLimitMinor: number | null;
  paymentTermsDays: number;
  isActive: boolean;
  version: number;
  createdBy: string | null;
  updatedBy: string | null;
  createdAt: string;
  updatedAt: string;
};

export type CustomerPrice = {
  id: string;
  customerId: string;
  customerName: string;
  productId: string;
  productNameHinglish: string;
  productNameHindi: string | null;
  unitId: number;
  unitCode: string;
  unitNameHinglish: string;
  unitNameHindi: string;
  priceMinor: number;
  note: string | null;
  effectiveFrom: string;
  effectiveTo: string | null;
  createdBy: string;
  createdByName: string;
  createdAt: string;
  closedBy: string | null;
  closedByName: string | null;
  closedAt: string | null;
};

export type AuditLog = {
  id: string;
  actorId: string | null;
  actorName: string;
  actorRole: string | null;
  action: string;
  entityType: string;
  entityId: string | null;
  summary: string;
  beforeJson: string | null;
  afterJson: string | null;
  metadataJson: string | null;
  createdAt: string;
};

export type PriceSource =
  | "customer_unit"
  | "customer_base_derived"
  | "tier_unit"
  | "tier_base_derived"
  | "default_unit"
  | "default_base";

export type ResolvedPrice = {
  resolved: boolean;
  priceMinor: number | null;
  source: PriceSource | null;
  /** Short human label for the rule that decided the price. */
  label: string;
  detail: string | null;
  unitId: number | null;
  unitCode: string | null;
  unitName: string | null;
  factorE6: number | null;
  allowDecimal: boolean;
  overrideId: string | null;
};

export type PricePreviewStepStatus = "applied" | "skipped" | "not_reached";

export type PricePreviewStep = {
  step: number;
  title: string;
  detail: string;
  status: PricePreviewStepStatus;
};

/** Minimal product + unit shape used by the pricing engine and price preview. */
export type PricingProduct = {
  id: string;
  nameHinglish: string;
  baseUnitId: number;
  baseUnitName: string;
  baseUnitCode: string;
  baseUnitAllowDecimal: boolean;
  defaultPriceMinor: number;
  wholesalePriceMinor: number | null;
  retailPriceMinor: number | null;
  isActive: boolean;
  units: Array<{
    unitId: number;
    unitCode: string;
    unitName: string;
    factorE6: number;
    allowDecimal: boolean;
    defaultPriceMinor: number | null;
    wholesalePriceMinor: number | null;
    retailPriceMinor: number | null;
  }>;
};
