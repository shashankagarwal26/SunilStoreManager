"use client";

import { useMemo, useState } from "react";
import { ArrowRight, CalendarClock, IndianRupee } from "lucide-react";
import { Alert } from "@/components/Alert";
import { Field } from "@/components/Field";
import { SubmitButton } from "@/components/SubmitButton";
import { btnPrimary, inputClass } from "@/components/styles";
import { saveCustomerPriceAction } from "@/lib/actions/customer-prices";
import { IDLE_ACTION_STATE } from "@/lib/actions/types";
import { formatPaise, formatScaled } from "@/lib/money";
import { cn } from "@/lib/cn";
import { useKeyedActionState } from "@/lib/use-keyed-action-state";

export type OverrideUnitOption = {
  unitId: number;
  code: string;
  name: string;
  factorE6: number;
  isBase: boolean;
  /** Rate this customer would get right now if this unit is chosen (null = blocked). */
  currentPriceMinor: number | null;
  currentLabel: string;
  currentResolved: boolean;
};

export type OverrideProductOption = {
  id: string;
  name: string;
  units: OverrideUnitOption[];
};

export function CustomerPriceForm({
  customerId,
  products,
  defaultDate,
  isOperator,
}: {
  customerId: string;
  products: OverrideProductOption[];
  defaultDate: string;
  isOperator: boolean;
}) {
  const [state, formAction] = useKeyedActionState(saveCustomerPriceAction, IDLE_ACTION_STATE);

  const firstProduct = products.find((product) => product.units.length > 0) ?? null;
  const [productId, setProductId] = useState(firstProduct?.id ?? "");
  const [unitId, setUnitId] = useState(
    firstProduct ? String(firstProduct.units[0]?.unitId ?? "") : "",
  );

  const selectedProduct = useMemo(
    () => products.find((product) => product.id === productId) ?? null,
    [products, productId],
  );
  const selectedUnit = useMemo(
    () => selectedProduct?.units.find((unit) => String(unit.unitId) === unitId) ?? null,
    [selectedProduct, unitId],
  );

  const raw = state.values;
  const errors = state.fieldErrors ?? {};
  const effectiveDefault =
    raw?.effectiveFrom && /^\d{4}-\d{2}-\d{2}$/.test(raw.effectiveFrom)
      ? raw.effectiveFrom
      : defaultDate;
  const priceDefault = raw?.price ?? "";
  const noteDefault = raw?.note ?? "";

  const handleProductChange = (nextId: string) => {
    setProductId(nextId);
    const nextProduct = products.find((product) => product.id === nextId);
    setUnitId(nextProduct ? String(nextProduct.units[0]?.unitId ?? "") : "");
  };

  return (
    <div className="space-y-4">
      {!state.ok && state.message ? <Alert tone="error">{state.message}</Alert> : null}
      {state.ok && state.message ? <Alert tone="success">{state.message}</Alert> : null}
      {errors._form ? <Alert tone="error">{errors._form}</Alert> : null}

      {products.length === 0 ? (
        <p className="rounded-xl border border-dashed border-stone-300 bg-stone-50/70 px-4 py-6 text-center text-sm text-slate-500">
          Abhi koi active product nahi hai. Pehle product add karein, phir yahan customer rate set
          kar sakte hain.
        </p>
      ) : (
        <form key={state.formKey} action={formAction} className="space-y-4" noValidate>
          <input type="hidden" name="customerId" value={customerId} />

          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Product" htmlFor="cpf-product" error={errors.productId} required>
              <select
                id="cpf-product"
                name="productId"
                value={productId}
                onChange={(event) => handleProductChange(event.target.value)}
                required
                className={inputClass}
                aria-invalid={errors.productId ? true : undefined}
              >
                <option value="">Product chunein…</option>
                {products.map((product) => (
                  <option key={product.id} value={product.id}>
                    {product.name}
                  </option>
                ))}
              </select>
            </Field>

            <Field label="Unit" htmlFor="cpf-unit" error={errors.unitId} required>
              <select
                id="cpf-unit"
                name="unitId"
                value={unitId}
                onChange={(event) => setUnitId(event.target.value)}
                required
                disabled={!selectedProduct}
                className={inputClass}
                aria-invalid={errors.unitId ? true : undefined}
              >
                <option value="">Unit chunein…</option>
                {selectedProduct?.units.map((unit) => (
                  <option key={unit.unitId} value={String(unit.unitId)}>
                    {unit.name} ({unit.code}){unit.isBase ? " — base" : ""}
                  </option>
                ))}
              </select>
            </Field>
          </div>

          {selectedUnit ? (
            <div
              className={cn(
                "flex items-start gap-2.5 rounded-xl border px-3.5 py-2.5 text-xs leading-relaxed",
                selectedUnit.currentResolved
                  ? "border-sky-200 bg-sky-50 text-sky-900"
                  : "border-red-200 bg-red-50 text-red-800",
              )}
            >
              <IndianRupee className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
              <div>
                <p className="font-semibold">
                  {selectedUnit.currentResolved && selectedUnit.currentPriceMinor != null
                    ? `Abhi is customer ke liye: ${formatPaise(selectedUnit.currentPriceMinor)} per ${selectedUnit.name} (${selectedUnit.currentLabel})`
                    : "Abhi is product + unit ka koi rate resolve nahi hota — order line block hogi."}
                </p>
                {!selectedUnit.isBase ? (
                  <p className="mt-0.5 opacity-80">
                    1 {selectedUnit.name} = {formatScaled(selectedUnit.factorE6, 6)} base units
                  </p>
                ) : null}
              </div>
            </div>
          ) : null}

          <div className="grid gap-4 sm:grid-cols-2">
            <Field
              label="Naya rate (₹)"
              htmlFor="cpf-price"
              error={errors.price}
              required
              hint={selectedUnit ? `Per ${selectedUnit.name}` : "Unit ke hisaab se"}
            >
              <input
                id="cpf-price"
                name="price"
                type="text"
                inputMode="decimal"
                defaultValue={priceDefault}
                required
                placeholder="e.g. 98"
                className={inputClass}
                aria-invalid={errors.price ? true : undefined}
              />
            </Field>

            <Field
              label="Kab se lagu ho?"
              htmlFor="cpf-date"
              error={errors.effectiveFrom}
              required
              hint="Aaj ya aage ki date"
            >
              <input
                id="cpf-date"
                name="effectiveFrom"
                type="date"
                min={defaultDate}
                defaultValue={effectiveDefault}
                required
                className={inputClass}
                aria-invalid={errors.effectiveFrom ? true : undefined}
              />
            </Field>

            <Field
              label="Reason / note"
              htmlFor="cpf-note"
              error={errors.note}
              required={isOperator}
              hint={
                isOperator
                  ? "Operator ke liye reason likhna zaroori hai — audit log mein save hoga."
                  : "Optional — audit log mein save hoga."
              }
              className="sm:col-span-2"
              labelExtra={
                <span className="text-[11px] font-medium text-slate-400">
                  {isOperator ? "Zaroori" : "Optional"}
                </span>
              }
            >
              <input
                id="cpf-note"
                name="note"
                type="text"
                defaultValue={noteDefault}
                maxLength={200}
                required={isOperator}
                placeholder="Jaise: monthly contract rate, hotel kitchen rate"
                className={inputClass}
                aria-invalid={errors.note ? true : undefined}
              />
            </Field>
          </div>

          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <p className="flex items-start gap-1.5 text-xs leading-relaxed text-slate-500">
              <CalendarClock className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
              <span>
                Same date dobara bharne par rate update hota hai. Aage ki date purane open rate
                ko us din band kar deti hai — history safe rehti hai.
              </span>
            </p>
            <SubmitButton
              pendingLabel="Rate save ho raha hai…"
              className={`${btnPrimary} shrink-0 sm:min-w-40`}
            >
              Rate set karein
              <ArrowRight className="size-4" aria-hidden="true" />
            </SubmitButton>
          </div>
        </form>
      )}
    </div>
  );
}
