export function getFormString(formData: FormData, key: string): string {
  const value = formData.get(key);
  return typeof value === "string" ? value : "";
}

/** Collects raw string values for every key (used to repopulate forms on error). */
export function collectFormValues(
  formData: FormData,
  keys: readonly string[],
): Record<string, string> {
  const values: Record<string, string> = {};
  for (const key of keys) {
    values[key] = getFormString(formData, key);
  }
  return values;
}
