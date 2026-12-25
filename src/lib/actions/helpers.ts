import type { AuditActor } from "../services/audit";
import type { AuthUser } from "../types";

/** Converts the signed-in user into the actor recorded in the audit log. */
export function actorFromUser(user: AuthUser): AuditActor {
  return { id: user.id, name: user.name, role: user.role };
}

/** Builds a path with a `notice` or `error` flash message in the query string. */
export function withMessage(
  path: string,
  key: "notice" | "error",
  message: string,
): string {
  const separator = path.includes("?") ? "&" : "?";
  return `${path}${separator}${key}=${encodeURIComponent(message)}`;
}

/** First value of a Next.js search param (string | string[] | undefined). */
export function firstParam(
  value: string | string[] | undefined,
  fallback = "",
): string {
  if (Array.isArray(value)) return value[0] ?? fallback;
  return value ?? fallback;
}

/** Parses a positive integer id search param, returning null when invalid. */
export function parseIdParam(value: string | string[] | undefined): number | null {
  const raw = firstParam(value).trim();
  if (!/^\d+$/.test(raw)) return null;
  const n = Number(raw);
  return Number.isSafeInteger(n) && n > 0 ? n : null;
}
