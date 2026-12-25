"use server";

import { requireUser } from "../auth/session";
import { getDb } from "../db";
import { getFormString } from "../forms";
import { PRICING_RULES } from "../labels";
import { formatQuantityE3, multiplyQty, parseDecimalToScaled } from "../money";
import { resolveForCustomer, getPricingCatalog } from "../services/prices";
import { getCustomerById } from "../services/customers";
import type { PricePreviewStep, PriceSource } from "../types";
import type { PricePreviewState } from "./types";

const STEP_INDEX_BY_SOURCE: Record<PriceSource, number> = {
  customer_unit: 0,
  customer_base_derived: 1,
  tier_unit: 2,
  tier_base_derived: 3,
  default_unit: 4,
  default_base: 4,
};

/**
 * Resolves a product + unit price for a customer live from the form. Used by
 * the "Quick price check" panel on the customer page.
 */
export async function previewPriceAction(
  _prev: PricePreviewState,
  formData: FormData,
): Promise<PricePreviewState> {
  await requireUser();

  const customerId = getFormString(formData, "customerId");
  const productId = getFormString(formData, "productId");
  const unitRaw = getFormString(formData, "unitId");
  const qtyRaw = getFormString(formData, "quantity").trim();

  if (!customerId) return { status: "error", message: "Customer is missing." };
  if (!productId) return { status: "error", message: "Select a product first." };
  if (!/^\d+$/.test(unitRaw)) return { status: "error", message: "Select a unit." };

  const qtyE3 = parseDecimalToScaled(qtyRaw, 3);
  if (qtyE3 === null || qtyE3 <= 0) {
    return {
      status: "error",
      message: "Enter a quantity greater than 0 (up to 3 decimals, e.g. 2 or 1.5).",
    };
  }

  const db = getDb();
  const customer = getCustomerById(db, customerId);
  if (!customer) return { status: "error", message: "Customer not found." };

  const product = getPricingCatalog(db, { onlyActive: false }).find((p) => p.id === productId);
  if (!product) return { status: "error", message: "Product not found." };

  const unitId = Number(unitRaw);
  const resolved = resolveForCustomer(db, customer, product, unitId);
  if (!resolved.resolved || resolved.priceMinor === null) {
    return { status: "error", message: resolved.detail ?? "No rate could be resolved for this product and unit." };
  }

  if (!resolved.allowDecimal && qtyE3 % 1000 !== 0) {
    return {
      status: "error",
      message: `${resolved.unitName ?? "This unit"} allows whole quantities only. Enter ${Math.max(1, Math.ceil(qtyE3 / 1000))} or more.`,
    };
  }

  const appliedIndex = STEP_INDEX_BY_SOURCE[resolved.source!];
  const steps: PricePreviewStep[] = PRICING_RULES.map((rule, index) => ({
    step: rule.step,
    title: rule.title,
    detail: rule.detail,
    status: index < appliedIndex ? "skipped" : index === appliedIndex ? "applied" : "not_reached",
  }));

  return {
    status: "success",
    customerName: customer.name,
    productName: product.nameHinglish,
    unitName: resolved.unitName ?? "unit",
    quantityText: formatQuantityE3(qtyE3),
    priceMinor: resolved.priceMinor,
    totalMinor: multiplyQty(resolved.priceMinor, qtyE3),
    resolved,
    steps,
  };
}
