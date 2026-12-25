"use client";

import { UserPlus } from "lucide-react";
import { Alert } from "@/components/Alert";
import { Field } from "@/components/Field";
import { SubmitButton } from "@/components/SubmitButton";
import { btnPrimary, inputClass } from "@/components/styles";
import { createUserAction } from "@/lib/actions/users";
import { IDLE_ACTION_STATE } from "@/lib/actions/types";
import { ROLE_OPTIONS } from "@/lib/labels";
import { useKeyedActionState } from "@/lib/use-keyed-action-state";

export function CreateUserForm() {
  const [state, formAction] = useKeyedActionState(createUserAction, IDLE_ACTION_STATE);

  const raw = state.values;
  const errors = state.fieldErrors ?? {};

  return (
    <div className="space-y-4">
      {!state.ok && state.message ? <Alert tone="error">{state.message}</Alert> : null}
      {state.ok && state.message ? <Alert tone="success">{state.message}</Alert> : null}

      <form key={state.formKey} action={formAction} className="space-y-4" noValidate>
        <Field label="Naam" htmlFor="new-user-name" error={errors.name} required>
          <input
            id="new-user-name"
            name="name"
            type="text"
            autoComplete="off"
            defaultValue={raw?.name ?? ""}
            required
            placeholder="Jaise: Somesh"
            className={inputClass}
            aria-invalid={errors.name ? true : undefined}
          />
        </Field>

        <Field label="Email" htmlFor="new-user-email" error={errors.email} required>
          <input
            id="new-user-email"
            name="email"
            type="email"
            inputMode="email"
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            defaultValue={raw?.email ?? ""}
            required
            placeholder="naam@email.com"
            className={inputClass}
            aria-invalid={errors.email ? true : undefined}
          />
        </Field>

        <Field
          label="Role"
          htmlFor="new-user-role"
          error={errors.role}
          required
          hint={ROLE_OPTIONS.find((option) => option.value === (raw?.role ?? "operator"))?.description}
        >
          <select
            id="new-user-role"
            name="role"
            defaultValue={raw?.role ?? "operator"}
            required
            className={inputClass}
            aria-invalid={errors.role ? true : undefined}
          >
            {ROLE_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </Field>

        <Field
          label="Temporary password"
          htmlFor="new-user-password"
          error={errors.password}
          required
          hint="Kam se kam 8 characters — ek letter aur ek number zaroori."
        >
          <input
            id="new-user-password"
            name="password"
            type="password"
            autoComplete="new-password"
            defaultValue=""
            required
            placeholder="Password set karein"
            className={inputClass}
            aria-invalid={errors.password ? true : undefined}
          />
        </Field>

        <SubmitButton pendingLabel="User ban raha hai…" className={`${btnPrimary} w-full`}>
          <UserPlus className="size-4" aria-hidden="true" />
          User banayein
        </SubmitButton>

        <p className="text-xs leading-relaxed text-slate-500">
          Naya user pehli baar login karke apna password &ldquo;Account&rdquo; page se badal sakta hai.
        </p>
      </form>
    </div>
  );
}
