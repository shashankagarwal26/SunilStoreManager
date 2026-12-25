import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { afterEach, beforeEach, describe, it } from "node:test";
import type Database from "better-sqlite3";
import { hashPassword, verifyPassword } from "../src/lib/auth/password";
import {
  SESSION_TTL_MS,
  getSessionUserByToken,
  hashSessionToken,
  loginWithPassword,
  logoutSession,
} from "../src/lib/auth/core";
import {
  addDaysToDateStr,
  formatDateOnly,
  formatDateTimeIST,
  formatLongDateIST,
  isValidDateStr,
  todayIST,
} from "../src/lib/dates";
import { openDatabase } from "../src/lib/db/index";
import { formatPaise } from "../src/lib/money";
import {
  canEditCreditLimit,
  canEditOpeningBalance,
  canEndCustomerPrice,
  canManageUsers,
  canToggleActive,
  isOwner,
  requiresOverrideReason,
} from "../src/lib/permissions";
import { getAuditForEntity, getAuditEntityTypes, getRecentAudit, listAuditLogs, writeAudit, type AuditActor } from "../src/lib/services/audit";
import {
  createCustomer,
  getCustomerById,
  listCustomers,
  setCustomerActive,
  updateCustomer,
  type CustomerWriteInput,
} from "../src/lib/services/customers";
import { getDashboardData } from "../src/lib/services/dashboard";
import {
  buildCustomerRateSheet,
  buildResolvedPriceList,
  endCustomerPrice,
  getPricingCatalog,
  listAllCustomerPrices,
  resolveForCustomer,
  upsertCustomerPrice,
  type PricingCustomer,
} from "../src/lib/services/prices";
import {
  createProduct,
  getProductDetail,
  getProductPriceHistory,
  listProducts,
  setProductActive,
  updateProduct,
  type ProductWriteInput,
} from "../src/lib/services/products";
import {
  changeOwnPassword,
  createUser,
  findUserAuthByEmail,
  listUsers,
  resetUserPassword,
  setUserActive,
} from "../src/lib/services/users";
import { formatMobile, normalizeMobile, splitAliases } from "../src/lib/text";
import type { CustomerCategory, PriceTier, PricingProduct, Role } from "../src/lib/types";
import {
  CustomerPriceRawSchema,
  CustomerRawSchema,
  ProductRawSchema,
  issuesToFieldErrors,
  parseExtraUnitsJson,
  passwordProblem,
} from "../src/lib/validation";

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

const OWNER_NAME = "Father";
const OWNER_EMAIL = "owner@sunilstore.test";
const OWNER_PASSWORD = "Owner@12345";
const OPERATOR_NAME = "Somesh";
const OPERATOR_EMAIL = "somesh@sunilstore.test";
const OPERATOR_PASSWORD = "Somesh@12345";

// Hashing is intentionally slow; hash once per test process and reuse the
// stored hashes in fixtures (each login still verifies against the real hash).
const OWNER_HASH = hashPassword(OWNER_PASSWORD);
const OPERATOR_HASH = hashPassword(OPERATOR_PASSWORD);

type Fixture = {
  db: Database.Database;
  owner: AuditActor & { id: string };
  operator: AuditActor & { id: string };
  ownerId: string;
  operatorId: string;
  unit: Record<"KG" | "G" | "L" | "PC" | "BAG" | "DOZEN", number>;
  category: Record<"grocery" | "oil", number>;
};

function insertUserRow(
  db: Database.Database,
  input: { id: string; name: string; email: string; hash: string; role: Role },
): void {
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO users
      (id, name, email, password_hash, role, is_active, failed_login_attempts, locked_until,
       last_login_at, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, 1, 0, NULL, NULL, ?, ?)`,
  ).run(input.id, input.name, input.email, input.hash, input.role, now, now);
}

function setup(): Fixture {
  const db = openDatabase(":memory:");
  const now = new Date().toISOString();

  const ownerId = randomUUID();
  const operatorId = randomUUID();
  insertUserRow(db, { id: ownerId, name: OWNER_NAME, email: OWNER_EMAIL, hash: OWNER_HASH, role: "owner" });
  insertUserRow(db, {
    id: operatorId,
    name: OPERATOR_NAME,
    email: OPERATOR_EMAIL,
    hash: OPERATOR_HASH,
    role: "operator",
  });

  const unitDefs = [
    ["KG", "kilo", "किलो", 1],
    ["G", "gram", "ग्राम", 1],
    ["L", "litre", "लीटर", 1],
    ["PC", "piece", "पीस", 0],
    ["BAG", "bori", "बोरी", 0],
    ["DOZEN", "darjan", "दर्जन", 0],
  ] as const;
  const insertUnit = db.prepare(
    `INSERT INTO units (code, name_hinglish, name_hindi, allow_decimal_default, created_at)
     VALUES (?, ?, ?, ?, ?)`,
  );
  const unitIdByCode = new Map<string, number>();
  for (const [code, hinglish, hindi, allowDecimal] of unitDefs) {
    const info = insertUnit.run(code, hinglish, hindi, allowDecimal, now);
    unitIdByCode.set(code, Number(info.lastInsertRowid));
  }

  const categoryDefs = [
    ["grocery", "Atta, Chawal & Dal"],
    ["oil", "Tel & Ghee"],
  ] as const;
  const insertCategory = db.prepare(
    "INSERT INTO categories (name, slug, created_at) VALUES (?, ?, ?)",
  );
  const categoryIdByKey = new Map<string, number>();
  for (const [slug, name] of categoryDefs) {
    const info = insertCategory.run(name, slug, now);
    categoryIdByKey.set(slug, Number(info.lastInsertRowid));
  }

  const unit = Object.fromEntries(unitIdByCode) as Fixture["unit"];
  const category = Object.fromEntries(categoryIdByKey) as Fixture["category"];

  return {
    db,
    ownerId,
    operatorId,
    owner: { id: ownerId, name: OWNER_NAME, role: "owner" },
    operator: { id: operatorId, name: OPERATOR_NAME, role: "operator" },
    unit,
    category,
  };
}

function productInput(fx: Fixture, partial: Partial<ProductWriteInput> = {}): ProductWriteInput {
  return {
    code: "",
    nameHinglish: "India Gate Basmati Chawal",
    nameHindi: "इंडिया गेट बासमती चावल",
    nameEnglish: "India Gate Classic Basmati Rice",
    categoryId: fx.category.grocery,
    brand: "India Gate",
    baseUnitId: fx.unit.KG,
    purchasePriceMinor: 9200,
    defaultPriceMinor: 10500,
    wholesalePriceMinor: 9900,
    retailPriceMinor: 10800,
    minStockLevelE3: 25000,
    aliases: ["Basmati Chawal", "बासमती चावल", "Basmati Rice"],
    extraUnits: [
      {
        unitId: fx.unit.BAG,
        factorE6: 25_000_000,
        allowDecimal: false,
        defaultPriceMinor: 250000,
        wholesalePriceMinor: 242500,
        retailPriceMinor: 260000,
      },
    ],
    ...partial,
  };
}

function customerInput(partial: Partial<CustomerWriteInput> = {}): CustomerWriteInput {
  return {
    name: "Ramesh Kirana Store",
    mobile: "9876543210",
    address: "Sadar Bazaar, Jhansi",
    category: "retail" satisfies CustomerCategory,
    priceTier: "retail" satisfies PriceTier,
    openingBalanceMinor: 150000,
    creditLimitMinor: 500000,
    paymentTermsDays: 15,
    ...partial,
  };
}

function makeProduct(fx: Fixture, partial: Partial<ProductWriteInput> = {}): string {
  const res = createProduct(fx.db, productInput(fx, partial), fx.owner);
  if (!res.ok) assert.fail(`createProduct failed: ${res.message}`);
  return res.productId;
}

function makeCustomer(fx: Fixture, partial: Partial<CustomerWriteInput> = {}): string {
  const res = createCustomer(fx.db, customerInput(partial), fx.owner);
  if (!res.ok) assert.fail(`createCustomer failed: ${res.message}`);
  return res.customerId;
}

function catalogProduct(fx: Fixture, productId: string): PricingProduct {
  const product = getPricingCatalog(fx.db).find((p) => p.id === productId);
  assert.ok(product, "product should be in pricing catalog");
  return product;
}

function resolveFor(
  fx: Fixture,
  customer: PricingCustomer | null,
  productId: string,
  unitId: number,
  onDate: string,
) {
  return resolveForCustomer(fx.db, customer, catalogProduct(fx, productId), unitId, onDate);
}

// ---------------------------------------------------------------------------
// Products
// ---------------------------------------------------------------------------

describe("products service", () => {
  let fx: Fixture;
  beforeEach(() => {
    fx = setup();
  });
  afterEach(() => {
    fx.db.close();
  });

  it("creates a product with auto code, units, aliases and an audit snapshot", () => {
    const res = createProduct(fx.db, productInput(fx), fx.owner);
    assert.equal(res.ok, true);
    if (!res.ok) return;
    assert.match(res.message, /PRD-0001/);

    const detail = getProductDetail(fx.db, res.productId);
    assert.ok(detail);
    assert.equal(detail.code, "PRD-0001");
    assert.equal(detail.nameHinglish, "India Gate Basmati Chawal");
    assert.equal(detail.nameHindi, "इंडिया गेट बासमती चावल");
    assert.equal(detail.baseUnitCode, "KG");
    assert.equal(detail.categoryName, "Atta, Chawal & Dal");
    assert.equal(detail.isActive, true);
    assert.equal(detail.version, 1);
    assert.equal(detail.extraUnits.length, 1);
    assert.equal(detail.extraUnits[0].unitCode, "BAG");
    assert.equal(detail.extraUnits[0].factorE6, 25_000_000);
    assert.equal(detail.extraUnits[0].defaultPriceMinor, 250000);
    assert.equal(detail.extraUnits[0].allowDecimal, false);
    assert.deepEqual(detail.aliases, ["Basmati Chawal", "बासमती चावल", "Basmati Rice"]);

    const audit = getAuditForEntity(fx.db, "product", res.productId);
    assert.equal(audit.length, 1);
    assert.equal(audit[0].action, "product.created");
    assert.equal(audit[0].actorName, "Father");
    assert.equal(audit[0].actorRole, "owner");
    assert.match(audit[0].summary, /Added product PRD-0001/);
    assert.ok(audit[0].afterJson?.includes("India Gate Basmati Chawal"));
    assert.equal(audit[0].beforeJson, null);
  });

  it("increments auto codes and normalises explicit codes to upper case", () => {
    makeProduct(fx);
    const second = createProduct(fx.db, productInput(fx, { nameHinglish: "Tata Salt", code: "" }), fx.owner);
    assert.equal(second.ok, true);
    if (!second.ok) return;
    assert.equal(getProductDetail(fx.db, second.productId)?.code, "PRD-0002");

    const third = createProduct(
      fx.db,
      productInput(fx, { nameHinglish: "Fortune Refined Tel", code: "tel-fort-1l" }),
      fx.owner,
    );
    assert.equal(third.ok, true);
    if (!third.ok) return;
    assert.equal(getProductDetail(fx.db, third.productId)?.code, "TEL-FORT-1L");
  });

  it("rejects duplicate codes and invalid unit conversions", () => {
    const first = createProduct(fx.db, productInput(fx, { code: "RICE-1" }), fx.owner);
    assert.equal(first.ok, true);

    const dup = createProduct(fx.db, productInput(fx, { code: "rice-1" }), fx.owner);
    assert.equal(dup.ok, false);
    if (dup.ok) return;
    assert.match(dup.fieldErrors.code ?? "", /already used/);

    const badUnits = createProduct(
      fx.db,
      productInput(fx, {
        extraUnits: [
          // base unit as an extra unit
          { unitId: fx.unit.KG, factorE6: 1_000_000, allowDecimal: false, defaultPriceMinor: 100, wholesalePriceMinor: null, retailPriceMinor: null },
          // duplicate unit
          { unitId: fx.unit.BAG, factorE6: 25_000_000, allowDecimal: false, defaultPriceMinor: 250000, wholesalePriceMinor: null, retailPriceMinor: null },
          { unitId: fx.unit.BAG, factorE6: 25_000_000, allowDecimal: false, defaultPriceMinor: 250000, wholesalePriceMinor: null, retailPriceMinor: null },
          // zero factor & zero price & bad tier price
          { unitId: fx.unit.DOZEN, factorE6: 0, allowDecimal: false, defaultPriceMinor: 0, wholesalePriceMinor: -1, retailPriceMinor: null },
          // unknown unit
          { unitId: 9999, factorE6: 1_000_000, allowDecimal: false, defaultPriceMinor: 100, wholesalePriceMinor: null, retailPriceMinor: null },
        ],
      }),
      fx.owner,
    );
    assert.equal(badUnits.ok, false);
    if (badUnits.ok) return;
    assert.ok(badUnits.fieldErrors["extraUnits.0.unitId"]);
    assert.ok(badUnits.fieldErrors["extraUnits.2.unitId"]);
    assert.ok(badUnits.fieldErrors["extraUnits.3.factor"]);
    assert.ok(badUnits.fieldErrors["extraUnits.3.defaultPrice"]);
    assert.ok(badUnits.fieldErrors["extraUnits.3.wholesalePrice"]);
    assert.ok(badUnits.fieldErrors["extraUnits.4.unitId"]);
  });

  it("rejects unknown category or base unit references", () => {
    const res = createProduct(
      fx.db,
      productInput(fx, { categoryId: 999, baseUnitId: 999 }),
      fx.owner,
    );
    assert.equal(res.ok, false);
    if (res.ok) return;
    assert.ok(res.fieldErrors.categoryId);
    assert.ok(res.fieldErrors.baseUnitId);
  });

  it("updates a product, records price history and skips no-op saves", () => {
    const id = makeProduct(fx);

    // No-op save: nothing changes, version stays 1 and no audit row is added.
    const same = updateProduct(fx.db, id, productInput(fx), fx.operator);
    assert.equal(same.ok, true);
    if (!same.ok) return;
    assert.equal(same.message, "No changes to save.");
    assert.equal(getProductDetail(fx.db, id)?.version, 1);
    assert.equal(getAuditForEntity(fx.db, "product", id).length, 1);

    // Change prices as the operator.
    const updated = updateProduct(
      fx.db,
      id,
      productInput(fx, {
        defaultPriceMinor: 11000,
        wholesalePriceMinor: null,
        aliases: ["Basmati Chawal", "Basmati Rice"],
      }),
      fx.operator,
    );
    assert.equal(updated.ok, true);
    if (!updated.ok) return;
    assert.match(updated.message, /default rate ₹105\.00 → ₹110\.00/);
    assert.match(updated.message, /wholesale rate ₹99\.00 → —/);
    assert.match(updated.message, /search aliases updated/);

    const detail = getProductDetail(fx.db, id);
    assert.equal(detail?.defaultPriceMinor, 11000);
    assert.equal(detail?.wholesalePriceMinor, null);
    assert.equal(detail?.version, 2);
    assert.deepEqual(detail?.aliases, ["Basmati Chawal", "Basmati Rice"]);

    const audit = getAuditForEntity(fx.db, "product", id);
    assert.equal(audit.length, 2);
    assert.equal(audit[0].action, "product.updated");
    assert.equal(audit[0].actorName, "Somesh");
    assert.ok(audit[0].beforeJson?.includes("10500"));
    assert.ok(audit[0].afterJson?.includes("11000"));

    // Name-only change does not add a price history point.
    const renamed = updateProduct(
      fx.db,
      id,
      productInput(fx, {
        nameHinglish: "India Gate Basmati Chawal (Classic)",
        defaultPriceMinor: 11000,
        wholesalePriceMinor: null,
        aliases: ["Basmati Chawal", "Basmati Rice"],
      }),
      fx.owner,
    );
    assert.equal(renamed.ok, true);

    const history = getProductPriceHistory(fx.db, id);
    assert.equal(history.length, 2);
    assert.equal(history[0].defaultPriceMinor, 11000);
    assert.equal(history[0].wholesalePriceMinor, null);
    assert.equal(history[0].action, "product.updated");
    assert.equal(history[0].actorName, "Somesh");
    assert.match(history[0].summary, /default rate/);
    assert.equal(history[1].defaultPriceMinor, 10500);
    assert.equal(history[1].action, "product.created");
    assert.equal(history[1].actorName, "Father");
    assert.equal(history[1].extraUnits.length, 1);
  });

  it("filters products by search text (including Hindi names/aliases), category and status", () => {
    const rice = makeProduct(fx);
    const atta = makeProduct(
      fx,
      {
        nameHinglish: "Aashirvaad Chakki Atta",
        nameHindi: "आशीर्वाद चक्की आटा",
        nameEnglish: "Aashirvaad Whole Wheat Atta",
        brand: "Aashirvaad",
        categoryId: fx.category.grocery,
        aliases: ["Atta", "Chakki Atta", "आटा"],
        extraUnits: [],
        wholesalePriceMinor: 4100,
        retailPriceMinor: 4600,
        defaultPriceMinor: 4500,
        purchasePriceMinor: 3800,
      },
    );
    const oil = makeProduct(
      fx,
      {
        nameHinglish: "Fortune Refined Sunflower Tel",
        nameHindi: "फॉर्च्यून रिफाइंड सूरजमुखी तेल",
        brand: "Fortune",
        categoryId: fx.category.oil,
        baseUnitId: fx.unit.L,
        aliases: ["Refined Tel", "Sunflower Oil"],
        extraUnits: [],
      },
    );

    // All active products (sorted by name).
    assert.deepEqual(
      listProducts(fx.db).map((p) => p.id),
      [atta, oil, rice],
    );

    // Alias search in Devanagari, Hinglish and English.
    assert.deepEqual(listProducts(fx.db, { q: "बासमती चावल" }).map((p) => p.id), [rice]);
    assert.deepEqual(listProducts(fx.db, { q: "atta" }).map((p) => p.id), [atta]);
    assert.deepEqual(listProducts(fx.db, { q: "fortune" }).map((p) => p.id), [oil]);
    assert.deepEqual(listProducts(fx.db, { q: "PRD-0001" }).map((p) => p.id), [rice]);

    // Category filter.
    assert.deepEqual(listProducts(fx.db, { categoryId: fx.category.oil }).map((p) => p.id), [oil]);

    // Status filter after deactivating atta.
    const off = setProductActive(fx.db, { id: atta, isActive: false }, fx.owner);
    assert.equal(off.ok, true);
    assert.deepEqual(listProducts(fx.db).map((p) => p.id), [oil, rice]);
    assert.deepEqual(listProducts(fx.db, { status: "inactive" }).map((p) => p.id), [atta]);
    assert.deepEqual(
      listProducts(fx.db, { status: "all" }).map((p) => p.id),
      [oil, rice, atta],
    );
    assert.deepEqual(
      listProducts(fx.db, { status: "all", categoryId: fx.category.grocery }).map((p) => p.id),
      [rice, atta],
    );

    const audit = getAuditForEntity(fx.db, "product", atta);
    assert.equal(audit[0].action, "product.deactivated");
    assert.match(audit[0].summary, /Deactivated product/);
    assert.equal(getProductDetail(fx.db, atta)?.isActive, false);
  });

  it("reactivates a product and reports no-op toggles", () => {
    const id = makeProduct(fx);
    const noChange = setProductActive(fx.db, { id, isActive: true }, fx.owner);
    assert.equal(noChange.ok, true);
    if (noChange.ok) assert.equal(noChange.message, "No change.");

    setProductActive(fx.db, { id, isActive: false }, fx.owner);
    const on = setProductActive(fx.db, { id, isActive: true }, fx.owner);
    assert.equal(on.ok, true);
    const actions = getAuditForEntity(fx.db, "product", id).map((a) => a.action);
    assert.deepEqual(actions, ["product.activated", "product.deactivated", "product.created"]);

    const missing = setProductActive(fx.db, { id: randomUUID(), isActive: false }, fx.owner);
    assert.equal(missing.ok, false);
  });
});

// ---------------------------------------------------------------------------
// Customers
// ---------------------------------------------------------------------------

describe("customers service", () => {
  let fx: Fixture;
  beforeEach(() => {
    fx = setup();
  });
  afterEach(() => {
    fx.db.close();
  });

  it("creates a customer with accounting fields and an audit snapshot", () => {
    const res = createCustomer(fx.db, customerInput(), fx.owner);
    assert.equal(res.ok, true);
    if (!res.ok) return;

    const customer = getCustomerById(fx.db, res.customerId);
    assert.ok(customer);
    assert.equal(customer.name, "Ramesh Kirana Store");
    assert.equal(customer.mobile, "9876543210");
    assert.equal(customer.category, "retail");
    assert.equal(customer.priceTier, "retail");
    assert.equal(customer.openingBalanceMinor, 150000);
    assert.equal(customer.creditLimitMinor, 500000);
    assert.equal(customer.paymentTermsDays, 15);
    assert.equal(customer.isActive, true);

    const audit = getAuditForEntity(fx.db, "customer", res.customerId);
    assert.equal(audit.length, 1);
    assert.equal(audit[0].action, "customer.created");
    assert.match(audit[0].summary, /Added customer Ramesh Kirana Store \(Retail, Retail tier\)/);
  });

  it("updates customer details and summarises changes in the audit trail", () => {
    const id = makeCustomer(fx);
    const res = updateCustomer(
      fx.db,
      id,
      customerInput({
        name: "Ramesh Kirana Store & Sons",
        mobile: "9123456780",
        category: "wholesale",
        priceTier: "wholesale",
        openingBalanceMinor: 200000,
        creditLimitMinor: null,
        paymentTermsDays: 30,
      }),
      fx.operator,
    );
    assert.equal(res.ok, true);
    if (!res.ok) return;
    assert.match(res.message, /^Customer saved\. Updated customer Ramesh Kirana Store & Sons/);
    assert.match(res.message, /name Ramesh Kirana Store → Ramesh Kirana Store & Sons/);
    assert.match(res.message, /mobile 9876543210 → 9123456780/);
    assert.match(res.message, /category Retail → Wholesale/);
    assert.match(res.message, /price tier Retail → Wholesale/);
    assert.match(res.message, /opening balance ₹1,500\.00 → ₹2,000\.00/);
    assert.match(res.message, /credit limit ₹5,000\.00 → —/);
    assert.match(res.message, /payment terms 15 → 30 days/);

    const audit = getAuditForEntity(fx.db, "customer", id);
    assert.equal(audit.length, 2);
    assert.equal(audit[0].action, "customer.updated");
    assert.equal(audit[0].actorName, "Somesh");
    assert.ok(audit[0].beforeJson?.includes("Ramesh Kirana Store\""));
    assert.ok(audit[0].afterJson?.includes("Ramesh Kirana Store & Sons"));

    // No-op update does not write another audit row.
    const same = updateCustomer(
      fx.db,
      id,
      customerInput({
        name: "Ramesh Kirana Store & Sons",
        mobile: "9123456780",
        category: "wholesale",
        priceTier: "wholesale",
        openingBalanceMinor: 200000,
        creditLimitMinor: null,
        paymentTermsDays: 30,
      }),
      fx.owner,
    );
    assert.equal(same.ok, true);
    if (same.ok) assert.equal(same.message, "No changes to save.");
    assert.equal(getAuditForEntity(fx.db, "customer", id).length, 2);
  });

  it("deactivates and reactivates customers", () => {
    const id = makeCustomer(fx);
    const off = setCustomerActive(fx.db, { id, isActive: false }, fx.owner);
    assert.equal(off.ok, true);
    assert.equal(getCustomerById(fx.db, id)?.isActive, false);
    assert.deepEqual(listCustomers(fx.db).map((c) => c.id), []);
    assert.deepEqual(listCustomers(fx.db, { status: "inactive" }).map((c) => c.id), [id]);
    assert.deepEqual(listCustomers(fx.db, { status: "all" }).map((c) => c.id), [id]);

    const on = setCustomerActive(fx.db, { id, isActive: true }, fx.owner);
    assert.equal(on.ok, true);
    assert.deepEqual(listCustomers(fx.db).map((c) => c.id), [id]);

    const actions = getAuditForEntity(fx.db, "customer", id).map((a) => a.action);
    assert.deepEqual(actions, ["customer.reactivated", "customer.deactivated", "customer.created"]);
  });

  it("filters customers by name, mobile, address, category and status", () => {
    const ramesh = makeCustomer(fx);
    const hotel = makeCustomer(fx, {
      name: "Hotel Rajmahal",
      mobile: "9455512345",
      address: "Civil Lines, Jhansi",
      category: "hotel",
      priceTier: "wholesale",
    });
    const caterer = makeCustomer(fx, {
      name: "Sharma Caterers",
      mobile: "9000011111",
      address: "Sipri Bazaar",
      category: "caterer",
      priceTier: "default",
    });

    assert.deepEqual(
      listCustomers(fx.db).map((c) => c.id),
      [hotel, ramesh, caterer],
    );
    assert.deepEqual(listCustomers(fx.db, { q: "rajmahal" }).map((c) => c.id), [hotel]);
    assert.deepEqual(listCustomers(fx.db, { q: "98765 43210" }).map((c) => c.id), [ramesh]);
    assert.deepEqual(listCustomers(fx.db, { q: "sipri" }).map((c) => c.id), [caterer]);
    assert.deepEqual(listCustomers(fx.db, { category: "hotel" }).map((c) => c.id), [hotel]);
    assert.deepEqual(listCustomers(fx.db, { q: "94555" }).map((c) => c.id), [hotel]);
    assert.deepEqual(listCustomers(fx.db, { q: "not-there" }), []);
  });
});

// ---------------------------------------------------------------------------
// Effective-dated customer prices
// ---------------------------------------------------------------------------

describe("customer price service", () => {
  let fx: Fixture;
  let productId: string;
  let customerId: string;
  let today: string;
  let customer: PricingCustomer;

  beforeEach(() => {
    fx = setup();
    productId = makeProduct(fx);
    customerId = makeCustomer(fx, { name: "Ramesh Kirana Store", priceTier: "retail" });
    today = todayIST();
    customer = { id: customerId, name: "Ramesh Kirana Store", priceTier: "retail" };
  });
  afterEach(() => {
    fx.db.close();
  });

  it("sets a new override effective today and resolves it with conversion to other units", () => {
    // Before any override: retail tier rate applies.
    const before = resolveFor(fx, customer, productId, fx.unit.KG, today);
    assert.equal(before.source, "tier_unit");
    assert.equal(before.priceMinor, 10800);

    const res = upsertCustomerPrice(
      fx.db,
      { customerId, productId, unitId: fx.unit.KG, priceMinor: 10000, effectiveFrom: today, note: null },
      fx.owner,
    );
    assert.equal(res.ok, true);
    if (!res.ok) return;

    const rows = listAllCustomerPrices(fx.db, customerId);
    assert.equal(rows.length, 1);
    assert.equal(rows[0].id, res.priceId);
    assert.equal(rows[0].effectiveFrom, today);
    assert.equal(rows[0].effectiveTo, null);
    assert.equal(rows[0].priceMinor, 10000);
    assert.equal(rows[0].unitCode, "KG");
    assert.equal(rows[0].productNameHinglish, "India Gate Basmati Chawal");
    assert.equal(rows[0].createdByName, "Father");
    assert.equal(rows[0].closedByName, null);

    const base = resolveFor(fx, customer, productId, fx.unit.KG, today);
    assert.equal(base.resolved, true);
    assert.equal(base.source, "customer_unit");
    assert.equal(base.priceMinor, 10000);
    assert.equal(base.overrideId, rows[0].id);

    const bag = resolveFor(fx, customer, productId, fx.unit.BAG, today);
    assert.equal(bag.source, "customer_base_derived");
    assert.equal(bag.priceMinor, 250000); // 10000 × 25
    assert.equal(bag.overrideId, rows[0].id);

    const audit = getAuditForEntity(fx.db, "customer_price", rows[0].id);
    assert.equal(audit.length, 1);
    assert.equal(audit[0].action, "customer_price.created");
    assert.match(audit[0].summary, /Set customer rate: Ramesh Kirana Store — India Gate Basmati Chawal per kilo at ₹100\.00/);
    assert.equal(audit[0].beforeJson, null);
    assert.ok(audit[0].afterJson?.includes("\"priceMinor\":10000"));
  });

  it("updates an override in place when the effective date is the same", () => {
    const created = upsertCustomerPrice(
      fx.db,
      { customerId, productId, unitId: fx.unit.KG, priceMinor: 10000, effectiveFrom: today, note: null },
      fx.owner,
    );
    assert.equal(created.ok, true);
    if (!created.ok) return;

    const updated = upsertCustomerPrice(
      fx.db,
      { customerId, productId, unitId: fx.unit.KG, priceMinor: 9800, effectiveFrom: today, note: "Revised deal" },
      fx.owner,
    );
    assert.equal(updated.ok, true);
    if (!updated.ok) return;
    assert.equal(updated.priceId, created.priceId);

    const rows = listAllCustomerPrices(fx.db, customerId);
    assert.equal(rows.length, 1);
    assert.equal(rows[0].priceMinor, 9800);
    assert.equal(rows[0].note, "Revised deal");

    const audit = getAuditForEntity(fx.db, "customer_price", created.priceId);
    assert.equal(audit.length, 2);
    assert.equal(audit[0].action, "customer_price.updated");
    assert.match(audit[0].summary, /₹100\.00 → ₹98\.00/);
    assert.ok(audit[0].beforeJson?.includes("\"priceMinor\":10000"));
    assert.ok(audit[0].afterJson?.includes("\"priceMinor\":9800"));

    // Re-saving identical values is a no-op.
    const same = upsertCustomerPrice(
      fx.db,
      { customerId, productId, unitId: fx.unit.KG, priceMinor: 9800, effectiveFrom: today, note: "Revised deal" },
      fx.owner,
    );
    assert.equal(same.ok, true);
    if (same.ok) assert.equal(same.message, "No change — same rate and note.");
    assert.equal(getAuditForEntity(fx.db, "customer_price", created.priceId).length, 2);
  });

  it("closes the old row and starts a new one for a later effective date", () => {
    const created = upsertCustomerPrice(
      fx.db,
      { customerId, productId, unitId: fx.unit.KG, priceMinor: 10000, effectiveFrom: today, note: null },
      fx.owner,
    );
    assert.equal(created.ok, true);
    if (!created.ok) return;

    const future = addDaysToDateStr(today, 5);
    const changed = upsertCustomerPrice(
      fx.db,
      { customerId, productId, unitId: fx.unit.KG, priceMinor: 9500, effectiveFrom: future, note: "Next month deal" },
      fx.owner,
    );
    assert.equal(changed.ok, true);
    if (!changed.ok) return;
    assert.notEqual(changed.priceId, created.priceId);

    const rows = listAllCustomerPrices(fx.db, customerId);
    assert.equal(rows.length, 2);
    const oldRow = rows.find((r) => r.id === created.priceId);
    const newRow = rows.find((r) => r.id === changed.priceId);
    assert.ok(oldRow);
    assert.ok(newRow);
    assert.equal(oldRow.effectiveTo, future);
    assert.equal(oldRow.closedByName, "Father");
    assert.ok(oldRow.closedAt);
    assert.equal(newRow.effectiveFrom, future);
    assert.equal(newRow.effectiveTo, null);
    assert.equal(newRow.priceMinor, 9500);

    // Date-sensitive resolution: old rate still applies today, new one from `future`.
    const todayResolved = resolveFor(fx, customer, productId, fx.unit.KG, today);
    assert.equal(todayResolved.source, "customer_unit");
    assert.equal(todayResolved.priceMinor, 10000);

    const futureResolved = resolveFor(fx, customer, productId, fx.unit.KG, future);
    assert.equal(futureResolved.source, "customer_unit");
    assert.equal(futureResolved.priceMinor, 9500);
    assert.equal(futureResolved.overrideId, changed.priceId);

    const futureBag = resolveFor(fx, customer, productId, fx.unit.BAG, future);
    assert.equal(futureBag.source, "customer_base_derived");
    assert.equal(futureBag.priceMinor, 237500); // 9500 × 25
    assert.equal(futureBag.overrideId, changed.priceId);

    // The day before `future` still uses the old base rate.
    const dayBefore = resolveFor(fx, customer, productId, fx.unit.KG, addDaysToDateStr(future, -1));
    assert.equal(dayBefore.priceMinor, 10000);

    const audit = getAuditForEntity(fx.db, "customer_price", changed.priceId);
    assert.equal(audit.length, 1);
    assert.equal(audit[0].action, "customer_price.changed");
    assert.match(audit[0].summary, /₹100\.00 → ₹95\.00/);
    assert.match(audit[0].summary, new RegExp(`from ${formatDateOnly(future)}`));
    assert.ok(audit[0].beforeJson?.includes("\"priceMinor\":10000"));
    assert.ok(audit[0].afterJson?.includes("closedPrevious"));
    assert.ok(audit[0].afterJson?.includes("\"priceMinor\":9500"));
  });

  it("describes non-base units with their conversion in audit summaries", () => {
    const res = upsertCustomerPrice(
      fx.db,
      { customerId, productId, unitId: fx.unit.BAG, priceMinor: 240000, effectiveFrom: today, note: "Bori deal" },
      fx.owner,
    );
    assert.equal(res.ok, true);
    if (!res.ok) return;
    const audit = getAuditForEntity(fx.db, "customer_price", res.priceId);
    assert.match(audit[0].summary, /per bori \(1 bori = 25 kilo\) at ₹2,400\.00/);

    const bag = resolveFor(fx, customer, productId, fx.unit.BAG, today);
    assert.equal(bag.source, "customer_unit");
    assert.equal(bag.priceMinor, 240000);
  });

  it("rejects backdated rates and dates earlier than the open row's start", () => {
    const past = upsertCustomerPrice(
      fx.db,
      {
        customerId,
        productId,
        unitId: fx.unit.KG,
        priceMinor: 10000,
        effectiveFrom: addDaysToDateStr(today, -1),
        note: null,
      },
      fx.owner,
    );
    assert.equal(past.ok, false);
    if (past.ok) return;
    assert.match(past.fieldErrors.effectiveFrom ?? "", /aaj/);

    const future = addDaysToDateStr(today, 5);
    const scheduled = upsertCustomerPrice(
      fx.db,
      { customerId, productId, unitId: fx.unit.KG, priceMinor: 9500, effectiveFrom: future, note: null },
      fx.owner,
    );
    assert.equal(scheduled.ok, true);

    const earlier = upsertCustomerPrice(
      fx.db,
      { customerId, productId, unitId: fx.unit.KG, priceMinor: 9700, effectiveFrom: today, note: null },
      fx.owner,
    );
    assert.equal(earlier.ok, false);
    if (earlier.ok) return;
    assert.match(earlier.fieldErrors.effectiveFrom ?? "", /isse pehle nahi ho sakti/);

    assert.equal(listAllCustomerPrices(fx.db, customerId).length, 1);
  });

  it("requires a reason (3+ chars) for operators but not for the owner", () => {
    const noNote = upsertCustomerPrice(
      fx.db,
      { customerId, productId, unitId: fx.unit.KG, priceMinor: 10000, effectiveFrom: today, note: "" },
      fx.operator,
    );
    assert.equal(noNote.ok, false);
    if (noNote.ok) return;
    assert.ok(noNote.fieldErrors.note);

    const shortNote = upsertCustomerPrice(
      fx.db,
      { customerId, productId, unitId: fx.unit.KG, priceMinor: 10000, effectiveFrom: today, note: "ok" },
      fx.operator,
    );
    assert.equal(shortNote.ok, false);
    if (!shortNote.ok) assert.ok(shortNote.fieldErrors.note);

    const withNote = upsertCustomerPrice(
      fx.db,
      { customerId, productId, unitId: fx.unit.KG, priceMinor: 10000, effectiveFrom: today, note: "Contract rate" },
      fx.operator,
    );
    assert.equal(withNote.ok, true);
    if (!withNote.ok) return;
    const audit = getAuditForEntity(fx.db, "customer_price", withNote.priceId);
    assert.equal(audit[0].actorName, "Somesh");
    assert.equal(audit[0].actorRole, "operator");

    // Owner can set a rate without a note.
    const ownerRate = upsertCustomerPrice(
      fx.db,
      { customerId, productId, unitId: fx.unit.BAG, priceMinor: 240000, effectiveFrom: today, note: "" },
      fx.owner,
    );
    assert.equal(ownerRate.ok, true);
  });

  it("rejects zero prices, missing customers/products and units not linked to the product", () => {
    const zero = upsertCustomerPrice(
      fx.db,
      { customerId, productId, unitId: fx.unit.KG, priceMinor: 0, effectiveFrom: today, note: null },
      fx.owner,
    );
    assert.equal(zero.ok, false);
    if (!zero.ok) assert.ok(zero.fieldErrors.price);

    const badProduct = upsertCustomerPrice(
      fx.db,
      { customerId, productId: randomUUID(), unitId: fx.unit.KG, priceMinor: 10000, effectiveFrom: today, note: null },
      fx.owner,
    );
    assert.equal(badProduct.ok, false);
    if (!badProduct.ok) assert.ok(badProduct.fieldErrors.productId);

    const badUnit = upsertCustomerPrice(
      fx.db,
      { customerId, productId, unitId: fx.unit.PC, priceMinor: 10000, effectiveFrom: today, note: null },
      fx.owner,
    );
    assert.equal(badUnit.ok, false);
    if (!badUnit.ok) assert.ok(badUnit.fieldErrors.unitId);

    const badCustomer = upsertCustomerPrice(
      fx.db,
      { customerId: randomUUID(), productId, unitId: fx.unit.KG, priceMinor: 10000, effectiveFrom: today, note: null },
      fx.owner,
    );
    assert.equal(badCustomer.ok, false);
    if (!badCustomer.ok) assert.ok(badCustomer.fieldErrors.customerId);

    assert.equal(listAllCustomerPrices(fx.db, customerId).length, 0);
  });

  it("ends a live rate today so pricing falls back to the tier rate", () => {
    // Started yesterday, so it is live today and gets closed with effective_to = today.
    // (The service only accepts today-or-later dates, so move the start date back in the fixture.)
    const started = addDaysToDateStr(today, -1);
    const created = upsertCustomerPrice(
      fx.db,
      { customerId, productId, unitId: fx.unit.KG, priceMinor: 10000, effectiveFrom: today, note: null },
      fx.owner,
    );
    assert.equal(created.ok, true);
    if (!created.ok) return;
    fx.db.prepare("UPDATE customer_prices SET effective_from = ? WHERE id = ?").run(started, created.priceId);

    // It is effective today before being ended.
    assert.equal(resolveFor(fx, customer, productId, fx.unit.KG, today).priceMinor, 10000);

    const ended = endCustomerPrice(fx.db, created.priceId, fx.owner);
    assert.equal(ended.ok, true);

    const rows = listAllCustomerPrices(fx.db, customerId);
    assert.equal(rows.length, 1);
    assert.equal(rows[0].effectiveTo, today);
    assert.equal(rows[0].closedByName, "Father");
    assert.ok(rows[0].closedAt);

    const resolved = resolveFor(fx, customer, productId, fx.unit.KG, today);
    assert.equal(resolved.source, "tier_unit");
    assert.equal(resolved.priceMinor, 10800);
    assert.equal(resolved.overrideId, null);
    // Yesterday's bill still sees the rate it had.
    assert.equal(resolveFor(fx, customer, productId, fx.unit.KG, started).priceMinor, 10000);

    const audit = getAuditForEntity(fx.db, "customer_price", created.priceId);
    assert.equal(audit[0].action, "customer_price.ended");
    assert.match(audit[0].summary, /Ended customer rate: Ramesh Kirana Store/);
    assert.ok(audit[0].afterJson?.includes(`"effectiveTo":"${today}"`));

    const again = endCustomerPrice(fx.db, created.priceId, fx.owner);
    assert.equal(again.ok, false);
    if (!again.ok) assert.equal(again.message, "This rate has already ended.");

    const missing = endCustomerPrice(fx.db, randomUUID(), fx.owner);
    assert.equal(missing.ok, false);
  });

  it("removes a rate that starts today or later instead of closing it", () => {
    const future = addDaysToDateStr(today, 5);
    const scheduled = upsertCustomerPrice(
      fx.db,
      { customerId, productId, unitId: fx.unit.KG, priceMinor: 9500, effectiveFrom: future, note: "From next week" },
      fx.owner,
    );
    assert.equal(scheduled.ok, true);
    if (!scheduled.ok) return;
    assert.equal(listAllCustomerPrices(fx.db, customerId).length, 1);

    const removed = endCustomerPrice(fx.db, scheduled.priceId, fx.owner);
    assert.equal(removed.ok, true);
    assert.equal(listAllCustomerPrices(fx.db, customerId).length, 0);

    const audit = getAuditForEntity(fx.db, "customer_price", scheduled.priceId);
    assert.equal(audit[0].action, "customer_price.removed");
    assert.match(audit[0].summary, /Removed scheduled customer rate/);
    assert.equal(audit[0].afterJson, null);

    // Pricing never saw the scheduled rate.
    const resolved = resolveFor(fx, customer, productId, fx.unit.KG, today);
    assert.equal(resolved.source, "tier_unit");

    // A same-day rate has not started before today either, so it is removed too.
    const sameDay = upsertCustomerPrice(
      fx.db,
      { customerId, productId, unitId: fx.unit.KG, priceMinor: 9900, effectiveFrom: today, note: null },
      fx.owner,
    );
    assert.equal(sameDay.ok, true);
    if (!sameDay.ok) return;
    const removedSameDay = endCustomerPrice(fx.db, sameDay.priceId, fx.owner);
    assert.equal(removedSameDay.ok, true);
    assert.equal(listAllCustomerPrices(fx.db, customerId).length, 0);
    assert.equal(
      getAuditForEntity(fx.db, "customer_price", sameDay.priceId)[0].action,
      "customer_price.removed",
    );
  });

  it("builds resolved rate lists and per-customer rate sheets using the precedence rules", () => {
    // Walk-in list (no customer): default prices.
    const walkIn = buildResolvedPriceList(fx.db, null, today);
    assert.equal(walkIn.customer, null);
    assert.equal(walkIn.onDate, today);
    assert.equal(walkIn.rows.length, 1);
    assert.equal(walkIn.resolvedCount, 1);
    assert.equal(walkIn.unresolvedCount, 0);
    assert.equal(walkIn.rows[0].product.id, productId);
    assert.equal(walkIn.rows[0].resolved.source, "default_base");
    assert.equal(walkIn.rows[0].resolved.priceMinor, 10500);

    // Retail customer list: retail tier price.
    const retailList = buildResolvedPriceList(fx.db, customer, today);
    assert.equal(retailList.rows[0].resolved.source, "tier_unit");
    assert.equal(retailList.rows[0].resolved.priceMinor, 10800);

    // Wholesale customer list: wholesale tier price.
    const wholesaleList = buildResolvedPriceList(
      fx.db,
      { id: customerId, name: "Ramesh Kirana Store", priceTier: "wholesale" },
      today,
    );
    assert.equal(wholesaleList.rows[0].resolved.source, "tier_unit");
    assert.equal(wholesaleList.rows[0].resolved.priceMinor, 9900);

    // Rate sheet includes the base unit and every extra unit.
    const walkInSheet = buildCustomerRateSheet(fx.db, null, today);
    assert.equal(walkInSheet.length, 1);
    assert.deepEqual(
      walkInSheet[0].units.map((u) => [u.unitCode, u.isBase, u.resolved.source, u.resolved.priceMinor]),
      [
        ["KG", true, "default_base", 10500],
        ["BAG", false, "default_unit", 250000],
      ],
    );

    // Customer override changes both base and derived bag rates.
    upsertCustomerPrice(
      fx.db,
      { customerId, productId, unitId: fx.unit.KG, priceMinor: 10000, effectiveFrom: today, note: null },
      fx.owner,
    );
    const withOverride = buildResolvedPriceList(fx.db, customer, today);
    assert.equal(withOverride.rows[0].resolved.source, "customer_unit");
    assert.equal(withOverride.rows[0].resolved.priceMinor, 10000);

    const sheet = buildCustomerRateSheet(fx.db, customer, today);
    assert.deepEqual(
      sheet[0].units.map((u) => [u.unitCode, u.resolved.source, u.resolved.priceMinor]),
      [
        ["KG", "customer_unit", 10000],
        ["BAG", "customer_base_derived", 250000],
      ],
    );

    // Inactive products drop out of the active catalog.
    setProductActive(fx.db, { id: productId, isActive: false }, fx.owner);
    assert.equal(getPricingCatalog(fx.db, { onlyActive: true }).length, 0);
    assert.equal(getPricingCatalog(fx.db).length, 1);
    const emptyList = buildResolvedPriceList(fx.db, customer, today);
    assert.equal(emptyList.rows.length, 0);
    assert.equal(emptyList.resolvedCount, 0);
  });
});

// ---------------------------------------------------------------------------
// Dashboard
// ---------------------------------------------------------------------------

describe("dashboard service", () => {
  it("summarises products, customers, live and scheduled rates, users and recent audit", () => {
    const fx = setup();
    try {
      const productA = makeProduct(fx);
      const productB = makeProduct(fx, { nameHinglish: "Tata Salt", code: "TATA-SALT" });
      setProductActive(fx.db, { id: productB, isActive: false }, fx.owner);

      const customerId = makeCustomer(fx);
      const today = todayIST();

      upsertCustomerPrice(
        fx.db,
        { customerId, productId: productA, unitId: fx.unit.KG, priceMinor: 10000, effectiveFrom: today, note: null },
        fx.owner,
      );
      upsertCustomerPrice(
        fx.db,
        { customerId, productId: productA, unitId: fx.unit.BAG, priceMinor: 240000, effectiveFrom: addDaysToDateStr(today, 3), note: "Future" },
        fx.owner,
      );

      const data = getDashboardData(fx.db);
      assert.equal(data.today, today);
      assert.deepEqual(data.products, { active: 1, inactive: 1, total: 2 });
      assert.deepEqual(data.customers, { active: 1, inactive: 0, total: 1 });
      assert.deepEqual(data.customerPrices, { effectiveToday: 1, scheduled: 1, history: 0 });
      assert.deepEqual(data.users, { total: 2, active: 2 });
      assert.equal(data.recentAudit.length, 6);
      assert.equal(data.recentAudit[0].action, "customer_price.created");
      assert.equal(data.recentAudit[0].actorName, "Father");

      // Closing the scheduled row moves it into history.
      const scheduled = listAllCustomerPrices(fx.db, customerId).find((r) => r.unitCode === "BAG");
      assert.ok(scheduled);
      endCustomerPrice(fx.db, scheduled.id, fx.owner);
      const after = getDashboardData(fx.db);
      // The removal audit row keeps the cancelled scheduled rate out of history.
      assert.equal(after.customerPrices.effectiveToday, 1);
      assert.equal(after.customerPrices.scheduled, 0);
      assert.equal(after.customerPrices.history, 0);
    } finally {
      fx.db.close();
    }
  });
});

// ---------------------------------------------------------------------------
// Audit log
// ---------------------------------------------------------------------------

describe("audit log", () => {
  let fx: Fixture;
  beforeEach(() => {
    fx = setup();
    const base = Date.parse("2026-01-01T00:00:00.000Z");
    const at = (hour: number) => new Date(base + hour * 3600_000).toISOString();

    writeAudit(fx.db, {
      actor: fx.owner,
      action: "product.created",
      entityType: "product",
      entityId: "p1",
      summary: "Added product 100% Pure Ghee",
      after: { code: "GHEE-1" },
      createdAt: at(1),
    });
    writeAudit(fx.db, {
      actor: fx.operator,
      action: "product.updated",
      entityType: "product",
      entityId: "p1",
      summary: "Updated product Ghee — default rate ₹500.00 → ₹520.00",
      before: { defaultPriceMinor: 50000 },
      after: { defaultPriceMinor: 52000 },
      createdAt: at(2),
    });
    writeAudit(fx.db, {
      actor: fx.owner,
      action: "customer.created",
      entityType: "customer",
      entityId: "c1",
      summary: "Added customer Sharma Caterers",
      after: { name: "Sharma Caterers" },
      createdAt: at(3),
    });
    writeAudit(fx.db, {
      actor: { id: null, name: "nobody@example.com", role: null },
      action: "auth.login_failed",
      entityType: "user",
      entityId: null,
      summary: "Failed login attempt for unknown email nobody@example.com",
      metadata: { reason: "unknown_email" },
      createdAt: at(4),
    });
    writeAudit(fx.db, {
      actor: fx.operator,
      action: "auth.logout",
      entityType: "user",
      entityId: fx.operatorId,
      summary: "Somesh logged out",
      createdAt: at(5),
    });
  });
  afterEach(() => {
    fx.db.close();
  });

  it("lists newest first with pagination and clamps out-of-range pages", () => {
    const page1 = listAuditLogs(fx.db, { pageSize: 2 });
    assert.equal(page1.total, 5);
    assert.equal(page1.totalPages, 3);
    assert.equal(page1.page, 1);
    assert.deepEqual(page1.rows.map((r) => r.action), ["auth.logout", "auth.login_failed"]);

    const page2 = listAuditLogs(fx.db, { page: 2, pageSize: 2 });
    assert.equal(page2.page, 2);
    assert.deepEqual(page2.rows.map((r) => r.action), ["customer.created", "product.updated"]);

    const page99 = listAuditLogs(fx.db, { page: 99, pageSize: 2 });
    assert.equal(page99.page, 3);
    assert.deepEqual(page99.rows.map((r) => r.action), ["product.created"]);

    const recent = getRecentAudit(fx.db, 2);
    assert.deepEqual(recent.map((r) => r.action), ["auth.logout", "auth.login_failed"]);
  });

  it("searches summary, action, actor and entity id, including LIKE wildcards", () => {
    assert.deepEqual(
      listAuditLogs(fx.db, { q: "100%" }).rows.map((r) => r.entityId),
      ["p1"],
    );
    assert.equal(listAuditLogs(fx.db, { q: "100%" }).total, 1);
    // "_" is a literal, not a wildcard: only the action "auth.login_failed" contains one.
    const underscore = listAuditLogs(fx.db, { q: "_" });
    assert.equal(underscore.total, 1);
    assert.equal(underscore.rows[0].action, "auth.login_failed");

    assert.deepEqual(
      listAuditLogs(fx.db, { q: "somesh" }).rows.map((r) => r.action).sort(),
      ["auth.logout", "product.updated"],
    );
    assert.deepEqual(
      listAuditLogs(fx.db, { q: "customer.created" }).rows.map((r) => r.entityId),
      ["c1"],
    );
    assert.deepEqual(
      listAuditLogs(fx.db, { q: "c1" }).rows.map((r) => r.action),
      ["customer.created"],
    );
    assert.equal(listAuditLogs(fx.db, { q: "no-such-entry" }).total, 0);
  });

  it("filters by entity type and exposes entity types for the filter dropdown", () => {
    const products = listAuditLogs(fx.db, { entityType: "product" });
    assert.equal(products.total, 2);
    assert.ok(products.rows.every((r) => r.entityType === "product"));

    const users = listAuditLogs(fx.db, { entityType: "user" });
    assert.equal(users.total, 2);

    assert.deepEqual(getAuditEntityTypes(fx.db), ["customer", "product", "user"]);

    const forEntity = getAuditForEntity(fx.db, "product", "p1");
    assert.deepEqual(forEntity.map((r) => r.action), ["product.updated", "product.created"]);
    assert.ok(forEntity[0].beforeJson?.includes("50000"));
    assert.ok(forEntity[0].afterJson?.includes("52000"));

    const failed = listAuditLogs(fx.db, { q: "unknown email" }).rows[0];
    assert.equal(failed.actorId, null);
    assert.equal(failed.actorName, "nobody@example.com");
    assert.ok(failed.metadataJson?.includes("unknown_email"));
  });

  it("is append-only: rows cannot be updated or deleted", () => {
    assert.throws(
      () => fx.db.prepare("UPDATE audit_logs SET summary = 'tampered'").run(),
      /append-only/,
    );
    assert.throws(() => fx.db.prepare("DELETE FROM audit_logs").run(), /append-only/);
    assert.equal(listAuditLogs(fx.db).total, 5);

    // Business writes still append.
    writeAudit(fx.db, {
      actor: fx.owner,
      action: "customer.updated",
      entityType: "customer",
      entityId: "c1",
      summary: "Updated customer Sharma Caterers",
    });
    assert.equal(listAuditLogs(fx.db).total, 6);
  });
});

// ---------------------------------------------------------------------------
// Authentication, sessions and users
// ---------------------------------------------------------------------------

describe("authentication and sessions", () => {
  let fx: Fixture;
  const NOW = new Date("2026-06-15T06:00:00.000Z");

  beforeEach(() => {
    fx = setup();
  });
  afterEach(() => {
    fx.db.close();
  });

  it("logs in with correct credentials and stores only a hashed session token", () => {
    const res = loginWithPassword(fx.db, {
      email: `  ${OWNER_EMAIL.toUpperCase()} `,
      password: OWNER_PASSWORD,
      userAgent: "node-test",
      now: NOW,
    });
    assert.equal(res.ok, true);
    if (!res.ok) return;
    assert.equal(res.user.name, OWNER_NAME);
    assert.equal(res.user.role, "owner");
    assert.equal(res.user.email, OWNER_EMAIL);
    assert.equal(res.expiresAt, new Date(NOW.getTime() + SESSION_TTL_MS).toISOString());
    assert.ok(res.token.length >= 32);

    const sessionRows = fx.db
      .prepare("SELECT id, user_id AS userId, user_agent AS userAgent FROM sessions")
      .all() as Array<{ id: string; userId: string; userAgent: string | null }>;
    assert.equal(sessionRows.length, 1);
    assert.equal(sessionRows[0].id, hashSessionToken(res.token));
    assert.notEqual(sessionRows[0].id, res.token);
    assert.equal(sessionRows[0].userId, fx.ownerId);
    assert.equal(sessionRows[0].userAgent, "node-test");
    assert.equal(hashSessionToken(res.token).length, 64);

    // Valid until expiry.
    const user = getSessionUserByToken(fx.db, res.token, new Date(NOW.getTime() + 1000));
    assert.deepEqual(user, {
      id: fx.ownerId,
      name: OWNER_NAME,
      email: OWNER_EMAIL,
      role: "owner",
      isActive: true,
    });
    assert.ok(getSessionUserByToken(fx.db, res.token, new Date(NOW.getTime() + SESSION_TTL_MS - 1)));
    assert.equal(
      getSessionUserByToken(fx.db, res.token, new Date(NOW.getTime() + SESSION_TTL_MS + 1)),
      null,
    );
    assert.equal(getSessionUserByToken(fx.db, "garbage-token", NOW), null);
    assert.equal(getSessionUserByToken(fx.db, null, NOW), null);

    const audit = getAuditForEntity(fx.db, "user", fx.ownerId);
    assert.equal(audit[0].action, "auth.login");
    assert.equal(audit[0].summary, "Father logged in");
    assert.equal(audit[0].actorId, fx.ownerId);

    const row = findUserAuthByEmail(fx.db, OWNER_EMAIL);
    assert.equal(row?.failedLoginAttempts, 0);
    assert.equal(row?.lastLoginAt, NOW.toISOString());
    assert.equal(row?.lockedUntil, null);
  });

  it("returns the same generic error for a wrong password and an unknown email", () => {
    const wrong = loginWithPassword(fx.db, {
      email: OWNER_EMAIL,
      password: "WrongPass@1",
      now: NOW,
    });
    assert.equal(wrong.ok, false);
    if (wrong.ok) return;
    assert.equal(wrong.message, "Email ya password galat hai.");

    const unknown = loginWithPassword(fx.db, {
      email: "nobody@example.com",
      password: "Whatever@123",
      now: NOW,
    });
    assert.equal(unknown.ok, false);
    if (unknown.ok) return;
    assert.equal(unknown.message, "Email ya password galat hai.");

    const failedAudit = listAuditLogs(fx.db, { q: "auth.login_failed" });
    assert.equal(failedAudit.total, 2);
    const unknownAudit = failedAudit.rows.find((r) => r.actorId === null);
    assert.ok(unknownAudit);
    assert.equal(unknownAudit.actorName, "nobody@example.com");
    assert.equal(unknownAudit.action, "auth.login_failed");
    assert.match(unknownAudit.metadataJson ?? "", /unknown_email/);

    const ownerAudit = failedAudit.rows.find((r) => r.actorId === fx.ownerId);
    assert.ok(ownerAudit);
    assert.match(ownerAudit.summary, /Wrong password for owner@sunilstore\.test \(attempt 1 of 5\)/);

    const row = findUserAuthByEmail(fx.db, OWNER_EMAIL);
    assert.equal(row?.failedLoginAttempts, 1);
    assert.equal(row?.lockedUntil, null);
    assert.equal(sessionCount(fx.db), 0);
  });

  it("locks the account for 15 minutes after 5 wrong passwords", () => {
    for (let attempt = 1; attempt <= 4; attempt++) {
      const res = loginWithPassword(fx.db, {
        email: OWNER_EMAIL,
        password: "WrongPass@1",
        now: NOW,
      });
      assert.equal(res.ok, false);
      if (!res.ok) assert.equal(res.message, "Email ya password galat hai.");
      assert.equal(findUserAuthByEmail(fx.db, OWNER_EMAIL)?.failedLoginAttempts, attempt);
    }

    const fifth = loginWithPassword(fx.db, {
      email: OWNER_EMAIL,
      password: "WrongPass@1",
      now: NOW,
    });
    assert.equal(fifth.ok, false);
    if (fifth.ok) return;
    assert.match(fifth.message, /Too many wrong attempts/);

    let row = findUserAuthByEmail(fx.db, OWNER_EMAIL);
    assert.equal(row?.failedLoginAttempts, 0);
    assert.equal(row?.lockedUntil, new Date(NOW.getTime() + 15 * 60_000).toISOString());
    assert.equal(
      getAuditForEntity(fx.db, "user", fx.ownerId)[0].action,
      "auth.account_locked",
    );

    // Even the correct password is refused while locked.
    const blocked = loginWithPassword(fx.db, {
      email: OWNER_EMAIL,
      password: OWNER_PASSWORD,
      now: new Date(NOW.getTime() + 60_000),
    });
    assert.equal(blocked.ok, false);
    if (blocked.ok) return;
    assert.match(blocked.message, /Account temporarily locked/);
    assert.match(blocked.message, /14 minutes/);
    assert.equal(getAuditForEntity(fx.db, "user", fx.ownerId)[0].action, "auth.login_blocked");
    assert.equal(sessionCount(fx.db), 0);

    // After the lock expires the correct password works again.
    const later = new Date(NOW.getTime() + 16 * 60_000);
    const unlocked = loginWithPassword(fx.db, {
      email: OWNER_EMAIL,
      password: OWNER_PASSWORD,
      now: later,
    });
    assert.equal(unlocked.ok, true);
    row = findUserAuthByEmail(fx.db, OWNER_EMAIL);
    assert.equal(row?.failedLoginAttempts, 0);
    assert.equal(row?.lockedUntil, null);
    assert.equal(row?.lastLoginAt, later.toISOString());
    assert.equal(getAuditForEntity(fx.db, "user", fx.ownerId)[0].action, "auth.login");
  });

  it("refuses inactive accounts and deactivation signs the user out everywhere", () => {
    const login = loginWithPassword(fx.db, {
      email: OPERATOR_EMAIL,
      password: OPERATOR_PASSWORD,
      now: NOW,
    });
    assert.equal(login.ok, true);
    if (!login.ok) return;

    const off = setUserActive(fx.db, { userId: fx.operatorId, isActive: false }, fx.owner);
    assert.equal(off.ok, true);
    assert.equal(getSessionUserByToken(fx.db, login.token, NOW), null);
    assert.equal(sessionCount(fx.db, fx.operatorId), 0);

    const blocked = loginWithPassword(fx.db, {
      email: OPERATOR_EMAIL,
      password: OPERATOR_PASSWORD,
      now: NOW,
    });
    assert.equal(blocked.ok, false);
    if (!blocked.ok) assert.equal(blocked.message, "This account is inactive. Please contact the owner.");
    const blockedAudit = getAuditForEntity(fx.db, "user", fx.operatorId).find(
      (a) => a.action === "auth.login_blocked",
    );
    assert.ok(blockedAudit);
    assert.match(blockedAudit.metadataJson ?? "", /inactive/);

    // Reactivation restores login.
    const on = setUserActive(fx.db, { userId: fx.operatorId, isActive: true }, fx.owner);
    assert.equal(on.ok, true);
    const again = loginWithPassword(fx.db, {
      email: OPERATOR_EMAIL,
      password: OPERATOR_PASSWORD,
      now: NOW,
    });
    assert.equal(again.ok, true);
  });

  it("never lets the owner deactivate their own account", () => {
    const res = setUserActive(fx.db, { userId: fx.ownerId, isActive: false }, fx.owner);
    assert.equal(res.ok, false);
    if (!res.ok) assert.match(res.message ?? "", /cannot deactivate your own/i);
    assert.equal(findUserAuthByIdOrNull(fx.db, fx.ownerId), true);

    const missing = setUserActive(fx.db, { userId: randomUUID(), isActive: false }, fx.owner);
    assert.equal(missing.ok, false);
  });

  it("logs out by deleting the session and auditing the action", () => {
    const login = loginWithPassword(fx.db, {
      email: OWNER_EMAIL,
      password: OWNER_PASSWORD,
      now: NOW,
    });
    assert.equal(login.ok, true);
    if (!login.ok) return;

    logoutSession(fx.db, login.token);
    assert.equal(getSessionUserByToken(fx.db, login.token, NOW), null);
    const audit = getAuditForEntity(fx.db, "user", fx.ownerId);
    assert.equal(audit[0].action, "auth.logout");
    assert.equal(audit[0].summary, "Father logged out");

    // Logging out again with a dead token or no token is a harmless no-op.
    const auditCount = listAuditLogs(fx.db).total;
    logoutSession(fx.db, login.token);
    logoutSession(fx.db, null);
    assert.equal(listAuditLogs(fx.db).total, auditCount);
  });

  it("resets another user's password and revokes all of their sessions", () => {
    const ownerLogin = loginWithPassword(fx.db, { email: OWNER_EMAIL, password: OWNER_PASSWORD, now: NOW });
    const opLogin = loginWithPassword(fx.db, { email: OPERATOR_EMAIL, password: OPERATOR_PASSWORD, now: NOW });
    assert.equal(ownerLogin.ok, true);
    assert.equal(opLogin.ok, true);
    if (!ownerLogin.ok || !opLogin.ok) return;

    const weak = resetUserPassword(fx.db, { userId: fx.operatorId, newPassword: "short" }, fx.owner);
    assert.equal(weak.ok, false);
    if (!weak.ok) assert.ok(weak.fieldErrors?.newPassword?.includes("at least 8"));

    const reset = resetUserPassword(
      fx.db,
      { userId: fx.operatorId, newPassword: "Fresh@98765" },
      fx.owner,
    );
    assert.equal(reset.ok, true);

    assert.equal(getSessionUserByToken(fx.db, opLogin.token, NOW), null);
    assert.ok(getSessionUserByToken(fx.db, ownerLogin.token, NOW), "owner session stays valid");
    assert.equal(getAuditForEntity(fx.db, "user", fx.operatorId)[0].action, "user.password_reset");
    assert.ok(verifyPassword("Fresh@98765", findUserAuthByEmail(fx.db, OPERATOR_EMAIL)?.passwordHash ?? ""));

    const oldLogin = loginWithPassword(fx.db, { email: OPERATOR_EMAIL, password: OPERATOR_PASSWORD, now: NOW });
    assert.equal(oldLogin.ok, false);
    const newLogin = loginWithPassword(fx.db, { email: OPERATOR_EMAIL, password: "Fresh@98765", now: NOW });
    assert.equal(newLogin.ok, true);

    const unknown = resetUserPassword(fx.db, { userId: randomUUID(), newPassword: "Fresh@98765" }, fx.owner);
    assert.equal(unknown.ok, false);
    if (!unknown.ok) assert.equal(unknown.message, "User not found.");
  });

  it("changes own password while keeping the current session and signing out other devices", () => {
    const login1 = loginWithPassword(fx.db, { email: OPERATOR_EMAIL, password: OPERATOR_PASSWORD, now: NOW });
    const login2 = loginWithPassword(fx.db, { email: OPERATOR_EMAIL, password: OPERATOR_PASSWORD, now: NOW });
    assert.equal(login1.ok, true);
    assert.equal(login2.ok, true);
    if (!login1.ok || !login2.ok) return;
    assert.notEqual(login1.token, login2.token);

    const user = { id: fx.operatorId, name: OPERATOR_NAME, role: "operator" };

    const wrongCurrent = changeOwnPassword(fx.db, {
      user,
      currentPassword: "NotMyPassword@1",
      newPassword: "Fresh@98765",
    });
    assert.equal(wrongCurrent.ok, false);
    if (!wrongCurrent.ok) assert.ok(wrongCurrent.fieldErrors?.currentPassword);

    const weak = changeOwnPassword(fx.db, {
      user,
      currentPassword: OPERATOR_PASSWORD,
      newPassword: "short",
    });
    assert.equal(weak.ok, false);
    if (!weak.ok) assert.ok(weak.fieldErrors?.newPassword);

    const sameAsOld = changeOwnPassword(fx.db, {
      user,
      currentPassword: OPERATOR_PASSWORD,
      newPassword: OPERATOR_PASSWORD,
    });
    assert.equal(sameAsOld.ok, false);
    if (!sameAsOld.ok) assert.match(sameAsOld.fieldErrors?.newPassword ?? "", /different from the current password/);

    const changed = changeOwnPassword(fx.db, {
      user,
      currentPassword: OPERATOR_PASSWORD,
      newPassword: "Fresh@98765",
      keepTokenHash: hashSessionToken(login1.token),
    });
    assert.equal(changed.ok, true);

    assert.ok(getSessionUserByToken(fx.db, login1.token, NOW), "current device stays signed in");
    assert.equal(getSessionUserByToken(fx.db, login2.token, NOW), null, "other devices are signed out");

    const oldLogin = loginWithPassword(fx.db, { email: OPERATOR_EMAIL, password: OPERATOR_PASSWORD, now: NOW });
    assert.equal(oldLogin.ok, false);
    const newLogin = loginWithPassword(fx.db, { email: OPERATOR_EMAIL, password: "Fresh@98765", now: NOW });
    assert.equal(newLogin.ok, true);

    const audit = getAuditForEntity(fx.db, "user", fx.operatorId);
    assert.ok(audit.some((a) => a.action === "user.password_changed"));
  });
});

function findUserAuthByIdOrNull(db: Database.Database, id: string): boolean {
  const row = db.prepare("SELECT is_active AS isActive FROM users WHERE id = ?").get(id) as
    | { isActive: number }
    | undefined;
  return row?.isActive === 1;
}

function sessionCount(db: Database.Database, userId?: string): number {
  const row = userId
    ? (db.prepare("SELECT COUNT(*) AS count FROM sessions WHERE user_id = ?").get(userId) as {
        count: number;
      })
    : (db.prepare("SELECT COUNT(*) AS count FROM sessions").get() as { count: number });
  return row.count;
}

describe("users service", () => {
  let fx: Fixture;
  beforeEach(() => {
    fx = setup();
  });
  afterEach(() => {
    fx.db.close();
  });

  it("lists users with owner first", () => {
    const users = listUsers(fx.db);
    assert.deepEqual(users.map((u) => [u.name, u.role, u.isActive]), [
      ["Father", "owner", true],
      ["Somesh", "operator", true],
    ]);
  });

  it("creates a new login that can sign in immediately", () => {
    const res = createUser(
      fx.db,
      { name: "Ravi Kumar", email: "Ravi@SunilStore.test", password: "Ravi@12345", role: "operator" },
      fx.owner,
    );
    assert.equal(res.ok, true);
    if (!res.ok) return;
    assert.ok(res.id);

    const row = findUserAuthByEmail(fx.db, "ravi@sunilstore.test");
    assert.ok(row);
    assert.equal(row.name, "Ravi Kumar");
    assert.equal(row.email, "ravi@sunilstore.test");
    assert.equal(row.role, "operator");
    assert.equal(row.isActive, true);
    assert.ok(verifyPassword("Ravi@12345", row.passwordHash));

    const audit = getAuditForEntity(fx.db, "user", res.id);
    assert.equal(audit[0].action, "user.created");
    assert.equal(audit[0].actorName, "Father");

    const login = loginWithPassword(fx.db, {
      email: "ravi@sunilstore.test",
      password: "Ravi@12345",
      now: new Date("2026-06-15T06:00:00.000Z"),
    });
    assert.equal(login.ok, true);
  });

  it("validates name, email uniqueness and password strength", () => {
    const duplicate = createUser(
      fx.db,
      { name: "Somesh Again", email: OPERATOR_EMAIL, password: "Another@12345", role: "operator" },
      fx.owner,
    );
    assert.equal(duplicate.ok, false);
    if (!duplicate.ok) assert.match(duplicate.fieldErrors?.email ?? "", /already exists/);

    const invalid = createUser(
      fx.db,
      { name: "A", email: "not-an-email", password: "short", role: "operator" },
      fx.owner,
    );
    assert.equal(invalid.ok, false);
    if (invalid.ok) return;
    assert.ok(invalid.fieldErrors?.name);
    assert.ok(invalid.fieldErrors?.email);
    assert.ok(invalid.fieldErrors?.password);

    const weakLetterOnly = createUser(
      fx.db,
      { name: "Ravi Kumar", email: "ravi@sunilstore.test", password: "onlyletters", role: "operator" },
      fx.owner,
    );
    assert.equal(weakLetterOnly.ok, false);
    if (!weakLetterOnly.ok) assert.match(weakLetterOnly.fieldErrors?.password ?? "", /letter and one number/);
  });
});

// ---------------------------------------------------------------------------
// Permissions
// ---------------------------------------------------------------------------

describe("permissions", () => {
  const owner = { role: "owner" as const };
  const operator = { role: "operator" as const };

  it("limits owner-only actions to owners", () => {
    for (const check of [
      isOwner,
      canManageUsers,
      canEditOpeningBalance,
      canEditCreditLimit,
      canToggleActive,
      canEndCustomerPrice,
    ]) {
      assert.equal(check(owner), true);
      assert.equal(check(operator), false);
      assert.equal(check(null), false);
      assert.equal(check(undefined), false);
    }
  });

  it("requires a reason only from operators overriding prices", () => {
    assert.equal(requiresOverrideReason(operator), true);
    assert.equal(requiresOverrideReason(owner), false);
    assert.equal(requiresOverrideReason(null), false);
  });
});

// ---------------------------------------------------------------------------
// Validation schemas & text helpers
// ---------------------------------------------------------------------------

describe("validation schemas", () => {
  it("applies the password policy", () => {
    assert.ok(passwordProblem("short1"));
    assert.ok(passwordProblem("onlyletters"));
    assert.ok(passwordProblem("12345678"));
    assert.ok(passwordProblem(`a1${"x".repeat(72)}`));
    assert.equal(passwordProblem("Owner@12345"), null);
  });

  it("parses a valid product payload and reports field errors", () => {
    const raw = {
      id: "",
      nameHinglish: "Tata Salt",
      nameHindi: "",
      nameEnglish: "",
      code: "",
      categoryId: "1",
      brand: "",
      baseUnitId: "1",
      purchasePrice: "20",
      defaultPrice: "25.5",
      wholesalePrice: "",
      retailPrice: "",
      minStock: "5",
      aliases: "",
      extraUnits: "[]",
    };
    const parsed = ProductRawSchema.safeParse(raw);
    assert.equal(parsed.success, true);
    if (parsed.success) {
      assert.equal(parsed.data.purchasePrice, 2000);
      assert.equal(parsed.data.defaultPrice, 2550);
      assert.equal(parsed.data.wholesalePrice, null);
      assert.equal(parsed.data.retailPrice, null);
      assert.equal(parsed.data.minStock, 5000);
    }

    const bad = ProductRawSchema.safeParse({
      ...raw,
      nameHinglish: "A",
      defaultPrice: "0",
      baseUnitId: "kg",
      purchasePrice: "-1",
      minStock: "-1",
      code: "bad code",
    });
    assert.equal(bad.success, false);
    if (!bad.success) {
      const errors = issuesToFieldErrors(bad.error);
      assert.ok(errors.nameHinglish);
      assert.ok(errors.defaultPrice);
      assert.ok(errors.purchasePrice);
      assert.ok(errors.baseUnitId);
      assert.ok(errors.minStock);
      assert.ok(errors.code);
    }
  });

  it("parses customer payloads: normalises mobile and money, rejects invalid values", () => {
    const parsed = CustomerRawSchema.safeParse({
      id: "",
      name: "Ramesh Kirana",
      mobile: "+91 98765 43210",
      address: "",
      category: "retail",
      priceTier: "wholesale",
      openingBalance: "1,500.50",
      creditLimit: "",
      paymentTermsDays: "15",
    });
    assert.equal(parsed.success, true);
    if (parsed.success) {
      assert.equal(parsed.data.mobile, "9876543210");
      assert.equal(parsed.data.openingBalance, 150050);
      assert.equal(parsed.data.creditLimit, null);
      assert.equal(parsed.data.paymentTermsDays, 15);
    }

    const bad = CustomerRawSchema.safeParse({
      id: "",
      name: "R",
      mobile: "12345",
      address: "",
      category: "martian",
      priceTier: "retail",
      openingBalance: "-5",
      creditLimit: "abc",
      paymentTermsDays: "400",
    });
    assert.equal(bad.success, false);
    if (!bad.success) {
      const errors = issuesToFieldErrors(bad.error);
      assert.ok(errors.name);
      assert.ok(errors.mobile);
      assert.ok(errors.category);
      assert.ok(errors.openingBalance);
      assert.ok(errors.creditLimit);
      assert.ok(errors.paymentTermsDays);
    }
  });

  it("parses customer price payloads", () => {
    const parsed = CustomerPriceRawSchema.safeParse({
      customerId: "12345678-1234-1234-1234-123456789012",
      productId: "12345678-1234-1234-1234-123456789012",
      unitId: "1",
      price: "98.5",
      effectiveFrom: "2026-12-25",
      note: "Contract",
    });
    assert.equal(parsed.success, true);
    if (parsed.success) assert.equal(parsed.data.price, 9850);

    const bad = CustomerPriceRawSchema.safeParse({
      customerId: "x",
      productId: "x",
      unitId: "kg",
      price: "0",
      effectiveFrom: "25-12-2026",
      note: "n".repeat(201),
    });
    assert.equal(bad.success, false);
    if (!bad.success) {
      const errors = issuesToFieldErrors(bad.error);
      assert.ok(errors.customerId);
      assert.ok(errors.productId);
      assert.ok(errors.unitId);
      assert.ok(errors.price);
      assert.ok(errors.effectiveFrom);
      assert.ok(errors.note);
    }
  });

  it("parses the product form's extra-unit JSON payload", () => {
    const ok = parseExtraUnitsJson(
      JSON.stringify([
        { unitId: "7", factor: "25", defaultPrice: "2500", wholesalePrice: "2425", retailPrice: "", allowDecimal: false },
        { unitId: "6", factor: "0.5", defaultPrice: "50", wholesalePrice: "", retailPrice: "55" },
      ]),
    );
    assert.deepEqual(ok.errors, {});
    assert.equal(ok.units.length, 2);
    assert.deepEqual(ok.units[0], {
      unitId: 7,
      factorE6: 25_000_000,
      defaultPriceMinor: 250000,
      wholesalePriceMinor: 242500,
      retailPriceMinor: null,
      allowDecimal: false,
    });
    assert.equal(ok.units[1].factorE6, 500_000);
    assert.equal(ok.units[1].allowDecimal, false);

    assert.ok(parseExtraUnitsJson("not json").errors.extraUnits);
    assert.ok(parseExtraUnitsJson('{"a":1}').errors.extraUnits);

    const bad = parseExtraUnitsJson(
      JSON.stringify([
        { unitId: "abc", factor: "0", defaultPrice: "0", wholesalePrice: "-1", retailPrice: "x" },
        { factor: "1", defaultPrice: "10" },
      ]),
    );
    assert.equal(bad.units.length, 0);
    assert.ok(bad.errors["extraUnits.0.unitId"]);
    assert.ok(bad.errors["extraUnits.0.factor"]);
    assert.ok(bad.errors["extraUnits.0.defaultPrice"]);
    assert.ok(bad.errors["extraUnits.0.wholesalePrice"]);
    assert.ok(bad.errors["extraUnits.0.retailPrice"]);
    assert.ok(bad.errors["extraUnits.1.unitId"]);
  });
});

describe("Indian mobile, aliases and date helpers", () => {
  it("normalises and formats Indian mobile numbers", () => {
    assert.equal(normalizeMobile("9876543210"), "9876543210");
    assert.equal(normalizeMobile("98765 43210"), "9876543210");
    assert.equal(normalizeMobile("+91 98765 43210"), "9876543210");
    assert.equal(normalizeMobile("09876543210"), "9876543210");
    assert.equal(normalizeMobile("919876543210"), "9876543210");
    assert.equal(normalizeMobile("1234567890"), null);
    assert.equal(normalizeMobile("98765"), null);
    assert.equal(normalizeMobile(""), null);
    assert.equal(formatMobile("9876543210"), "98765 43210");
    assert.equal(formatMobile("abc"), "abc");
  });

  it("splits, trims and de-duplicates aliases", () => {
    assert.deepEqual(
      splitAliases("Basmati Chawal\nबासमती चावल, Basmati Chawal;  basmati   chawal  \n\nBasmati Rice"),
      ["Basmati Chawal", "बासमती चावल", "Basmati Rice"],
    );
    assert.deepEqual(splitAliases(""), []);
  });

  it("handles IST dates without timezone drift", () => {
    assert.equal(todayIST(new Date("2026-06-15T19:00:00.000Z")), "2026-06-16");
    assert.equal(todayIST(new Date("2026-06-15T18:00:00.000Z")), "2026-06-15");
    assert.equal(addDaysToDateStr("2026-12-31", 1), "2027-01-01");
    assert.equal(addDaysToDateStr("2026-03-01", -1), "2026-02-28");
    assert.equal(addDaysToDateStr("2028-02-28", 1), "2028-02-29");
    assert.equal(isValidDateStr("2026-02-29"), false);
    assert.equal(isValidDateStr("2028-02-29"), true);
    assert.equal(isValidDateStr("2026-13-01"), false);
    assert.equal(isValidDateStr("25-12-2026"), false);
    assert.equal(formatDateOnly("2026-12-25"), "25-Dec-2026");
    assert.equal(formatDateOnly(null), "—");
    assert.equal(formatLongDateIST(new Date("2026-12-25T06:00:00.000Z")), "Friday, 25 December, 2026");
    assert.match(formatDateTimeIST("2026-06-15T06:00:00.000Z"), /15-Jun-2026.*11:30.*am/i);
    assert.equal(formatDateTimeIST(null), "—");
    assert.equal(formatPaise(10500), "₹105.00");
  });
});
