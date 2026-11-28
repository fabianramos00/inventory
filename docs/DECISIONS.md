# Decisions

Architecture decision records for Inventory Desktop. Add a new entry when a
decision changes the stack, contract, or security posture.

## ADR-0001 — Wails v2 as the desktop shell

**Status:** Accepted

**Context:** The app is a React + Go desktop application. The environment
already has Go 1.26 and Wails 2.16 installed. Alternatives were Electron with
a Go sidecar and Tauri with a Rust backend.

**Decision:** Use Wails v2. It embeds the React build and runs the Go backend
in the same process.

**Consequences:** One language for the backend, one build pipeline, and a
native webview per OS. The UI is limited to the platform webview rather than
a bundled Chromium.

## ADR-0002 — Local REST API instead of Wails bindings for data

**Status:** Accepted

**Context:** The legacy React app calls a REST API through axios. Wails
bindings would require replacing the data layer, auth interceptors, and many
tests.

**Decision:** The Go backend exposes the legacy `/api/v1` contract on
`127.0.0.1` with an ephemeral port. Only the base URL is exposed through a
Wails binding.

**Consequences:** The React data layer is reused. Loopback HTTP introduces a
local attack surface, addressed by bearer auth, a random port, and
loopback-only binding. CORS is restricted to the webview origin.

## ADR-0003 — PostgreSQL remains the primary database

**Status:** Superseded by [ADR-0026](#adr-0026--postgresql-removed-sqlite-is-the-only-database).

**Context:** The legacy schema, Alembic migrations, dashboard queries, and
business rules are built on PostgreSQL. SQLite would require translating the
schema and query semantics.

**Decision:** Keep PostgreSQL 17 and the existing schema as the primary
database. The desktop app connects with a configurable `DATABASE_URL`.

**Consequences:** The installer requires a reachable PostgreSQL instance for
full functionality. The development environment provides one through Docker.
Standalone use is covered by the local SQLite fallback in ADR-0012;
bundling a PostgreSQL server is deferred.

## ADR-0004 — Full Go port with contract parity

**Status:** Accepted

**Context:** Running the FastAPI service beside the desktop app would keep a
Python runtime, a second process, and a remote dependency. The user chose a
full rewrite.

**Decision:** Reimplement all 67 legacy endpoints in Go, preserving the
contract. The FastAPI app remains the reference for behavior and fixtures.

**Consequences:** The port is large and must be sequenced by module. Contract
tests are mandatory. Any intentional behavioral change is documented.

## ADR-0005 — Root Wails layout

**Status:** Accepted

**Context:** A separate `apps/desktop` and `apps/server` layout adds
configuration for a server that does not exist. The product is a single
desktop app.

**Decision:** Use the conventional Wails layout at the repository root:
`main.go`, `app.go`, `wails.json`, `internal/`, `migrations/`, `frontend/`.

**Consequences:** Tooling works without custom paths. If a hosted server is
added later, the Go packages can move without changing the domain code.

## ADR-0006 — HashRouter in the desktop build

**Status:** Accepted

**Context:** The legacy app uses `BrowserRouter`. The Wails asset server does
not provide a guaranteed SPA history fallback for every platform and scheme.

**Decision:** Use `HashRouter` in the desktop build. Browser development may
use `BrowserRouter` behind a build-time switch.

**Consequences:** Routes survive reloads and deep links in the webview.
Playwright tests must use hash URLs.

## ADR-0007 — Normalized error envelope

**Status:** Accepted

**Context:** FastAPI returns `422` validation errors with an array-shaped
`detail`, while the frontend error helper only handles a string. Other
FastAPI errors return a string `detail`.

**Decision:** Every Go error returns `{ "detail": string, "code"?: string }`.
Validation errors add an optional `errors` array but keep `detail` readable.

**Consequences:** The frontend has one error path. Contract tests treat this
as a documented difference from FastAPI.

## ADR-0008 — Colombia locale and COP

**Status:** Accepted

**Context:** The legacy UI formats with `es-PE` (Peruvian Sol), while the
backend groups dashboard days with `America/Bogota` and the business context
is Colombia. The two cannot both be correct.

**Decision:** `es-CO`, COP, `$ 1.234,56`, and `America/Bogota`.

**Consequences:** Frontend formatters and display tests change. The API is
unaffected because money is numeric and time is UTC.

## ADR-0009 — Token storage in WebView localStorage for v1

**Status:** Accepted, with risk

**Context:** The legacy app stores access and refresh tokens in
`localStorage`. Moving to OS keyring storage requires new Go bindings,
migration of existing sessions, and additional UI states.

**Decision:** Keep the legacy storage model for v1. Document the XSS risk and
require a security review of every new HTML injection point.

**Consequences:** The change is small and testable. The security agent tracks
OS keyring migration as a hardening item.

## ADR-0010 — Generate and persist the JWT secret on first run

**Status:** Accepted

**Context:** A desktop install cannot rely on a `.env` file. A hardcoded
secret would be public.

**Decision:** If `SECRET_KEY` is unset, generate 32 random bytes on first run
and store them in the OS config directory with owner-only permissions. An
explicit environment value overrides the stored value.

**Consequences:** Tokens are valid only for the installation that issued
them. A shared database used by several counters requires a shared secret
configured explicitly.

## ADR-0011 — Hexagonal ports/adapters for the auth slice

**Status:** Superseded by [ADR-0014](#adr-0014--gorm-limited-to-outbound-persistence-adapters).

## ADR-0012 — Automatic PostgreSQL to SQLite fallback

**Status:** Superseded by [ADR-0026](#adr-0026--postgresql-removed-sqlite-is-the-only-database).

**Context:** The desktop app must remain usable when PostgreSQL is not
reachable, and a future sync feature needs a local source of truth. Shipping
CGO or an embedded PostgreSQL server adds packaging and operational cost.

**Decision:** Add `DB_MODE` with `auto` (default), `postgres`, and `sqlite`.
In `auto`, probe PostgreSQL with a 3-second timeout; on failure log a warning
and open SQLite through `modernc.org/sqlite` (pure Go). SQLite enables foreign
keys, a busy timeout, and WAL, stores data under the OS config directory, and
contains the auth tables and the full business schema.
PostgreSQL remains the full-feature backend.

**Consequences:** Standalone installs can authenticate, persist sessions, and
run the business modules offline. The full SQLite schema and parity tests
are implemented. Automatic fallback can hide a misconfigured DSN, so the
warning is logged, the UI shows a persistent offline banner, and
`DB_MODE=postgres` is available for deployments that must fail hard. Sync is
not implemented; it will require stable sync IDs, reliable timestamps,
tombstones, and an outbox.

## ADR-0013 — Bind access tokens to the active backend

**Status:** Accepted

**Amended by [ADR-0026](#adr-0026--postgresql-removed-sqlite-is-the-only-database):** the issuer now only ever identifies the single SQLite dataset; the cross-dataset guarantee is historical.

**Context:** PostgreSQL and SQLite user IDs both start at 1. With a shared
`SECRET_KEY`, a token minted while the app was running on SQLite could be
accepted by a PostgreSQL-backed process as a different user with the same ID.

**Decision:** Access tokens carry `iss` = `inventory-desktop/<backend>`, plus
`iat` and a random `jti`. Token parsing requires the expected issuer and
HS256. The backend name is passed to the auth service during bootstrap.

**Consequences:** Tokens cannot cross between the SQLite and PostgreSQL
datasets, even when user IDs collide. Tokens issued before this change are
rejected. A future multi-backend design with shared identities must replace
the simple backend issuer with a stable installation/tenant identifier.

## ADR-0014 — GORM limited to outbound persistence adapters

**Status:** Accepted

**Amended by [ADR-0026](#adr-0026--postgresql-removed-sqlite-is-the-only-database):** the PostgreSQL driver and the cross-backend contract suite are gone.

**Context:** The remaining business modules are mostly CRUD over the legacy
schema. Hand-written SQL for every table is slow to port and easy to drift, but
letting an ORM into services or handlers would break the ports/adapters
direction and make the PostgreSQL/SQLite contract harder to guarantee.

**Decision:** Add `gorm.io/gorm`, `gorm.io/driver/postgres`, and the pure-Go
`github.com/glebarez/sqlite` driver. Both backends are implemented by one
outbound adapter, `internal/adapters/outbound/persistence/gormstore`, behind
the existing `internal/ports/outbound` interfaces. GORM does not appear in
domain, ports, application, or inbound HTTP; `internal/db` owns the open
helpers, and `internal/bootstrap` may hold the opaque `*gorm.DB` handle during
wiring. Migrations stay on goose SQL and run against the `*sql.DB` that GORM
exposes; GORM AutoMigrate is forbidden. Raw SQL remains allowed inside the adapter for dashboard
aggregates, stock locking, and complex statements.

**Consequences:** CRUD ports share one implementation and one contract suite
across PostgreSQL and SQLite. The PostgreSQL driver reuses `pgx/v5`. SQLite
keeps its pragmas, permission hardening, and fixed-width UTC timestamp text
through `gormstore.Timestamp`. GORM is configured with a silent logger so SQL
values and token material never reach logs. Queries that need precise locking
or aggregation may still be written by hand without introducing a second
persistence abstraction.

## ADR-0015 — Inventory search treats SQL wildcards literally

**Status:** Accepted

**Amended by [ADR-0026](#adr-0026--postgresql-removed-sqlite-is-the-only-database):** the PostgreSQL half of this decision is historical.

**Context:** Legacy FastAPI built catalog search as `ILIKE '%' || term || '%'`,
so `%` and `_` in the term acted as SQL wildcards. The SQLite Go-side filter
folds case in Go over a full-table scan, which cannot reproduce `ILIKE`
wildcard semantics. Backend parity requires the same observable behavior on
PostgreSQL and SQLite. Product search has the same constraint and additionally
matches both `name` and `sku`.

**Decision:** Inventory search performs literal substring matching on both
backends. PostgreSQL uses `strpos(lower(name), lower(?)) > 0` (plus `sku` for
products); SQLite uses Go case folding. `%` and `_` are ordinary characters.

**Consequences:** Results are consistent across backends, but `%` and `_` no
longer act as wildcards, a documented deviation from the legacy API.

## ADR-0016 — SQLite money is stored as integer cents

**Status:** Accepted

**Amended by [ADR-0026](#adr-0026--postgresql-removed-sqlite-is-the-only-database):** the PostgreSQL half of this decision is historical.

**Context:** PostgreSQL stores money as `NUMERIC(12,2)` and Go reads it as a
decimal. SQLite has no exact decimal type; storing `REAL` would lose precision
and break the money invariant. The SQLite schema already declares the
money columns as `INTEGER`.

**Decision:** Keep the legacy column names unchanged. SQLite stores money as
integer cents. The GORM adapter normalizes at the boundary: reads convert
integer cents with `decimal.New(cents, -2)`; writes round to two decimals and
use `Shift(2).IntPart()`. PostgreSQL keeps `NUMERIC(12,2)`; the adapter reads it
as text with `decimal.NewFromString` and writes `StringFixed(2)`. Aggregates
such as `SUM(stock_quantity * price)` stay integer on SQLite until the same
conversion.

**Consequences:** Money never passes through `float64`, and sums are exact on
both backends. Every future money column and aggregate must use the same
normalization. Raw SQL written against SQLite must remember that values are
cents, not currency units.

## ADR-0017 — Reject unknown JSON fields at the HTTP boundary

**Status:** Accepted

**Context:** Legacy Pydantic ignores unknown fields. Go already uses
`DisallowUnknownFields`, which caught the real `min_stock_quantity` drift
between clients and the API.

**Decision:** Reject unknown fields on JSON bodies with `422 VALIDATION_ERROR`.

**Consequences:** The Go API is stricter than legacy, catching client/API drift
early. Clients must send exact field names. This difference from legacy
Pydantic behavior is intentional.

## ADR-0018 — UnitOfWork and StockRepository for stock mutations

**Status:** Accepted

**Amended by [ADR-0026](#adr-0026--postgresql-removed-sqlite-is-the-only-database):** SQLite is the only backend; locking relies on the single connection and transaction.

**Context:** Sale creation, item mutations, deletion, and future order
receiving must update stock and business rows atomically. Services own those
transactions, but the application layer cannot import GORM or open a
`*gorm.DB` transaction directly. Repository methods must also not start nested
transactions when called from a service boundary.

**Decision:** Add `outbound.UnitOfWork` (`WithinTx`) plus `outbound.TxRepos`
and a narrow `outbound.StockRepository`. `WithinTx` wraps `db.Transaction` in
`gormstore` and hands the callback transaction-bound sale, product, client,
and stock stores. `StockRepository.LockForUpdate` selects product quantities
in ascending id order, using `FOR UPDATE` on PostgreSQL and a plain ordered
select on SQLite. `ApplyDelta` is a conditional update that returns
`domain.ErrInsufficientStock` when the new quantity would be negative. Sale
services use the read repository for list, get, and stats, and the unit of
work for every mutation.

**Consequences:** Sales, item changes, and deletion commit or roll back as one
unit without leaking GORM into the application layer. PostgreSQL serializes
competing stock writers with row locks; SQLite relies on its single
connection and transaction. Future order receiving uses the same boundary.
Helpers that call repositories with a transaction-bound `*gorm.DB` must not
open another transaction.

## ADR-0019 — Sales edge cases follow DOMAIN over legacy code

**Status:** Accepted

**Context:** The legacy API accepts duplicate product rows in a sale, allows
`delivered_quantity` above `quantity` on some paths, and marks a zero total with
zero paid as `paid` because `0 >= 0`. `docs/DOMAIN.md` requires one item per
product, delivered quantity bounded by quantity, and a zero-total sale to be
`pending`.

**Decision:** Follow DOMAIN where it conflicts with legacy behavior. Go rejects
duplicate products and `delivered_quantity > quantity` with `422`, and derives
`pending` for a zero total with zero paid.

**Consequences:** These are intentional divergences from the legacy API.
Clients must rely on DOMAIN, not the legacy implementation, for sale validation
and status.

## ADR-0021 — SQLite offline mode is visible and unencrypted in v1

**Status:** Accepted

**Amended by [ADR-0026](#adr-0026--postgresql-removed-sqlite-is-the-only-database):** the SQLite-only build drops `DB_MODE` and the persistent backend banner. The unencrypted-at-rest risk still stands and is disclosed in [SECURITY.md](SECURITY.md) and [RELEASE.md](RELEASE.md).

**Context:** SQLite now holds business data, including client PII and product
pricing, not just auth rows. The database file is not encrypted at rest.
`DB_MODE=auto` can silently fall back from PostgreSQL to SQLite, so an operator
could be working on the local device without noticing.

**Decision:** Keep `DB_MODE=auto` as the default for v1. The frontend shows a
persistent banner on the login screen and on every authenticated screen
whenever the active backend is SQLite; the backend already exposes it through
`GET /healthz` (`database=sqlite`). SQLite permissions stay owner-only
(`0600` file, `0700` directory). Cross-device sync remains out of scope.
Encryption at rest is deferred.

**Consequences:** Operators must protect the device and any backups of the
SQLite file. The fallback is no longer silent because the UI surfaces it.
Encryption at rest and sync each require a future ADR before implementation.

## ADR-0022 — Sale payments are a hard-delete ledger

**Status:** Amended by [ADR-0027](#adr-0027--client-payment-events-are-append-only) for client-level payment events; the hard-delete rules below still apply to unlinked per-sale and opening payments.

**Context:** The legacy sale stored one mutable `amount_paid` and one optional
`payment_method`. The store needs several payments per sale, a history visible
in the sale detail, and the method attached to each payment instead of a sale.
The legacy API also accepted overpayment.

**Decision:**

- Add `sale_payments` with one row per received payment. Each row stores
  `amount`, `payment_method`, `created_at`, and `created_by_id`; `sale_id`
  cascades on sale delete.
- Keep `sales.amount_paid` as a cache of `SUM(sale_payments.amount)`. Every
  payment insert/delete recomputes the cache from scratch inside the same
  transaction and re-derives `payment_status` and `debt_amount`. Never use
  incremental `+=`.
- Payments are hard-deleted. There is no void flag, reversal row, or audit
  trail. This keeps the ledger simple and matches the product scope, but it is
  not accounting-grade: deleting a payment erases the only trace that it
  existed.
- Remove `sales.payment_method`. `POST /sales` still accepts
  `payment_method` only when `amount_paid > 0`, and uses it for the single
  opening payment; zero paid rejects a supplied method. `PUT /sales/{id}`
  accepts only `client_id`.
- The baselines are squashed, so `00003_sales` creates the ledger in final
  shape: no `sales.payment_method`, no opening-payment backfill, and the
  payment index present. Legacy rows do not exist in any installable
  database; imported data must map its old method onto the opening payment.
- Reject overpayment on sale creation and on new payments with `422` when
  `amount > remaining debt`. Existing legacy overpaid sales remain readable
  and can still have payments deleted. `payment_method` on a sale filter
  matches any payment with that method via `EXISTS`.

**Consequences:** The Go API deliberately diverges from the legacy API for
overpayment and for `PUT /sales/{id}`; any parity fixture that exercised those
legacy behaviors must be updated. Deletion is unaudited, so reconciliation
relies on the sale row and backups. The sale row is locked during payment and
amount-affecting mutations so the cached total cannot be overwritten by a
stale item recalculation.

## ADR-0023 — Client debt is a transactional cache

**Status:** Accepted; the "no batch history table" consequence is amended by [ADR-0027](#adr-0027--client-payment-events-are-append-only).

**Context:** Staff need each client's outstanding balance without loading every
sale. The source of truth remains `sales` plus `sale_payments`; computing
`SUM(max(total_amount - amount_paid, 0))` on every list/detail read is
O(rows-per-client). Client-level payments must also allocate across several
sales without overpaying or partially writing.

**Decision:**

- Add `clients.debt_amount` for O(1) reads: PostgreSQL
  `numeric(12,2) NOT NULL DEFAULT 0` with a non-negative `CHECK`; SQLite
  integer cents with a non-negative range `CHECK`. The squashed
  `00003_sales` baseline declares the column in final shape with no backfill.
  No new index: the recompute is served by the existing `ix_sales_client_id`.
- Recompute the affected client from source inside the same transaction after
  every debt-affecting write: sale create, sale delete, item/total
  recalculation, client reassignment (old and new client), per-sale payment
  create/delete, and client batch payment. Never use incremental `+=`.
  `SetClientDebt` updates only `debt_amount`, never `updated_at`.
- A `debt_amount` request field is never accepted; the value is server-derived.
  Overpaid sales clamp to `0`, so client debt is non-negative, and anonymous
  sales are excluded.
- Enforce the sale invariant: `amount_paid < total_amount` requires a client
  on create, clearing the client on a debt sale is rejected, and item/total
  mutations that would leave debt on an anonymous sale are rejected. Fully
  paid anonymous sales remain valid.
- Add `POST /api/v1/sales/clients/{id}/payments`. One method and the
  authenticated user apply to the whole batch. Under one transaction, lock the
  client, validate the amount against the in-transaction derived
  `SUM(max(total_amount - amount_paid, 0))` (never the cache), then allocate
  `min(remaining, sale_debt)` over the client's debtor sales ordered
  `created_at ASC, id ASC`, inserting one `sale_payments` row per affected
  sale, recomputing each sale, and recomputing the client cache once. The
  amount must be a plain JSON number with at most two decimals inside
  `(0, 9999999999.99]`; exponents, strings, NaN/Inf, and rounding are rejected
  at the HTTP boundary with `422`. A batch that would touch more than 1,000
  open sales is `422` before any write. The response reports `remaining_debt`
  and the allocations.
- Lock order is client row first, then sale row(s); reassignment locks both
  clients in ascending id order, then the sale. Per-sale payments adopted the
  same order because they now update the client cache. Item/payment paths read
  the sale's client without a lock, lock the client, lock the sale, and retry
  the transaction if a concurrent reassignment changed the client.

**Consequences:** Client debt reads are O(1) at the cost of maintaining a cache
on every debt-affecting path; a missed path drifts silently, so integration
coverage must exercise each one and the reconciliation query is the release
gate. Legacy anonymous debt is not representable and the audit must confirm
none remains. The oldest-first batch allocation creates one ledger row per
sale, so a batch is visible in each sale's payment history; v1 has no batch
history table, idempotency key, refund, or payment editing. The global
client-then-sale lock order prevents lost cache updates, overpayment, and
deadlocks.

## ADR-0024 — Fonts are self-hosted

**Status:** Accepted

**Context:** The legacy app imported Satoshi from `api.fontshare.com` and
DM Mono from `fonts.googleapis.com` at CSS load. Every cold start paid two
third-party round trips, and the desktop app should work fully offline.

**Decision:** Bundle WOFF2 files under `frontend/src/assets/fonts/` and declare
them with `@font-face` in `index.css`, keeping the `font-display: swap` and the
`'Satoshi'` / `'DM Mono'` family names. Only used variants ship: Satoshi 400,
500, 700 (700 is used by the login headings; 900 is unused and dropped) and
DM Mono 400, 500 latin subset (the italic 400 is unused and dropped).

**Consequences:** No network dependency for typography; total payload
~106 KB. Satoshi is distributed under the Fontshare free license
(ITF Free Font License), DM Mono under the SIL Open Font License 1.1; both
permit embedding and redistribution in the app. Adding a weight or style
requires downloading the file into `assets/fonts/` and one `@font-face` rule.

## ADR-0026 — PostgreSQL removed; SQLite is the only database

**Status:** Accepted; supersedes [ADR-0003](#adr-0003--postgresql-remains-the-primary-database) and [ADR-0012](#adr-0012--automatic-postgresql-to-sqlite-fallback).

**Context:** The product ships as a single-PC Windows desktop app. SQLite is
already bundled and carries the full auth and business schema, while the
PostgreSQL path only served as a development and test switch. Keeping it costs
a second adapter, a second migration set, dual-backend tests, and a DSN that
users must never configure.

**Decision:** Delete PostgreSQL entirely. SQLite is the only persistence
backend: one adapter, one goose migration set, `SQLITE_PATH` as the only
database setting. `DB_MODE` and `DATABASE_URL` are removed.

**Consequences:** No database server, credentials, or network dependency at
install or run time. The dual-backend contract and schema-parity suites are
replaced by SQLite-only coverage. Existing PostgreSQL data is not migrated
automatically; moving it would require a one-off export/import outside the app.

## ADR-0027 — Client payment events are append-only

**Status:** Accepted; amends [ADR-0022](#adr-0022--sale-payments-are-a-hard-delete-ledger) for client-level payment events only.

**Context:** `POST /sales/clients/{id}/payments` writes one `sale_payments` row
per debtor sale but stores no payment event. The receipt ("who paid, when, by
which method, and which sales it covered") is unrecoverable, and a sale delete
or a single-row payment delete can silently shred one leg of a batch.

**Decision:**

- Add `client_payments` (client, amount in integer cents, method, `paid_at`,
  optional `reference`/`note`, `created_at`, `created_by_id`) and a nullable
  `sale_payments.client_payment_id` with `ON DELETE RESTRICT`. The existing
  allocation rows stay the ledger; the parent stores no money that is not
  already in them.
- One transactional write path. `CreateClientPayment` validates the plan,
  asserts `sum(plan) == amount`, inserts exactly one parent, then inserts the
  legs carrying its id, recomputes every affected sale and the client cache.
  Per-sale and opening payments keep `client_payment_id = NULL` and create no
  parent.
- Append-only by policy and trigger: no `UPDATE`/`DELETE` on
  `client_payments`, no `UPDATE`/`DELETE` on a linked `sale_payments` row.
  Triggers also abort cross-client allocation and over-allocation. The
  `amount = SUM(legs)` equality is enforced by the single write path and gated
  by a reconciliation query because SQLite cannot express it as a `CHECK`.
- Deletion is blocked when linked: `DELETE /sales/{id}/payments/{payment_id}`
  returns `409 PAYMENT_LINKED_TO_CLIENT_PAYMENT`, and `DELETE /sales/{id}`
  returns `409 SALE_HAS_CLIENT_PAYMENTS` before restoring stock. Unlinked
  per-sale and opening payments keep the ADR-0022 hard delete.
- `client_payments.client_id` is the client at payment time. Reassigning a
  sale does not rewrite the event; the historical meaning is intentional.
- Legacy `sale_payments` rows are not backfilled. There is no reliable
  grouping key, and a synthetic parent per row would mislabel per-sale and
  opening payments as client events.
- Read endpoints are authenticated and paginated: client payment history
  (`id DESC`) and payment detail with allocations.

**Consequences:** A client payment is now one reconcilable event. A sale that
received a client-level allocation cannot be deleted until that behavior is
changed by a later ADR. SQLite runs under the same OS account as the app, so
these rows are tamper-resistant (permissions plus triggers), **not
tamper-proof** or accounting-grade; a determined local owner can drop the
triggers and edit the file. The upgrade path for corrections is a void /
counter-entry model with reversal records, which needs its own ADR because
negative amounts conflict with the current `amount > 0` checks. Batch
idempotency keys remain out of scope; a retried POST still creates a second
truthful event.
