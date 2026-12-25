import { randomUUID } from "node:crypto";
import type Database from "better-sqlite3";
import { hashPassword, verifyPassword } from "../auth/password";
import { passwordProblem } from "../validation";
import { writeAudit, type AuditActor } from "./audit";
import type { Role, UserRow } from "../types";

export type UserAuthRow = UserRow & {
  passwordHash: string;
  failedLoginAttempts: number;
};

type RawUserRow = {
  id: string;
  name: string;
  email: string;
  passwordHash: string;
  role: Role;
  isActive: number;
  failedLoginAttempts: number;
  lockedUntil: string | null;
  lastLoginAt: string | null;
  createdAt: string;
  updatedAt: string;
};

const USER_COLUMNS = `
  id,
  name,
  email,
  password_hash AS passwordHash,
  role,
  is_active AS isActive,
  failed_login_attempts AS failedLoginAttempts,
  locked_until AS lockedUntil,
  last_login_at AS lastLoginAt,
  created_at AS createdAt,
  updated_at AS updatedAt
`;

function mapUser(row: RawUserRow): UserAuthRow {
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    passwordHash: row.passwordHash,
    role: row.role,
    isActive: row.isActive === 1,
    failedLoginAttempts: row.failedLoginAttempts,
    lockedUntil: row.lockedUntil,
    lastLoginAt: row.lastLoginAt,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

export function listUsers(db: Database.Database): UserRow[] {
  const rows = db
    .prepare(
      `SELECT ${USER_COLUMNS} FROM users
       ORDER BY CASE role WHEN 'owner' THEN 0 ELSE 1 END, name COLLATE NOCASE`,
    )
    .all() as RawUserRow[];
  return rows.map(mapUser);
}

/** Whether an account's failed-login lockout window is still active right now. */
export function isUserLocked(account: Pick<UserRow, "lockedUntil">): boolean {
  return account.lockedUntil != null && new Date(account.lockedUntil).getTime() > Date.now();
}

export function countUsers(db: Database.Database): number {
  return (db.prepare("SELECT COUNT(*) AS count FROM users").get() as { count: number }).count;
}

export function findUserAuthByEmail(db: Database.Database, email: string): UserAuthRow | null {
  const row = db
    .prepare(`SELECT ${USER_COLUMNS} FROM users WHERE email = ?`)
    .get(email.trim().toLowerCase()) as RawUserRow | undefined;
  return row ? mapUser(row) : null;
}

export function findUserAuthById(db: Database.Database, id: string): UserAuthRow | null {
  const row = db.prepare(`SELECT ${USER_COLUMNS} FROM users WHERE id = ?`).get(id) as
    | RawUserRow
    | undefined;
  return row ? mapUser(row) : null;
}

export type CreateUserInput = {
  name: string;
  email: string;
  password: string;
  role: Role;
};

export type MutationResult =
  | { ok: true; message: string; id?: string }
  | { ok: false; message?: string; fieldErrors?: Record<string, string> };

/** Owner-only: creates a new staff login. */
export function createUser(
  db: Database.Database,
  input: CreateUserInput,
  actor: AuditActor,
): MutationResult {
  const fieldErrors: Record<string, string> = {};
  const email = input.email.trim().toLowerCase();
  const name = input.name.trim();

  if (name.length < 2) fieldErrors.name = "Name is required (at least 2 characters).";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    fieldErrors.email = "Enter a valid email address.";
  } else if (findUserAuthByEmail(db, email)) {
    fieldErrors.email = "An account with this email already exists.";
  }
  const problem = passwordProblem(input.password);
  if (problem) fieldErrors.password = problem;

  if (Object.keys(fieldErrors).length > 0) {
    return { ok: false, fieldErrors, message: "Please fix the highlighted fields." };
  }

  const id = randomUUID();
  const now = new Date().toISOString();

  const run = db.transaction(() => {
    db.prepare(
      `INSERT INTO users (id, name, email, password_hash, role, is_active, failed_login_attempts, locked_until, last_login_at, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, 1, 0, NULL, NULL, ?, ?)`,
    ).run(id, name, email, hashPassword(input.password), input.role, now, now);
    writeAudit(db, {
      actor,
      action: "user.created",
      entityType: "user",
      entityId: id,
      summary: `Created ${input.role} account for ${name} (${email})`,
      after: { id, name, email, role: input.role, isActive: true },
      createdAt: now,
    });
  });
  run();

  return { ok: true, id, message: `${name} can now sign in as ${input.role}.` };
}

/** Owner-only: sets a new password and signs the target user out everywhere. */
export function resetUserPassword(
  db: Database.Database,
  input: { userId: string; newPassword: string },
  actor: AuditActor,
): MutationResult {
  const target = findUserAuthById(db, input.userId);
  if (!target) return { ok: false, message: "User not found." };

  const problem = passwordProblem(input.newPassword);
  if (problem) return { ok: false, fieldErrors: { newPassword: problem }, message: problem };

  const now = new Date().toISOString();
  const run = db.transaction(() => {
    db.prepare(
      `UPDATE users SET password_hash = ?, failed_login_attempts = 0, locked_until = NULL, updated_at = ? WHERE id = ?`,
    ).run(hashPassword(input.newPassword), now, target.id);
    db.prepare("DELETE FROM sessions WHERE user_id = ?").run(target.id);
    writeAudit(db, {
      actor,
      action: "user.password_reset",
      entityType: "user",
      entityId: target.id,
      summary: `Reset password for ${target.name} (${target.email}) and signed out their sessions`,
      after: { sessionsRevoked: true },
      createdAt: now,
    });
  });
  run();

  return { ok: true, message: `Password reset for ${target.name}. Unlock ho gaya, ab naye password se login karein.` };
}

/** Owner-only: deactivates or reactivates a staff login. */
export function setUserActive(
  db: Database.Database,
  input: { userId: string; isActive: boolean },
  actor: AuditActor,
): MutationResult {
  const target = findUserAuthById(db, input.userId);
  if (!target) return { ok: false, message: "User not found." };
  if (!input.isActive && target.id === actor.id) {
    return { ok: false, message: "You cannot deactivate your own account." };
  }
  if (target.isActive === input.isActive) {
    return { ok: true, message: "No change." };
  }

  const now = new Date().toISOString();
  const run = db.transaction(() => {
    db.prepare("UPDATE users SET is_active = ?, updated_at = ? WHERE id = ?").run(
      input.isActive ? 1 : 0,
      now,
      target.id,
    );
    if (!input.isActive) db.prepare("DELETE FROM sessions WHERE user_id = ?").run(target.id);
    writeAudit(db, {
      actor,
      action: input.isActive ? "user.reactivated" : "user.deactivated",
      entityType: "user",
      entityId: target.id,
      summary: `${input.isActive ? "Reactivated" : "Deactivated"} account for ${target.name} (${target.email})`,
      before: { isActive: target.isActive },
      after: { isActive: input.isActive },
      createdAt: now,
    });
  });
  run();

  return {
    ok: true,
    message: `${target.name} ${input.isActive ? "reactivate ho gaya" : "deactivate ho gaya"}.`,
  };
}

/** Any signed-in user: changes their own password after verifying the current one. */
export function changeOwnPassword(
  db: Database.Database,
  input: {
    user: { id: string; name: string; role: string };
    currentPassword: string;
    newPassword: string;
    keepTokenHash?: string | null;
  },
): MutationResult {
  const row = findUserAuthById(db, input.user.id);
  if (!row) return { ok: false, message: "User not found." };

  if (!verifyPassword(input.currentPassword, row.passwordHash)) {
    return {
      ok: false,
      fieldErrors: { currentPassword: "Current password is incorrect." },
      message: "Current password is incorrect.",
    };
  }
  const problem = passwordProblem(input.newPassword);
  if (problem) return { ok: false, fieldErrors: { newPassword: problem }, message: problem };
  if (input.newPassword === input.currentPassword) {
    return {
      ok: false,
      fieldErrors: { newPassword: "New password must be different from the current password." },
      message: "New password must be different from the current password.",
    };
  }

  const now = new Date().toISOString();
  const actor: AuditActor = { id: row.id, name: row.name, role: row.role };
  const run = db.transaction(() => {
    db.prepare("UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?").run(
      hashPassword(input.newPassword),
      now,
      row.id,
    );
    if (input.keepTokenHash) {
      db.prepare("DELETE FROM sessions WHERE user_id = ? AND id != ?").run(row.id, input.keepTokenHash);
    } else {
      db.prepare("DELETE FROM sessions WHERE user_id = ?").run(row.id);
    }
    writeAudit(db, {
      actor,
      action: "user.password_changed",
      entityType: "user",
      entityId: row.id,
      summary: `${row.name} changed their password`,
      metadata: { otherSessionsRevoked: true },
      createdAt: now,
    });
  });
  run();

  return { ok: true, message: "Password updated. Other devices se logout ho gaya." };
}
