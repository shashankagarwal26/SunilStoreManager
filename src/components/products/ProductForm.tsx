"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { ArrowRight, Plus, Sparkles, Trash2 } from "lucide-react";
import { Alert } from "@/components/Alert";
import { Field } from "@/components/Field";
import { SubmitButton } from "@/components/SubmitButton";
import { btnPrimary, btnSecondary, inputClass } from "@/components/styles";
import { saveProductAction } from "@/lib/actions/products";
import { IDLE_ACTION_STATE } from "@/lib/actions/types";
import type { ExtraUnitDraft, ProductFormInitial } from "@/lib/form-initial";
import { transliterateHindiToHinglish } from "@/lib/transliteration";
import type { Category, Unit } from "@/lib/types";
import { useKeyedActionState } from "@/lib/use-keyed-action-state";

const MAX_EXTRA_UNITS = 12;

type Row = ExtraUnitDraft & { key: string };

let rowKeyCounter = 0;
function nextRowKey(): string {
  rowKeyCounter += 1;
  return `extra-unit-${rowKeyCounter}`;
}

function toRow(draft: ExtraUnitDraft): Row {
  return { ...draft, key: nextRowKey() };
}

function serializeRows(rows: Row[]): string {
  return JSON.stringify(
    rows.map((row) => ({
      unitId: row.unitId,
      factor: row.factor,
      defaultPrice: row.defaultPrice,
      wholesalePrice: row.wholesalePrice,
      retailPrice: row.retailPrice,
      allowDecimal: row.allowDecimal,
    })),
  );
}

function parseRowsFromRaw(raw: string | undefined, fallback: ExtraUnitDraft[]): Row[] {
  if (raw === undefined) return fallback.map(toRow);
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return fallback.map(toRow);
    return parsed.map((item) => {
      const value = (item ?? {}) as Record<string, unknown>;
      return toRow({
        unitId: typeof value.unitId === "string" ? value.unitId : "",
        factor: typeof value.factor === "string" ? value.factor : "",
        defaultPrice: typeof value.defaultPrice === "string" ? value.defaultPrice : "",
        wholesalePrice: typeof value.wholesalePrice === "string" ? value.wholesalePrice : "",
        retailPrice: typeof value.retailPrice === "string" ? value.retailPrice : "",
        allowDecimal: value.allowDecimal === true,
      });
    });
  } catch {
    return fallback.map(toRow);
  }
}

export function ProductForm({
  initial,
  categories,
  units,
}: {
  initial: ProductFormInitial;
  categories: Category[];
  units: Unit[];
}) {
  const [state, formAction] = useKeyedActionState(saveProductAction, IDLE_ACTION_STATE);

  const raw = state.values;
  const errors = state.fieldErrors ?? {};
  const isEdit = initial.id !== "";
  const unitNameById = useMemo(
    () => new Map(units.map((unit) => [String(unit.id), unit.nameHinglish])),
    [units],
  );

  // Raw values after a validation error win; otherwise use the saved initial.
  const pick = (key: keyof ProductFormInitial): string =>
    raw && typeof raw[key] === "string" ? (raw[key] as string) : (initial[key] as string);

  const [nameHinglish, setNameHinglish] = useState(() => pick("nameHinglish"));
  const [nameHindi, setNameHindi] = useState(() => pick("nameHindi"));
  const [baseUnitId, setBaseUnitId] = useState(() => pick("baseUnitId"));
  const [rows, setRows] = useState<Row[]>(() =>
    parseRowsFromRaw(raw?.extraUnits, initial.extraUnits),
  );

  const suggestion = useMemo(() => {
    if (!/[\u0900-\u097F]/.test(nameHindi)) return "";
    return transliterateHindiToHinglish(nameHindi).trim();
  }, [nameHindi]);
  const showSuggestion = suggestion !== "" && suggestion !== nameHinglish.trim();

  const baseUnitName = unitNameById.get(baseUnitId) ?? "base unit";
  const extraUnitOptions = units.filter((unit) => String(unit.id) !== baseUnitId);

  const updateRow = (key: string, patch: Partial<ExtraUnitDraft>) => {
    setRows((prev) => prev.map((row) => (row.key === key ? { ...row, ...patch } : row)));
  };

  const addRow = () => {
    setRows((prev) =>
      prev.length >= MAX_EXTRA_UNITS
        ? prev
        : [...prev, toRow({ unitId: "", factor: "", defaultPrice: "", wholesalePrice: "", retailPrice: "", allowDecimal: false })],
    );
  };

  const removeRow = (key: string) => {
    setRows((prev) => prev.filter((row) => row.key !== key));
  };

  const handleBaseUnitChange = (nextBase: string) => {
    setBaseUnitId(nextBase);
    // A unit cannot be both the base unit and an extra unit.
    setRows((prev) => prev.filter((row) => row.unitId !== nextBase));
  };

  const errorsForRow = (index: number): Record<string, string> => {
    const prefix = `extraUnits.${index}.`;
    const out: Record<string, string> = {};
    for (const [key, message] of Object.entries(errors)) {
      if (key.startsWith(prefix)) out[key.slice(prefix.length)] = message;
    }
    return out;
  };
  const rowsJsonError = errors.extraUnits;

  const cancelHref = isEdit ? `/products/${initial.id}` : "/products";

  return (
    <div className="space-y-5">
      {!state.ok && state.message ? <Alert tone="error">{state.message}</Alert> : null}
      {state.ok && state.message ? <Alert tone="success">{state.message}</Alert> : null}
      {errors._form ? <Alert tone="error">{errors._form}</Alert> : null}

      <form key={state.formKey} action={formAction} className="space-y-6" noValidate>
        <input type="hidden" name="id" value={initial.id} />
        <input type="hidden" name="extraUnits" value={serializeRows(rows)} />

        {/* Identity */}
        <section className="rounded-2xl border border-stone-200/80 bg-white shadow-sm">
          <div className="border-b border-stone-100 px-5 py-4">
            <h2 className="text-base font-semibold text-slate-900">Pehchaan</h2>
            <p className="mt-0.5 text-xs leading-relaxed text-slate-500">
              Hinglish naam pehle — yahi bills aur lists mein dikhega. Hindi naam likhein to
              Hinglish transliteration ka suggestion milta hai (translation nahi).
            </p>
          </div>
          <div className="grid gap-4 p-5 sm:grid-cols-2">
            <Field label="Hindi naam" htmlFor="product-name-hindi" error={errors.nameHindi} hint="Optional — jaise बासमती चावल">
              <input
                id="product-name-hindi"
                name="nameHindi"
                type="text"
                value={nameHindi}
                onChange={(event) => setNameHindi(event.target.value)}
                placeholder="हिंदी में नाम"
                lang="hi"
                className={`${inputClass} font-hindi`}
                aria-invalid={errors.nameHindi ? true : undefined}
              />
            </Field>

            <Field
              label="Hinglish naam"
              htmlFor="product-name-hinglish"
              error={errors.nameHinglish}
              required
              hint="Jaise: India Gate Basmati Chawal"
            >
              <input
                id="product-name-hinglish"
                name="nameHinglish"
                type="text"
                value={nameHinglish}
                onChange={(event) => setNameHinglish(event.target.value)}
                required
                placeholder="Product ka Hinglish naam"
                className={inputClass}
                aria-invalid={errors.nameHinglish ? true : undefined}
              />
            </Field>

            {showSuggestion ? (
              <div className="flex flex-col gap-2 rounded-xl border border-saffron-200 bg-saffron-50 px-3.5 py-3 sm:col-span-2 sm:flex-row sm:items-center sm:justify-between">
                <p className="flex items-start gap-2 text-sm text-slate-800">
                  <Sparkles className="mt-0.5 size-4 shrink-0 text-saffron-600" aria-hidden="true" />
                  <span>
                    <span className="font-semibold">Hinglish suggestion:</span>{" "}
                    <span className="font-semibold text-brand-900">{suggestion}</span>
                  </span>
                </p>
                <button
                  type="button"
                  onClick={() => setNameHinglish(suggestion)}
                  className="shrink-0 self-start rounded-lg border border-saffron-300 bg-white px-3 py-1.5 text-xs font-semibold text-saffron-800 shadow-sm transition hover:bg-saffron-100 focus:outline-none focus-visible:ring-4 focus-visible:ring-saffron-500/20 sm:self-auto"
                >
                  Hinglish naam mein bharein
                </button>
              </div>
            ) : null}

            <Field
              label="English / Tally naam"
              htmlFor="product-name-english"
              error={errors.nameEnglish}
              hint="Optional — GST/Tally ke liye"
            >
              <input
                id="product-name-english"
                name="nameEnglish"
                type="text"
                defaultValue={pick("nameEnglish")}
                placeholder="Optional English name"
                className={inputClass}
                aria-invalid={errors.nameEnglish ? true : undefined}
              />
            </Field>

            <div className="grid grid-cols-2 gap-4">
              <Field
                label="Code"
                htmlFor="product-code"
                error={errors.code}
                hint={isEdit ? "Letters, numbers, - _ /" : "Khali chhodein to PRD-0001 milega"}
              >
                <input
                  id="product-code"
                  name="code"
                  type="text"
                  defaultValue={pick("code")}
                  placeholder="Auto"
                  autoCapitalize="characters"
                  spellCheck={false}
                  className={`${inputClass} uppercase placeholder:normal-case`}
                  aria-invalid={errors.code ? true : undefined}
                />
              </Field>

              <Field label="Brand" htmlFor="product-brand" error={errors.brand} hint="Optional">
                <input
                  id="product-brand"
                  name="brand"
                  type="text"
                  defaultValue={pick("brand")}
                  placeholder="Jaise: Tata"
                  className={inputClass}
                  aria-invalid={errors.brand ? true : undefined}
                />
              </Field>
            </div>

            <Field label="Category" htmlFor="product-category" error={errors.categoryId} required>
              <select
                id="product-category"
                name="categoryId"
                defaultValue={pick("categoryId")}
                required
                className={inputClass}
                aria-invalid={errors.categoryId ? true : undefined}
              >
                <option value="">Category chunein…</option>
                {categories.map((category) => (
                  <option key={category.id} value={String(category.id)}>
                    {category.name}
                  </option>
                ))}
              </select>
            </Field>
          </div>
        </section>

        {/* Unit & rates */}
        <section className="rounded-2xl border border-stone-200/80 bg-white shadow-sm">
          <div className="border-b border-stone-100 px-5 py-4">
            <h2 className="text-base font-semibold text-slate-900">Base unit aur rate</h2>
            <p className="mt-0.5 text-xs leading-relaxed text-slate-500">
              Purchase rate kharid ke waqt, default rate bikri ke liye. Wholesale/retail rate
              optional hain — customer ke price tier ke hisaab se lagte hain.
            </p>
          </div>
          <div className="grid gap-4 p-5 sm:grid-cols-2 lg:grid-cols-3">
            <Field
              label="Base unit"
              htmlFor="product-base-unit"
              error={errors.baseUnitId}
              required
              hint="Sabse chhoti bikri wali unit — jaise kilo, packet"
            >
              <select
                id="product-base-unit"
                name="baseUnitId"
                value={baseUnitId}
                onChange={(event) => handleBaseUnitChange(event.target.value)}
                required
                className={inputClass}
                aria-invalid={errors.baseUnitId ? true : undefined}
              >
                <option value="">Unit chunein…</option>
                {units.map((unit) => (
                  <option key={unit.id} value={String(unit.id)}>
                    {unit.nameHinglish} ({unit.code})
                  </option>
                ))}
              </select>
            </Field>

            <Field
              label="Purchase rate (₹)"
              htmlFor="product-purchase-price"
              error={errors.purchasePrice}
              required
              hint="Per base unit — kharid ka rate"
            >
              <input
                id="product-purchase-price"
                name="purchasePrice"
                type="text"
                inputMode="decimal"
                defaultValue={pick("purchasePrice")}
                required
                placeholder="e.g. 92"
                className={inputClass}
                aria-invalid={errors.purchasePrice ? true : undefined}
              />
            </Field>

            <Field
              label="Default selling rate (₹)"
              htmlFor="product-default-price"
              error={errors.defaultPrice}
              required
              hint={`Per ${baseUnitName} — sabke liye default`}
            >
              <input
                id="product-default-price"
                name="defaultPrice"
                type="text"
                inputMode="decimal"
                defaultValue={pick("defaultPrice")}
                required
                placeholder="e.g. 105"
                className={inputClass}
                aria-invalid={errors.defaultPrice ? true : undefined}
              />
            </Field>

            <Field
              label="Wholesale rate (₹)"
              htmlFor="product-wholesale-price"
              error={errors.wholesalePrice}
              hint={`Optional — per ${baseUnitName}`}
            >
              <input
                id="product-wholesale-price"
                name="wholesalePrice"
                type="text"
                inputMode="decimal"
                defaultValue={pick("wholesalePrice")}
                placeholder="Optional"
                className={inputClass}
                aria-invalid={errors.wholesalePrice ? true : undefined}
              />
            </Field>

            <Field
              label="Retail rate (₹)"
              htmlFor="product-retail-price"
              error={errors.retailPrice}
              hint={`Optional — per ${baseUnitName}`}
            >
              <input
                id="product-retail-price"
                name="retailPrice"
                type="text"
                inputMode="decimal"
                defaultValue={pick("retailPrice")}
                placeholder="Optional"
                className={inputClass}
                aria-invalid={errors.retailPrice ? true : undefined}
              />
            </Field>

            <Field
              label="Minimum stock"
              htmlFor="product-min-stock"
              error={errors.minStock}
              hint={`${baseUnitName} mein — kam hone par yaad dilayega`}
            >
              <input
                id="product-min-stock"
                name="minStock"
                type="text"
                inputMode="decimal"
                defaultValue={pick("minStock")}
                placeholder="0"
                className={inputClass}
                aria-invalid={errors.minStock ? true : undefined}
              />
            </Field>
          </div>
        </section>

        {/* Extra units */}
        <section className="rounded-2xl border border-stone-200/80 bg-white shadow-sm">
          <div className="flex flex-col gap-3 border-b border-stone-100 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="text-base font-semibold text-slate-900">Extra units (pack sizes)</h2>
              <p className="mt-0.5 max-w-2xl text-xs leading-relaxed text-slate-500">
                Bori, dibba, dozen jaise badi units. Batayein ki 1 extra unit mein kitne{" "}
                {baseUnitName} hain aur us unit ka rate kya hai. Rate khaali chhodne par base
                rate se derive ho jayega.
              </p>
            </div>
            <button
              type="button"
              onClick={addRow}
              disabled={rows.length >= MAX_EXTRA_UNITS || baseUnitId === ""}
              title={baseUnitId === "" ? "Pehle base unit chunein" : undefined}
              className={`${btnSecondary} shrink-0 px-3 py-2 text-xs`}
            >
              <Plus className="size-4" aria-hidden="true" />
              Unit jodein
            </button>
          </div>

          <div className="space-y-4 p-5">
            {rowsJsonError ? <Alert tone="error">{rowsJsonError}</Alert> : null}

            {rows.length === 0 ? (
              <p className="rounded-xl border border-dashed border-stone-300 bg-stone-50/70 px-4 py-5 text-center text-sm text-slate-500">
                Koi extra unit nahi. Sirf base unit ({baseUnitName}) se bikri hogi.
              </p>
            ) : (
              rows.map((row, index) => {
                const rowErrors = errorsForRow(index);
                const currentBaseName = baseUnitName;
                return (
                  <div
                    key={row.key}
                    className="rounded-2xl border border-stone-200 bg-stone-50/70 p-4"
                  >
                    <div className="mb-2 flex items-center justify-between gap-2">
                      <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                        Extra unit {index + 1}
                      </p>
                      <button
                        type="button"
                        onClick={() => removeRow(row.key)}
                        className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-xs font-semibold text-red-700 transition hover:bg-red-50 focus:outline-none focus-visible:ring-4 focus-visible:ring-red-500/15"
                      >
                        <Trash2 className="size-3.5" aria-hidden="true" />
                        Hatayein
                      </button>
                    </div>

                    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
                      <Field label="Unit" htmlFor={`extra-unit-${index}`} error={rowErrors.unitId}>
                        <select
                          id={`extra-unit-${index}`}
                          value={row.unitId}
                          onChange={(event) => updateRow(row.key, { unitId: event.target.value })}
                          className={inputClass}
                          aria-invalid={rowErrors.unitId ? true : undefined}
                        >
                          <option value="">Unit chunein…</option>
                          {extraUnitOptions.map((unit) => (
                            <option key={unit.id} value={String(unit.id)}>
                              {unit.nameHinglish} ({unit.code})
                            </option>
                          ))}
                        </select>
                      </Field>

                      <Field
                        label="1 unit = ? base"
                        htmlFor={`extra-factor-${index}`}
                        error={rowErrors.factor}
                        hint={`${currentBaseName} mein`}
                      >
                        <input
                          id={`extra-factor-${index}`}
                          value={row.factor}
                          onChange={(event) => updateRow(row.key, { factor: event.target.value })}
                          type="text"
                          inputMode="decimal"
                          placeholder="e.g. 25"
                          className={inputClass}
                          aria-invalid={rowErrors.factor ? true : undefined}
                        />
                      </Field>

                      <Field
                        label="Unit rate (₹)"
                        htmlFor={`extra-default-${index}`}
                        error={rowErrors.defaultPrice}
                      >
                        <input
                          id={`extra-default-${index}`}
                          value={row.defaultPrice}
                          onChange={(event) =>
                            updateRow(row.key, { defaultPrice: event.target.value })
                          }
                          type="text"
                          inputMode="decimal"
                          placeholder="e.g. 2500"
                          className={inputClass}
                          aria-invalid={rowErrors.defaultPrice ? true : undefined}
                        />
                      </Field>

                      <Field
                        label="Wholesale (₹)"
                        htmlFor={`extra-wholesale-${index}`}
                        error={rowErrors.wholesalePrice}
                      >
                        <input
                          id={`extra-wholesale-${index}`}
                          value={row.wholesalePrice}
                          onChange={(event) =>
                            updateRow(row.key, { wholesalePrice: event.target.value })
                          }
                          type="text"
                          inputMode="decimal"
                          placeholder="Optional"
                          className={inputClass}
                          aria-invalid={rowErrors.wholesalePrice ? true : undefined}
                        />
                      </Field>

                      <Field
                        label="Retail (₹)"
                        htmlFor={`extra-retail-${index}`}
                        error={rowErrors.retailPrice}
                      >
                        <input
                          id={`extra-retail-${index}`}
                          value={row.retailPrice}
                          onChange={(event) =>
                            updateRow(row.key, { retailPrice: event.target.value })
                          }
                          type="text"
                          inputMode="decimal"
                          placeholder="Optional"
                          className={inputClass}
                          aria-invalid={rowErrors.retailPrice ? true : undefined}
                        />
                      </Field>
                    </div>

                    <label className="mt-3 inline-flex cursor-pointer items-center gap-2 text-sm text-slate-700">
                      <input
                        type="checkbox"
                        checked={row.allowDecimal}
                        onChange={(event) =>
                          updateRow(row.key, { allowDecimal: event.target.checked })
                        }
                        className="size-4 rounded border-stone-300 accent-brand-700"
                      />
                      Is unit mein decimal quantity allowed hai (e.g. 1.5 bori)
                    </label>
                  </div>
                );
              })
            )}
          </div>
        </section>

        {/* Aliases */}
        <section className="rounded-2xl border border-stone-200/80 bg-white shadow-sm">
          <div className="border-b border-stone-100 px-5 py-4">
            <h2 className="text-base font-semibold text-slate-900">Search aliases</h2>
            <p className="mt-0.5 text-xs leading-relaxed text-slate-500">
              Doosre naam jinse dukaan par product pehchana jata hai — Hinglish ya Hindi. Ek line
              mein ek alias.
            </p>
          </div>
          <div className="p-5">
            <Field
              label="Aliases"
              htmlFor="product-aliases"
              error={errors.aliases}
              hint="Jaise: Basmati Chawal, बासमती चावल, Basmati Rice"
            >
              <textarea
                id="product-aliases"
                name="aliases"
                rows={4}
                defaultValue={pick("aliases")}
                placeholder={"Basmati Chawal\nबासमती चावल\nBasmati Rice"}
                className={`${inputClass} resize-y font-normal leading-relaxed`}
                aria-invalid={errors.aliases ? true : undefined}
              />
            </Field>
          </div>
        </section>

        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:items-center sm:justify-end">
          <Link href={cancelHref} className={btnSecondary}>
            Cancel
          </Link>
          <SubmitButton
            pendingLabel="Save ho raha hai…"
            className={`${btnPrimary} sm:min-w-44`}
          >
            {isEdit ? "Changes save karein" : "Product add karein"}
            <ArrowRight className="size-4" aria-hidden="true" />
          </SubmitButton>
        </div>
      </form>
    </div>
  );
}

/** Default extra-unit row shape for tools that build drafts. */
export const EMPTY_EXTRA_UNIT: ExtraUnitDraft = {
  unitId: "",
  factor: "",
  defaultPrice: "",
  wholesalePrice: "",
  retailPrice: "",
  allowDecimal: false,
};
