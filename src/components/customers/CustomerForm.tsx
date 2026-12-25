"use client";

import Link from "next/link";
import { ArrowRight, LockKeyhole } from "lucide-react";
import { Alert } from "@/components/Alert";
import { Field } from "@/components/Field";
import { SubmitButton } from "@/components/SubmitButton";
import { btnPrimary, btnSecondary, inputClass } from "@/components/styles";
import { saveCustomerAction } from "@/lib/actions/customers";
import { IDLE_ACTION_STATE } from "@/lib/actions/types";
import type { CustomerFormInitial } from "@/lib/form-initial";
import { CUSTOMER_CATEGORY_OPTIONS, PRICE_TIER_OPTIONS } from "@/lib/labels";
import { useKeyedActionState } from "@/lib/use-keyed-action-state";

export function CustomerForm({
  initial,
  canEditAccounting,
}: {
  initial: CustomerFormInitial;
  canEditAccounting: boolean;
}) {
  const [state, formAction] = useKeyedActionState(saveCustomerAction, IDLE_ACTION_STATE);

  const raw = state.values;
  const errors = state.fieldErrors ?? {};
  const isEdit = initial.id !== "";

  const pick = (key: keyof CustomerFormInitial): string =>
    raw && typeof raw[key] === "string" ? (raw[key] as string) : initial[key];

  const cancelHref = isEdit ? `/customers/${initial.id}` : "/customers";

  return (
    <div className="space-y-5">
      {!state.ok && state.message ? <Alert tone="error">{state.message}</Alert> : null}
      {state.ok && state.message ? <Alert tone="success">{state.message}</Alert> : null}
      {errors._form ? <Alert tone="error">{errors._form}</Alert> : null}

      <form key={state.formKey} action={formAction} className="space-y-6" noValidate>
        <input type="hidden" name="id" value={initial.id} />

        <section className="rounded-2xl border border-stone-200/80 bg-white shadow-sm">
          <div className="border-b border-stone-100 px-5 py-4">
            <h2 className="text-base font-semibold text-slate-900">Customer ki jaankari</h2>
            <p className="mt-0.5 text-xs leading-relaxed text-slate-500">
              Price tier decide karta hai ki jab customer ka apna rate nahi hai to wholesale ya
              retail rate lagega.
            </p>
          </div>
          <div className="grid gap-4 p-5 sm:grid-cols-2">
            <Field label="Naam" htmlFor="customer-name" error={errors.name} required>
              <input
                id="customer-name"
                name="name"
                type="text"
                defaultValue={pick("name")}
                required
                placeholder="Jaise: Ramesh Kirana Store"
                className={inputClass}
                aria-invalid={errors.name ? true : undefined}
              />
            </Field>

            <Field
              label="Mobile number"
              htmlFor="customer-mobile"
              error={errors.mobile}
              required
              hint="10-digit number — +91 ya 0 laga ho to bhi chalega"
            >
              <input
                id="customer-mobile"
                name="mobile"
                type="tel"
                inputMode="tel"
                autoComplete="off"
                defaultValue={pick("mobile")}
                required
                placeholder="98765 43210"
                className={inputClass}
                aria-invalid={errors.mobile ? true : undefined}
              />
            </Field>

            <Field label="Category" htmlFor="customer-category" error={errors.category} required>
              <select
                id="customer-category"
                name="category"
                defaultValue={pick("category")}
                required
                className={inputClass}
                aria-invalid={errors.category ? true : undefined}
              >
                {CUSTOMER_CATEGORY_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </Field>

            <Field
              label="Price tier"
              htmlFor="customer-tier"
              error={errors.priceTier}
              required
              hint="Default list = sirf default rate · Retail/Wholesale = product ke tier rate"
            >
              <select
                id="customer-tier"
                name="priceTier"
                defaultValue={pick("priceTier")}
                required
                className={inputClass}
                aria-invalid={errors.priceTier ? true : undefined}
              >
                {PRICE_TIER_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </Field>

            <Field
              label="Address"
              htmlFor="customer-address"
              error={errors.address}
              hint="Optional"
              className="sm:col-span-2"
            >
              <textarea
                id="customer-address"
                name="address"
                rows={2}
                defaultValue={pick("address")}
                placeholder="Mohalla, bazaar, shehar"
                className={`${inputClass} resize-y`}
                aria-invalid={errors.address ? true : undefined}
              />
            </Field>
          </div>
        </section>

        <section className="rounded-2xl border border-stone-200/80 bg-white shadow-sm">
          <div className="flex items-start justify-between gap-3 border-b border-stone-100 px-5 py-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900">Khata settings</h2>
              <p className="mt-0.5 text-xs leading-relaxed text-slate-500">
                Opening balance aur credit limit accounting controls hain.
              </p>
            </div>
            {!canEditAccounting ? (
              <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-stone-100 px-2.5 py-1 text-[11px] font-semibold text-slate-600 ring-1 ring-inset ring-stone-300/60">
                <LockKeyhole className="size-3" aria-hidden="true" />
                Owner only
              </span>
            ) : null}
          </div>
          <div className="grid gap-4 p-5 sm:grid-cols-3">
            <Field
              label="Opening balance (₹)"
              htmlFor="customer-opening"
              error={errors.openingBalance}
              hint={
                canEditAccounting
                  ? "Purana bakaya jo pehle se chala aa raha hai"
                  : "Sirf Owner badal sakta hai"
              }
            >
              {canEditAccounting ? (
                <input
                  id="customer-opening"
                  name="openingBalance"
                  type="text"
                  inputMode="decimal"
                  defaultValue={pick("openingBalance")}
                  placeholder="0"
                  className={inputClass}
                  aria-invalid={errors.openingBalance ? true : undefined}
                />
              ) : (
                <input
                  id="customer-opening"
                  type="text"
                  disabled
                  defaultValue={initial.openingBalance || "0"}
                  className={inputClass}
                />
              )}
            </Field>

            <Field
              label="Credit limit (₹)"
              htmlFor="customer-credit-limit"
              error={errors.creditLimit}
              hint={
                canEditAccounting
                  ? "Optional — max udhaar dena hai"
                  : "Sirf Owner badal sakta hai"
              }
            >
              {canEditAccounting ? (
                <input
                  id="customer-credit-limit"
                  name="creditLimit"
                  type="text"
                  inputMode="decimal"
                  defaultValue={pick("creditLimit")}
                  placeholder="Optional"
                  className={inputClass}
                  aria-invalid={errors.creditLimit ? true : undefined}
                />
              ) : (
                <input
                  id="customer-credit-limit"
                  type="text"
                  disabled
                  defaultValue={initial.creditLimit}
                  placeholder="Koi limit nahi"
                  className={inputClass}
                />
              )}
            </Field>

            <Field
              label="Payment terms (din)"
              htmlFor="customer-terms"
              error={errors.paymentTermsDays}
              required
              hint="0 se 365 din — 0 matlab turant payment"
            >
              <input
                id="customer-terms"
                name="paymentTermsDays"
                type="text"
                inputMode="numeric"
                defaultValue={pick("paymentTermsDays")}
                required
                placeholder="15"
                className={inputClass}
                aria-invalid={errors.paymentTermsDays ? true : undefined}
              />
            </Field>
          </div>
        </section>

        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:items-center sm:justify-end">
          <Link href={cancelHref} className={btnSecondary}>
            Cancel
          </Link>
          <SubmitButton pendingLabel="Save ho raha hai…" className={`${btnPrimary} sm:min-w-44`}>
            {isEdit ? "Changes save karein" : "Customer add karein"}
            <ArrowRight className="size-4" aria-hidden="true" />
          </SubmitButton>
        </div>
      </form>
    </div>
  );
}
