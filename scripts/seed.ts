/**
 * Seeds Sunil Store Manager.
 *
 *   npm run db:seed     -> reference data + users + demo data (idempotent)
 *   npm run db:reset    -> deletes the local SQLite file, re-creates and seeds
 *
 * Users are read from SEED_* environment variables (see .env.example).
 * Demo data is only inserted when the database has no products/customers yet.
 * Safe: never overwrites an existing database unless --reset is passed.
 */
import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { openDatabase, resolveDatabasePath } from "../src/lib/db/index";
import { hashPassword } from "../src/lib/auth/password";
import { addDaysToDateStr, todayIST } from "../src/lib/dates";
import { parseDecimalToScaled, parseRupeesToPaise } from "../src/lib/money";
import { writeAudit, type AuditActor } from "../src/lib/services/audit";
import { createProduct, setProductActive } from "../src/lib/services/products";
import { createCustomer, setCustomerActive } from "../src/lib/services/customers";
import { upsertCustomerPrice } from "../src/lib/services/prices";
import type { CleanExtraUnitInput } from "../src/lib/validation";
import type { CustomerCategory, PriceTier, Role } from "../src/lib/types";

// ---------------------------------------------------------------------------
// Environment
// ---------------------------------------------------------------------------

function loadEnvFile(filePath: string): void {
  if (!fs.existsSync(filePath)) return;
  const content = fs.readFileSync(filePath, "utf8");
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const eq = line.indexOf("=");
    if (eq <= 0) continue;
    const key = line.slice(0, eq).trim();
    let value = line.slice(eq + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (process.env[key] === undefined) process.env[key] = value;
  }
}

const projectRoot = process.cwd();
loadEnvFile(path.join(projectRoot, ".env.local"));
loadEnvFile(path.join(projectRoot, ".env"));

const reset = process.argv.includes("--reset");
if (reset) {
  const target = resolveDatabasePath(process.env.DATABASE_PATH ?? "./data/sunil-store.db");
  if (target !== ":memory:") {
    for (const suffix of ["", "-wal", "-shm"]) {
      const file = `${target}${suffix}`;
      if (fs.existsSync(file)) fs.rmSync(file);
    }
    console.log(`Removed existing database at ${target}`);
  }
}

const db = openDatabase();
const nowIso = new Date().toISOString();
const today = todayIST();

// ---------------------------------------------------------------------------
// Small helpers
// ---------------------------------------------------------------------------

function rupees(value: string): number {
  const parsed = parseRupeesToPaise(value);
  if (parsed === null) throw new Error(`Invalid rupee amount in seed data: ${value}`);
  return parsed;
}

function scaled(value: string, decimals: number): number {
  const parsed = parseDecimalToScaled(value, decimals);
  if (parsed === null) throw new Error(`Invalid decimal in seed data: ${value}`);
  return parsed;
}

// ---------------------------------------------------------------------------
// Reference data: units & categories
// ---------------------------------------------------------------------------

const UNITS = [
  { code: "KG", nameHinglish: "kilo", nameHindi: "किलो", allowDecimal: true },
  { code: "G", nameHinglish: "gram", nameHindi: "ग्राम", allowDecimal: true },
  { code: "L", nameHinglish: "litre", nameHindi: "लीटर", allowDecimal: true },
  { code: "ML", nameHinglish: "ml", nameHindi: "मिलीलीटर", allowDecimal: true },
  { code: "PC", nameHinglish: "piece", nameHindi: "पीस", allowDecimal: false },
  { code: "PACKET", nameHinglish: "packet", nameHindi: "पैकेट", allowDecimal: false },
  { code: "BAG", nameHinglish: "bori", nameHindi: "बोरी", allowDecimal: false },
  { code: "BOX", nameHinglish: "dibba", nameHindi: "डिब्बा", allowDecimal: false },
  { code: "BOTTLE", nameHinglish: "bottle", nameHindi: "बोतल", allowDecimal: false },
  { code: "TIN", nameHinglish: "tin", nameHindi: "टिन", allowDecimal: false },
  { code: "DOZEN", nameHinglish: "darjan", nameHindi: "दर्जन", allowDecimal: false },
  { code: "POUCH", nameHinglish: "pouch", nameHindi: "पाउच", allowDecimal: false },
  { code: "JAR", nameHinglish: "jar", nameHindi: "जार", allowDecimal: false },
] as const;

const CATEGORIES = [
  { slug: "atta-chawal-dal", name: "Atta, Chawal & Dal" },
  { slug: "tel-ghee", name: "Tel & Ghee" },
  { slug: "masala-namak", name: "Masala & Namak" },
  { slug: "chini-chai-beverages", name: "Chini, Chai & Beverages" },
  { slug: "biscuit-snacks", name: "Biscuit & Snacks" },
  { slug: "dairy-bakery", name: "Dairy & Bakery" },
  { slug: "soap-cleaning", name: "Soap & Cleaning" },
  { slug: "personal-care", name: "Personal Care" },
] as const;

const upsertUnit = db.prepare(
  `INSERT INTO units (code, name_hinglish, name_hindi, allow_decimal_default, created_at)
   VALUES (?, ?, ?, ?, ?)
   ON CONFLICT(code) DO UPDATE SET
     name_hinglish = excluded.name_hinglish,
     name_hindi = excluded.name_hindi,
     allow_decimal_default = excluded.allow_decimal_default`,
);
for (const unit of UNITS) {
  upsertUnit.run(unit.code, unit.nameHinglish, unit.nameHindi, unit.allowDecimal ? 1 : 0, nowIso);
}

const upsertCategory = db.prepare(
  `INSERT INTO categories (name, slug, created_at) VALUES (?, ?, ?)
   ON CONFLICT(slug) DO UPDATE SET name = excluded.name`,
);
for (const category of CATEGORIES) {
  upsertCategory.run(category.name, category.slug, nowIso);
}

const unitIdByCode = new Map(
  (db.prepare("SELECT id, code FROM units").all() as Array<{ id: number; code: string }>).map((u) => [
    u.code,
    u.id,
  ]),
);
const categoryIdBySlug = new Map(
  (db.prepare("SELECT id, slug FROM categories").all() as Array<{ id: number; slug: string }>).map(
    (c) => [c.slug, c.id],
  ),
);

function unitId(code: string): number {
  const id = unitIdByCode.get(code);
  if (!id) throw new Error(`Unknown unit code in seed data: ${code}`);
  return id;
}

function categoryId(slug: string): number {
  const id = categoryIdBySlug.get(slug);
  if (!id) throw new Error(`Unknown category slug in seed data: ${slug}`);
  return id;
}

// ---------------------------------------------------------------------------
// Users
// ---------------------------------------------------------------------------

function envOr(key: string, fallback: string): string {
  const value = process.env[key];
  return value && value.trim() ? value.trim() : fallback;
}

type SeedUser = { name: string; email: string; password: string; role: Role };

const seedUsers: SeedUser[] = [
  {
    name: envOr("SEED_OWNER_NAME", "Father"),
    email: envOr("SEED_OWNER_EMAIL", "owner@sunilstore.test").toLowerCase(),
    password: envOr("SEED_OWNER_PASSWORD", "Owner@12345"),
    role: "owner",
  },
  {
    name: envOr("SEED_OPERATOR_NAME", "Somesh"),
    email: envOr("SEED_OPERATOR_EMAIL", "somesh@sunilstore.test").toLowerCase(),
    password: envOr("SEED_OPERATOR_PASSWORD", "Somesh@12345"),
    role: "operator",
  },
];

const createdUsers: string[] = [];
const insertUser = db.prepare(
  `INSERT INTO users (id, name, email, password_hash, role, is_active, failed_login_attempts, locked_until, last_login_at, created_at, updated_at)
   VALUES (?, ?, ?, ?, ?, 1, 0, NULL, NULL, ?, ?)`,
);
for (const user of seedUsers) {
  const existing = db.prepare("SELECT id FROM users WHERE email = ?").get(user.email) as
    | { id: string }
    | undefined;
  if (!existing) {
    insertUser.run(randomUUID(), user.name, user.email, hashPassword(user.password), user.role, nowIso, nowIso);
    createdUsers.push(`${user.name} <${user.email}> (${user.role})`);
  }
}

const ownerRow = db
  .prepare("SELECT id, name, role FROM users WHERE email = ?")
  .get(seedUsers[0].email) as { id: string; name: string; role: Role };
const actor: AuditActor = { id: ownerRow.id, name: ownerRow.name, role: ownerRow.role };

// ---------------------------------------------------------------------------
// Demo masters
// ---------------------------------------------------------------------------

type DemoExtraUnit = {
  unit: string;
  factor: string;
  defaultPrice: string;
  wholesalePrice?: string;
  retailPrice?: string;
  allowDecimal?: boolean;
};

type DemoProduct = {
  code: string;
  nameHinglish: string;
  nameHindi: string;
  nameEnglish: string;
  category: string;
  brand?: string;
  baseUnit: string;
  purchase: string;
  defaultPrice: string;
  wholesalePrice?: string;
  retailPrice?: string;
  minStock: string;
  aliases: string[];
  extraUnits?: DemoExtraUnit[];
  isActive?: boolean;
};

type DemoCustomer = {
  name: string;
  mobile: string;
  address: string;
  category: CustomerCategory;
  priceTier: PriceTier;
  openingBalance: string;
  creditLimit?: string;
  paymentTermsDays: number;
  isActive?: boolean;
};

const DEMO_PRODUCTS: DemoProduct[] = [
  {
    code: "RICE-BAS-IG",
    nameHinglish: "India Gate Basmati Chawal (Classic)",
    nameHindi: "इंडिया गेट बासमती चावल (क्लासिक)",
    nameEnglish: "India Gate Classic Basmati Rice",
    category: "atta-chawal-dal",
    brand: "India Gate",
    baseUnit: "KG",
    purchase: "92",
    defaultPrice: "105",
    wholesalePrice: "99",
    retailPrice: "108",
    minStock: "25",
    aliases: ["Basmati Chawal", "बासमती चावल", "Basmati Rice"],
    extraUnits: [
      { unit: "BAG", factor: "25", defaultPrice: "2500", wholesalePrice: "2425", retailPrice: "2600", allowDecimal: false },
    ],
  },
  {
    code: "ATTA-AASH",
    nameHinglish: "Aashirvaad Chakki Atta",
    nameHindi: "आशीर्वाद चक्की आटा",
    nameEnglish: "Aashirvaad Whole Wheat Atta",
    category: "atta-chawal-dal",
    brand: "Aashirvaad",
    baseUnit: "KG",
    purchase: "38",
    defaultPrice: "45",
    wholesalePrice: "41",
    retailPrice: "46",
    minStock: "50",
    aliases: ["Atta", "Aata", "आटा", "Chakki Atta"],
    extraUnits: [
      { unit: "BAG", factor: "10", defaultPrice: "450", wholesalePrice: "415", retailPrice: "465", allowDecimal: false },
    ],
  },
  {
    code: "DAL-TOOR",
    nameHinglish: "Tilhari Toor Dal",
    nameHindi: "तिलहरी तूर दाल",
    nameEnglish: "Tilhari Toor Dal",
    category: "atta-chawal-dal",
    baseUnit: "KG",
    purchase: "128",
    defaultPrice: "145",
    wholesalePrice: "136",
    retailPrice: "148",
    minStock: "20",
    aliases: ["Toor Dal", "Arhar Dal", "Tur Dal", "तूर दाल", "अरहर दाल"],
  },
  {
    code: "DAL-CHANA",
    nameHinglish: "Chana Dal",
    nameHindi: "चना दाल",
    nameEnglish: "Bengal Gram Split",
    category: "atta-chawal-dal",
    baseUnit: "KG",
    purchase: "82",
    defaultPrice: "95",
    wholesalePrice: "88",
    retailPrice: "98",
    minStock: "15",
    aliases: ["Chana Dal", "चना दाल"],
  },
  {
    code: "DAL-MOONG",
    nameHinglish: "Dhuli Moong Dal",
    nameHindi: "धुली मूंग दाल",
    nameEnglish: "Washed Moong Dal",
    category: "atta-chawal-dal",
    baseUnit: "KG",
    purchase: "118",
    defaultPrice: "132",
    wholesalePrice: "124",
    retailPrice: "135",
    minStock: "15",
    aliases: ["Moong Dal", "मूंग दाल"],
  },
  {
    code: "DAL-BESAN",
    nameHinglish: "Besan",
    nameHindi: "बेसन",
    nameEnglish: "Gram Flour",
    category: "atta-chawal-dal",
    baseUnit: "KG",
    purchase: "95",
    defaultPrice: "110",
    wholesalePrice: "102",
    retailPrice: "115",
    minStock: "10",
    aliases: ["Besan", "Gram Flour", "बेसन"],
  },
  {
    code: "OIL-SUNFL",
    nameHinglish: "Fortune Sunflower Refined Oil",
    nameHindi: "फॉर्च्यून सूरजमुखी रिफाइंड तेल",
    nameEnglish: "Fortune Sunflower Refined Oil",
    category: "tel-ghee",
    brand: "Fortune",
    baseUnit: "L",
    purchase: "125",
    defaultPrice: "145",
    wholesalePrice: "134",
    retailPrice: "148",
    minStock: "15",
    aliases: ["Refined Tel", "Sunflower Oil", "सूरजमुखी तेल", "तेल"],
    extraUnits: [
      { unit: "BOTTLE", factor: "1", defaultPrice: "150", wholesalePrice: "140", retailPrice: "152", allowDecimal: false },
    ],
  },
  {
    code: "OIL-MUSTARD",
    nameHinglish: "Fortune Kachi Ghani Mustard Oil",
    nameHindi: "फॉर्च्यून कच्ची घानी सरसों तेल",
    nameEnglish: "Fortune Kachi Ghani Mustard Oil",
    category: "tel-ghee",
    brand: "Fortune",
    baseUnit: "L",
    purchase: "142",
    defaultPrice: "165",
    wholesalePrice: "150",
    retailPrice: "168",
    minStock: "15",
    aliases: ["Mustard Oil", "Sarson Tel", "सरसों का तेल"],
    extraUnits: [
      { unit: "BOTTLE", factor: "1", defaultPrice: "170", wholesalePrice: "155", retailPrice: "172", allowDecimal: false },
    ],
  },
  {
    code: "GHEE-AMUL",
    nameHinglish: "Amul Pure Ghee (1L Tin)",
    nameHindi: "अमूल प्योर घी (1 लीटर टिन)",
    nameEnglish: "Amul Pure Cow Ghee 1L",
    category: "tel-ghee",
    brand: "Amul",
    baseUnit: "PC",
    purchase: "575",
    defaultPrice: "620",
    wholesalePrice: "595",
    retailPrice: "630",
    minStock: "6",
    aliases: ["Amul Ghee", "Desi Ghee", "घी"],
  },
  {
    code: "CHINI",
    nameHinglish: "Chini (Sugar)",
    nameHindi: "चीनी",
    nameEnglish: "Sugar",
    category: "chini-chai-beverages",
    baseUnit: "KG",
    purchase: "42",
    defaultPrice: "48",
    wholesalePrice: "45",
    retailPrice: "50",
    minStock: "25",
    aliases: ["Sugar", "Chini", "चीनी"],
    extraUnits: [
      { unit: "BAG", factor: "50", defaultPrice: "2300", wholesalePrice: "2200", retailPrice: "2400", allowDecimal: false },
    ],
  },
  {
    code: "SALT-TATA",
    nameHinglish: "Tata Namak (Iodised)",
    nameHindi: "टाटा आयोडाइज्ड नमक",
    nameEnglish: "Tata Salt Iodised",
    category: "masala-namak",
    brand: "Tata",
    baseUnit: "KG",
    purchase: "22",
    defaultPrice: "28",
    wholesalePrice: "24.5",
    retailPrice: "29",
    minStock: "10",
    aliases: ["Tata Salt", "Namak", "नमक"],
    extraUnits: [
      { unit: "PACKET", factor: "1", defaultPrice: "28", wholesalePrice: "25", retailPrice: "30", allowDecimal: false },
    ],
  },
  {
    code: "MASALA-DEGGI",
    nameHinglish: "MDH Deggi Mirch",
    nameHindi: "एमडीएच देग्गी मिर्च",
    nameEnglish: "MDH Deggi Mirch Powder",
    category: "masala-namak",
    brand: "MDH",
    baseUnit: "PC",
    purchase: "82",
    defaultPrice: "95",
    wholesalePrice: "88",
    retailPrice: "98",
    minStock: "6",
    aliases: ["Deggi Mirch", "Lal Mirch", "लाल मिर्च"],
  },
  {
    code: "MASALA-GARAM",
    nameHinglish: "Everest Garam Masala",
    nameHindi: "एवरेस्ट गरम मसाला",
    nameEnglish: "Everest Garam Masala",
    category: "masala-namak",
    brand: "Everest",
    baseUnit: "PC",
    purchase: "75",
    defaultPrice: "88",
    wholesalePrice: "80",
    retailPrice: "90",
    minStock: "6",
    aliases: ["Garam Masala", "गरम मसाला"],
  },
  {
    code: "HALDI-TATA",
    nameHinglish: "Tata Sampann Haldi Powder",
    nameHindi: "टाटा संपन्न हल्दी पाउडर",
    nameEnglish: "Tata Sampann Turmeric Powder",
    category: "masala-namak",
    brand: "Tata Sampann",
    baseUnit: "PC",
    purchase: "52",
    defaultPrice: "62",
    wholesalePrice: "55",
    retailPrice: "65",
    minStock: "6",
    aliases: ["Haldi", "Turmeric", "हल्दी"],
  },
  {
    code: "TEA-TATA-GOLD",
    nameHinglish: "Tata Tea Gold (500g)",
    nameHindi: "टाटा टी गोल्ड (500 ग्राम)",
    nameEnglish: "Tata Tea Gold 500g",
    category: "chini-chai-beverages",
    brand: "Tata Tea",
    baseUnit: "PACKET",
    purchase: "260",
    defaultPrice: "290",
    wholesalePrice: "268",
    retailPrice: "298",
    minStock: "10",
    aliases: ["Chai Patti", "Tea", "चाय पत्ती"],
  },
  {
    code: "BISC-PARLEG",
    nameHinglish: "Parle-G Gold Biscuit",
    nameHindi: "पारले-जी गोल्ड बिस्किट",
    nameEnglish: "Parle-G Gold Biscuits",
    category: "biscuit-snacks",
    brand: "Parle",
    baseUnit: "PC",
    purchase: "9",
    defaultPrice: "10",
    wholesalePrice: "9.3",
    retailPrice: "10",
    minStock: "24",
    aliases: ["Parle G", "Biscuit", "बिस्किट"],
    extraUnits: [
      { unit: "BOX", factor: "24", defaultPrice: "228", wholesalePrice: "220", retailPrice: "240", allowDecimal: false },
    ],
  },
  {
    code: "BISC-GOODDAY",
    nameHinglish: "Britannia Good Day Cashew (200g)",
    nameHindi: "ब्रिटानिया गुड डे काजू (200 ग्राम)",
    nameEnglish: "Britannia Good Day Cashew Cookies",
    category: "biscuit-snacks",
    brand: "Britannia",
    baseUnit: "PACKET",
    purchase: "36",
    defaultPrice: "40",
    wholesalePrice: "37.5",
    retailPrice: "40",
    minStock: "10",
    aliases: ["Good Day", "Kaju Biscuit", "गुड डे"],
  },
  {
    code: "MILK-AMUL-TAAZA",
    nameHinglish: "Amul Taaza Toned Milk (500ml)",
    nameHindi: "अमूल ताजा टोंड दूध (500 मिली)",
    nameEnglish: "Amul Taaza Toned Milk 500ml",
    category: "dairy-bakery",
    brand: "Amul",
    baseUnit: "PACKET",
    purchase: "24",
    defaultPrice: "26",
    wholesalePrice: "25",
    retailPrice: "27",
    minStock: "12",
    aliases: ["Doodh", "Milk", "दूध"],
  },
  {
    code: "BUTTER-AMUL",
    nameHinglish: "Amul Butter (500g)",
    nameHindi: "अमूल मक्खन (500 ग्राम)",
    nameEnglish: "Amul Butter 500g",
    category: "dairy-bakery",
    brand: "Amul",
    baseUnit: "PC",
    purchase: "270",
    defaultPrice: "285",
    wholesalePrice: "275",
    retailPrice: "295",
    minStock: "4",
    aliases: ["Makhan", "Butter", "मक्खन"],
  },
  {
    code: "DETERGENT-SURF",
    nameHinglish: "Surf Excel Easy Wash Detergent Powder (1kg)",
    nameHindi: "सर्फ एक्सेल ईज़ी वॉश डिटर्जेंट पाउडर (1 किलो)",
    nameEnglish: "Surf Excel Easy Wash 1kg",
    category: "soap-cleaning",
    brand: "Surf Excel",
    baseUnit: "PACKET",
    purchase: "110",
    defaultPrice: "125",
    wholesalePrice: "116",
    retailPrice: "130",
    minStock: "8",
    aliases: ["Surf", "Washing Powder", "कपड़े धोने का पाउडर"],
  },
  {
    code: "SOAP-LIFEBUOY",
    nameHinglish: "Lifebuoy Soap (125g)",
    nameHindi: "लाइफबॉय साबुन (125 ग्राम)",
    nameEnglish: "Lifebuoy Bathing Bar 125g",
    category: "personal-care",
    brand: "Lifebuoy",
    baseUnit: "PC",
    purchase: "40",
    defaultPrice: "45",
    wholesalePrice: "41",
    retailPrice: "45",
    minStock: "24",
    aliases: ["Sabun", "Soap", "साबुन"],
    extraUnits: [
      { unit: "DOZEN", factor: "12", defaultPrice: "480", wholesalePrice: "480", retailPrice: "540", allowDecimal: false },
    ],
  },
  {
    code: "TOOTHPASTE-COLGATE",
    nameHinglish: "Colgate Strong Teeth Toothpaste (100g)",
    nameHindi: "कोलगेट स्ट्रॉन्ग टीथ टूथपेस्ट (100 ग्राम)",
    nameEnglish: "Colgate Strong Teeth 100g",
    category: "personal-care",
    brand: "Colgate",
    baseUnit: "PC",
    purchase: "52",
    defaultPrice: "60",
    wholesalePrice: "55",
    retailPrice: "62",
    minStock: "12",
    aliases: ["Toothpaste", "Manjan", "टूथपेस्ट"],
  },
  {
    code: "OIL-PARACHUTE",
    nameHinglish: "Parachute Coconut Oil (200ml)",
    nameHindi: "पैराशूट नारियल तेल (200 मिली)",
    nameEnglish: "Parachute Coconut Oil 200ml",
    category: "personal-care",
    brand: "Parachute",
    baseUnit: "PC",
    purchase: "100",
    defaultPrice: "115",
    wholesalePrice: "105",
    retailPrice: "120",
    minStock: "6",
    aliases: ["Nariyal Tel", "Coconut Oil", "नारियल तेल"],
    isActive: false,
  },
];

const DEMO_CUSTOMERS: DemoCustomer[] = [
  {
    name: "Ramesh Kirana Store",
    mobile: "9876543210",
    address: "Sipri Bazar, Jhansi",
    category: "wholesale",
    priceTier: "wholesale",
    openingBalance: "12500",
    creditLimit: "50000",
    paymentTermsDays: 30,
  },
  {
    name: "Gupta General Store",
    mobile: "9456123078",
    address: "Sadar Bazar, Jhansi",
    category: "retail",
    priceTier: "retail",
    openingBalance: "0",
    creditLimit: "10000",
    paymentTermsDays: 15,
  },
  {
    name: "Hotel Rajmahal",
    mobile: "9415987654",
    address: "Elite Chauraha, Jhansi",
    category: "hotel",
    priceTier: "wholesale",
    openingBalance: "8500",
    creditLimit: "100000",
    paymentTermsDays: 30,
  },
  {
    name: "Annapurna Restaurant",
    mobile: "9300554321",
    address: "Civil Lines, Jhansi",
    category: "restaurant",
    priceTier: "wholesale",
    openingBalance: "3200",
    creditLimit: "50000",
    paymentTermsDays: 21,
  },
  {
    name: "Sharma Caterers",
    mobile: "9897123456",
    address: "Gwalior Road, Jhansi",
    category: "caterer",
    priceTier: "wholesale",
    openingBalance: "0",
    paymentTermsDays: 15,
  },
  {
    name: "Sunita Devi",
    mobile: "9755001122",
    address: "Hansari, Jhansi",
    category: "other",
    priceTier: "retail",
    openingBalance: "450",
    paymentTermsDays: 0,
  },
  {
    name: "Bundelkhand Dairy & Bakery",
    mobile: "9000112233",
    address: "Jhokan Bagh, Jhansi",
    category: "retail",
    priceTier: "retail",
    openingBalance: "0",
    paymentTermsDays: 0,
    isActive: false,
  },
];

type DemoPrice = {
  customerMobile: string;
  productCode: string;
  unitCode: string;
  price: string;
  note: string;
  /** Days from today for the effective date (default 0 = today). */
  startOffsetDays?: number;
};

const DEMO_PRICES: DemoPrice[] = [
  {
    customerMobile: "9876543210",
    productCode: "RICE-BAS-IG",
    unitCode: "BAG",
    price: "2380",
    note: "Monthly wholesale contract rate",
  },
  {
    customerMobile: "9876543210",
    productCode: "CHINI",
    unitCode: "BAG",
    price: "2180",
    note: "Bulk sugar rate for kirana counter",
  },
  {
    customerMobile: "9415987654",
    productCode: "RICE-BAS-IG",
    unitCode: "KG",
    price: "98",
    note: "Hotel kitchen contract rate (bori rate derived)",
  },
  {
    customerMobile: "9415987654",
    productCode: "BUTTER-AMUL",
    unitCode: "PC",
    price: "278",
    note: "Fixed rate for hotel kitchen",
  },
  {
    customerMobile: "9897123456",
    productCode: "OIL-SUNFL",
    unitCode: "L",
    price: "138",
    note: "Catering contract rate",
  },
  {
    customerMobile: "9897123456",
    productCode: "OIL-MUSTARD",
    unitCode: "L",
    price: "146",
    note: "New contract rate from next week",
    startOffsetDays: 5,
  },
  {
    customerMobile: "9300554321",
    productCode: "CHINI",
    unitCode: "KG",
    price: "46",
    note: "Restaurant monthly rate",
  },
];

const productCount = (db.prepare("SELECT COUNT(*) AS count FROM products").get() as { count: number }).count;
const customerCount = (db.prepare("SELECT COUNT(*) AS count FROM customers").get() as { count: number }).count;
const skipDemo = envOr("SEED_SKIP_DEMO", "false").toLowerCase() === "true";

let seededProducts = 0;
let seededCustomers = 0;
let seededPrices = 0;

if (skipDemo) {
  console.log("SEED_SKIP_DEMO=true — demo products/customers skipped.");
} else if (productCount > 0 || customerCount > 0) {
  console.log("Products/customers already exist — demo data skipped (use `npm run db:reset` to rebuild).");
} else {
  // Products
  for (const product of DEMO_PRODUCTS) {
    const extraUnits: CleanExtraUnitInput[] = (product.extraUnits ?? []).map((u) => ({
      unitId: unitId(u.unit),
      factorE6: scaled(u.factor, 6),
      defaultPriceMinor: rupees(u.defaultPrice),
      wholesalePriceMinor: u.wholesalePrice ? rupees(u.wholesalePrice) : null,
      retailPriceMinor: u.retailPrice ? rupees(u.retailPrice) : null,
      allowDecimal: u.allowDecimal ?? false,
    }));
    const result = createProduct(
      db,
      {
        code: product.code,
        nameHinglish: product.nameHinglish,
        nameHindi: product.nameHindi,
        nameEnglish: product.nameEnglish,
        categoryId: categoryId(product.category),
        brand: product.brand ?? null,
        baseUnitId: unitId(product.baseUnit),
        purchasePriceMinor: rupees(product.purchase),
        defaultPriceMinor: rupees(product.defaultPrice),
        wholesalePriceMinor: product.wholesalePrice ? rupees(product.wholesalePrice) : null,
        retailPriceMinor: product.retailPrice ? rupees(product.retailPrice) : null,
        minStockLevelE3: scaled(product.minStock, 3),
        aliases: product.aliases,
        extraUnits,
      },
      actor,
    );
    if (!result.ok) {
      throw new Error(`Failed to seed product ${product.code}: ${JSON.stringify(result.fieldErrors)}`);
    }
    if (product.isActive === false) {
      const toggled = setProductActive(db, { id: result.productId, isActive: false }, actor);
      if (!toggled.ok) throw new Error(toggled.message);
    }
    seededProducts++;
  }

  const productByCode = new Map(
    (db.prepare("SELECT id, code FROM products").all() as Array<{ id: string; code: string }>).map((p) => [
      p.code,
      p.id,
    ]),
  );
  const customerByMobile = new Map<string, string>();

  // Customers
  for (const customer of DEMO_CUSTOMERS) {
    const result = createCustomer(
      db,
      {
        name: customer.name,
        mobile: customer.mobile,
        address: customer.address,
        category: customer.category,
        priceTier: customer.priceTier,
        openingBalanceMinor: rupees(customer.openingBalance),
        creditLimitMinor: customer.creditLimit ? rupees(customer.creditLimit) : null,
        paymentTermsDays: customer.paymentTermsDays,
      },
      actor,
    );
    if (!result.ok) throw new Error(`Failed to seed customer ${customer.name}: ${result.message}`);
    if (customer.isActive === false) {
      const toggled = setCustomerActive(db, { id: result.customerId, isActive: false }, actor);
      if (!toggled.ok) throw new Error(toggled.message);
    }
    customerByMobile.set(customer.mobile, result.customerId);
    seededCustomers++;
  }

  // Effective-dated customer prices
  for (const price of DEMO_PRICES) {
    const customerId = customerByMobile.get(price.customerMobile);
    const productId = productByCode.get(price.productCode);
    if (!customerId || !productId) throw new Error(`Bad demo price reference: ${JSON.stringify(price)}`);
    const result = upsertCustomerPrice(
      db,
      {
        customerId,
        productId,
        unitId: unitId(price.unitCode),
        priceMinor: rupees(price.price),
        effectiveFrom: addDaysToDateStr(today, price.startOffsetDays ?? 0),
        note: price.note,
      },
      actor,
    );
    if (!result.ok) throw new Error(`Failed to seed customer price: ${result.message} ${JSON.stringify(result.fieldErrors)}`);
    seededPrices++;
  }

  // One closed historical rate so the history view has something real to show.
  const rameshId = customerByMobile.get("9876543210")!;
  const chiniId = productByCode.get("CHINI")!;
  const histFrom = addDaysToDateStr(today, -30);
  const histTo = addDaysToDateStr(today, -1);
  const histId = randomUUID();
  const histCreatedAt = `${histFrom}T04:30:00.000Z`;
  const histClosedAt = `${histTo}T12:30:00.000Z`;
  db.transaction(() => {
    db.prepare(
      `INSERT INTO customer_prices
        (id, customer_id, product_id, unit_id, price_minor, note, effective_from, effective_to,
         created_by, created_at, closed_by, closed_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      histId,
      rameshId,
      chiniId,
      unitId("KG"),
      rupees("44"),
      "Earlier counter rate (closed)",
      histFrom,
      histTo,
      actor.id,
      histCreatedAt,
      actor.id,
      histClosedAt,
    );
    writeAudit(db, {
      actor,
      action: "customer_price.created",
      entityType: "customer_price",
      entityId: histId,
      summary: `Set customer rate: Ramesh Kirana Store — Chini (Sugar) per kilo at ₹44.00, effective ${histFrom}`,
      after: {
        priceId: histId,
        customerId: rameshId,
        productId: chiniId,
        unitId: unitId("KG"),
        priceMinor: rupees("44"),
        note: "Earlier counter rate (closed)",
        effectiveFrom: histFrom,
        effectiveTo: null,
        createdBy: actor.id,
      },
      createdAt: histCreatedAt,
    });
    writeAudit(db, {
      actor,
      action: "customer_price.ended",
      entityType: "customer_price",
      entityId: histId,
      summary: `Ended customer rate: Ramesh Kirana Store — Chini (Sugar) per kilo at ₹44.00 (closed ${histTo})`,
      before: {
        priceId: histId,
        customerId: rameshId,
        productId: chiniId,
        unitId: unitId("KG"),
        priceMinor: rupees("44"),
        note: "Earlier counter rate (closed)",
        effectiveFrom: histFrom,
        effectiveTo: null,
        createdBy: actor.id,
      },
      after: { effectiveTo: histTo },
      createdAt: histClosedAt,
    });
  })();
  seededPrices++;
}

// ---------------------------------------------------------------------------
// Summary
// ---------------------------------------------------------------------------

const databasePath = resolveDatabasePath();
const totalProducts = (db.prepare("SELECT COUNT(*) AS count FROM products").get() as { count: number }).count;
const totalCustomers = (db.prepare("SELECT COUNT(*) AS count FROM customers").get() as { count: number }).count;
const totalPrices = (db.prepare("SELECT COUNT(*) AS count FROM customer_prices").get() as { count: number }).count;
const totalUsers = (db.prepare("SELECT COUNT(*) AS count FROM users").get() as { count: number }).count;

console.log("");
console.log("Sunil Store Manager — database ready");
console.log(`  Database : ${databasePath}`);
console.log(`  Users    : ${totalUsers}${createdUsers.length ? ` (created: ${createdUsers.join(", ")})` : " (already existed)"}`);
console.log(`  Products : ${totalProducts}${seededProducts ? ` (+${seededProducts} demo)` : ""}`);
console.log(`  Customers: ${totalCustomers}${seededCustomers ? ` (+${seededCustomers} demo)` : ""}`);
console.log(`  Cust. rates: ${totalPrices}${seededPrices ? ` (+${seededPrices} demo)` : ""}`);
console.log("");
console.log("Login emails (passwords come from SEED_*_PASSWORD; defaults are in .env.example):");
for (const user of seedUsers) console.log(`  - ${user.name} (${user.role}): ${user.email}`);
db.close();
