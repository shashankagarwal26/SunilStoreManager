import { randomUUID } from "node:crypto";
import type Database from "better-sqlite3";
import { CUSTOMER_CATEGORY_LABELS, PRICE_TIER_LABELS } from "../labels";
import { formatPaise } from "../money";
import { cleanText, likePattern } from "../text";
import { writeAudit, type AuditActor } from "./audit";
import type { Customer, CustomerCategory, PriceTier } from "../types";

type RawCustomerRow = {
  id: string;
  name: string;
  mobile: string;
  address: string | null;
  category: CustomerCategory;
  priceTier: PriceTier;
  openingBalanceMinor: number;
  creditLimitMinor: number | null;
  paymentTermsDays: number;
  isActive: number;
  version: number;
  createdBy: string | null;
  updatedBy: string | null;
  createdAt: string;
  updatedAt: string;
};

const CUSTOMER_SELECT = `
  SELECT
    id, name, mobile, address, category,
    price_tier AS priceTier,
    opening_balance_minor AS openingBalanceMinor,
    credit_limit_minor AS creditLimitMinor,
    payment_terms_days AS paymentTermsDays,
    is_active AS isActive,
    version,
    created_by AS createdBy,
    updated_by AS updatedBy,
    created_at AS createdAt,
    updated_at AS updatedAt
  FROM customers
`;

function mapCustomer(row: RawCustomerRow): Customer {
  return { ...row, isActive: row.isActive === 1 };
}

export type CustomerListFilters = {
  q?: string;
  category?: CustomerCategory | null;
  status?: "active" | "inactive" | "all";
};

export function listCustomers(
  db: Database.Database,
  filters: CustomerListFilters = {},
): Customer[] {
  const where: string[] = [];
  const params: Record<string, unknown> = {};

  const status = filters.status ?? "active";
  if (status === "active") where.push("is_active = 1");
  else if (status === "inactive") where.push("is_active = 0");

  if (filters.category) {
    where.push("category = @category");
    params.category = filters.category;
  }

  const q = cleanText(filters.q ?? "", 80);
  if (q) {
    where.push(
      `(name LIKE @like ESCAPE '\\' OR mobile LIKE @like ESCAPE '\\' OR COALESCE(address, '') LIKE @like ESCAPE '\\'${/\d{3,}/.test(q) ? " OR mobile LIKE @digitsLike ESCAPE '\\'" : ""})`,
    );
    params.like = likePattern(q);
    if (/\d{3,}/.test(q)) params.digitsLike = likePattern(q.replace(/\D/g, ""));
  }

  const whereSql = where.length ? `WHERE ${where.join(" AND ")}` : "";
  const rows = db
    .prepare(
      `${CUSTOMER_SELECT} ${whereSql}
       ORDER BY is_active DESC, name COLLATE NOCASE ASC
       LIMIT 500`,
    )
    .all(params) as RawCustomerRow[];
  return rows.map(mapCustomer);
}

export function getCustomerById(db: Database.Database, id: string): Customer | null {
  const row = db.prepare(`${CUSTOMER_SELECT} WHERE id = ?`).get(id) as RawCustomerRow | undefined;
  return row ? mapCustomer(row) : null;
}

export function countCustomers(db: Database.Database): { active: number; total: number } {
  const row = db
    .prepare(
      "SELECT SUM(CASE WHEN is_active = 1 THEN 1 ELSE 0 END) AS active, COUNT(*) AS total FROM customers",
    )
    .get() as { active: number | null; total: number };
  return { active: row.active ?? 0, total: row.total };
}

export type CustomerWriteInput = {
  name: string;
  mobile: string;
  address: string | null;
  category: CustomerCategory;
  priceTier: PriceTier;
  openingBalanceMinor: number;
  creditLimitMinor: number | null;
  paymentTermsDays: number;
};

export type CustomerMutationResult =
  | { ok: true; customerId: string; message: string }
  | { ok: false; message: string; fieldErrors: Record<string, string> };

export function createCustomer(
  db: Database.Database,
  input: CustomerWriteInput,
  actor: AuditActor,
): CustomerMutationResult {
  const id = randomUUID();
  const nowIso = new Date().toISOString();
  const name = cleanText(input.name, 120);

  db.transaction(() => {
    db.prepare(
      `INSERT INTO customers
        (id, name, mobile, address, category, price_tier, opening_balance_minor,
         credit_limit_minor, payment_terms_days, is_active, version, created_by, updated_by,
         created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 1, ?, ?, ?, ?)`,
    ).run(
      id,
      name,
      input.mobile,
      input.address,
      input.category,
      input.priceTier,
      input.openingBalanceMinor,
      input.creditLimitMinor,
      input.paymentTermsDays,
      actor.id,
      actor.id,
      nowIso,
      nowIso,
    );
    const after = getCustomerById(db, id);
    writeAudit(db, {
      actor,
      action: "customer.created",
      entityType: "customer",
      entityId: id,
      summary: `Added customer ${name} (${CUSTOMER_CATEGORY_LABELS[input.category]}, ${PRICE_TIER_LABELS[input.priceTier]} tier)`,
      after,
      createdAt: nowIso,
    });
  })();

  return { ok: true, customerId: id, message: `Customer ${name} added.` };
}

export function updateCustomer(
  db: Database.Database,
  id: string,
  input: CustomerWriteInput,
  actor: AuditActor,
): CustomerMutationResult {
  const before = getCustomerById(db, id);
  if (!before) return { ok: false, fieldErrors: { _form: "Customer not found." }, message: "Customer not found." };

  const nowIso = new Date().toISOString();
  let summary = "";
  let changed = false;

  try {
    db.transaction(() => {
      db.prepare(
        `UPDATE customers SET
           name = ?, mobile = ?, address = ?, category = ?, price_tier = ?,
           opening_balance_minor = ?, credit_limit_minor = ?, payment_terms_days = ?,
           version = version + 1, updated_by = ?, updated_at = ?
         WHERE id = ?`,
      ).run(
        cleanText(input.name, 120),
        input.mobile,
        input.address,
        input.category,
        input.priceTier,
        input.openingBalanceMinor,
        input.creditLimitMinor,
        input.paymentTermsDays,
        actor.id,
        nowIso,
        id,
      );
      const after = getCustomerById(db, id);
      if (!after) throw new Error("Customer disappeared during update");

      const changedFields = ["name", "mobile", "address", "category", "priceTier", "openingBalanceMinor", "creditLimitMinor", "paymentTermsDays"] as const;
      const isDifferent = changedFields.some((key) => before[key] !== after[key]);
      if (!isDifferent) {
        throw new CustomerNoChangeError();
      }

      summary = describeCustomerChanges(before, after);
      writeAudit(db, {
        actor,
        action: "customer.updated",
        entityType: "customer",
        entityId: id,
        summary,
        before,
        after,
        createdAt: nowIso,
      });
      changed = true;
    })();
  } catch (error) {
    if (error instanceof CustomerNoChangeError) {
      return { ok: true, customerId: id, message: "No changes to save." };
    }
    throw error;
  }

  return {
    ok: true,
    customerId: id,
    message: changed ? `Customer saved. ${summary}` : "No changes to save.",
  };
}

/** Owner-only: deactivates or reactivates a customer (never hard-deletes). */
export function setCustomerActive(
  db: Database.Database,
  input: { id: string; isActive: boolean },
  actor: AuditActor,
): { ok: true; message: string } | { ok: false; message: string } {
  const before = getCustomerById(db, input.id);
  if (!before) return { ok: false, message: "Customer not found." };
  if (before.isActive === input.isActive) return { ok: true, message: "No change." };

  const nowIso = new Date().toISOString();
  db.transaction(() => {
    db.prepare(
      "UPDATE customers SET is_active = ?, version = version + 1, updated_by = ?, updated_at = ? WHERE id = ?",
    ).run(input.isActive ? 1 : 0, actor.id, nowIso, input.id);
    const after = getCustomerById(db, input.id);
    writeAudit(db, {
      actor,
      action: input.isActive ? "customer.reactivated" : "customer.deactivated",
      entityType: "customer",
      entityId: input.id,
      summary: `${input.isActive ? "Reactivated" : "Deactivated"} customer ${before.name}`,
      before,
      after,
      createdAt: nowIso,
    });
  })();

  return {
    ok: true,
    message: `${before.name} ${input.isActive ? "reactivate" : "deactivate"} ho gaya.`,
  };
}

function describeCustomerChanges(before: Customer, after: Customer): string {
  const changes: string[] = [];
  if (before.name !== after.name) changes.push(`name ${before.name} → ${after.name}`);
  if (before.mobile !== after.mobile) changes.push(`mobile ${before.mobile} → ${after.mobile}`);
  if ((before.address ?? "") !== (after.address ?? "")) changes.push("address updated");
  if (before.category !== after.category) {
    changes.push(`category ${CUSTOMER_CATEGORY_LABELS[before.category]} → ${CUSTOMER_CATEGORY_LABELS[after.category]}`);
  }
  if (before.priceTier !== after.priceTier) {
    changes.push(`price tier ${PRICE_TIER_LABELS[before.priceTier]} → ${PRICE_TIER_LABELS[after.priceTier]}`);
  }
  if (before.openingBalanceMinor !== after.openingBalanceMinor) {
    changes.push(`opening balance ${formatPaise(before.openingBalanceMinor)} → ${formatPaise(after.openingBalanceMinor)}`);
  }
  if (before.creditLimitMinor !== after.creditLimitMinor) {
    changes.push(`credit limit ${before.creditLimitMinor == null ? "—" : formatPaise(before.creditLimitMinor)} → ${after.creditLimitMinor == null ? "—" : formatPaise(after.creditLimitMinor)}`);
  }
  if (before.paymentTermsDays !== after.paymentTermsDays) {
    changes.push(`payment terms ${before.paymentTermsDays} → ${after.paymentTermsDays} days`);
  }
  if (changes.length === 0) return `Updated customer ${after.name}`;
  return `Updated customer ${after.name} — ${changes.join("; ")}`;
}

class CustomerNoChangeError extends Error {}
