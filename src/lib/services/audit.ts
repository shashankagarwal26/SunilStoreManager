import { randomUUID } from "node:crypto";
import type Database from "better-sqlite3";
import { likePattern } from "../text";
import type { AuditLog } from "../types";

export type AuditActor = {
  id: string | null;
  name: string;
  role: string | null;
};

export type AuditInput = {
  actor: AuditActor;
  action: string;
  entityType: string;
  entityId?: string | null;
  summary: string;
  before?: unknown;
  after?: unknown;
  metadata?: unknown;
  createdAt?: string;
};

/**
 * Appends one audit entry. Always call inside the same transaction as the
 * business change so both commit or roll back together. audit_logs is
 * append-only (enforced by SQLite triggers).
 */
export function writeAudit(db: Database.Database, input: AuditInput): void {
  db.prepare(
    `INSERT INTO audit_logs
      (id, actor_id, actor_name, actor_role, action, entity_type, entity_id,
       summary, before_json, after_json, metadata_json, created_at)
     VALUES
      (@id, @actorId, @actorName, @actorRole, @action, @entityType, @entityId,
       @summary, @beforeJson, @afterJson, @metadataJson, @createdAt)`,
  ).run({
    id: randomUUID(),
    actorId: input.actor.id,
    actorName: input.actor.name,
    actorRole: input.actor.role,
    action: input.action,
    entityType: input.entityType,
    entityId: input.entityId ?? null,
    summary: input.summary,
    beforeJson: input.before === undefined ? null : JSON.stringify(input.before),
    afterJson: input.after === undefined ? null : JSON.stringify(input.after),
    metadataJson: input.metadata === undefined ? null : JSON.stringify(input.metadata),
    createdAt: input.createdAt ?? new Date().toISOString(),
  });
}

type RawAuditRow = {
  id: string;
  actorId: string | null;
  actorName: string;
  actorRole: string | null;
  action: string;
  entityType: string;
  entityId: string | null;
  summary: string;
  beforeJson: string | null;
  afterJson: string | null;
  metadataJson: string | null;
  createdAt: string;
};

const AUDIT_COLUMNS = `
  id,
  actor_id AS actorId,
  actor_name AS actorName,
  actor_role AS actorRole,
  action,
  entity_type AS entityType,
  entity_id AS entityId,
  summary,
  before_json AS beforeJson,
  after_json AS afterJson,
  metadata_json AS metadataJson,
  created_at AS createdAt
`;

function mapAuditRow(row: RawAuditRow): AuditLog {
  return { ...row };
}

export function getRecentAudit(db: Database.Database, limit = 8): AuditLog[] {
  const safeLimit = Math.min(Math.max(limit, 1), 50);
  const rows = db
    .prepare(`SELECT ${AUDIT_COLUMNS} FROM audit_logs ORDER BY created_at DESC, rowid DESC LIMIT ?`)
    .all(safeLimit) as RawAuditRow[];
  return rows.map(mapAuditRow);
}

export function getAuditForEntity(
  db: Database.Database,
  entityType: string,
  entityId: string,
  limit = 50,
): AuditLog[] {
  const rows = db
    .prepare(
      `SELECT ${AUDIT_COLUMNS} FROM audit_logs
       WHERE entity_type = ? AND entity_id = ?
       ORDER BY created_at DESC, rowid DESC LIMIT ?`,
    )
    .all(entityType, entityId, Math.min(Math.max(limit, 1), 200)) as RawAuditRow[];
  return rows.map(mapAuditRow);
}

export type AuditListFilters = {
  q?: string;
  entityType?: string;
  page?: number;
  pageSize?: number;
};

export type AuditListResult = {
  rows: AuditLog[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
};

export function listAuditLogs(db: Database.Database, filters: AuditListFilters = {}): AuditListResult {
  const pageSize = Math.min(Math.max(filters.pageSize ?? 25, 1), 100);
  const where: string[] = [];
  const params: Record<string, unknown> = {};

  const q = (filters.q ?? "").trim();
  if (q) {
    where.push(
      `(summary LIKE @like ESCAPE '\\' OR action LIKE @like ESCAPE '\\' OR actor_name LIKE @like ESCAPE '\\' OR COALESCE(entity_id, '') LIKE @like ESCAPE '\\')`,
    );
    params.like = likePattern(q);
  }
  if (filters.entityType) {
    where.push("entity_type = @entityType");
    params.entityType = filters.entityType;
  }

  const whereSql = where.length ? `WHERE ${where.join(" AND ")}` : "";
  const total = (
    db.prepare(`SELECT COUNT(*) AS count FROM audit_logs ${whereSql}`).get(params) as { count: number }
  ).count;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const page = Math.min(Math.max(filters.page ?? 1, 1), totalPages);

  const rows = db
    .prepare(
      `SELECT ${AUDIT_COLUMNS} FROM audit_logs ${whereSql}
       ORDER BY created_at DESC, rowid DESC
       LIMIT @limit OFFSET @offset`,
    )
    .all({ ...params, limit: pageSize, offset: (page - 1) * pageSize }) as RawAuditRow[];

  return { rows: rows.map(mapAuditRow), total, page, pageSize, totalPages };
}

/** Distinct entity types present in the audit log (for the filter dropdown). */
export function getAuditEntityTypes(db: Database.Database): string[] {
  const rows = db
    .prepare("SELECT DISTINCT entity_type AS entityType FROM audit_logs ORDER BY entity_type")
    .all() as { entityType: string }[];
  return rows.map((r) => r.entityType);
}
