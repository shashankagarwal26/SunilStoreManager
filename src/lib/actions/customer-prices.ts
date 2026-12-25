"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireUser } from "../auth/session";
import { getDb } from "../db";
import { collectFormValues, getFormString } from "../forms";
import { canEndCustomerPrice } from "../permissions";
import { endCustomerPrice, upsertCustomerPrice } from "../services/prices";
import { CustomerPriceRawSchema, issuesToFieldErrors } from "../validation";
import { actorFromUser, withMessage } from "./helpers";
import type { ActionState } from "./types";

const CUSTOMER_PRICE_KEYS = [
  "customerId",
  "productId",
  "unitId",
  "price",
  "effectiveFrom",
  "note",
] as const;

export async function saveCustomerPriceAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const user = await requireUser();
  const raw = collectFormValues(formData, CUSTOMER_PRICE_KEYS);

  const parsed = CustomerPriceRawSchema.safeParse(raw);
  if (!parsed.success) {
    return {
      ok: false,
      message: "Please fix the highlighted fields.",
      fieldErrors: issuesToFieldErrors(parsed.error),
      values: raw,
    };
  }
  const data = parsed.data;

  const result = upsertCustomerPrice(
    getDb(),
    {
      customerId: data.customerId,
      productId: data.productId,
      unitId: Number(data.unitId),
      priceMinor: data.price ?? 0,
      effectiveFrom: data.effectiveFrom,
      note: data.note || null,
    },
    actorFromUser(user),
  );

  if (!result.ok) {
    return {
      ok: false,
      message: result.message,
      fieldErrors: result.fieldErrors,
      values: raw,
    };
  }

  revalidatePath("/customers");
  revalidatePath(`/customers/${data.customerId}`);
  revalidatePath("/pricing");
  revalidatePath("/dashboard");
  revalidatePath("/audit");

  return { ok: true, message: result.message, values: {} };
}

export async function endCustomerPriceAction(formData: FormData): Promise<void> {
  const user = await requireUser();
  const customerId = getFormString(formData, "customerId");
  const priceId = getFormString(formData, "priceId");
  const back = `/customers/${customerId}`;

  if (!canEndCustomerPrice(user)) {
    redirect(withMessage(back, "error", "Sirf Owner customer rate end ya remove kar sakta hai."));
  }

  const result = endCustomerPrice(getDb(), priceId, actorFromUser(user));
  revalidatePath("/customers");
  revalidatePath(back);
  revalidatePath("/pricing");
  revalidatePath("/dashboard");
  revalidatePath("/audit");

  redirect(withMessage(back, result.ok ? "notice" : "error", result.message));
}
