# Sunil Store Manager

A simple, reliable business-operations app for **Sunil Provision Store, Jhansi** — built around how the shop actually works: Hinglish product names, customer-specific rates, two people working side by side, and a permanent record of every change.

The long-term goal is a focused layer around **Tally Prime** (which stays the GST/accounting system of record): billing, dispatch, khata, purchases, Tally export and AI helpers. Tally databases are never written to directly.

**Current status: Milestone 1 (M1)** — login & roles, dashboard, product management, customer management, customer-specific pricing, rate list, audit log, users & account.

---

## What's in M1

| Area | What you can do |
| --- | --- |
| **Login & sessions** | Email + password sign-in with custom auth (scrypt hashes, hashed session tokens in DB, httpOnly cookie). No public signup. 5 wrong passwords lock the account for 15 minutes. |
| **Roles** | **Owner** (Father) has full access. **Operator** (Somesh) handles day-to-day masters and customer rates. Every server action and page checks the role on the server. |
| **Dashboard** | Counts for products, customers, live/scheduled customer rates and team logins, plus recent activity. |
| **Products** | Hindi name, Hinglish name (default for display/bills), optional English/Tally name, code (`PRD-0001` auto if blank), category, brand, base unit, pack sizes / extra units with conversions, purchase / default / wholesale / retail rates, minimum stock, search aliases, active flag (Owner-only toggle for now). |
| **Customers** | Name, mobile, address, category (Retail, Wholesale, Hotel, Restaurant, Caterer, Other), price tier (Default list / Retail / Wholesale), opening balance, optional credit limit, payment terms. |
| **Customer-specific rates** | Effective-dated price overrides per customer + product + unit. Same-date save updates in place; a later date closes the previous open rate and starts a new one. Operators must give a reason; owners can end/remove rates. |
| **Rate List** (`/pricing`) | Today's resolved rate for every product as walk-in/default, for a price tier, or for one customer — with the source and reason for each rate. |
| **Audit log** | Append-only history (DB triggers block UPDATE/DELETE) of every change: who, when, what, before/after snapshot. Search + entity-type filters + pagination. |
| **Users & Account** | Owner-only: create users, reset passwords (signs the user out everywhere), deactivate/reactivate accounts. Everyone: change own password. |

### Hindi ↔ Hinglish naming

- **Hinglish is the default** for product names, lists and documents.
- When you type a Hindi (Devanagari) name, the product form suggests a **Hinglish transliteration** (sound-based, never a translation). Example: `बासमती चावल` → `Basmati chawal`. You can accept it with one click or keep your own spelling.
- Hindi and Hinglish search aliases are both supported.

### How a rate is chosen

The first matching rule wins — nothing is guessed. For a given customer, product and unit:

1. **Customer rate for this exact unit** (customer-specific, effective on or before today)
2. **Customer rate on the base unit**, converted to the chosen unit (× conversion factor)
3. **Price tier rate for this exact unit** (Wholesale / Retail, if the customer has that tier)
4. **Price tier rate on the base unit**, converted to the chosen unit
5. **Default product price** (unit list price, otherwise the product's default base-unit price)

If none of these resolves, the rate is **blocked** — the UI says so, and later order lines will not be allowed with an unresolved price. Customer rates are only for active products. Extra-unit prices, conversions, tier rates and derived rates are all handled in integer paise to avoid floating-point money bugs.

### Roles & permissions (M1)

| Capability | Owner | Operator |
| --- | --- | --- |
| Dashboard, products list/edit, customers list/edit | ✅ | ✅ |
| Add products, customers and pack sizes | ✅ | ✅ |
| Set / update customer-specific rates | ✅ (note optional) | ✅ (reason of at least 3 characters is mandatory) |
| Activate / deactivate products, customers and users | ✅ | ❌ |
| Opening balance and credit limit | ✅ | ❌ (fields are disabled in the UI and ignored server-side) |
| End / remove a customer rate | ✅ | ❌ |
| Users page: create users, reset passwords, activate/deactivate | ✅ | ❌ |
| Audit log, Rate List, change own password | ✅ | ✅ |

Owner-only toggles are hidden for operators and the server actions/redirects enforce the same rule even if someone tampers with a form.

### Price history & dates

- All timestamps are stored in UTC and shown in **Asia/Kolkata (IST)**, e.g. `25-Dec-2026, 10:53 am`.
- Customer-rate effective dates are plain dates (`YYYY-MM-DD`, IST "today").
- Backdated effective dates are rejected. A scheduled rate (future date) does not apply today; it shows as **Scheduled** and only an owner can remove it before it starts.
- Removing a rate whose effective date is in the future (including today, before it has "started") deletes that pending row; a rate that started earlier is closed with `effective_to = today` and stays in history. Both are audited.

---

## Quick start (local development)

**Requirements:** Node.js 20+ and npm. No Postgres, Docker, Supabase or Tally setup is needed for local development.

```powershell
npm install
Copy-Item .env.example .env.local
npm run db:reset
npm run dev
```

Open <http://localhost:3000>.

`npm run db:reset` creates/migrates `data/sunil-store.db` and seeds demo data: 2 users, 23 products, 7 customers and 8 customer rates.

### Demo logins

| Role | Name | Email | Password |
| --- | --- | --- | --- |
| Owner | Father | `owner@sunilstore.test` | `Owner@12345` |
| Operator | Somesh | `somesh@sunilstore.test` | `Somesh@12345` |

The seeded demo products, customers and rates are only for local/demo use: set `SEED_SKIP_DEMO=true` before seeding for an empty masters list, and change the `SEED_*` passwords/emails before using real data. The login page shows demo hints in development; in production they only appear when `SHOW_DEMO_LOGINS=true`. In development, the login page can also auto-fill the demo credentials.

---

## Scripts

| Command | Purpose |
| --- | --- |
| `npm run dev` | Start the Next.js dev server at <http://localhost:3000> |
| `npm run build` | Production build |
| `npm start` | Serve the production build |
| `npm run db:seed` | Create/migrate the SQLite DB and seed (idempotent; skips existing data) |
| `npm run db:reset` | Delete the SQLite DB, recreate it and reseed from scratch |
| `npm test` | Run the 86 pure + integration tests (`node --import tsx --test`) |
| `npm run typecheck` | `tsc --noEmit` |
| `npm run lint` | ESLint (Next.js config) |

> SQLite runs in WAL mode. `db:reset` deletes the database file, so stop the dev/prod server first on Windows.

---

## Environment variables

Copy `.env.example` to `.env.local` and adjust if needed. Everything has a sensible local default.

| Variable | Default / example | Notes |
| --- | --- | --- |
| `DATABASE_PATH` | `./data/sunil-store.db` | SQLite file path, relative to the project root or absolute. |
| `SEED_OWNER_NAME` | `Father` | Name of the seeded owner account. |
| `SEED_OWNER_EMAIL` | `owner@sunilstore.test` | Login email for the owner. |
| `SEED_OWNER_PASSWORD` | `Owner@12345` | Demo password — change for real deployments. |
| `SEED_OPERATOR_NAME` | `Somesh` | Name of the seeded operator account. |
| `SEED_OPERATOR_EMAIL` | `somesh@sunilstore.test` | Login email for the operator. |
| `SEED_OPERATOR_PASSWORD` | `Somesh@12345` | Demo password — change for real deployments. |
| `SEED_SKIP_DEMO` | `false` | `true` skips the demo products/customers/rates. |
| `SHOW_DEMO_LOGINS` | `false` | Force the demo-login hints on the login page in production. Dev always shows them. |
| `COOKIE_SECURE` | _(unset)_ | `true` forces `Secure` on the session cookie; `false` disables it. Otherwise it follows `x-forwarded-proto: https`. |

---

## Architecture at a glance

- **Next.js 16 (App Router, Turbopack) + React 19 + TypeScript + Tailwind CSS v4**, deployed in the intended production path on **Vercel**.
- **Local database:** SQLite via `better-sqlite3` (`data/sunil-store.db`, WAL, foreign keys on). Schema and triggers live in `src/lib/db/migrations.ts` and run automatically on first connection.
- **Data access is isolated** in `src/lib/services/*` as plain functions taking a DB handle and plain inputs, returning `{ ok, message, fieldErrors }` results. Server actions (`src/lib/actions/*`) only parse/validate forms, call a service and revalidate/redirect. This keeps the door open for a Postgres adapter in production without rewriting UI or business rules.
- **Business rules live in the services**, in transactions that write the business change and its audit row together. Pure rules (pricing precedence, money/unit conversion, transliteration, dates) live in `src/lib/*` and are unit-tested.
- **Server actions + progressive enhancement:** forms use `useActionState` wrappers and keyed remounts (`src/lib/use-keyed-action-state.ts`) so validation errors repopulate values without reading refs during render. No client-side data store is needed.
- **Near-real-time for two users:** `LiveRefresh` calls `router.refresh()` every 12 seconds and on tab focus/visibility change, so Father's and Somesh's changes show up without manual reloads.
- **Auth:** custom email/password auth in `src/lib/auth/*` — scrypt password hashes with per-password salts, random session tokens stored only as SHA-256 hashes with a 7-day TTL, `sunil_session` httpOnly cookie (SameSite=Lax), and `requireUser()` on every protected page and action.
- **Security details:** unknown emails still run a dummy scrypt verification and get the same error; failed logins are audited (`auth.login_failed`) and lock the account after 5 attempts for 15 minutes (`auth.account_locked`, `auth.login_blocked`); deactivating a user or resetting their password revokes their sessions; the demo-login hints are never shown in production unless explicitly enabled.

### Project structure

```
src/
  app/
    login/                 Login page
    (app)/                 Protected shell (requireUser + LiveRefresh)
      dashboard/           Today's overview
      products/            List, new, [id] (edit + rate history)
      customers/           List, new, [id] (profile, rates, rate form, quick price check)
      pricing/             Rate List (default / tier / customer)
      audit/               Searchable audit log
      users/               Owner-only user management
      account/             Own profile + change password
  components/              Forms, shell, badges, alerts, shared styles
  lib/
    actions/               "use server" actions for auth, products, customers, prices, users
    auth/                  password hashing, login/session core, Next session helpers
    db/                    SQLite connection + migrations (incl. append-only audit triggers)
    services/              audit, users, products, customers, prices, dashboard
    pricing.ts             resolvePrice() precedence + rounding
    transliteration.ts     Devanagari → Hinglish transliteration + suggestion helper
    money.ts, dates.ts, validation.ts, labels.ts, permissions.ts, ...
scripts/seed.ts            Idempotent seed / reset
tests/                     86 tests (money, transliteration, pricing precedence, services integration)
```

### Database (M1 tables)

`users`, `sessions`, `units`, `categories`, `products`, `product_units`, `product_aliases`, `customers`, `customer_prices`, `audit_logs`.

Notable constraints: unique product code, category and unit codes, unique alias per product, a partial unique index enforcing one open customer-rate per (customer, product, unit), `CHECK` constraints on money/unit fields (amounts stored in integer paise, conversion factors as integer micro-units `factor_e6`), and append-only `audit_logs` enforced by triggers that reject UPDATE/DELETE. Customer mobile uniqueness is enforced in the service layer. The database is not the place for Tally/GST postings — Tally remains the accounting system of record.

---

## Testing & verification

```powershell
npm test         # 86 tests / 20 suites: money maths, Hindi→Hinglish transliteration, pricing precedence, services integration
npm run typecheck
npm run lint
npm run build
```

The service tests exercise real SQLite databases (in-memory or temp files): auth lockout/sessions, product/customer CRUD and validation, pricing precedence and unit conversion, effective-dated customer-rate lifecycle (create/update/future/end/remove), audit search/filter/pagination and append-only behaviour, dashboard counts, and role/permission helpers.

---

## Production path (next, not wired yet)

Local development intentionally runs on SQLite. The production target already agreed is:

- **Database:** Supabase Postgres (Mumbai region) — add a Postgres adapter behind the existing `src/lib/services` functions (SQL is plain; the only SQLite-specific bits are the connection wrapper and a few patterns like partial indexes). Add `DATABASE_URL` (and Supabase env vars) at that point.
- **Hosting:** Vercel + a Supabase project in Mumbai (`ap-south-1`).
- **Auth:** keep the custom email/password model and cookie semantics; only the persistence layer moves to Postgres. No public signup.
- **Before going live:** replace demo seed users/passwords, disable demo data and demo-login hints, add backups, and run the smoke checklist against the deployed URL.

**Not in M1 (planned for later milestones):** sales orders and kachha billing slips (M2), AI handwritten slip digitization (M3), inventory/batches/dispatch (M4), khata/payments/daily cash (M5), suppliers & purchases (M6), reports & Tally export (M7), AI business assistant (M8). Stock is not tracked yet; kachha slips and dispatch rules arrive with those milestones. There is also no uploads storage, PWA/offline mode, or printer integration yet.

---

## Roadmap

| Milestone | Scope | Status |
| --- | --- | --- |
| **M1** | Login & roles, dashboard, products, customers, pricing, audit log, users & account | ✅ Done |
| **M2** | Sales orders & kachha billing slips | Next |
| **M3** | AI handwritten slip digitization | Later |
| **M4** | Inventory, batches & dispatch | Later |
| **M5** | Khata, payments & daily cash | Later |
| **M6** | Suppliers & purchases | Later |
| **M7** | Reports & Tally export | Later |
| **M8** | AI business assistant | Later |

### Business rules carried forward

- Kachha (informal) slips never touch stock or khata; dispatch later deducts stock.
- Stock never goes negative; every reversal is an explicit reversal, never a silent edit.
- Every business change and its audit entry are committed in the same transaction.
- Tally is the GST/accounting system of record; no direct writes to Tally's database — data flows out via exports in M7.
- Hinglish is the default label language; Hindi is preserved alongside it.
