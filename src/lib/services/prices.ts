import { randomUUID } from "node:crypto";
import type Database from "better-sqlite3";
import { formatDateOnly, todayIST } from "../dates";
import { formatPaise, formatScaled } from "../money";
import { resolvePrice } from "../pricing";
import type {
  CustomerPrice,
  PriceTier,
  PricingProduct,
  ResolvedPrice,
} from "../types";
import { writeAudit, type AuditActor } from "./audit";
import { getCustomerById } from "./customers";

type RawCustomerPriceRow = {
  id: string;
  customerId: string;
  customerName: string;
  productId: string;
  productNameHinglish: string;
  productNameHindi: string | null;
  unitId: number;
  unitCode: string;
  unitNameHinglish: string;
  unitNameHindi: string;
  priceMinor: number;
  note: string | null;
  effectiveFrom: string;
  effectiveTo: string | null;
  createdBy: string;
  createdByName: string;
  createdAt: string;
  closedBy: string | null;
  closedByName: string | null;
  closedAt: string | null;
};

const CUSTOMER_PRICE_SELECT = `
  SELECT
    cp.id AS id,
    cp.customer_id AS customerId,
    c.name AS customerName,
    cp.product_id AS productId,
    p.name_hinglish AS productNameHinglish,
    p.name_hindi AS productNameHindi,
    cp.unit_id AS unitId,
    u.code AS unitCode,
    u.name_hinglish AS unitNameHinglish,
    u.name_hindi AS unitNameHindi,
    cp.price_minor AS priceMinor,
    cp.note AS note,
    cp.effective_from AS effectiveFrom,
    cp.effective_to AS effectiveTo,
    cp.created_by AS createdBy,
    cu.name AS createdByName,
    cp.created_at AS createdAt,
    cp.closed_by AS closedBy,
    cbu.name AS closedByName,
    cp.closed_at AS closedAt
  FROM customer_prices cp
  JOIN customers c ON c.id = cp.customer_id
  JOIN products p ON p.id = cp.product_id
  JOIN units u ON u.id = cp.unit_id
  JOIN users cu ON cu.id = cp.created_by
  LEFT JOIN users cbu ON cbu.id = cp.closed_by
`;

/** Every override row for a customer (current, future and closed history). */
export function listAllCustomerPrices(
  db: Database.Database,
  customerId: string,
): CustomerPrice[] {
  return db
    .prepare(
      `${CUSTOMER_PRICE_SELECT}
       WHERE cp.customer_id = ?
       ORDER BY CASE WHEN cp.effective_to IS NULL THEN 0 ELSE 1 END,
                p.name_hinglish COLLATE NOCASE,
                cp.effective_from DESC`,
    )
    .all(customerId) as RawCustomerPriceRow[];
}

/** Overrides that are effective on `onDate` (used by the pricing engine). */
export function listEffectiveOverridesForCustomer(
  db: Database.Database,
  customerId: string,
  onDate: string = todayIST(),
): CustomerPrice[] {
  return db
    .prepare(
      `${CUSTOMER_PRICE_SELECT}
       WHERE cp.customer_id = @customerId
         AND cp.effective_from <= @onDate
         AND (cp.effective_to IS NULL OR cp.effective_to > @onDate)
       ORDER BY p.name_hinglish COLLATE NOCASE`,
    )
    .all({ customerId, onDate }) as RawCustomerPriceRow[];
}

/** All customers' overrides that are effective on `onDate` for one product. */
export function listEffectiveOverridesForProduct(
  db: Database.Database,
  productId: string,
  onDate: string = todayIST(),
): CustomerPrice[] {
  return db
    .prepare(
      `${CUSTOMER_PRICE_SELECT}
       WHERE cp.product_id = @productId
         AND cp.effective_from <= @onDate
         AND (cp.effective_to IS NULL OR cp.effective_to > @onDate)
       ORDER BY c.name COLLATE NOCASE`,
    )
    .all({ productId, onDate }) as RawCustomerPriceRow[];
}

// ---------------------------------------------------------------------------
// Pricing catalog
// ---------------------------------------------------------------------------

type RawCatalogProduct = {
  id: string;
  nameHinglish: string;
  baseUnitId: number;
  baseUnitName: string;
  baseUnitCode: string;
  baseUnitAllowDecimal: number;
  defaultPriceMinor: number;
  wholesalePriceMinor: number | null;
  retailPriceMinor: number | null;
  isActive: number;
};

type RawCatalogUnit = {
  productId: string;
  unitId: number;
  unitCode: string;
  unitName: string;
  factorE6: number;
  allowDecimal: number;
  defaultPriceMinor: number | null;
  wholesalePriceMinor: number | null;
  retailPriceMinor: number | null;
};

/** All products with base unit and conversion units, ready for the pricing engine. */
export function getPricingCatalog(
  db: Database.Database,
  options: { onlyActive?: boolean } = {},
): PricingProduct[] {
  const where = options.onlyActive ? "WHERE p.is_active = 1" : "";
  const products = db
    .prepare(
      `SELECT p.id AS id, p.name_hinglish AS nameHinglish, p.base_unit_id AS baseUnitId,
              u.name_hinglish AS baseUnitName, u.code AS baseUnitCode,
              u.allow_decimal_default AS baseUnitAllowDecimal,
              p.default_price_minor AS defaultPriceMinor,
              p.wholesale_price_minor AS wholesalePriceMinor,
              p.retail_price_minor AS retailPriceMinor,
              p.is_active AS isActive
       FROM products p JOIN units u ON u.id = p.base_unit_id
       ${where}
       ORDER BY p.name_hinglish COLLATE NOCASE`,
    )
    .all() as RawCatalogProduct[];

  const unitRows = db
    .prepare(
      `SELECT pu.product_id AS productId, pu.unit_id AS unitId, u.code AS unitCode,
              u.name_hinglish AS unitName, pu.conversion_factor_e6 AS factorE6,
              pu.allow_decimal AS allowDecimal, pu.default_price_minor AS defaultPriceMinor,
              pu.wholesale_price_minor AS wholesalePriceMinor, pu.retail_price_minor AS retailPriceMinor
       FROM product_units pu JOIN units u ON u.id = pu.unit_id
       ORDER BY pu.rowid`,
    )
    .all() as RawCatalogUnit[];

  const unitsByProduct = new Map<string, PricingProduct["units"]>();
  for (const row of unitRows) {
    const list = unitsByProduct.get(row.productId) ?? [];
    list.push({
      unitId: row.unitId,
      unitCode: row.unitCode,
      unitName: row.unitName,
      factorE6: row.factorE6,
      allowDecimal: row.allowDecimal === 1,
      defaultPriceMinor: row.defaultPriceMinor,
      wholesalePriceMinor: row.wholesalePriceMinor,
      retailPriceMinor: row.retailPriceMinor,
    });
    unitsByProduct.set(row.productId, list);
  }

  return products.map((p) => ({
    id: p.id,
    nameHinglish: p.nameHinglish,
    baseUnitId: p.baseUnitId,
    baseUnitName: p.baseUnitName,
    baseUnitCode: p.baseUnitCode,
    baseUnitAllowDecimal: p.baseUnitAllowDecimal === 1,
    defaultPriceMinor: p.defaultPriceMinor,
    wholesalePriceMinor: p.wholesalePriceMinor,
    retailPriceMinor: p.retailPriceMinor,
    isActive: p.isActive === 1,
    units: unitsByProduct.get(p.id) ?? [],
  }));
}

function unitMetaFor(product: PricingProduct, unitId: number) {
  if (unitId === product.baseUnitId) {
    return {
      code: product.baseUnitCode,
      nameHinglish: product.baseUnitName,
      allowDecimalDefault: product.baseUnitAllowDecimal,
    };
  }
  const unit = product.units.find((u) => u.unitId === unitId);
  return unit
    ? { code: unit.unitCode, nameHinglish: unit.unitName, allowDecimalDefault: unit.allowDecimal }
    : null;
}

/** Minimal customer shape needed by the pricing engine. */
export type PricingCustomer = { id: string; name: string; priceTier: PriceTier };

function overridesByProductFor(
  db: Database.Database,
  customer: PricingCustomer | null,
  onDate: string,
): Map<string, Array<{ id: string; unitId: number; priceMinor: number }>> {
  const map = new Map<string, Array<{ id: string; unitId: number; priceMinor: number }>>();
  if (!customer) return map;
  for (const override of listEffectiveOverridesForCustomer(db, customer.id, onDate)) {
    const list = map.get(override.productId) ?? [];
    list.push({ id: override.id, unitId: override.unitId, priceMinor: override.priceMinor });
    map.set(override.productId, list);
  }
  return map;
}

/** Resolves one product + unit for a customer (or default list when customer is null). */
export function resolveForCustomer(
  db: Database.Database,
  customer: PricingCustomer | null,
  product: PricingProduct,
  unitId: number,
  onDate: string = todayIST(),
): ResolvedPrice {
  const overrides = customer
    ? listEffectiveOverridesForCustomer(db, customer.id, onDate)
        .filter((o) => o.productId === product.id)
        .map((o) => ({ id: o.id, unitId: o.unitId, priceMinor: o.priceMinor }))
    : [];
  return resolvePrice({
    product,
    unitId,
    extraUnits: product.units,
    unitMeta: unitMetaFor(product, unitId),
    customer: customer ? { priceTier: customer.priceTier, overrides } : null,
  });
}

export type ResolvedListRow = { product: PricingProduct; resolved: ResolvedPrice };

export type ResolvedPriceList = {
  customer: PricingCustomer | null;
  onDate: string;
  rows: ResolvedListRow[];
  resolvedCount: number;
  unresolvedCount: number;
};

/**
 * Full rate list for a customer: every active product resolved for its base
 * unit using the precedence rules (customer rate → tier → default).
 */
export function buildResolvedPriceList(
  db: Database.Database,
  customer: PricingCustomer | null,
  onDate: string = todayIST(),
): ResolvedPriceList {
  const catalog = getPricingCatalog(db, { onlyActive: true });
  const overridesByProduct = overridesByProductFor(db, customer, onDate);

  const rows: ResolvedListRow[] = catalog.map((product) => {
    const overrides = overridesByProduct.get(product.id) ?? [];
    const resolved = resolvePrice({
      product,
      unitId: product.baseUnitId,
      extraUnits: product.units,
      unitMeta: unitMetaFor(product, product.baseUnitId),
      customer: customer ? { priceTier: customer.priceTier, overrides } : null,
    });
    return { product, resolved };
  });

  const resolvedCount = rows.filter((r) => r.resolved.resolved).length;
  return {
    customer,
    onDate,
    rows,
    resolvedCount,
    unresolvedCount: rows.length - resolvedCount,
  };
}

export type CustomerUnitRate = {
  unitId: number;
  unitCode: string;
  unitName: string;
  factorE6: number;
  isBase: boolean;
  resolved: ResolvedPrice;
};

export type CustomerProductRates = {
  productId: string;
  productName: string;
  units: CustomerUnitRate[];
};

/**
 * Every active product resolved for every sellable unit (base + extra units)
 * for one customer. Powers the customer page's override hint and quick check.
 */
export function buildCustomerRateSheet(
  db: Database.Database,
  customer: PricingCustomer | null,
  onDate: string = todayIST(),
): CustomerProductRates[] {
  const catalog = getPricingCatalog(db, { onlyActive: true });
  const overridesByProduct = overridesByProductFor(db, customer, onDate);

  return catalog.map((product) => {
    const overrides = overridesByProduct.get(product.id) ?? [];
    const customerCtx = customer ? { priceTier: customer.priceTier, overrides } : null;

    const unitDefs: Array<{
      unitId: number;
      code: string;
      name: string;
      factorE6: number;
      isBase: boolean;
      allowDecimalDefault: boolean;
    }> = [
      {
        unitId: product.baseUnitId,
        code: product.baseUnitCode,
        name: product.baseUnitName,
        factorE6: 1_000_000,
        isBase: true,
        allowDecimalDefault: product.baseUnitAllowDecimal,
      },
      ...product.units.map((u) => ({
        unitId: u.unitId,
        code: u.unitCode,
        name: u.unitName,
        factorE6: u.factorE6,
        isBase: false,
        allowDecimalDefault: u.allowDecimal,
      })),
    ];

    return {
      productId: product.id,
      productName: product.nameHinglish,
      units: unitDefs.map((def) => {
      return {
        unitId: def.unitId,
        unitCode: def.code,
        unitName: def.name,
        factorE6: def.factorE6,
        isBase: def.isBase,
        resolved: resolvePrice({
          product,
          unitId: def.unitId,
          extraUnits: product.units,
          unitMeta: {
            code: def.code,
            nameHinglish: def.name,
            allowDecimalDefault: def.allowDecimalDefault,
          },
          customer: customerCtx,
        }),
      } satisfies CustomerUnitRate;
    }),
    };
  });
}

// ---------------------------------------------------------------------------
// Effective-dated customer-specific price mutations
// ---------------------------------------------------------------------------

export type CustomerPriceInput = {
  customerId: string;
  productId: string;
  unitId: number;
  priceMinor: number;
  effectiveFrom: string;
  note: string | null;
};

export type CustomerPriceResult =
  | { ok: true; message: string; priceId: string }
  | { ok: false; message: string; fieldErrors: Record<string, string> };

type PriceAuditSnapshot = {
  priceId: string;
  customerId: string;
  productId: string;
  unitId: number;
  priceMinor: number;
  note: string | null;
  effectiveFrom: string;
  effectiveTo: string | null;
  createdBy: string;
};

type RawOpenPrice = {
  id: string;
  customerId: string;
  productId: string;
  unitId: number;
  priceMinor: number;
  note: string | null;
  effectiveFrom: string;
  effectiveTo: string | null;
  createdBy: string;
  createdAt: string;
};

function snapshotFromOpen(row: RawOpenPrice, effectiveToOverride?: string | null): PriceAuditSnapshot {
  return {
    priceId: row.id,
    customerId: row.customerId,
    productId: row.productId,
    unitId: row.unitId,
    priceMinor: row.priceMinor,
    note: row.note,
    effectiveFrom: row.effectiveFrom,
    effectiveTo: effectiveToOverride === undefined ? row.effectiveTo : effectiveToOverride,
    createdBy: row.createdBy,
  };
}

type ProductUnitLabel = {
  productName: string;
  unitName: string;
  factorE6: number;
  isBase: boolean;
  baseUnitName: string;
};

function getUnitLabel(
  db: Database.Database,
  productId: string,
  unitId: number,
): { exists: boolean; label: ProductUnitLabel | null } {
  const product = db
    .prepare(
      `SELECT p.id AS id, p.name_hinglish AS name, p.base_unit_id AS baseUnitId, u.name_hinglish AS baseUnitName
       FROM products p JOIN units u ON u.id = p.base_unit_id WHERE p.id = ?`,
    )
    .get(productId) as
    | { id: string; name: string; baseUnitId: number; baseUnitName: string }
    | undefined;
  if (!product) return { exists: false, label: null };

  if (unitId === product.baseUnitId) {
    const base = { productName: product.name, unitName: product.baseUnitName, factorE6: 1_000_000, isBase: true, baseUnitName: product.baseUnitName };
    return { exists: true, label: base };
  }

  const extra = db
    .prepare(
      `SELECT u.name_hinglish AS unitName, pu.conversion_factor_e6 AS factorE6
       FROM product_units pu JOIN units u ON u.id = pu.unit_id
       WHERE pu.product_id = ? AND pu.unit_id = ?`,
    )
    .get(productId, unitId) as { unitName: string; factorE6: number } | undefined;
  if (!extra) return { exists: false, label: null };
  return {
    exists: false,
    label: {
      productName: product.name,
      unitName: extra.unitName,
      factorE6: extra.factorE6,
      isBase: false,
      baseUnitName: product.baseUnitName,
    },
  };
}

/**
 * Creates or updates a customer-specific price for a product + unit.
 * If an open override exists with an earlier start date, it is closed at the
 * new effective date and a new row is added, preserving full history.
 * Operators must give a reason/note (enforced here and in the UI).
 */
export function upsertCustomerPrice(
  db: Database.Database,
  input: CustomerPriceInput,
  actor: AuditActor,
): CustomerPriceResult {
  const fieldErrors: Record<string, string> = {};
  const today = todayIST();
  const note = input.note ? input.note.replace(/\s+/g, " ").trim().slice(0, 200) : null;

  const customer = getCustomerById(db, input.customerId);
  if (!customer) fieldErrors.customerId = "Customer not found.";

  if (actor.role === "operator" && (!note || note.length < 3)) {
    fieldErrors.note = "Reason likhna zaroori hai (at least 3 characters).";
  }

  if (!Number.isSafeInteger(input.priceMinor) || input.priceMinor <= 0) {
    fieldErrors.price = "Rate must be greater than 0.";
  }

  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.effectiveFrom) || input.effectiveFrom < today) {
    fieldErrors.effectiveFrom = `Effective date aaj (${formatDateOnly(today)}) se pehle nahi ho sakti.`;
  }

  const unitInfo = getUnitLabel(db, input.productId, input.unitId);
  if (!unitInfo.label) {
    if (!db.prepare("SELECT 1 FROM products WHERE id = ?").get(input.productId)) {
      fieldErrors.productId = "Select a product.";
    } else {
      fieldErrors.unitId = "This unit is not available for the selected product.";
    }
  }

  if (Object.keys(fieldErrors).length > 0 || !unitInfo.label) {
    return { ok: false, fieldErrors, message: "Please fix the highlighted fields." };
  }

  const label = unitInfo.label;
  const unitText =
    label.isBase
      ? `per ${label.unitName}`
      : `per ${label.unitName} (1 ${label.unitName} = ${formatScaled(label.factorE6, 6)} ${label.baseUnitName})`;

  const open = db
    .prepare(
      `SELECT id, customer_id AS customerId, product_id AS productId, unit_id AS unitId,
              price_minor AS priceMinor, note, effective_from AS effectiveFrom,
              effective_to AS effectiveTo, created_by AS createdBy, created_at AS createdAt
       FROM customer_prices
       WHERE customer_id = ? AND product_id = ? AND unit_id = ? AND effective_to IS NULL`,
    )
    .get(input.customerId, input.productId, input.unitId) as RawOpenPrice | undefined;

  const nowIso = new Date().toISOString();

  if (!open) {
    const id = randomUUID();
    const after: PriceAuditSnapshot = {
      priceId: id,
      customerId: input.customerId,
      productId: input.productId,
      unitId: input.unitId,
      priceMinor: input.priceMinor,
      note,
      effectiveFrom: input.effectiveFrom,
      effectiveTo: null,
      createdBy: actor.id ?? "",
    };
    db.transaction(() => {
      db.prepare(
        `INSERT INTO customer_prices
          (id, customer_id, product_id, unit_id, price_minor, note, effective_from, effective_to,
           created_by, created_at, closed_by, closed_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, NULL, ?, ?, NULL, NULL)`,
      ).run(id, input.customerId, input.productId, input.unitId, input.priceMinor, note, input.effectiveFrom, operatorNotNull(actor), nowIso);
      writeAudit(db, {
        actor,
        action: "customer_price.created",
        entityType: "customer_price",
        entityId: id,
        summary: `Set customer rate: ${customer!.name} — ${label.productName} ${unitText} at ${formatPaise(input.priceMinor)}, effective ${formatDateOnly(input.effectiveFrom)}`,
        after,
        createdAt: nowIso,
      });
    })();
    return { ok: true, priceId: id, message: `Rate set for ${customer!.name}: ${formatPaise(input.priceMinor)} ${unitText}, effective ${formatDateOnly(input.effectiveFrom)}.` };
  }

  if (input.effectiveFrom < open.effectiveFrom) {
    return {
      ok: false,
      fieldErrors: {
        effectiveFrom: `Is rate ki effective date ${formatDateOnly(open.effectiveFrom)} hai. Nayi date isse pehle nahi ho sakti — pehle Owner se purani rate end karwayein.`,
      },
      message: "Effective date is earlier than the existing rate's start date.",
    };
  }

  // Same start date: replace the open row's terms in place (history keeps one row).
  if (input.effectiveFrom === open.effectiveFrom) {
    const before = snapshotFromOpen(open);
    const after: PriceAuditSnapshot = {
      ...before,
      priceMinor: input.priceMinor,
      note,
      createdBy: actor.id ?? "",
    };
    if (before.priceMinor === after.priceMinor && (before.note ?? "") === (after.note ?? "")) {
      return { ok: true, priceId: open.id, message: "No change — same rate and note." };
    }
    db.transaction(() => {
      db.prepare(
        `UPDATE customer_prices SET price_minor = ?, note = ?, created_by = ?, created_at = ? WHERE id = ?`,
      ).run(input.priceMinor, note, operatorNotNull(actor), nowIso, open.id);
      writeAudit(db, {
        actor,
        action: "customer_price.updated",
        entityType: "customer_price",
        entityId: open.id,
        summary: `Updated customer rate: ${customer!.name} — ${label.productName} ${unitText} ${formatPaise(open.priceMinor)} → ${formatPaise(input.priceMinor)}, effective ${formatDateOnly(input.effectiveFrom)}`,
        before,
        after,
        createdAt: nowIso,
      });
    })();
    return { ok: true, priceId: open.id, message: `Rate updated for ${customer!.name}: ${formatPaise(input.priceMinor)} ${unitText}.` };
  }

  // Later start date: close the old row on the new date and insert the new row.
  const newId = randomUUID();
  const before = snapshotFromOpen(open);
  const closedOld = snapshotFromOpen(open, input.effectiveFrom);
  const afterNew: PriceAuditSnapshot = {
    priceId: newId,
    customerId: input.customerId,
    productId: input.productId,
    unitId: input.unitId,
    priceMinor: input.priceMinor,
    note,
    effectiveFrom: input.effectiveFrom,
    effectiveTo: null,
    createdBy: actor.id ?? "",
  };

  db.transaction(() => {
    db.prepare(
      `UPDATE customer_prices SET effective_to = ?, closed_by = ?, closed_at = ? WHERE id = ?`,
    ).run(input.effectiveFrom, operatorNotNull(actor), nowIso, open.id);
    db.prepare(
      `INSERT INTO customer_prices
        (id, customer_id, product_id, unit_id, price_minor, note, effective_from, effective_to,
         created_by, created_at, closed_by, closed_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, NULL, ?, ?, NULL, NULL)`,
    ).run(newId, input.customerId, input.productId, input.unitId, input.priceMinor, note, input.effectiveFrom, operatorNotNull(actor), nowIso);
    writeAudit(db, {
      actor,
      action: "customer_price.changed",
      entityType: "customer_price",
      entityId: newId,
      summary: `Changed customer rate: ${customer!.name} — ${label.productName} ${unitText} ${formatPaise(open.priceMinor)} → ${formatPaise(input.priceMinor)} from ${formatDateOnly(input.effectiveFrom)}`,
      before,
      after: { closedPrevious: closedOld, newRate: afterNew },
      createdAt: nowIso,
    });
  })();

  return {
    ok: true,
    priceId: newId,
    message: `New rate active from ${formatDateOnly(input.effectiveFrom)}: ${formatPaise(input.priceMinor)} ${unitText}. Earlier rate closes on ${formatDateOnly(input.effectiveFrom)}.`,
  };
}

/** Owner-only: ends an open override now (or removes it if it has not started yet). */
export function endCustomerPrice(
  db: Database.Database,
  priceId: string,
  actor: AuditActor,
): CustomerPriceResult {
  const row = db
    .prepare(
      `SELECT id, customer_id AS customerId, product_id AS productId, unit_id AS unitId,
              price_minor AS priceMinor, note, effective_from AS effectiveFrom,
              effective_to AS effectiveTo, created_by AS createdBy, created_at AS createdAt
       FROM customer_prices WHERE id = ?`,
    )
    .get(priceId) as RawOpenPrice | undefined;
  if (!row) return { ok: false, message: "Rate not found.", fieldErrors: {} };
  if (row.effectiveTo != null) {
    return { ok: false, message: "This rate has already ended.", fieldErrors: {} };
  }

  const unitInfo = getUnitLabel(db, row.productId, row.unitId);
  const productName = unitInfo.label?.productName ?? "product";
  const unitName = unitInfo.label?.unitName ?? "unit";
  const customer = getCustomerById(db, row.customerId);
  const customerName = customer?.name ?? "customer";

  const today = todayIST();
  const nowIso = new Date().toISOString();
  const before = snapshotFromOpen(row);

  if (row.effectiveFrom >= today) {
    // Not started yet — cancel it outright.
    db.transaction(() => {
      db.prepare("DELETE FROM customer_prices WHERE id = ?").run(row.id);
      writeAudit(db, {
        actor,
        action: "customer_price.removed",
        entityType: "customer_price",
        entityId: row.id,
        summary: `Removed scheduled customer rate: ${customerName} — ${productName} per ${unitName} at ${formatPaise(row.priceMinor)} (was to start ${formatDateOnly(row.effectiveFrom)})`,
        before,
        createdAt: nowIso,
      });
    })();
    return { ok: true, priceId: row.id, message: "Scheduled rate removed." };
  }

  db.transaction(() => {
    db.prepare(
      `UPDATE customer_prices SET effective_to = ?, closed_by = ?, closed_at = ? WHERE id = ?`,
    ).run(today, operatorNotNull(actor), nowIso, row.id);
    writeAudit(db, {
      actor,
      action: "customer_price.ended",
      entityType: "customer_price",
      entityId: row.id,
      summary: `Ended customer rate: ${customerName} — ${productName} per ${unitName} at ${formatPaise(row.priceMinor)} (was effective from ${formatDateOnly(row.effectiveFrom)}, ended ${formatDateOnly(today)})`,
      before,
      after: { ...before, effectiveTo: today },
      createdAt: nowIso,
    });
  })();

  return { ok: true, priceId: row.id, message: `Rate ended for ${customerName}.` };
}

function operatorNotNull(actor: AuditActor): string {
  if (!actor.id) throw new Error("Audit actor must be a real user for this operation");
  return actor.id;
}
