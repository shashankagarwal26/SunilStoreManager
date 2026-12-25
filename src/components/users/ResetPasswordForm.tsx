"use client";

import { KeyRound } from "lucide-react";
import { Alert } from "@/components/Alert";
import { Field } from "@/components/Field";
import { SubmitButton } from "@/components/SubmitButton";
import { btnSecondary, inputClass } from "@/components/styles";
import { resetPasswordAction } from "@/lib/actions/users";
import { IDLE_ACTION_STATE } from "@/lib/actions/types";
import { useKeyedActionState } from "@/lib/use-keyed-action-state";

/**
 * Owner-only inline password reset for one user. Rendered inside a <details>
 * on the Users page; resetting also signs the user out everywhere.
 */
export function ResetPasswordForm({ userId, userName }: { userId: string; userName: string }) {
  const [state, formAction] = useKeyedActionState(resetPasswordAction, IDLE_ACTION_STATE);

  const errors = state.fieldErrors ?? {};

  return (
    <div className="mt-3 space-y-3 rounded-xl border border-stone-200 bg-stone-50/80 p-3.5">
      {!state.ok && state.message ? <Alert tone="error">{state.message}</Alert> : null}
      {state.ok && state.message ? <Alert tone="success">{state.message}</Alert> : null}

      <form key={state.formKey} action={formAction} className="space-y-3" noValidate>
        <input type="hidden" name="userId" value={userId} />
        <Field
          label={`${userName} ke liye naya password`}
          htmlFor={`reset-password-${userId}`}
          error={errors.newPassword}
          required
          hint="8+ characters, ek letter aur ek number. Reset karne par user ke saare sessions band ho jayenge."
        >
          <input
            id={`reset-password-${userId}`}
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
        <SubmitButton
          pendingLabel="Reset ho raha hai…"
          className={`${btnSecondary} px-3.5 py-2 text-xs`}
          confirmMessage={`${userName} ka password reset karein? Unke saare sessions turant logout ho jayenge.`}
        >
          <KeyRound className="size-3.5" aria-hidden="true" />
          Password reset karein
        </SubmitButton>
      </form>
    </div>
  );
}
