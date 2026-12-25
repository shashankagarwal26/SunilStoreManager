import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  derivePriceMinor,
  formatPaise,
  formatPaiseCompact,
  formatQuantityE3,
  formatScaled,
  multiplyQty,
  paiseToInput,
  parseDecimalToScaled,
  parseRupeesToPaise,
} from "../src/lib/money";

describe("parseRupeesToPaise", () => {
  it("parses whole and decimal rupee strings", () => {
    assert.equal(parseRupeesToPaise("96"), 9600);
    assert.equal(parseRupeesToPaise("96.5"), 9650);
    assert.equal(parseRupeesToPaise("96.50"), 9650);
    assert.equal(parseRupeesToPaise("0"), 0);
    assert.equal(parseRupeesToPaise(".5"), 50);
    assert.equal(parseRupeesToPaise("0.05"), 5);
  });

  it("ignores rupee sign, commas and whitespace", () => {
    assert.equal(parseRupeesToPaise("₹1,250.00"), 125000);
    assert.equal(parseRupeesToPaise(" 1,00,000 "), 10000000);
    assert.equal(parseRupeesToPaise("₹ 96"), 9600);
  });

  it("rejects negatives, junk and more than 2 decimals", () => {
    assert.equal(parseRupeesToPaise("-5"), null);
    assert.equal(parseRupeesToPaise("96.555"), null);
    assert.equal(parseRupeesToPaise("abc"), null);
    assert.equal(parseRupeesToPaise(""), null);
    assert.equal(parseRupeesToPaise(null), null);
    assert.equal(parseRupeesToPaise(undefined), null);
    assert.equal(parseRupeesToPaise("12.3.4"), null);
  });

  it("accepts the maximum supported amount (₹1 crore)", () => {
    assert.equal(parseRupeesToPaise("10000000"), 1_000_000_000);
    assert.equal(parseRupeesToPaise("9999999.99"), 999_999_999);
  });
});

describe("paise formatting", () => {
  it("formats paise as Indian rupees", () => {
    assert.equal(formatPaise(9650), "₹96.50");
    assert.equal(formatPaise(0), "₹0.00");
    assert.equal(formatPaise(10000000), "₹1,00,000.00");
    assert.equal(formatPaise(null), "—");
  });

  it("prefills inputs without trailing zeros", () => {
    assert.equal(paiseToInput(9650), "96.5");
    assert.equal(paiseToInput(9600), "96");
    assert.equal(paiseToInput(2505), "25.05");
    assert.equal(paiseToInput(0), "0");
    assert.equal(paiseToInput(null), "");
  });

  it("compacts whole-rupee values", () => {
    assert.equal(formatPaiseCompact(9600), "₹96");
    assert.equal(formatPaiseCompact(9650), "₹96.5");
    assert.equal(formatPaiseCompact(9655), "₹96.55");
    assert.equal(formatPaiseCompact(undefined), "—");
  });
});

describe("parseDecimalToScaled", () => {
  it("scales decimals without floating point error", () => {
    assert.equal(parseDecimalToScaled("25", 6), 25_000_000);
    assert.equal(parseDecimalToScaled("1.5", 6), 1_500_000);
    assert.equal(parseDecimalToScaled("0.001", 3), 1);
    assert.equal(parseDecimalToScaled(".5", 3), 500);
    assert.equal(parseDecimalToScaled("1,000", 3), 1_000_000);
    assert.equal(parseDecimalToScaled("0.000001", 6), 1);
  });

  it("rejects too many decimals, negatives and junk", () => {
    assert.equal(parseDecimalToScaled("1.2345", 3), null);
    assert.equal(parseDecimalToScaled("1.0000001", 6), null);
    assert.equal(parseDecimalToScaled("-1", 3), null);
    assert.equal(parseDecimalToScaled("", 3), null);
    assert.equal(parseDecimalToScaled("1.2.3", 3), null);
    assert.equal(parseDecimalToScaled(null, 3), null);
  });

  it("round-trips with formatScaled", () => {
    assert.equal(formatScaled(25_000_000, 6), "25");
    assert.equal(formatScaled(500_000, 6), "0.5");
    assert.equal(formatScaled(1_250_000, 6), "1.25");
    assert.equal(formatScaled(0, 6), "0");
    assert.equal(formatScaled(1500, 3), "1.5");
    assert.equal(formatQuantityE3(1500), "1.5");
    assert.equal(formatQuantityE3(250), "0.25");
  });
});

describe("derivePriceMinor", () => {
  it("multiplies base price by the conversion factor (E6)", () => {
    // ₹105 per kg × 25 kg = ₹2625 per bag
    assert.equal(derivePriceMinor(10500, 25_000_000), 262500);
    // ₹99 per kg × 25 kg = ₹2475
    assert.equal(derivePriceMinor(9900, 25_000_000), 247500);
    // ₹45 per kg × 10 kg = ₹450
    assert.equal(derivePriceMinor(4500, 10_000_000), 45000);
  });

  it("rounds half-up to whole paise", () => {
    // 1 paise × 0.5 = 0.5 paise -> 1
    assert.equal(derivePriceMinor(1, 500_000), 1);
    // 1 paise × 0.499999 = 0.499999 paise -> 0
    assert.equal(derivePriceMinor(1, 499_999), 0);
    // ₹99.99 × 0.5 = ₹49.995 -> ₹50.00
    assert.equal(derivePriceMinor(9999, 500_000), 5000);
    // ₹99.99 × 25 = ₹2499.75
    assert.equal(derivePriceMinor(9999, 25_000_000), 249975);
  });

  it("stays exact for large price × factor products", () => {
    // ₹99,99,999.99 × 1000 = ₹999,99,99,990.00 (exceeds 2^53 in intermediate paise if done as float naively)
    assert.equal(derivePriceMinor(999_999_999, 1_000_000_000), 999_999_999_000);
  });
});

describe("multiplyQty", () => {
  it("multiplies price by decimal quantity (E3) and rounds half-up", () => {
    assert.equal(multiplyQty(10000, 1500), 15000); // ₹100 × 1.5 = ₹150
    assert.equal(multiplyQty(10000, 1000), 10000);
    assert.equal(multiplyQty(333, 1500), 500); // 4.995 -> 5.00
    assert.equal(multiplyQty(10000, 0), 0);
  });
});
