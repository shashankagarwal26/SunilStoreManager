import type { BadgeTone } from "./labels";

/** Picks a badge colour for an audit action code (used on dashboard + audit pages). */
export function auditTone(action: string): BadgeTone {
  if (action.includes("locked") || action.includes("blocked")) return "red";
  if (action.includes("failed")) return "amber";
  if (
    action.includes("ended") ||
    action.includes("removed") ||
    action.includes("deactivated")
  ) {
    return "amber";
  }
  if (action.startsWith("customer_price")) return "violet";
  if (
    action.includes("password") ||
    action.includes("updated") ||
    action.includes("reset")
  ) {
    return "blue";
  }
  if (
    action.includes("created") ||
    action.includes("reactivated") ||
    action === "auth.login"
  ) {
    return "green";
  }
  return "slate";
}

/** "product.updated" -> "Product · Updated" for display next to summaries. */
export function auditActionLabel(action: string): string {
  const [entity, ...rest] = action.split(".");
  const verb = rest.join(" ").replace(/_/g, " ");
  const entityLabel = entity
    ? entity.charAt(0).toUpperCase() + entity.slice(1).replace(/_/g, " ")
    : "Activity";
  return `${entityLabel} · ${verb}`;
}
