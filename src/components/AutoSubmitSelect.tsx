"use client";

/** A select that submits its parent GET form as soon as the value changes. */
export function AutoSubmitSelect({
  name,
  defaultValue,
  options,
  groups,
  className,
  ariaLabel,
}: {
  name: string;
  defaultValue: string;
  options?: Array<{ value: string; label: string }>;
  groups?: Array<{ label: string; options: Array<{ value: string; label: string }> }>;
  className?: string;
  ariaLabel?: string;
}) {
  return (
    <select
      key={defaultValue}
      name={name}
      defaultValue={defaultValue}
      aria-label={ariaLabel}
      className={className}
      onChange={(event) => event.currentTarget.form?.requestSubmit()}
    >
      {groups
        ? groups.map((group) => (
            <optgroup key={group.label} label={group.label}>
              {group.options.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </optgroup>
          ))
        : (options ?? []).map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
    </select>
  );
}
