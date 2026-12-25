import type { AuthUser } from "./types";

type UserLike = Pick<AuthUser, "role"> | null | undefined;

export function isOwner(user: UserLike): boolean {
  return user?.role === "owner";
}

/** Only owners can add users, reset passwords or change roles/active status. */
export function canManageUsers(user: UserLike): boolean {
  return isOwner(user);
}

/** Opening balances are an owner-only accounting control. */
export function canEditOpeningBalance(user: UserLike): boolean {
  return isOwner(user);
}

/** Credit limits are an owner-only commercial control. */
export function canEditCreditLimit(user: UserLike): boolean {
  return isOwner(user);
}

/** Deactivating or reactivating master records is owner-only. */
export function canToggleActive(user: UserLike): boolean {
  return isOwner(user);
}

/** Ending / removing a permanent customer rate is owner-only. */
export function canEndCustomerPrice(user: UserLike): boolean {
  return isOwner(user);
}

/** Operators must record why they are overriding a price. */
export function requiresOverrideReason(user: UserLike): boolean {
  return !!user && !isOwner(user);
}
