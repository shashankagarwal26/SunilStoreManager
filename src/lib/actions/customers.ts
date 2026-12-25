"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireUser } from "../auth/session";
import { getDb } from "../db";
import { collectFormValues, getFormString } from "../forms";
import { canEditCreditLimit, canEditOpeningBalance, canToggleActive } from "../permissions";
import {
  createCustomer,
  getCustomerById,
  setCustomerActive,
  updateCustomer,
  type CustomerWriteInput,
} from "../services/customers";
import { CustomerRawSchema, issuesToFieldErrors } from "../validation";
import { actorFromUser, withMessage } from "./helpers";
import type { ActionState } from "./types";

const CUSTOMER_FORM_KEYS = [
  "id",
  "name",
  "mobile",
  "address",
  "category",
  "priceTier",
  "openingBalance",
  "creditLimit",
  "paymentTermsDays",
] as const;

export async function saveCustomerAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const user = await requireUser();
  const raw = collectFormValues(formData, CUSTOMER_FORM_KEYS);

  const parsed = CustomerRawSchema.safeParse(raw);
  if (!parsed.success) {
    return {
      ok: false,
      message: "Please fix the highlighted fields.",
      fieldErrors: issuesToFieldErrors(parsed.error),
      values: raw,
    };
  }
  const data = parsed.data;
  const db = getDb();
  const existingId = data.id.trim();
  const existing = existingId ? getCustomerById(db, existingId) : null;

  if (existingId && !existing) {
    return {
      ok: false,
      message: "Customer not found.",
      fieldErrors: { _form: "Customer not found." },
      values: raw,
    };
  }

  // Owner-only accounting fields: ignored for operators (never trust the form).
  const openingBalanceMinor = canEditOpeningBalance(user)
    ? (data.openingBalance ?? 0)
    : (existing?.openingBalanceMinor ?? 0);
  const creditLimitMinor = canEditCreditLimit(user)
    ? data.creditLimit
    : (existing?.creditLimitMinor ?? null);

  const input: CustomerWriteInput = {
    name: data.name,
    mobile: data.mobile,
    address: data.address || null,
    category: data.category,
    priceTier: data.priceTier,
    openingBalanceMinor,
    creditLimitMinor,
    paymentTermsDays: data.paymentTermsDays,
  };

  const actor = actorFromUser(user);
  const result = existing
    ? updateCustomer(db, existing.id, input, actor)
    : createCustomer(db, input, actor);

  if (!result.ok) {
    return {
      ok: false,
      message: result.message,
      fieldErrors: result.fieldErrors,
      values: raw,
    };
  }

  revalidatePath("/customers");
  revalidatePath(`/customers/${result.customerId}`);
  revalidatePath("/pricing");
  revalidatePath("/dashboard");
  revalidatePath("/audit");

  if (!existing) {
    redirect(withMessage(`/customers/${result.customerId}`, "notice", result.message));
  }

  return { ok: true, message: result.message, fieldErrors: {}, values: raw };
}

export async function toggleCustomerActiveAction(formData: FormData): Promise<void> {
  const user = await requireUser();
  const id = getFormString(formData, "id");
  const isActive = getFormString(formData, "isActive") === "1";

  if (!canToggleActive(user)) {
    redirect(
      withMessage(`/customers/${id}`, "error", "Sirf Owner customer ko activate/deactivate kar sakta hai."),
    );
  }

  const result = setCustomerActive(getDb(), { id, isActive }, actorFromUser(user));
  revalidatePath("/customers");
  revalidatePath(`/customers/${id}`);
  revalidatePath("/pricing");
  revalidatePath("/dashboard");
  revalidatePath("/audit");

  redirect(
    withMessage(`/customers/${id}`, result.ok ? "notice" : "error", result.message),
  );
}
