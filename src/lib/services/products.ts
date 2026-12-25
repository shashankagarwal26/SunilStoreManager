import { randomUUID } from "node:crypto";
import type Database from "better-sqlite3";
import { formatPaise } from "../money";
import { cleanText, likePattern, normalizeAlias } from "../text";
import type { CleanExtraUnitInput } from "../validation";
import { writeAudit, type AuditActor } from "./audit";
import type { Category, Product, ProductDetail, ProductUnit, Unit } from "../types";

type RawProductRow = {
  id: string;
  code: string;
  nameHinglish: string;
  nameHindi: string | null;
  nameEnglish: string | null;
  categoryId: number;
  categoryName: string;
  brand: string | null;
  baseUnitId: number;
  baseUnitCode: string;
  baseUnitNameHinglish: string;
  baseUnitNameHindi: string;
  baseUnitAllowDecimal: number;
  purchasePriceMinor: number;
  defaultPriceMinor: number;
  wholesalePriceMinor: number | null;
  retailPriceMinor: number | null;
  minStockLevelE3: number;
  isActive: number;
  version: number;
  createdBy: string | null;
  updatedBy: string | null;
  createdAt: string;
  updatedAt: string;
};

type RawProductUnitRow = {
  id: string;
  productId: string;
  unitId: number;
  unitCode: string;
  unitNameHinglish: string;
  unitNameHindi: string;
  factorE6: number;
  allowDecimal: number;
  defaultPriceMinor: number | null;
  wholesalePriceMinor: number | null;
  retailPriceMinor: number | null;
};

const PRODUCT_SELECT = `
  SELECT
    p.id AS id,
    p.code AS code,
    p.name_hinglish AS nameHinglish,
    p.name_hindi AS nameHindi,
    p.name_english AS nameEnglish,
    p.category_id AS categoryId,
    c.name AS categoryName,
    p.brand AS brand,
    p.base_unit_id AS baseUnitId,
    u.code AS baseUnitCode,
    u.name_hinglish AS baseUnitNameHinglish,
    u.name_hindi AS baseUnitNameHindi,
    u.allow_decimal_default AS baseUnitAllowDecimal,
    p.purchase_price_minor AS purchasePriceMinor,
    p.default_price_minor AS defaultPriceMinor,
    p.wholesale_price_minor AS wholesalePriceMinor,
    p.retail_price_minor AS retailPriceMinor,
    p.min_stock_level_e3 AS minStockLevelE3,
    p.is_active AS isActive,
    p.version AS version,
    p.created_by AS createdBy,
    p.updated_by AS updatedBy,
    p.created_at AS createdAt,
    p.updated_at AS updatedAt
  FROM products p
  JOIN categories c ON c.id = p.category_id
  JOIN units u ON u.id = p.base_unit_id
`;

function mapProduct(row: RawProductRow): Product {
  return {
    ...row,
    baseUnitAllowDecimal: row.baseUnitAllowDecimal === 1,
    isActive: row.isActive === 1,
  };
}

function mapProductUnit(row: RawProductUnitRow): ProductUnit {
  return { ...row, allowDecimal: row.allowDecimal === 1 };
}

export function getCategories(db: Database.Database): Category[] {
  return db.prepare("SELECT id, name, slug FROM categories ORDER BY name COLLATE NOCASE").all() as Category[];
}

export function getUnits(db: Database.Database): Unit[] {
  const rows = db
    .prepare(
      `SELECT id, code, name_hinglish AS nameHinglish, name_hindi AS nameHindi,
              allow_decimal_default AS allowDecimalDefault
       FROM units ORDER BY id`,
    )
    .all() as Array<Omit<Unit, "allowDecimalDefault"> & { allowDecimalDefault: number }>;
  return rows.map((r) => ({ ...r, allowDecimalDefault: r.allowDecimalDefault === 1 }));
}

export type ProductListFilters = {
  q?: string;
  categoryId?: number | null;
  status?: "active" | "inactive" | "all";
  limit?: number;
};

export function listProducts(
  db: Database.Database,
  filters: ProductListFilters = {},
): Product[] {
  const where: string[] = [];
  const params: Record<string, unknown> = {};

  const status = filters.status ?? "active";
  if (status === "active") where.push("p.is_active = 1");
  else if (status === "inactive") where.push("p.is_active = 0");

  if (filters.categoryId) {
    where.push("p.category_id = @categoryId");
    params.categoryId = filters.categoryId;
  }

  const q = cleanText(filters.q ?? "", 80);
  if (q) {
    where.push(
      `(p.name_hinglish LIKE @like ESCAPE '\\'
        OR COALESCE(p.name_hindi, '') LIKE @like ESCAPE '\\'
        OR COALESCE(p.name_english, '') LIKE @like ESCAPE '\\'
        OR p.code LIKE @like ESCAPE '\\'
        OR COALESCE(p.brand, '') LIKE @like ESCAPE '\\'
        OR EXISTS (
          SELECT 1 FROM product_aliases a
          WHERE a.product_id = p.id AND a.alias LIKE @like ESCAPE '\\'
        ))`,
    );
    params.like = likePattern(q);
  }

  const whereSql = where.length ? `WHERE ${where.join(" AND ")}` : "";
  const limit = Math.min(Math.max(filters.limit ?? 200, 1), 500);
  const rows = db
    .prepare(
      `${PRODUCT_SELECT} ${whereSql}
       ORDER BY p.is_active DESC, p.name_hinglish COLLATE NOCASE ASC
       LIMIT @limit`,
    )
    .all({ ...params, limit }) as RawProductRow[];
  return rows.map(mapProduct);
}

export function getProductDetail(db: Database.Database, id: string): ProductDetail | null {
  const row = db.prepare(`${PRODUCT_SELECT} WHERE p.id = ?`).get(id) as RawProductRow | undefined;
  if (!row) return null;

  const unitRows = db
    .prepare(
      `SELECT pu.id AS id, pu.product_id AS productId, pu.unit_id AS unitId,
              u.code AS unitCode, u.name_hinglish AS unitNameHinglish, u.name_hindi AS unitNameHindi,
              pu.conversion_factor_e6 AS factorE6, pu.allow_decimal AS allowDecimal,
              pu.default_price_minor AS defaultPriceMinor,
              pu.wholesale_price_minor AS wholesalePriceMinor,
              pu.retail_price_minor AS retailPriceMinor
       FROM product_units pu JOIN units u ON u.id = pu.unit_id
       WHERE pu.product_id = ?
       ORDER BY pu.rowid`,
    )
    .all(id) as RawProductUnitRow[];

  const aliases = (
    db.prepare("SELECT alias FROM product_aliases WHERE product_id = ? ORDER BY rowid").all(id) as Array<{
      alias: string;
    }>
  ).map((r) => r.alias);

  return { ...mapProduct(row), extraUnits: unitRows.map(mapProductUnit), aliases };
}

// ---------------------------------------------------------------------------
// Audit snapshots
// ---------------------------------------------------------------------------

export type ProductAuditSnapshot = {
  code: string;
  nameHinglish: string;
  nameHindi: string | null;
  nameEnglish: string | null;
  categoryId: number;
  brand: string | null;
  baseUnitId: number;
  purchasePriceMinor: number;
  defaultPriceMinor: number;
  wholesalePriceMinor: number | null;
  retailPriceMinor: number | null;
  minStockLevelE3: number;
  isActive: boolean;
  extraUnits: Array<{
    unitId: number;
    factorE6: number;
    allowDecimal: boolean;
    defaultPriceMinor: number | null;
    wholesalePriceMinor: number | null;
    retailPriceMinor: number | null;
  }>;
  aliases: string[];
};

export function getProductAuditSnapshot(
  db: Database.Database,
  id: string,
): ProductAuditSnapshot | null {
  const product = getProductDetail(db, id);
  if (!product) return null;
  return {
    code: product.code,
    nameHinglish: product.nameHinglish,
    nameHindi: product.nameHindi,
    nameEnglish: product.nameEnglish,
    categoryId: product.categoryId,
    brand: product.brand,
    baseUnitId: product.baseUnitId,
    purchasePriceMinor: product.purchasePriceMinor,
    defaultPriceMinor: product.defaultPriceMinor,
    wholesalePriceMinor: product.wholesalePriceMinor,
    retailPriceMinor: product.retailPriceMinor,
    minStockLevelE3: product.minStockLevelE3,
    isActive: product.isActive,
    extraUnits: product.extraUnits.map((u) => ({
      unitId: u.unitId,
      factorE6: u.factorE6,
      allowDecimal: u.allowDecimal,
      defaultPriceMinor: u.defaultPriceMinor,
      wholesalePriceMinor: u.wholesalePriceMinor,
      retailPriceMinor: u.retailPriceMinor,
    })),
    aliases: product.aliases,
  };
}

// ---------------------------------------------------------------------------
// Mutations
// ---------------------------------------------------------------------------

export type ProductWriteInput = {
  code: string;
  nameHinglish: string;
  nameHindi: string | null;
  nameEnglish: string | null;
  categoryId: number;
  brand: string | null;
  baseUnitId: number;
  purchasePriceMinor: number;
  defaultPriceMinor: number;
  wholesalePriceMinor: number | null;
  retailPriceMinor: number | null;
  minStockLevelE3: number;
  aliases: string[];
  extraUnits: CleanExtraUnitInput[];
};

export type ProductMutationResult =
  | { ok: true; productId: string; message: string }
  | { ok: false; message: string; fieldErrors: Record<string, string> };

function validateExtraUnits(
  db: Database.Database,
  units: CleanExtraUnitInput[],
  baseUnitId: number,
): Record<string, string> {
  const errors: Record<string, string> = {};
  const knownUnits = new Set(
    (db.prepare("SELECT id FROM units").all() as Array<{ id: number }>).map((r) => r.id),
  );
  const seen = new Set<number>();

  units.forEach((unit, index) => {
    const key = `extraUnits.${index}`;
    if (!knownUnits.has(unit.unitId)) {
      errors[`${key}.unitId`] = "Select a valid unit.";
    } else if (unit.unitId === baseUnitId) {
      errors[`${key}.unitId`] = "This unit is already the base unit.";
    } else if (seen.has(unit.unitId)) {
      errors[`${key}.unitId`] = "This unit is added more than once.";
    }
    seen.add(unit.unitId);

    if (!Number.isSafeInteger(unit.factorE6) || unit.factorE6 <= 0) {
      errors[`${key}.factor`] = "Enter how many base units make 1 of this unit.";
    }
    if (!Number.isSafeInteger(unit.defaultPriceMinor) || unit.defaultPriceMinor <= 0) {
      errors[`${key}.defaultPrice`] = "Unit default price must be greater than 0.";
    }
    for (const priceKey of ["wholesalePriceMinor", "retailPriceMinor"] as const) {
      const value = unit[priceKey];
      if (value != null && (!Number.isSafeInteger(value) || value <= 0)) {
        errors[`${key}.${priceKey === "wholesalePriceMinor" ? "wholesalePrice" : "retailPrice"}`] =
          "Enter a valid amount greater than 0.";
      }
    }
  });

  return errors;
}

function validateReferences(
  db: Database.Database,
  categoryId: number,
  baseUnitId: number,
): Record<string, string> {
  const errors: Record<string, string> = {};
  if (!db.prepare("SELECT 1 FROM categories WHERE id = ?").get(categoryId)) {
    errors.categoryId = "Select a valid category.";
  }
  if (!db.prepare("SELECT 1 FROM units WHERE id = ?").get(baseUnitId)) {
    errors.baseUnitId = "Select a valid base unit.";
  }
  return errors;
}

function isCodeTaken(db: Database.Database, code: string, exceptProductId?: string): boolean {
  const row = db.prepare("SELECT id FROM products WHERE code = ?").get(code) as
    | { id: string }
    | undefined;
  return !!row && row.id !== exceptProductId;
}

function generateProductCode(db: Database.Database): string {
  const rows = db.prepare("SELECT code FROM products WHERE code LIKE 'PRD-%'").all() as Array<{
    code: string;
  }>;
  let max = 0;
  for (const row of rows) {
    const match = /^PRD-(\d+)$/.exec(row.code);
    if (match) max = Math.max(max, Number(match[1]));
  }
  let next = max + 1;
  let code = `PRD-${String(next).padStart(4, "0")}`;
  while (isCodeTaken(db, code)) {
    next += 1;
    code = `PRD-${String(next).padStart(4, "0")}`;
  }
  return code;
}

function insertProductUnits(
  db: Database.Database,
  productId: string,
  units: CleanExtraUnitInput[],
  nowIso: string,
): void {
  const stmt = db.prepare(
    `INSERT INTO product_units
      (id, product_id, unit_id, conversion_factor_e6, allow_decimal, is_default_sale,
       default_price_minor, wholesale_price_minor, retail_price_minor, created_at)
     VALUES (?, ?, ?, ?, ?, 0, ?, ?, ?, ?)`,
  );
  for (const unit of units) {
    stmt.run(
      randomUUID(),
      productId,
      unit.unitId,
      unit.factorE6,
      unit.allowDecimal ? 1 : 0,
      unit.defaultPriceMinor,
      unit.wholesalePriceMinor,
      unit.retailPriceMinor,
      nowIso,
    );
  }
}

function insertProductAliases(
  db: Database.Database,
  productId: string,
  aliases: string[],
  nowIso: string,
): void {
  const stmt = db.prepare(
    `INSERT OR IGNORE INTO product_aliases (id, product_id, alias, normalized_alias, created_at)
     VALUES (?, ?, ?, ?, ?)`,
  );
  for (const alias of aliases) {
    const normalized = normalizeAlias(alias);
    if (!normalized) continue;
    stmt.run(randomUUID(), productId, alias, normalized, nowIso);
  }
}

export function createProduct(
  db: Database.Database,
  input: ProductWriteInput,
  actor: AuditActor,
): ProductMutationResult {
  const fieldErrors: Record<string, string> = {
    ...validateReferences(db, input.categoryId, input.baseUnitId),
    ...validateExtraUnits(db, input.extraUnits, input.baseUnitId),
  };

  const requestedCode = input.code.trim().toUpperCase();
  if (requestedCode && isCodeTaken(db, requestedCode)) {
    fieldErrors.code = "This code is already used by another product.";
  }

  if (Object.keys(fieldErrors).length > 0) {
    return { ok: false, fieldErrors, message: "Please fix the highlighted fields." };
  }

  const id = randomUUID();
  const nowIso = new Date().toISOString();
  const code = requestedCode || generateProductCode(db);

  try {
    db.transaction(() => {
      db.prepare(
        `INSERT INTO products
          (id, code, name_hinglish, name_hindi, name_english, category_id, brand, base_unit_id,
           purchase_price_minor, default_price_minor, wholesale_price_minor, retail_price_minor,
           min_stock_level_e3, is_active, version, created_by, updated_by, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 1, ?, ?, ?, ?)`,
      ).run(
        id,
        code,
        cleanText(input.nameHinglish, 120),
        input.nameHindi,
        input.nameEnglish,
        input.categoryId,
        input.brand,
        input.baseUnitId,
        input.purchasePriceMinor,
        input.defaultPriceMinor,
        input.wholesalePriceMinor,
        input.retailPriceMinor,
        input.minStockLevelE3,
        actor.id,
        actor.id,
        nowIso,
        nowIso,
      );
      insertProductUnits(db, id, input.extraUnits, nowIso);
      insertProductAliases(db, id, input.aliases, nowIso);

      const after = getProductAuditSnapshot(db, id);
      writeAudit(db, {
        actor,
        action: "product.created",
        entityType: "product",
        entityId: id,
        summary: `Added product ${code} — ${cleanText(input.nameHinglish, 120)} (default ${formatPaise(input.defaultPriceMinor)} per base unit)`,
        after,
        createdAt: nowIso,
      });
    })();
  } catch (error) {
    if (isUniqueCodeError(error)) {
      return {
        ok: false,
        fieldErrors: { code: "This code is already used by another product." },
        message: "This code is already used by another product.",
      };
    }
    throw error;
  }

  return { ok: true, productId: id, message: `Product ${code} added.` };
}

export function updateProduct(
  db: Database.Database,
  id: string,
  input: ProductWriteInput,
  actor: AuditActor,
): ProductMutationResult {
  const before = getProductAuditSnapshot(db, id);
  if (!before) {
    return { ok: false, fieldErrors: { _form: "Product not found." }, message: "Product not found." };
  }

  const fieldErrors: Record<string, string> = {
    ...validateReferences(db, input.categoryId, input.baseUnitId),
    ...validateExtraUnits(db, input.extraUnits, input.baseUnitId),
  };

  const requestedCode = input.code.trim().toUpperCase() || before.code;
  if (isCodeTaken(db, requestedCode, id)) {
    fieldErrors.code = "This code is already used by another product.";
  }

  if (Object.keys(fieldErrors).length > 0) {
    return { ok: false, fieldErrors, message: "Please fix the highlighted fields." };
  }

  const nowIso = new Date().toISOString();
  let summary = "";
  let changed = false;

  try {
    db.transaction(() => {
      db.prepare(
        `UPDATE products SET
           code = ?, name_hinglish = ?, name_hindi = ?, name_english = ?, category_id = ?, brand = ?,
           base_unit_id = ?, purchase_price_minor = ?, default_price_minor = ?,
           wholesale_price_minor = ?, retail_price_minor = ?, min_stock_level_e3 = ?,
           version = version + 1, updated_by = ?, updated_at = ?
         WHERE id = ?`,
      ).run(
        requestedCode,
        cleanText(input.nameHinglish, 120),
        input.nameHindi,
        input.nameEnglish,
        input.categoryId,
        input.brand,
        input.baseUnitId,
        input.purchasePriceMinor,
        input.defaultPriceMinor,
        input.wholesalePriceMinor,
        input.retailPriceMinor,
        input.minStockLevelE3,
        actor.id,
        nowIso,
        id,
      );
      db.prepare("DELETE FROM product_units WHERE product_id = ?").run(id);
      insertProductUnits(db, id, input.extraUnits, nowIso);
      db.prepare("DELETE FROM product_aliases WHERE product_id = ?").run(id);
      insertProductAliases(db, id, input.aliases, nowIso);

      const after = getProductAuditSnapshot(db, id);
      if (!after) throw new Error("Product disappeared during update");

      if (JSON.stringify(before) === JSON.stringify(after)) {
        // Nothing changed — roll back the version bump by throwing a marker.
        throw new NoChangeError();
      }

      summary = describeProductChanges(before, after);
      writeAudit(db, {
        actor,
        action: "product.updated",
        entityType: "product",
        entityId: id,
        summary,
        before,
        after,
        createdAt: nowIso,
      });
      changed = true;
    })();
  } catch (error) {
    if (error instanceof NoChangeError) {
      return { ok: true, productId: id, message: "No changes to save." };
    }
    if (isUniqueCodeError(error)) {
      return {
        ok: false,
        fieldErrors: { code: "This code is already used by another product." },
        message: "This code is already used by another product.",
      };
    }
    throw error;
  }

  return {
    ok: true,
    productId: id,
    message: changed ? `Product saved. ${summary}` : "No changes to save.",
  };
}

/** Owner-only: deactivates or reactivates a product (never hard-deletes). */
export function setProductActive(
  db: Database.Database,
  input: { id: string; isActive: boolean },
  actor: AuditActor,
): { ok: true; message: string } | { ok: false; message: string } {
  const before = getProductAuditSnapshot(db, input.id);
  if (!before) return { ok: false, message: "Product not found." };
  if (before.isActive === input.isActive) return { ok: true, message: "No change." };

  const nowIso = new Date().toISOString();
  db.transaction(() => {
    db.prepare(
      "UPDATE products SET is_active = ?, version = version + 1, updated_by = ?, updated_at = ? WHERE id = ?",
    ).run(input.isActive ? 1 : 0, actor.id, nowIso, input.id);
    const after = getProductAuditSnapshot(db, input.id);
    writeAudit(db, {
      actor,
      action: input.isActive ? "product.activated" : "product.deactivated",
      entityType: "product",
      entityId: input.id,
      summary: `${input.isActive ? "Reactivated" : "Deactivated"} product ${before.code} — ${before.nameHinglish}`,
      before,
      after,
      createdAt: nowIso,
    });
  })();

  return {
    ok: true,
    message: `${before.nameHinglish} ${input.isActive ? "reactivate" : "deactivate"} ho gaya.`,
  };
}

// ---------------------------------------------------------------------------
// Price history (derived from immutable audit snapshots)
// ---------------------------------------------------------------------------

export type ProductPriceHistoryRow = {
  at: string;
  actorName: string;
  action: string;
  summary: string;
  purchasePriceMinor: number | null;
  defaultPriceMinor: number | null;
  wholesalePriceMinor: number | null;
  retailPriceMinor: number | null;
  extraUnits: Array<{
    unitId: number;
    factorE6: number;
    defaultPriceMinor: number | null;
    wholesalePriceMinor: number | null;
    retailPriceMinor: number | null;
  }>;
};

/**
 * Every time a product's purchase / default / tier prices or unit conversions
 * actually changed, newest first. Built from append-only audit snapshots.
 */
export function getProductPriceHistory(
  db: Database.Database,
  productId: string,
): ProductPriceHistoryRow[] {
  const rows = db
    .prepare(
      `SELECT created_at AS at, actor_name AS actorName, action, summary, after_json AS afterJson
       FROM audit_logs
       WHERE entity_type = 'product' AND entity_id = ? AND entity_id IS NOT NULL
         AND action IN ('product.created', 'product.updated')
       ORDER BY created_at ASC, rowid ASC`,
    )
    .all(productId) as Array<{
    at: string;
    actorName: string;
    action: string;
    summary: string;
    afterJson: string | null;
  }>;

  const history: ProductPriceHistoryRow[] = [];
  let previousKey = "";
  for (const row of rows) {
    let snapshot: Partial<ProductAuditSnapshot>;
    try {
      snapshot = JSON.parse(row.afterJson ?? "{}") as Partial<ProductAuditSnapshot>;
    } catch {
      continue;
    }
    const extraUnits = (snapshot.extraUnits ?? []).map((u) => ({
      unitId: u.unitId,
      factorE6: u.factorE6,
      defaultPriceMinor: u.defaultPriceMinor ?? null,
      wholesalePriceMinor: u.wholesalePriceMinor ?? null,
      retailPriceMinor: u.retailPriceMinor ?? null,
    }));
    const key = JSON.stringify([
      snapshot.purchasePriceMinor ?? null,
      snapshot.defaultPriceMinor ?? null,
      snapshot.wholesalePriceMinor ?? null,
      snapshot.retailPriceMinor ?? null,
      extraUnits,
    ]);
    if (key === previousKey) continue;
    previousKey = key;
    history.push({
      at: row.at,
      actorName: row.actorName,
      action: row.action,
      summary: row.summary,
      purchasePriceMinor: snapshot.purchasePriceMinor ?? null,
      defaultPriceMinor: snapshot.defaultPriceMinor ?? null,
      wholesalePriceMinor: snapshot.wholesalePriceMinor ?? null,
      retailPriceMinor: snapshot.retailPriceMinor ?? null,
      extraUnits,
    });
  }
  return history.reverse();
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

class NoChangeError extends Error {}

function isUniqueCodeError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    String((error as { code?: unknown }).code).startsWith("SQLITE_CONSTRAINT")
  );
}

function describeProductChanges(
  before: ProductAuditSnapshot,
  after: ProductAuditSnapshot,
): string {
  const changes: string[] = [];
  if (before.nameHinglish !== after.nameHinglish) changes.push(`name → ${after.nameHinglish}`);
  if (before.code !== after.code) changes.push(`code ${before.code} → ${after.code}`);

  const priceChange = (label: string, b: number | null, a: number | null) => {
    if (b !== a) changes.push(`${label} ${b == null ? "—" : formatPaise(b)} → ${a == null ? "—" : formatPaise(a)}`);
  };
  priceChange("purchase rate", before.purchasePriceMinor, after.purchasePriceMinor);
  priceChange("default rate", before.defaultPriceMinor, after.defaultPriceMinor);
  priceChange("wholesale rate", before.wholesalePriceMinor, after.wholesalePriceMinor);
  priceChange("retail rate", before.retailPriceMinor, after.retailPriceMinor);

  if (JSON.stringify(before.extraUnits) !== JSON.stringify(after.extraUnits)) {
    changes.push("pack / unit conversions updated");
  }
  if (JSON.stringify(before.aliases) !== JSON.stringify(after.aliases)) changes.push("search aliases updated");
  if (before.minStockLevelE3 !== after.minStockLevelE3) changes.push("minimum stock updated");
  if (before.categoryId !== after.categoryId) changes.push("category changed");
  if (before.baseUnitId !== after.baseUnitId) changes.push("base unit changed");
  if (before.brand !== after.brand) changes.push("brand changed");
  if (before.nameHindi !== after.nameHindi || before.nameEnglish !== after.nameEnglish) {
    changes.push("Hindi/English name updated");
  }

  if (changes.length === 0) return `Updated ${after.nameHinglish}`;
  return `Updated ${after.nameHinglish} — ${changes.join("; ")}`;
}
