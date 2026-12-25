import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { resolvePrice, type ResolvePriceInput } from "../src/lib/pricing";

const KG = 1;
const BAG = 7;
const FACTOR_25 = 25_000_000;
const FACTOR_HALF = 500_000;

type ProductInput = ResolvePriceInput["product"];
type ExtraInput = ResolvePriceInput["extraUnits"][number];
type Override = { id: string; unitId: number; priceMinor: number };

function product(partial: Partial<ProductInput> = {}): ProductInput {
  return {
    baseUnitId: KG,
    defaultPriceMinor: 10500, // ₹105 per kg
    wholesalePriceMinor: 9900, // ₹99
    retailPriceMinor: 10800, // ₹108
    ...partial,
  };
}

function bag(partial: Partial<ExtraInput> = {}): ExtraInput {
  return {
    unitId: BAG,
    factorE6: FACTOR_25,
    allowDecimal: false,
    defaultPriceMinor: 250000, // ₹2500 per 25 kg bag
    wholesalePriceMinor: 242500, // ₹2425
    retailPriceMinor: 260000, // ₹2600
    ...partial,
  };
}

function meta(unitId: number) {
  return unitId === KG
    ? { code: "KG", nameHinglish: "kilo", allowDecimalDefault: true }
    : { code: "BAG", nameHinglish: "bori", allowDecimalDefault: false };
}

function resolve(opts: {
  product?: Partial<ProductInput>;
  extra?: Array<Partial<ExtraInput>>;
  unitId?: number;
  tier?: "default" | "retail" | "wholesale";
  overrides?: Override[];
}) {
  const unitId = opts.unitId ?? KG;
  const extraUnits = (opts.extra ?? [bag()]).map(bag);
  return resolvePrice({
    product: product(opts.product),
    unitId,
    extraUnits,
    unitMeta: meta(unitId),
    customer: opts.tier
      ? { priceTier: opts.tier, overrides: opts.overrides ?? [] }
      : null,
  });
}

describe("resolvePrice — default / walk-in pricing", () => {
  it("uses the product's default base-unit price", () => {
    const r = resolve({});
    assert.equal(r.resolved, true);
    assert.equal(r.priceMinor, 10500);
    assert.equal(r.source, "default_base");
    assert.equal(r.label, "Default rate");
    assert.equal(r.overrideId, null);
    assert.equal(r.unitCode, "KG");
    assert.equal(r.unitName, "kilo");
    assert.equal(r.allowDecimal, true);
  });

  it("uses an extra unit's own list price when set", () => {
    const r = resolve({ unitId: BAG });
    assert.equal(r.resolved, true);
    assert.equal(r.priceMinor, 250000);
    assert.equal(r.source, "default_unit");
    assert.equal(r.label, "Unit list price");
    assert.equal(r.unitCode, "BAG");
    assert.equal(r.allowDecimal, false);
  });

  it("derives the extra-unit price from the base default when the unit has no price", () => {
    const r = resolve({
      unitId: BAG,
      extra: [{ defaultPriceMinor: null, wholesalePriceMinor: null, retailPriceMinor: null }],
    });
    assert.equal(r.resolved, true);
    assert.equal(r.priceMinor, 262500); // 10500 × 25
    assert.equal(r.source, "default_base");
    assert.equal(r.label, "Default rate × conversion");
  });

  it("rounds derived prices half-up to whole paise", () => {
    const r = resolve({
      product: { defaultPriceMinor: 9999 },
      unitId: BAG,
      extra: [
        {
          factorE6: FACTOR_HALF,
          defaultPriceMinor: null,
          wholesalePriceMinor: null,
          retailPriceMinor: null,
        },
      ],
    });
    assert.equal(r.resolved, true);
    assert.equal(r.priceMinor, 5000); // 9999 × 0.5 = 4999.5 -> 5000
  });
});

describe("resolvePrice — price tiers", () => {
  it("uses wholesale tier rate for the base unit", () => {
    const r = resolve({ tier: "wholesale" });
    assert.equal(r.source, "tier_unit");
    assert.equal(r.priceMinor, 9900);
    assert.equal(r.label, "Wholesale rate");
  });

  it("uses retail tier rate for the base unit", () => {
    const r = resolve({ tier: "retail" });
    assert.equal(r.source, "tier_unit");
    assert.equal(r.priceMinor, 10800);
    assert.equal(r.label, "Retail rate");
  });

  it("uses the default tier when customer tier is 'default'", () => {
    const r = resolve({ tier: "default" });
    assert.equal(r.source, "default_base");
    assert.equal(r.priceMinor, 10500);
  });

  it("prefers the extra unit's own tier rate over the base tier rate", () => {
    const wholesale = resolve({ tier: "wholesale", unitId: BAG });
    assert.equal(wholesale.source, "tier_unit");
    assert.equal(wholesale.priceMinor, 242500);

    const retail = resolve({ tier: "retail", unitId: BAG });
    assert.equal(retail.source, "tier_unit");
    assert.equal(retail.priceMinor, 260000);
  });

  it("derives the extra-unit tier price from the base tier price when the unit has no tier rate", () => {
    const noTierUnit = [
      bag({ wholesalePriceMinor: null, retailPriceMinor: null }),
    ];

    const wholesale = resolve({ tier: "wholesale", unitId: BAG, extra: noTierUnit });
    assert.equal(wholesale.source, "tier_base_derived");
    assert.equal(wholesale.priceMinor, 247500); // 9900 × 25
    assert.equal(wholesale.label, "Wholesale rate × conversion");

    const retail = resolve({ tier: "retail", unitId: BAG, extra: noTierUnit });
    assert.equal(retail.source, "tier_base_derived");
    assert.equal(retail.priceMinor, 270000); // 10800 × 25
    assert.equal(retail.label, "Retail rate × conversion");
  });

  it("falls through to default prices when the product has no tier prices", () => {
    const r = resolve({
      tier: "wholesale",
      product: { wholesalePriceMinor: null, retailPriceMinor: null },
    });
    assert.equal(r.source, "default_base");
    assert.equal(r.priceMinor, 10500);

    const bagR = resolve({
      tier: "wholesale",
      unitId: BAG,
      product: { wholesalePriceMinor: null, retailPriceMinor: null },
      extra: [{ wholesalePriceMinor: null, retailPriceMinor: null }],
    });
    assert.equal(bagR.source, "default_unit");
    assert.equal(bagR.priceMinor, 250000);
  });
});

describe("resolvePrice — precedence with customer-specific overrides", () => {
  it("1. exact customer rate beats tiers and defaults", () => {
    const r = resolve({
      tier: "wholesale",
      overrides: [{ id: "ov-bag", unitId: BAG, priceMinor: 240000 }],
      unitId: BAG,
    });
    assert.equal(r.source, "customer_unit");
    assert.equal(r.priceMinor, 240000);
    assert.equal(r.overrideId, "ov-bag");

    const base = resolve({
      tier: "wholesale",
      overrides: [{ id: "ov-base", unitId: KG, priceMinor: 9500 }],
      unitId: KG,
    });
    assert.equal(base.source, "customer_unit");
    assert.equal(base.priceMinor, 9500);
    assert.equal(base.overrideId, "ov-base");
  });

  it("1 beats 2 when both an extra-unit override and a base-unit override exist", () => {
    const r = resolve({
      tier: "wholesale",
      unitId: BAG,
      overrides: [
        { id: "ov-base", unitId: KG, priceMinor: 10000 },
        { id: "ov-bag", unitId: BAG, priceMinor: 230000 },
      ],
    });
    assert.equal(r.source, "customer_unit");
    assert.equal(r.priceMinor, 230000);
    assert.equal(r.overrideId, "ov-bag");
  });

  it("2. base-unit customer rate converts to an extra unit", () => {
    const r = resolve({
      tier: "retail",
      unitId: BAG,
      overrides: [{ id: "ov-base", unitId: KG, priceMinor: 10000 }],
    });
    assert.equal(r.source, "customer_base_derived");
    assert.equal(r.priceMinor, 250000); // 10000 × 25
    assert.equal(r.overrideId, "ov-base");
    assert.equal(r.label, "Customer rate × conversion");
  });

  it("skips the base-unit override for the base unit when only another unit has an override", () => {
    const r = resolve({
      tier: "wholesale",
      unitId: KG,
      overrides: [{ id: "ov-bag", unitId: BAG, priceMinor: 240000 }],
    });
    assert.equal(r.source, "tier_unit");
    assert.equal(r.priceMinor, 9900);
    assert.equal(r.overrideId, null);
  });

  it("3. falls back to the customer tier rate when the customer has no rate for the unit", () => {
    const base = resolve({ tier: "wholesale", overrides: [] });
    assert.equal(base.source, "tier_unit");
    assert.equal(base.priceMinor, 9900);

    const bagR = resolve({ tier: "retail", unitId: BAG, overrides: [] });
    assert.equal(bagR.source, "tier_unit");
    assert.equal(bagR.priceMinor, 260000);
  });

  it("full precedence chain on one product (extra unit: override → base override → unit tier → base tier → unit default → base default)", () => {
    const step1 = resolve({
      tier: "wholesale",
      unitId: BAG,
      overrides: [{ id: "ov-bag", unitId: BAG, priceMinor: 230000 }],
    });
    assert.equal(step1.source, "customer_unit");

    const step2 = resolve({
      tier: "wholesale",
      unitId: BAG,
      overrides: [{ id: "ov-base", unitId: KG, priceMinor: 10000 }],
    });
    assert.equal(step2.source, "customer_base_derived");

    const step3 = resolve({
      tier: "wholesale",
      unitId: BAG,
      overrides: [],
    });
    assert.equal(step3.source, "tier_unit");

    const step4 = resolve({
      tier: "wholesale",
      unitId: BAG,
      extra: [{ wholesalePriceMinor: null }],
      overrides: [],
    });
    assert.equal(step4.source, "tier_base_derived");

    const step5 = resolve({
      unitId: BAG,
      extra: [{ wholesalePriceMinor: null, retailPriceMinor: null }],
    });
    assert.equal(step5.source, "default_unit");

    const step6 = resolve({
      unitId: BAG,
      extra: [
        {
          defaultPriceMinor: null,
          wholesalePriceMinor: null,
          retailPriceMinor: null,
        },
      ],
    });
    assert.equal(step6.source, "default_base");
    assert.notEqual(step6.priceMinor, null);
  });

  it("keeps the customer override's allowDecimal behaviour per unit", () => {
    const base = resolve({
      tier: "wholesale",
      overrides: [{ id: "ov-base", unitId: KG, priceMinor: 10000 }],
    });
    assert.equal(base.allowDecimal, true);

    const bagR = resolve({
      tier: "wholesale",
      unitId: BAG,
      overrides: [{ id: "ov-base", unitId: KG, priceMinor: 10000 }],
    });
    assert.equal(bagR.allowDecimal, false);
  });
});

describe("resolvePrice — unresolved lines are blocked, never zero", () => {
  it("blocks a unit that is not linked to the product", () => {
    const r = resolve({ unitId: 99, extra: [bag()] });
    assert.equal(r.resolved, false);
    assert.equal(r.priceMinor, null);
    assert.equal(r.source, null);
    assert.equal(r.label, "No rate — line blocked");
    assert.match(r.detail ?? "", /not linked/i);
  });

  it("blocks when no customer, tier or default price exists", () => {
    const r = resolvePrice({
      product: {
        baseUnitId: KG,
        defaultPriceMinor: null as unknown as number,
        wholesalePriceMinor: null,
        retailPriceMinor: null,
      },
      unitId: KG,
      extraUnits: [],
      unitMeta: meta(KG),
      customer: null,
    });
    assert.equal(r.resolved, false);
    assert.equal(r.priceMinor, null);
    assert.equal(r.source, null);
    assert.equal(r.label, "No rate — line blocked");
    assert.match(r.detail ?? "", /no customer rate/i);
  });

  it("never treats a zero tier price as a missing price once it is set", () => {
    // A tier price of 0 is not valid in the DB, but if it ever reached the engine
    // the engine must still resolve deterministically rather than fall through.
    const r = resolve({ tier: "wholesale", product: { wholesalePriceMinor: 0 } });
    assert.equal(r.resolved, true);
    assert.equal(r.priceMinor, 0);
    assert.equal(r.source, "tier_unit");
  });
});
