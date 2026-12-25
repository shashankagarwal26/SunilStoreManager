"use client";

import { ShieldCheck } from "lucide-react";
import { Alert } from "@/components/Alert";
import { Field } from "@/components/Field";
import { SubmitButton } from "@/components/SubmitButton";
import { btnPrimary, inputClass } from "@/components/styles";
import { changePasswordAction } from "@/lib/actions/auth";
import { IDLE_ACTION_STATE } from "@/lib/actions/types";
import { useKeyedActionState } from "@/lib/use-keyed-action-state";

export function ChangePasswordForm() {
  const [state, formAction] = useKeyedActionState(changePasswordAction, IDLE_ACTION_STATE);

  const errors = state.fieldErrors ?? {};

  return (
    <div className="space-y-4">
      {!state.ok && state.message ? <Alert tone="error">{state.message}</Alert> : null}
      {state.ok && state.message ? <Alert tone="success">{state.message}</Alert> : null}

      <form key={state.formKey} action={formAction} className="space-y-4" noValidate>
        <Field
          label="Current password"
          htmlFor="change-current-password"
          error={errors.currentPassword}
          required
        >
          <input
            id="change-current-password"
            name="currentPassword"
            type="password"
            autoComplete="current-password"
            defaultValue=""
            required
            placeholder="Abhi wala password"
            className={inputClass}
            aria-invalid={errors.currentPassword ? true : undefined}
          />
        </Field>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field
            label="Naya password"
            htmlFor="change-new-password"
            error={errors.newPassword}
            required
            hint="8+ characters, ek letter aur ek number"
          >
            <input
              id="change-new-password"
              name="newPassword"
              type="password"
              autoComplete="new-password"
              defaultValue=""
              required
              placeholder="Naya password"
              className={inputClass}
              aria-invalid={errors.newPassword ? true : undefined}
            />
          </Field>

          <Field
            label="Naya password dobara"
            htmlFor="change-confirm-password"
            error={errors.confirmPassword}
            required
            hint="Dono ek jaise hone chahiye"
          >
            <input
              id="change-confirm-password"
              name="confirmPassword"
              type="password"
              autoComplete="new-password"
              defaultValue=""
              required
              placeholder="Dobara likhein"
              className={inputClass}
              aria-invalid={errors.confirmPassword ? true : undefined}
            />
          </Field>
        </div>

        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-xs leading-relaxed text-slate-500">
            Password badalne ke baad doosre devices se logout ho jayega; yahi device logged in
            rahega.
          </p>
          <SubmitButton
            pendingLabel="Badal raha hai…"
            className={`${btnPrimary} shrink-0 sm:min-w-44`}
          >
            <ShieldCheck className="size-4" aria-hidden="true" />
            Password badlein
          </SubmitButton>
        </div>
      </form>
    </div>
  );
}
