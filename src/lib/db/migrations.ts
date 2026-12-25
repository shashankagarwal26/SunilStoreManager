import type Database from "better-sqlite3";

type Migration = {
  id: string;
  sql: string;
};

const MIGRATIONS: Migration[] = [
  {
    id: "001_milestone_1",
    sql: `
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('owner', 'operator')),
  is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
  failed_login_attempts INTEGER NOT NULL DEFAULT 0,
  locked_until TEXT,
  last_login_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL,
  last_seen_at TEXT NOT NULL,
  user_agent TEXT
);
CREATE INDEX IF NOT EXISTS sessions_user_id_idx ON sessions(user_id);
CREATE INDEX IF NOT EXISTS sessions_expires_at_idx ON sessions(expires_at);

CREATE TABLE IF NOT EXISTS units (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  code TEXT NOT NULL UNIQUE,
  name_hinglish TEXT NOT NULL,
  name_hindi TEXT NOT NULL,
  allow_decimal_default INTEGER NOT NULL DEFAULT 1 CHECK (allow_decimal_default IN (0, 1)),
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS categories (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  slug TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS products (
  id TEXT PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  name_hinglish TEXT NOT NULL,
  name_hindi TEXT,
  name_english TEXT,
  category_id INTEGER NOT NULL REFERENCES categories(id),
  brand TEXT,
  base_unit_id INTEGER NOT NULL REFERENCES units(id),
  purchase_price_minor INTEGER NOT NULL CHECK (purchase_price_minor >= 0),
  default_price_minor INTEGER NOT NULL CHECK (default_price_minor > 0),
  wholesale_price_minor INTEGER CHECK (wholesale_price_minor IS NULL OR wholesale_price_minor > 0),
  retail_price_minor INTEGER CHECK (retail_price_minor IS NULL OR retail_price_minor > 0),
  min_stock_level_e3 INTEGER NOT NULL DEFAULT 0 CHECK (min_stock_level_e3 >= 0),
  is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
  version INTEGER NOT NULL DEFAULT 1,
  created_by TEXT REFERENCES users(id),
  updated_by TEXT REFERENCES users(id),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS products_name_hinglish_idx ON products(name_hinglish COLLATE NOCASE);
CREATE INDEX IF NOT EXISTS products_category_idx ON products(category_id);
CREATE INDEX IF NOT EXISTS products_active_idx ON products(is_active);

CREATE TABLE IF NOT EXISTS product_units (
  id TEXT PRIMARY KEY,
  product_id TEXT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  unit_id INTEGER NOT NULL REFERENCES units(id),
  conversion_factor_e6 INTEGER NOT NULL CHECK (conversion_factor_e6 > 0),
  allow_decimal INTEGER NOT NULL DEFAULT 1 CHECK (allow_decimal IN (0, 1)),
  is_default_sale INTEGER NOT NULL DEFAULT 0 CHECK (is_default_sale IN (0, 1)),
  default_price_minor INTEGER CHECK (default_price_minor IS NULL OR default_price_minor > 0),
  wholesale_price_minor INTEGER CHECK (wholesale_price_minor IS NULL OR wholesale_price_minor > 0),
  retail_price_minor INTEGER CHECK (retail_price_minor IS NULL OR retail_price_minor > 0),
  created_at TEXT NOT NULL,
  UNIQUE (product_id, unit_id)
);
CREATE INDEX IF NOT EXISTS product_units_product_idx ON product_units(product_id);

CREATE TABLE IF NOT EXISTS product_aliases (
  id TEXT PRIMARY KEY,
  product_id TEXT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  alias TEXT NOT NULL,
  normalized_alias TEXT NOT NULL,
  created_at TEXT NOT NULL,
  UNIQUE (product_id, normalized_alias)
);
CREATE INDEX IF NOT EXISTS product_aliases_normalized_idx ON product_aliases(normalized_alias);
CREATE INDEX IF NOT EXISTS product_aliases_product_idx ON product_aliases(product_id);

CREATE TABLE IF NOT EXISTS customers (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  mobile TEXT NOT NULL,
  address TEXT,
  category TEXT NOT NULL CHECK (category IN ('retail', 'wholesale', 'hotel', 'restaurant', 'caterer', 'other')),
  price_tier TEXT NOT NULL DEFAULT 'retail' CHECK (price_tier IN ('default', 'retail', 'wholesale')),
  opening_balance_minor INTEGER NOT NULL DEFAULT 0 CHECK (opening_balance_minor >= 0),
  credit_limit_minor INTEGER CHECK (credit_limit_minor IS NULL OR credit_limit_minor >= 0),
  payment_terms_days INTEGER NOT NULL DEFAULT 0 CHECK (payment_terms_days >= 0 AND payment_terms_days <= 365),
  is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
  version INTEGER NOT NULL DEFAULT 1,
  created_by TEXT REFERENCES users(id),
  updated_by TEXT REFERENCES users(id),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS customers_name_idx ON customers(name COLLATE NOCASE);
CREATE INDEX IF NOT EXISTS customers_mobile_idx ON customers(mobile);
CREATE INDEX IF NOT EXISTS customers_active_idx ON customers(is_active);

CREATE TABLE IF NOT EXISTS customer_prices (
  id TEXT PRIMARY KEY,
  customer_id TEXT NOT NULL REFERENCES customers(id),
  product_id TEXT NOT NULL REFERENCES products(id),
  unit_id INTEGER NOT NULL REFERENCES units(id),
  price_minor INTEGER NOT NULL CHECK (price_minor > 0),
  note TEXT,
  effective_from TEXT NOT NULL,
  effective_to TEXT,
  created_by TEXT NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL,
  closed_by TEXT REFERENCES users(id),
  closed_at TEXT,
  CHECK (effective_to IS NULL OR effective_to > effective_from)
);
CREATE UNIQUE INDEX IF NOT EXISTS customer_prices_active_uq
  ON customer_prices(customer_id, product_id, unit_id)
  WHERE effective_to IS NULL;
CREATE INDEX IF NOT EXISTS customer_prices_customer_idx ON customer_prices(customer_id, effective_from DESC);
CREATE INDEX IF NOT EXISTS customer_prices_product_idx ON customer_prices(product_id, effective_to);

CREATE TABLE IF NOT EXISTS audit_logs (
  id TEXT PRIMARY KEY,
  actor_id TEXT,
  actor_name TEXT NOT NULL,
  actor_role TEXT,
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT,
  summary TEXT NOT NULL,
  before_json TEXT,
  after_json TEXT,
  metadata_json TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS audit_logs_created_idx ON audit_logs(created_at DESC);
CREATE INDEX IF NOT EXISTS audit_logs_entity_idx ON audit_logs(entity_type, entity_id, created_at DESC);

CREATE TRIGGER IF NOT EXISTS audit_logs_no_update
BEFORE UPDATE ON audit_logs
BEGIN
  SELECT RAISE(ABORT, 'audit_logs is append-only');
END;

CREATE TRIGGER IF NOT EXISTS audit_logs_no_delete
BEFORE DELETE ON audit_logs
BEGIN
  SELECT RAISE(ABORT, 'audit_logs is append-only');
END;
`,
  },
];

export function runMigrations(sqlite: Database.Database): void {
  sqlite.exec(`
    CREATE TABLE IF NOT EXISTS _migrations (
      id TEXT PRIMARY KEY,
      applied_at TEXT NOT NULL
    );
  `);

  const applied = new Set(
    (sqlite.prepare("SELECT id FROM _migrations").all() as { id: string }[]).map((row) => row.id),
  );

  for (const migration of MIGRATIONS) {
    if (applied.has(migration.id)) continue;
    const apply = sqlite.transaction(() => {
      sqlite.exec(migration.sql);
      sqlite
        .prepare("INSERT INTO _migrations (id, applied_at) VALUES (?, ?)")
        .run(migration.id, new Date().toISOString());
    });
    apply();
  }
}
