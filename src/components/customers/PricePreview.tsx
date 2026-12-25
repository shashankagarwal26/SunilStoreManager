"use client";

import { useActionState, useState } from "react";
import { Calculator, CheckCircle2, Circle, MinusCircle } from "lucide-react";
import { Alert } from "@/components/Alert";
import { Field } from "@/components/Field";
import { PriceBadge } from "@/components/PriceBadge";
import { SubmitButton } from "@/components/SubmitButton";
import { btnPrimary, inputClass } from "@/components/styles";
import { previewPriceAction } from "@/lib/actions/pricing";
import { IDLE_PRICE_PREVIEW } from "@/lib/actions/types";
import { cn } from "@/lib/cn";
import { formatPaise } from "@/lib/money";

export type PreviewProductOption = {
  id: string;
  name: string;
  units: Array<{ unitId: number; code: string; name: string; isBase: boolean }>;
};

export function PricePreview({
  customerId,
  products,
}: {
  customerId: string;
  products: PreviewProductOption[];
}) {
  const [state, formAction] = useActionState(previewPriceAction, IDLE_PRICE_PREVIEW);
  const firstProduct = products.find((product) => product.units.length > 0) ?? null;
  const [productId, setProductId] = useState(firstProduct?.id ?? "");
  const [unitId, setUnitId] = useState(
    firstProduct ? String(firstProduct.units[0]?.unitId ?? "") : "",
  );
  const [quantity, setQuantity] = useState("1");

  const selectedProduct = products.find((product) => product.id === productId) ?? null;

  const handleProductChange = (nextId: string) => {
    setProductId(nextId);
    const nextProduct = products.find((product) => product.id === nextId);
    setUnitId(nextProduct ? String(nextProduct.units[0]?.unitId ?? "") : "");
  };

  return (
    <div className="space-y-4">
      {products.length === 0 ? (
        <p className="text-sm text-slate-500">Rate check ke liye koi active product nahi hai.</p>
      ) : (
        <form action={formAction} className="space-y-4">
          <input type="hidden" name="customerId" value={customerId} />

          <Field label="Product" htmlFor="pp-product">
            <select
              id="pp-product"
              name="productId"
              value={productId}
              onChange={(event) => handleProductChange(event.target.value)}
              className={inputClass}
            >
              <option value="">Product chunein…</option>
              {products.map((product) => (
                <option key={product.id} value={product.id}>
                  {product.name}
                </option>
              ))}
            </select>
          </Field>

          <div className="grid grid-cols-2 gap-3">
            <Field label="Unit" htmlFor="pp-unit">
              <select
                id="pp-unit"
                name="unitId"
                value={unitId}
                onChange={(event) => setUnitId(event.target.value)}
                disabled={!selectedProduct}
                className={inputClass}
              >
                <option value="">Unit…</option>
                {selectedProduct?.units.map((unit) => (
                  <option key={unit.unitId} value={String(unit.unitId)}>
                    {unit.name} ({unit.code}){unit.isBase ? " — base" : ""}
                  </option>
                ))}
              </select>
            </Field>

            <Field label="Quantity" htmlFor="pp-qty">
              <input
                id="pp-qty"
                name="quantity"
                type="text"
                inputMode="decimal"
                value={quantity}
                onChange={(event) => setQuantity(event.target.value)}
                placeholder="1"
                className={inputClass}
              />
            </Field>
          </div>

          <SubmitButton pendingLabel="Check ho raha hai…" className={`${btnPrimary} w-full`}>
            <Calculator className="size-4" aria-hidden="true" />
            Rate check karein
          </SubmitButton>
        </form>
      )}

      {state.status === "error" ? <Alert tone="error">{state.message}</Alert> : null}

      {state.status === "success" ? (
        <div className="space-y-3 rounded-2xl border border-stone-200 bg-stone-50/80 p-4">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="text-sm font-semibold text-slate-900">{state.productName}</p>
              <p className="mt-0.5 text-xs text-slate-500">
                {state.customerName} · {state.quantityText} {state.unitName}
              </p>
            </div>
            <PriceBadge resolved={state.resolved} />
          </div>

          <div className="rounded-xl bg-white px-3.5 py-3 ring-1 ring-inset ring-stone-200">
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-xs font-medium text-slate-500">
                Rate per {state.unitName}
              </span>
              <span className="text-sm font-semibold tabular-nums text-slate-900">
                {formatPaise(state.priceMinor)}
              </span>
            </div>
            <div className="mt-2 flex items-baseline justify-between gap-2 border-t border-dashed border-stone-200 pt-2">
              <span className="text-xs font-medium text-slate-500">
                Total ({state.quantityText} {state.unitName})
              </span>
              <span className="text-lg font-bold tabular-nums text-brand-900">
                {formatPaise(state.totalMinor)}
              </span>
            </div>
          </div>

          {state.resolved.detail ? (
            <p className="text-xs leading-relaxed text-slate-600">{state.resolved.detail}</p>
          ) : null}

          <div>
            <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              Rule kaise laga?
            </p>
            <ol className="space-y-1.5">
              {state.steps.map((step) => (
                <li key={step.step} className="flex items-start gap-2 text-xs leading-relaxed">
                  {step.status === "applied" ? (
                    <CheckCircle2
                      className="mt-0.5 size-3.5 shrink-0 text-brand-600"
                      aria-hidden="true"
                    />
                  ) : step.status === "skipped" ? (
                    <MinusCircle
                      className="mt-0.5 size-3.5 shrink-0 text-slate-300"
                      aria-hidden="true"
                    />
                  ) : (
                    <Circle className="mt-0.5 size-3.5 shrink-0 text-slate-300" aria-hidden="true" />
                  )}
                  <span
                    className={cn(
                      step.status === "applied"
                        ? "font-semibold text-slate-900"
                        : "text-slate-400",
                    )}
                  >
                    {step.step}. {step.title}
                    {step.status === "skipped" ? " (skip)" : ""}
                  </span>
                </li>
              ))}
            </ol>
          </div>
        </div>
      ) : null}
    </div>
  );
}
