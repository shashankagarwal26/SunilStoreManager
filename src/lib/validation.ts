import { z } from "zod";
import { isValidDateStr } from "./dates";
import {
  MAX_FACTOR_E6,
  MAX_PRICE_MINOR,
  parseDecimalToScaled,
  parseRupeesToPaise,
} from "./money";
import { normalizeEmail, normalizeMobile } from "./text";

/** Shared password policy for creating users and changing passwords. */
export function passwordProblem(password: string): string | null {
  if (password.length < 8) return "Password must be at least 8 characters.";
  if (password.length > 72) return "Password must be 72 characters or fewer.";
  if (!/[A-Za-z]/.test(password) || !/\d/.test(password)) {
    return "Password must include at least one letter and one number.";
  }
  return null;
}

const optionalText = (max: number) =>
  z.string().trim().max(max, `Please keep this under ${max} characters.`);

const emailField = z
  .string()
  .trim()
  .min(1, "Email is required.")
  .max(120, "Email is too long.")
  .refine((v) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v), "Enter a valid email address.")
  .transform(normalizeEmail);

const passwordField = z
  .string()
  .min(1, "Password is required.")
  .superRefine((value, ctx) => {
    const problem = passwordProblem(value);
    if (problem) ctx.addIssue({ code: "custom", message: problem });
  });

type MoneyOptions = { required?: boolean; allowZero?: boolean };

/** Form field holding rupees; transforms to integer paise (null when blank). */
function moneyField(label: string, opts: MoneyOptions = {}) {
  const { required = false, allowZero = false } = opts;
  return z
    .string()
    .trim()
    .superRefine((value, ctx) => {
      if (value === "") {
        if (required) ctx.addIssue({ code: "custom", message: `${label} is required.` });
        return;
      }
      const parsed = parseRupeesToPaise(value);
      if (parsed === null) {
        ctx.addIssue({
          code: "custom",
          message: `${label}: enter a valid amount, e.g. 96 or 96.50.`,
        });
        return;
      }
      if (parsed > MAX_PRICE_MINOR) {
        ctx.addIssue({
          code: "custom",
          message: `${label} cannot be more than ₹1,00,00,000.`,
        });
        return;
      }
      if (!allowZero && parsed <= 0) {
        ctx.addIssue({ code: "custom", message: `${label} must be greater than 0.` });
      }
    })
    .transform((value) => (value === "" ? null : parseRupeesToPaise(value)));
}

type ScaledOptions = {
  required?: boolean;
  minInclusive: number;
  maxInclusive: number;
  example?: string;
};

/** Form field holding a decimal number; transforms to an integer scaled by 10^decimals. */
function scaledField(label: string, decimals: number, opts: ScaledOptions) {
  const { required = false, minInclusive, maxInclusive, example } = opts;
  return z
    .string()
    .trim()
    .superRefine((value, ctx) => {
      if (value === "") {
        if (required) ctx.addIssue({ code: "custom", message: `${label} is required.` });
        return;
      }
      const parsed = parseDecimalToScaled(value, decimals);
      if (parsed === null) {
        ctx.addIssue({
          code: "custom",
          message: `${label}: enter a valid number${example ? ` (e.g. ${example})` : ""} with up to ${decimals} decimals.`,
        });
        return;
      }
      if (parsed < minInclusive) {
        ctx.addIssue({ code: "custom", message: `${label} is too small.` });
        return;
      }
      if (parsed > maxInclusive) {
        ctx.addIssue({ code: "custom", message: `${label} is too large.` });
      }
    })
    .transform((value) => (value === "" ? null : parseDecimalToScaled(value, decimals)));
}

// ---------------------------------------------------------------------------
// Auth & users
// ---------------------------------------------------------------------------

export const LoginRawSchema = z.object({
  email: z.string().trim().min(1, "Email is required.").max(120, "Email is too long."),
  password: z.string().min(1, "Password is required.").max(200, "Password is too long."),
  next: optionalText(300).optional().default(""),
});

export const UserCreateRawSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Name is required (at least 2 characters).")
    .max(80, "Name is too long."),
  email: emailField,
  password: passwordField,
  role: z.enum(["owner", "operator"], { error: "Select a role." }),
});

export const ResetPasswordRawSchema = z.object({
  userId: z.string().trim().min(8, "User is missing."),
  newPassword: passwordField,
});

export const ChangePasswordRawSchema = z
  .object({
    currentPassword: z.string().min(1, "Current password is required."),
    newPassword: passwordField,
    confirmPassword: z.string().min(1, "Confirm your new password."),
  })
  .superRefine((value, ctx) => {
    if (value.newPassword !== value.confirmPassword) {
      ctx.addIssue({
        code: "custom",
        path: ["confirmPassword"],
        message: "New password and confirmation do not match.",
      });
    }
  });

// ---------------------------------------------------------------------------
// Products
// ---------------------------------------------------------------------------

export const ProductRawSchema = z.object({
  id: optionalText(64),
  nameHinglish: z
    .string()
    .trim()
    .min(2, "Hinglish name is required (at least 2 characters).")
    .max(120, "Hinglish name can be at most 120 characters."),
  nameHindi: optionalText(120),
  nameEnglish: optionalText(120),
  code: z
    .string()
    .trim()
    .max(24, "Code can be at most 24 characters.")
    .refine(
      (v) => v === "" || /^[A-Za-z0-9][A-Za-z0-9_/-]*$/.test(v),
      "Code may use letters, numbers, - _ / only (no spaces).",
    ),
  categoryId: z.string().trim().regex(/^\d+$/, "Select a category."),
  brand: optionalText(80),
  baseUnitId: z.string().trim().regex(/^\d+$/, "Select a base unit."),
  purchasePrice: moneyField("Purchase price", { required: true, allowZero: true }),
  defaultPrice: moneyField("Default price", { required: true }),
  wholesalePrice: moneyField("Wholesale price"),
  retailPrice: moneyField("Retail price"),
  minStock: scaledField("Minimum stock", 3, {
    minInclusive: 0,
    maxInclusive: 1_000_000_000_000,
    example: "5 or 2.5",
  }),
  aliases: z.string().max(4000, "Aliases list is too long."),
  extraUnits: z.string().max(30000, "Too many unit rows.").optional().default("[]"),
});

export type ProductRaw = z.infer<typeof ProductRawSchema>;

export const ExtraUnitRawSchema = z.object({
  unitId: z.string().trim().regex(/^\d+$/, "Select a unit."),
  factor: scaledField("1 unit = how many base units", 6, {
    required: true,
    minInclusive: 1,
    maxInclusive: MAX_FACTOR_E6,
    example: "25 or 0.5",
  }),
  defaultPrice: moneyField("Unit default price", { required: true }),
  wholesalePrice: moneyField("Unit wholesale price"),
  retailPrice: moneyField("Unit retail price"),
  allowDecimal: z.boolean().optional().default(false),
});

export type CleanExtraUnitInput = {
  unitId: number;
  factorE6: number;
  defaultPriceMinor: number;
  wholesalePriceMinor: number | null;
  retailPriceMinor: number | null;
  allowDecimal: boolean;
};

/** Parses and validates the JSON payload from the product form's unit editor. */
export function parseExtraUnitsJson(raw: string): {
  units: CleanExtraUnitInput[];
  errors: Record<string, string>;
} {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw || "[]");
  } catch {
    return { units: [], errors: { extraUnits: "Unit rows are malformed. Please re-enter them." } };
  }
  if (!Array.isArray(parsed)) {
    return { units: [], errors: { extraUnits: "Unit rows are malformed. Please re-enter them." } };
  }

  const errors: Record<string, string> = {};
  const units: CleanExtraUnitInput[] = [];

  parsed.forEach((row, index) => {
    const result = ExtraUnitRawSchema.safeParse(row);
    if (!result.success) {
      for (const [key, message] of Object.entries(issuesToFieldErrors(result.error))) {
        errors[`extraUnits.${index}.${key}`] = message;
      }
      return;
    }
    const data = result.data;
    units.push({
      unitId: Number(data.unitId),
      factorE6: data.factor as number,
      defaultPriceMinor: data.defaultPrice as number,
      wholesalePriceMinor: data.wholesalePrice,
      retailPriceMinor: data.retailPrice,
      allowDecimal: data.allowDecimal,
    });
  });

  return { units, errors };
}

// ---------------------------------------------------------------------------
// Customers
// ---------------------------------------------------------------------------

export const CustomerRawSchema = z.object({
  id: optionalText(64),
  name: z
    .string()
    .trim()
    .min(2, "Customer name is required (at least 2 characters).")
    .max(120, "Customer name can be at most 120 characters."),
  mobile: z
    .string()
    .trim()
    .superRefine((value, ctx) => {
      if (!normalizeMobile(value)) {
        ctx.addIssue({ code: "custom", message: "Enter a valid 10-digit Indian mobile number." });
      }
    })
    .transform((value) => normalizeMobile(value) ?? ""),
  address: optionalText(300),
  category: z.enum(["retail", "wholesale", "hotel", "restaurant", "caterer", "other"], {
    error: "Select a customer category.",
  }),
  priceTier: z.enum(["default", "retail", "wholesale"], {
    error: "Select a price tier.",
  }),
  openingBalance: moneyField("Opening balance", { allowZero: true }),
  creditLimit: moneyField("Credit limit", { allowZero: true }),
  paymentTermsDays: z
    .string()
    .trim()
    .regex(/^\d{1,3}$/, "Payment terms must be 0–365 days.")
    .transform(Number)
    .refine((n) => n >= 0 && n <= 365, "Payment terms must be 0–365 days."),
});

export type CustomerRaw = z.infer<typeof CustomerRawSchema>;

// ---------------------------------------------------------------------------
// Customer-specific prices
// ---------------------------------------------------------------------------

export const CustomerPriceRawSchema = z.object({
  customerId: z.string().trim().min(8, "Customer is missing."),
  productId: z.string().trim().min(8, "Select a product."),
  unitId: z.string().trim().regex(/^\d+$/, "Select a unit."),
  price: moneyField("Rate", { required: true }),
  effectiveFrom: z
    .string()
    .trim()
    .refine(isValidDateStr, "Enter a valid effective date (YYYY-MM-DD)."),
  note: optionalText(200),
});

export type CustomerPriceRaw = z.infer<typeof CustomerPriceRawSchema>;

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/** Flattens Zod issues to `{ "field.path": "message" }` for form state. */
export function issuesToFieldErrors(error: z.ZodError): Record<string, string> {
  const out: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = issue.path.length ? issue.path.map(String).join(".") : "_form";
    if (!out[key]) out[key] = issue.message;
  }
  return out;
}
