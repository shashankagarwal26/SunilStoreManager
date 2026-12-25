"use client";

import { useRef } from "react";
import { ArrowRight, LockKeyhole, Mail, ShieldCheck, UserRound } from "lucide-react";
import { Alert } from "@/components/Alert";
import { Field } from "@/components/Field";
import { SubmitButton } from "@/components/SubmitButton";
import { btnPrimary, inputClass } from "@/components/styles";
import { loginAction } from "@/lib/actions/auth";
import { IDLE_ACTION_STATE } from "@/lib/actions/types";
import { useKeyedActionState } from "@/lib/use-keyed-action-state";

export type DemoLogin = {
  name: string;
  roleLabel: string;
  email: string;
  password: string;
};

export function LoginForm({
  next,
  demoAccounts = [],
}: {
  next: string;
  demoAccounts?: DemoLogin[];
}) {
  // Each new action result bumps formKey, re-mounting the form so React's
  // post-action reset does not wipe the values we send back (email, next).
  const [state, formAction] = useKeyedActionState(loginAction, IDLE_ACTION_STATE);
  const emailRef = useRef<HTMLInputElement>(null);
  const passwordRef = useRef<HTMLInputElement>(null);

  const errors = state.fieldErrors ?? {};
  const emailValue = state.values?.email ?? "";

  return (
    <div className="space-y-5">
      {!state.ok && state.message ? <Alert tone="error">{state.message}</Alert> : null}

      <form key={state.formKey} action={formAction} className="space-y-4" noValidate>
        <input type="hidden" name="next" value={state.values?.next ?? next} />

        <Field label="Email" htmlFor="login-email" error={errors.email} required>
          <div className="relative">
            <Mail
              className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-slate-400"
              aria-hidden="true"
            />
            <input
              ref={emailRef}
              id="login-email"
              name="email"
              type="email"
              inputMode="email"
              autoComplete="username"
              autoCapitalize="none"
              spellCheck={false}
              autoFocus
              required
              defaultValue={emailValue}
              placeholder="aapka@email.com"
              aria-invalid={errors.email ? true : undefined}
              className={`${inputClass} pl-10`}
            />
          </div>
        </Field>

        <Field label="Password" htmlFor="login-password" error={errors.password} required>
          <div className="relative">
            <LockKeyhole
              className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-slate-400"
              aria-hidden="true"
            />
            <input
              ref={passwordRef}
              id="login-password"
              name="password"
              type="password"
              autoComplete="current-password"
              required
              placeholder="Password likhein"
              aria-invalid={errors.password ? true : undefined}
              className={`${inputClass} pl-10`}
            />
          </div>
        </Field>

        <SubmitButton pendingLabel="Login ho raha hai…" className={`${btnPrimary} w-full`}>
          Login karein
          <ArrowRight className="size-4" aria-hidden="true" />
        </SubmitButton>
      </form>

      <p className="flex items-start gap-2 text-xs leading-relaxed text-slate-500">
        <ShieldCheck className="mt-0.5 size-4 shrink-0 text-brand-600" aria-hidden="true" />
        Sirf bane hue accounts hi login kar sakte hain. Public signup nahi hai — naya login
        Owner banata hai. Galat password se account 15 minute ke liye lock ho jata hai.
      </p>

      {demoAccounts.length > 0 ? (
        <div className="rounded-2xl border border-dashed border-stone-300 bg-stone-50/80 p-4">
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
            Demo logins (local)
          </p>
          <div className="mt-3 space-y-2">
            {demoAccounts.map((account) => (
              <div
                key={account.email}
                className="flex flex-col gap-2 rounded-xl border border-stone-200 bg-white p-3 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-slate-800">
                    {account.name}{" "}
                    <span className="font-normal text-slate-500">· {account.roleLabel}</span>
                  </p>
                  <p className="mt-0.5 break-all font-mono text-xs text-slate-500">
                    {account.email} / {account.password}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    if (emailRef.current) emailRef.current.value = account.email;
                    if (passwordRef.current) passwordRef.current.value = account.password;
                    passwordRef.current?.focus();
                  }}
                  className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-lg border border-stone-200 bg-white px-3 py-1.5 text-xs font-semibold text-brand-800 shadow-sm transition hover:bg-brand-50 focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-600/15"
                >
                  <UserRound className="size-3.5" aria-hidden="true" />
                  Fill karein
                </button>
              </div>
            ))}
          </div>
          <p className="mt-2 text-[11px] leading-relaxed text-slate-400">
            Ye hints sirf local development ke liye hain (production mein SHOW_DEMO_LOGINS=true
            se on hote hain).
          </p>
        </div>
      ) : null}
    </div>
  );
}
