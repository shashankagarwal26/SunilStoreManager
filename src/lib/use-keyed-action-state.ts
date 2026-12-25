"use client";

import { useActionState } from "react";
import type { ActionState } from "@/lib/actions/types";

type Action = (prev: ActionState, formData: FormData) => Promise<ActionState>;

export type KeyedActionState = ActionState & { formKey: number };

/**
 * `useActionState` wrapper that stamps each completed action result with an
 * incrementing `formKey`. Forms use it as their React `key` so uncontrolled
 * inputs remount with the values the server action sent back, without reading
 * or writing refs during render.
 */
export function useKeyedActionState(
  action: Action,
  initialState: ActionState,
): [KeyedActionState, (formData: FormData) => void, boolean] {
  const [state, dispatch, pending] = useActionState(
    async (prev: KeyedActionState, formData: FormData): Promise<KeyedActionState> => {
      const result = await action(prev, formData);
      return { ...result, formKey: prev.formKey + 1 };
    },
    { ...initialState, formKey: 0 },
  );
  return [state, dispatch, pending];
}
