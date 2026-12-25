"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireOwner } from "../auth/session";
import { getDb } from "../db";
import { collectFormValues, getFormString } from "../forms";
import {
  createUser,
  resetUserPassword,
  setUserActive,
} from "../services/users";
import {
  issuesToFieldErrors,
  ResetPasswordRawSchema,
  UserCreateRawSchema,
} from "../validation";
import { actorFromUser, withMessage } from "./helpers";
import type { ActionState } from "./types";

export async function createUserAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const actor = actorFromUser(await requireOwner());
  const raw = collectFormValues(formData, ["name", "email", "role", "password"]);
  const safeValues = { name: raw.name, email: raw.email, role: raw.role };

  const parsed = UserCreateRawSchema.safeParse(raw);
  if (!parsed.success) {
    return {
      ok: false,
      message: "Please fix the highlighted fields.",
      fieldErrors: issuesToFieldErrors(parsed.error),
      values: safeValues,
    };
  }

  const result = createUser(getDb(), parsed.data, actor);
  if (!result.ok) {
    return {
      ok: false,
      message: result.message ?? "User could not be created.",
      fieldErrors: result.fieldErrors,
      values: safeValues,
    };
  }

  revalidatePath("/users");
  revalidatePath("/dashboard");
  revalidatePath("/audit");
  return { ok: true, message: result.message, values: {} };
}

export async function resetPasswordAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const actor = actorFromUser(await requireOwner());
  const raw = {
    userId: getFormString(formData, "userId"),
    newPassword: getFormString(formData, "newPassword"),
  };

  const parsed = ResetPasswordRawSchema.safeParse(raw);
  if (!parsed.success) {
    return {
      ok: false,
      message: "Please check the new password.",
      fieldErrors: issuesToFieldErrors(parsed.error),
    };
  }

  const result = resetUserPassword(getDb(), parsed.data, actor);
  if (!result.ok) {
    return {
      ok: false,
      message: result.message ?? "Password could not be reset.",
      fieldErrors: result.fieldErrors,
    };
  }

  revalidatePath("/users");
  revalidatePath("/audit");
  return { ok: true, message: result.message };
}

export async function setUserActiveAction(formData: FormData): Promise<void> {
  const actor = actorFromUser(await requireOwner());
  const userId = getFormString(formData, "userId");
  const isActive = getFormString(formData, "isActive") === "1";

  const result = setUserActive(getDb(), { userId, isActive }, actor);
  revalidatePath("/users");
  revalidatePath("/dashboard");
  revalidatePath("/audit");

  redirect(
    withMessage("/users", result.ok ? "notice" : "error", result.message ?? "Done."),
  );
}
