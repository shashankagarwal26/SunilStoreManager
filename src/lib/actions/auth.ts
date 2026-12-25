"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { hashSessionToken, loginWithPassword, logoutSession } from "../auth/core";
import {
  clearSessionCookie,
  getSessionToken,
  getUserAgent,
  requireUser,
  safeNextPath,
  startSessionCookie,
} from "../auth/session";
import { getDb } from "../db";
import { getFormString } from "../forms";
import { changeOwnPassword } from "../services/users";
import { ChangePasswordRawSchema, issuesToFieldErrors, LoginRawSchema } from "../validation";
import type { ActionState } from "./types";

export async function loginAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const raw = {
    email: getFormString(formData, "email"),
    password: getFormString(formData, "password"),
    next: getFormString(formData, "next"),
  };
  const values = { email: raw.email, next: raw.next };

  const parsed = LoginRawSchema.safeParse(raw);
  if (!parsed.success) {
    return {
      ok: false,
      message: "Please enter your email and password.",
      fieldErrors: issuesToFieldErrors(parsed.error),
      values,
    };
  }

  const result = loginWithPassword(getDb(), {
    email: parsed.data.email,
    password: parsed.data.password,
    userAgent: await getUserAgent(),
  });

  if (!result.ok) {
    return { ok: false, message: result.message, values };
  }

  await startSessionCookie(result.token, result.expiresAt);
  redirect(safeNextPath(parsed.data.next));
}

export async function logoutAction(): Promise<void> {
  const token = await getSessionToken();
  if (token) logoutSession(getDb(), token);
  await clearSessionCookie();
  redirect(`/login?notice=${encodeURIComponent("Aap safaltapoorvak logout ho gaye.")}`);
}

export async function changePasswordAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const user = await requireUser();
  const raw = {
    currentPassword: getFormString(formData, "currentPassword"),
    newPassword: getFormString(formData, "newPassword"),
    confirmPassword: getFormString(formData, "confirmPassword"),
  };

  const parsed = ChangePasswordRawSchema.safeParse(raw);
  if (!parsed.success) {
    return {
      ok: false,
      message: "Please check the password fields.",
      fieldErrors: issuesToFieldErrors(parsed.error),
    };
  }

  const token = await getSessionToken();
  const result = changeOwnPassword(getDb(), {
    user: { id: user.id, name: user.name, role: user.role },
    currentPassword: parsed.data.currentPassword,
    newPassword: parsed.data.newPassword,
    keepTokenHash: token ? hashSessionToken(token) : null,
  });

  if (!result.ok) {
    return {
      ok: false,
      message: result.message ?? "Password could not be changed.",
      fieldErrors: result.fieldErrors,
    };
  }

  revalidatePath("/account");
  return { ok: true, message: result.message };
}
