"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireUser } from "../auth/session";
import { getDb } from "../db";
import { collectFormValues, getFormString } from "../forms";
import { canToggleActive } from "../permissions";
import {
  createProduct,
  setProductActive,
  updateProduct,
  type ProductWriteInput,
} from "../services/products";
import { splitAliases } from "../text";
import {
  issuesToFieldErrors,
  parseExtraUnitsJson,
  ProductRawSchema,
} from "../validation";
import { actorFromUser, withMessage } from "./helpers";
import type { ActionState } from "./types";

const PRODUCT_FORM_KEYS = [
  "id",
  "nameHinglish",
  "nameHindi",
  "nameEnglish",
  "code",
  "categoryId",
  "brand",
  "baseUnitId",
  "purchasePrice",
  "defaultPrice",
  "wholesalePrice",
  "retailPrice",
  "minStock",
  "aliases",
  "extraUnits",
] as const;

export async function saveProductAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const user = await requireUser();
  const raw = collectFormValues(formData, PRODUCT_FORM_KEYS);

  const parsed = ProductRawSchema.safeParse(raw);
  if (!parsed.success) {
    return {
      ok: false,
      message: "Please fix the highlighted fields.",
      fieldErrors: issuesToFieldErrors(parsed.error),
      values: raw,
    };
  }
  const data = parsed.data;

  const { units, errors: unitErrors } = parseExtraUnitsJson(data.extraUnits);
  if (Object.keys(unitErrors).length > 0) {
    return {
      ok: false,
      message: "Please fix the highlighted extra unit rows.",
      fieldErrors: unitErrors,
      values: raw,
    };
  }

  const input: ProductWriteInput = {
    code: data.code.toUpperCase(),
    nameHinglish: data.nameHinglish,
    nameHindi: data.nameHindi || null,
    nameEnglish: data.nameEnglish || null,
    categoryId: Number(data.categoryId),
    brand: data.brand || null,
    baseUnitId: Number(data.baseUnitId),
    purchasePriceMinor: data.purchasePrice ?? 0,
    defaultPriceMinor: data.defaultPrice ?? 0,
    wholesalePriceMinor: data.wholesalePrice,
    retailPriceMinor: data.retailPrice,
    minStockLevelE3: data.minStock ?? 0,
    aliases: splitAliases(data.aliases),
    extraUnits: units,
  };

  const db = getDb();
  const existingId = data.id.trim();
  const actor = actorFromUser(user);
  const result = existingId
    ? updateProduct(db, existingId, input, actor)
    : createProduct(db, input, actor);

  if (!result.ok) {
    return {
      ok: false,
      message: result.message,
      fieldErrors: result.fieldErrors,
      values: raw,
    };
  }

  revalidatePath("/products");
  revalidatePath(`/products/${result.productId}`);
  revalidatePath("/pricing");
  revalidatePath("/dashboard");
  revalidatePath("/audit");

  if (!existingId) {
    redirect(withMessage(`/products/${result.productId}`, "notice", result.message));
  }

  return { ok: true, message: result.message, fieldErrors: {}, values: raw };
}

export async function toggleProductActiveAction(formData: FormData): Promise<void> {
  const user = await requireUser();
  const id = getFormString(formData, "id");
  const isActive = getFormString(formData, "isActive") === "1";

  if (!canToggleActive(user)) {
    redirect(
      withMessage(`/products/${id}`, "error", "Sirf Owner product ko activate/deactivate kar sakta hai."),
    );
  }

  const result = setProductActive(getDb(), { id, isActive }, actorFromUser(user));
  revalidatePath("/products");
  revalidatePath(`/products/${id}`);
  revalidatePath("/pricing");
  revalidatePath("/dashboard");
  revalidatePath("/audit");

  redirect(
    withMessage(`/products/${id}`, result.ok ? "notice" : "error", result.message),
  );
}
