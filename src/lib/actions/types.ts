import type { PricePreviewStep, ResolvedPrice } from "../types";

/** State shared by every `useActionState` form in the app. */
export type ActionState = {
  ok: boolean;
  message?: string;
  fieldErrors?: Record<string, string>;
  /** Raw string values to repopulate the form after a validation error. */
  values?: Record<string, string>;
};

export const IDLE_ACTION_STATE: ActionState = { ok: false };

export type PricePreviewState =
  | { status: "idle" }
  | { status: "error"; message: string }
  | {
      status: "success";
      customerName: string;
      productName: string;
      unitName: string;
      quantityText: string;
      priceMinor: number;
      totalMinor: number;
      resolved: ResolvedPrice;
      steps: PricePreviewStep[];
    };

export const IDLE_PRICE_PREVIEW: PricePreviewState = { status: "idle" };
