import { createHash, randomBytes } from "node:crypto";
import type Database from "better-sqlite3";
import { writeAudit } from "../services/audit";
import { findUserAuthByEmail, type UserAuthRow } from "../services/users";
import type { AuthUser } from "../types";
import { getDummyHash, verifyPassword } from "./password";

export const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;
export const MAX_FAILED_LOGINS = 5;
export const LOCKOUT_MINUTES = 15;

const INVALID_LOGIN_MESSAGE = "Email ya password galat hai.";

/** Only a SHA-256 hash of the session token is stored in the database. */
export function hashSessionToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export type LoginResult =
  | { ok: true; token: string; expiresAt: string; user: AuthUser }
  | { ok: false; message: string };

function toAuthUser(row: UserAuthRow): AuthUser {
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    role: row.role,
    isActive: row.isActive,
  };
}

/**
 * Verifies email + password with lockout after repeated failures, then creates
 * a session and writes audit entries. Never reveals whether an email exists.
 */
export function loginWithPassword(
  db: Database.Database,
  input: { email: string; password: string; userAgent?: string | null; now?: Date },
): LoginResult {
  const now = input.now ?? new Date();
  const nowIso = now.toISOString();
  const email = input.email.trim().toLowerCase();
  const row = findUserAuthByEmail(db, email);

  if (!row) {
    // Burn similar CPU time so unknown emails are not obviously faster.
    verifyPassword(input.password, getDummyHash());
    writeAudit(db, {
      actor: { id: null, name: email || "unknown", role: null },
      action: "auth.login_failed",
      entityType: "user",
      entityId: null,
      summary: `Failed login attempt for unknown email ${email || "(blank)"}`,
      metadata: { reason: "unknown_email" },
      createdAt: nowIso,
    });
    return { ok: false, message: INVALID_LOGIN_MESSAGE };
  }

  const actor = { id: row.id, name: row.name, role: row.role };

  // Currently locked?
  if (row.lockedUntil) {
    const lockedUntilMs = new Date(row.lockedUntil).getTime();
    if (lockedUntilMs > now.getTime()) {
      const minutes = Math.max(1, Math.ceil((lockedUntilMs - now.getTime()) / 60_000));
      writeAudit(db, {
        actor,
        action: "auth.login_blocked",
        entityType: "user",
        entityId: row.id,
        summary: `Login blocked for ${row.email} — account is temporarily locked`,
        metadata: { minutesRemaining: minutes },
        createdAt: nowIso,
      });
      return {
        ok: false,
        message: `Account temporarily locked after too many wrong attempts. Try again in ${minutes} minute${minutes === 1 ? "" : "s"}.`,
      };
    }
  }

  if (!verifyPassword(input.password, row.passwordHash)) {
    const attempts = row.failedLoginAttempts + 1;
    const shouldLock = attempts >= MAX_FAILED_LOGINS;
    const lockedUntil = shouldLock
      ? new Date(now.getTime() + LOCKOUT_MINUTES * 60_000).toISOString()
      : null;

    const run = db.transaction(() => {
      db.prepare(
        `UPDATE users SET failed_login_attempts = ?, locked_until = ?, updated_at = ? WHERE id = ?`,
      ).run(shouldLock ? 0 : attempts, lockedUntil, nowIso, row.id);
      writeAudit(db, {
        actor,
        action: shouldLock ? "auth.account_locked" : "auth.login_failed",
        entityType: "user",
        entityId: row.id,
        summary: shouldLock
          ? `Too many wrong passwords for ${row.email} — account locked for ${LOCKOUT_MINUTES} minutes`
          : `Wrong password for ${row.email} (attempt ${attempts} of ${MAX_FAILED_LOGINS})`,
        metadata: { attempts, locked: shouldLock },
        createdAt: nowIso,
      });
    });
    run();

    return {
      ok: false,
      message: shouldLock
        ? `Too many wrong attempts. Account ${LOCKOUT_MINUTES} minute ke liye lock ho gaya hai.`
        : INVALID_LOGIN_MESSAGE,
    };
  }

  if (!row.isActive) {
    writeAudit(db, {
      actor,
      action: "auth.login_blocked",
      entityType: "user",
      entityId: row.id,
      summary: `Login blocked for inactive account ${row.email}`,
      metadata: { reason: "inactive" },
      createdAt: nowIso,
    });
    return { ok: false, message: "This account is inactive. Please contact the owner." };
  }

  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(now.getTime() + SESSION_TTL_MS).toISOString();

  const run = db.transaction(() => {
    db.prepare("DELETE FROM sessions WHERE expires_at <= ?").run(nowIso);
    db.prepare(
      `UPDATE users SET failed_login_attempts = 0, locked_until = NULL, last_login_at = ?, updated_at = ? WHERE id = ?`,
    ).run(nowIso, nowIso, row.id);
    db.prepare(
      `INSERT INTO sessions (id, user_id, expires_at, created_at, last_seen_at, user_agent)
       VALUES (?, ?, ?, ?, ?, ?)`,
    ).run(
      hashSessionToken(token),
      row.id,
      expiresAt,
      nowIso,
      nowIso,
      input.userAgent ? input.userAgent.slice(0, 255) : null,
    );
    writeAudit(db, {
      actor,
      action: "auth.login",
      entityType: "user",
      entityId: row.id,
      summary: `${row.name} logged in`,
      createdAt: nowIso,
    });
  });
  run();

  return { ok: true, token, expiresAt, user: toAuthUser(row) };
}

export function getSessionUserByToken(
  db: Database.Database,
  token: string | null | undefined,
  now: Date = new Date(),
): AuthUser | null {
  if (!token) return null;
  const row = db
    .prepare(
      `SELECT u.id AS id, u.name AS name, u.email AS email, u.role AS role,
              u.is_active AS isActive, s.expires_at AS expiresAt
       FROM sessions s JOIN users u ON u.id = s.user_id
       WHERE s.id = ?`,
    )
    .get(hashSessionToken(token)) as
    | { id: string; name: string; email: string; role: AuthUser["role"]; isActive: number; expiresAt: string }
    | undefined;
  if (!row) return null;
  if (row.isActive !== 1) return null;
  if (new Date(row.expiresAt).getTime() <= now.getTime()) return null;
  return { id: row.id, name: row.name, email: row.email, role: row.role, isActive: true };
}

/** Deletes the session row (if any) and audits the logout. */
export function logoutSession(db: Database.Database, token: string | null | undefined): void {
  if (!token) return;
  const id = hashSessionToken(token);
  const row = db
    .prepare(
      `SELECT u.id AS userId, u.name AS name, u.role AS role
       FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.id = ?`,
    )
    .get(id) as { userId: string; name: string; role: string } | undefined;
  db.prepare("DELETE FROM sessions WHERE id = ?").run(id);
  if (row) {
    writeAudit(db, {
      actor: { id: row.userId, name: row.name, role: row.role },
      action: "auth.logout",
      entityType: "user",
      entityId: row.userId,
      summary: `${row.name} logged out`,
    });
  }
}
