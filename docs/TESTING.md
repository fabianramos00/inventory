# Testing

Tests exist to prove contract parity, business correctness, and desktop
behavior. They are not optional polish.

## Layers

| Layer | Tool | Scope |
|---|---|---|
| Go unit | `testing` | Services, decimal math, status derivation, validation |
| Go handler | `httptest` | Routing, auth, status codes, JSON shape |
| Go integration | `testing` + SQLite | Transactions, stock locking, migrations |
| Go repository contract | `testing` + SQLite | Port cases against the GORM adapter |
| Go migration | `testing` + SQLite | Schema rebuild and sale-payment backfill |
| Go bootstrap | `testing` | SQLite open, permissions, and store wiring |
| Frontend unit | Vitest | Hooks, formatters, utilities, components |
| Frontend E2E | Playwright | Auth, users, inventory, lists, sales, client debt, purchase orders, dashboard aggregates, floating menus, KPI strip |
| Contract parity | Go test | Same fixtures against FastAPI and Go (67 legacy endpoints) |

## Commands

```bash
# Go
go test ./...
go test -race ./...
go vet ./...
gofmt -l .

# Go integration (auth flow on a fresh SQLite database)
go test -v ./internal/adapters/inbound/httpapi

# Go repository contract
go test -v ./internal/adapters/outbound/persistence

# Go bootstrap
go test -v ./internal/bootstrap

# Frontend
cd frontend
pnpm lint
pnpm test
pnpm build
pnpm test:e2e
```

Run the checks that cover the changed area before committing. Run the full
suite before release. CI runs `make verify` plus one
`go test -race ./... -count=1`.

Every Go suite runs on a throwaway SQLite database under `t.TempDir()`; no
external server or environment variable is required.

### Verification tiers

The full battery is a batch gate, not a per-tweak ritual; E2E is the expensive
part and only earns its cost on flow changes. Match the check to the blast
radius. The frontend tiers are owned by [FRONTEND.md](FRONTEND.md#verification-tiers) and
mirrored here so the two documents agree:

| Change | Required checks |
|---|---|
| Copy, CSS, class names, spacing, icons | `vitest run` on the touched test files, `tsc -b`, `eslint` on changed files. No build, no E2E. |
| Component behavior (state, props, hooks) | Full `vitest run` + `tsc -b`. No E2E. |
| Routes, flows, API contracts, data rendering | Full `vitest run` + `pnpm build` + the relevant E2E spec. |
| Before commit (once per batch) | Full `vitest run` + `pnpm build` + full `pnpm test:e2e` + `git diff --check`. |

From `frontend/`, the shorthand for those commands is `pnpm test` (Vitest),
`pnpm lint` (ESLint), `pnpm build` (includes `tsc -b`), and `pnpm test:e2e`
(Playwright). Go changes always keep the matching Go tier from the commands
above; a frontend-only tier never substitutes for `go test ./...` when Go code
moved.

## Go unit tests

- Table-driven.
- No database, no HTTP.
- Cover:
  - Payment status derivation (`pending`, `partial`, `paid`).
  - Delivery status derivation (`pending`, `partial`, `delivered`).
  - Sale/order total recalculation.
  - Decimal parsing and rounding.
  - `delivered_quantity <= quantity`.
  - `amount_paid <= total`.
  - Pagination helpers (`limit + 1`).
  - Password hashing and JWT claims.
- Each non-trivial branch has at least one case.

## Go handler tests

Use `httptest.NewServer` with a real router and fake services.

- Public routes succeed without auth; protected routes return `401`.
- Superuser routes return `403` for a regular user.
- Malformed JSON returns `422` with the normalized error shape.
- Unknown IDs return `404`.
- Money fields are JSON numbers with two decimals.
- Response field names match [API-CONTRACT.md](API-CONTRACT.md).

## Go integration tests

The integration tests open a fresh SQLite database per test.

```bash
go test -v ./internal/adapters/inbound/httpapi
```

Rules:

- Apply goose migrations before the suite.
- Each test gets its own database file under `t.TempDir()`.
- Required cases:
  - Concurrent sale creation cannot oversell the last unit.
  - Sale creation decrements stock; deletion restores it.
  - Sale item add/update/remove adjust stock by the delta.
  - Receiving an order increments stock exactly once.
  - Receiving twice does not double stock.
  - Deleting a received order does not reverse stock (legacy behavior).
  - Unique SKU and identity card violations map to a readable error.
  - Dashboard queries return zero-filled 7-day data.
  - Sale creation with `amount_paid > 0` inserts exactly one opening payment
    (amount, method, token user, UTC timestamp); `amount_paid = 0` inserts none
    and rejects a supplied `payment_method`.
  - Partial and exact payments update `amount_paid`, `payment_status`, and
    `debt_amount` from `SUM(sale_payments.amount)`; overpayment and a payment
    on a paid sale return `422`.
  - Payment `amount` zero or negative, and a missing or invalid
    `payment_method`, return `422`.
  - Deleting a payment hard-deletes the row and recomputes the sale; a second
    delete returns `404`.
  - Deleting a sale cascades all of its payment rows.
  - `GET /sales?payment_method=` matches through `EXISTS`, including a sale
    whose matching payment is not the opening row.
  - `PUT /sales/{id}` rejects `amount_paid` and `payment_method` as unknown
    fields (`422`) while still accepting `client_id`.

## Repository contract tests

`internal/adapters/outbound/persistence/contract_test.go` runs one shared suite
through the GORM store, so the repositories cannot drift behind the
`internal/ports/outbound` interfaces.

- Opens `db.OpenSQLiteGORM` on a fresh database under `t.TempDir()` and applies
  the SQLite goose migrations.
- The sale suite includes the payment ledger: opening row, `id DESC` paging,
  `SumPayments`, `EXISTS` method filter, delete recompute, second-delete
  `NotFound`, and sale-delete cascade.

Refresh-token timestamps use `gormstore.Timestamp`, which writes a fixed-width
UTC format (`2006-01-02T15:04:05.000000000Z`) so the lexicographic
`expires_at > ?` comparison stays chronological. The
read path parses with `time.RFC3339Nano` and normalizes to UTC, so values with
a zero fraction or trimmed trailing zeros are accepted instead of failing.

## Migration and backfill tests

`internal/db/sale_payments_migration_test.go` checks the final schema shape
created by the squashed baseline. It must prove:

- `sales` has no `payment_method` column or index, keeps STRICT mode, and
  keeps its remaining constraints and indexes.
- New payments enforce a positive amount and a valid method, and `sales`
  rejects an invalid `payment_status`.
- Deleting a sale cascades its payment rows; `PRAGMA foreign_key_check` is
  clean.

## Playwright specs

`frontend/e2e` runs the real React app against the real Go API: the API is
started on `127.0.0.1:8787` and the frontend is served by `vite preview` on
`127.0.0.1:4173` (built assets, not the dev server). `pnpm test:e2e` builds the
frontend once before Playwright starts. Specs authenticate through
`e2e/global-setup.ts` and reuse the saved `AUTH_FILE` storage state, so the
suite never re-logs-in per test. The app serves its fonts locally
(`frontend/src/assets/fonts/`), so the suite needs no internet access. The
Playwright `webServer` points `SQLITE_PATH` at a throwaway database file, so
the suite never writes to the user's real database.

`frontend/playwright.config.ts` lists the full-stack specs in `testMatch`. A
new spec file that is not listed is never executed, so register it there.

Layout regressions are covered by these specs:

- `e2e/floating-menu.spec.ts` — at 1280×720 the last attribute dropdown of
  `/#/inventory/create` opens without growing the document
  (`document.scrollingElement.scrollHeight` is unchanged), stays fully inside
  the viewport, and is portaled to `body`. The second case covers the sale
  product search: the results list of `/#/sales/create` is a floating menu
  too, so it does not grow the page either.
- `e2e/kpi-strip.spec.ts` — on `/#/` the four KPI cards share one row, the
  lead amount stays on a single line with the ellipsis contract
  (`data-overflow="ellipsis"`, `white-space: nowrap`,
  `text-overflow: ellipsis`) and its text is intact, and the single count
  column is narrower than the three money columns
  (`money-money-money-count`; «Valor del inventario» replaced
  «Pedidos pendientes», whose count lives only in the Pedidos card). Its
  unpaid seed sale carries a `client_id`, per the anonymous-debt invariant.
- `e2e/modal-spacing.spec.ts` — the shared modal header contract holds for all
  six modals (client payment, client payment detail, create, delete, sale
  payment, discard changes): 12px padding below the header block, 20px margin
  above the first content block, `align-items: flex-start`, and an 18px
  line-height subline where the modal has one. The discard modal's
  `#discard-changes-body` adds no extra top padding. The client payment modal
  also fits the viewport at 1024×700 and 375×667: `overflow-y: auto` and its
  bounding box stays between 0 and the viewport height.
- `e2e/client-debt.spec.ts` — on `/#/clients/:id` a seeded unpaid sale shows
  `Saldo pendiente`; a partial client payment updates the header balance and
  the sale to `Parcial`; paying the rest yields `Sin deuda` and `Pagado`.
  Client payments allocate oldest sale first. A sale paid from
  `/#/sales/:id` invalidates the cached client query, so browser-back to the
  client detail refetches and shows the new `Saldo pendiente`. On `/#/clients`
  the card action `Pagar deuda de <name>` opens the same modal, and a partial
  payment updates the card `Saldo pendiente`.
- `e2e/lists.spec.ts` — debounced search resets to page 1 with one request and
  pagination sends `skip = 10 * (page - 1)` for clients, providers, users, and
  inventory (mocked API, hash routes).
- `e2e/dashboard.spec.ts` — besides the aggregate and offline-banner cases, a
  seeded unpaid sale (50 × 10.000) makes the «Cuentas por cobrar» card list the
  debtor with its COP amount in the `--destructive-ink` tone, the other four
  cards render (no receivables error state), and the page has no horizontal
  overflow at 1024px and 390px.

Date filter expectations (`e2e/filters.spec.ts`):

- At desktop widths, all page filters render in the compact two-row grid;
  there is no `Más filtros` control or desktop filter dialog, default values
  use `Todas`/`Todos`, and the page has no horizontal overflow.
- At mobile widths, filters are behind the accessible `Filtros` sheet with
  modal semantics, focus trapping, Escape close, body-scroll locking, and
  focus restoration.
- The date field is an editable `DD/MM/YYYY` text input; clicking or focusing
  it does not open the calendar.
- Only the calendar button (ARIA name starting with `Seleccionar fecha`) opens
  the popover.
- Typing `DD/MM/YYYY` applies the filter immediately and sends the Bogotá day
  bounds; clearing the field clears the filter.
- Choosing a day closes the popover, writes `DD/MM/YYYY` into the field, and
  sends the Bogotá day bounds (`start_date`/`end_date` or
  `min_date`/`max_date`) on the next request.
- `e2e/keyboard.spec.ts` keeps the month/year dropdown Escape behavior and
  focus restore for the same popover.

Sale-create layout expectations:

- The product search results are a floating menu portaled to the body
  (`#product-search-listbox`), anchored to the search input and as wide as
  it. They never take part in the form flow.
- The payment method dropdown is a portaled floating menu as well, so its
  options live outside the form (a click on an option is not a click inside
  the form).

## Contract parity

The FastAPI app is the reference. The Go API must match it.

Harness: `tests/contract` (build tag `contract`). Fixtures:
`testdata/contract/`.

```text
testdata/contract/
  auth/auth.json
  users/users.json
  inventory/catalog.json
  inventory/products.json
  clients/clients.json
  sales/sales.json
  supply-chain/providers.json
  supply-chain/supplier-catalogs.json
  supply-chain/purchase-orders.json
  dashboard/dashboard.json
  replay/                 # optional replay recordings
```

Each fixture contains `name`, `method`, `path`, `auth` (`none`, `superuser`,
or `user`), `body`, and `expect.status`. Optional keys:

- `capture`: maps a variable name to a response path (`id`, `items.0.id`,
  `user.id`). Later requests use `{{variable}}` in paths and bodies.
- `on_conflict`: when a create returns one of the listed statuses, the runner
  looks the resource up by natural key and reuses it. This keeps `PARITY-`
  named seed data reusable without cleanup.
- `compare`: `full` (default), `shape`, or `status`. Global aggregates use
  `shape` by default; set `CONTRACT_STRICT=1` to use their `strict_compare`
  mode (`full`) against an isolated legacy database.
- `content_type`: `form` for `/auth/login`; JSON otherwise.

The runner:

1. Starts an in-process Go `httptest` server on a temporary SQLite database
   (no port 8787 conflict).
2. Reads the legacy user profile from `POST /auth/login` and seeds matching
   Go users, so user fields compare without fixtures depending on local names.
3. Authenticates both sides and sends the same request to the Go server and
   `LEGACY_API_URL`.
4. Seeds through the API with stable `PARITY-` natural keys and captures
   generated IDs per side. No direct legacy database access.
5. Compares status, JSON object shape, array ordering, and values. Generated
   IDs, timestamps, and tokens are normalized; money is compared as a decimal.
6. Writes `testdata/contract/report.md` on failure, including the request,
   path-level differences, and skipped fixtures.

The harness compiles again after the PostgreSQL removal: `tests/contract`
referenced the deleted `config.Config.DBMode` field and could not build under
`-tags=contract`. The field was removed from the test harness only; no product
code changed. The recorded 67/67 parity remains from the last live run and was
not re-executed after this fix, so it must be treated as unverified until the
suite runs against a disposable legacy instance. Compilation of the tagged
harness was verified with `go vet -tags=contract ./tests/contract/`; the
parity result itself was not re-recorded.

### Commands

```bash
# Live run. LEGACY_API_URL may include /api/v1 or omit it.
LEGACY_API_URL=http://127.0.0.1:8011 \
CONTRACT_ALLOW_WRITES=1 CONTRACT_STRICT=1 \
LEGACY_USER=... LEGACY_PASSWORD=... \
LEGACY_REGULAR_USER=... LEGACY_REGULAR_PASSWORD=... \
  go test -tags=contract ./tests/contract -count=1

# Whole module tree with the tag (contract test skips when the legacy target
# and replay file are absent).
go test -tags=contract ./... -count=1

# Record legacy responses, then replay them without a live FastAPI instance.
CONTRACT_RECORD_DIR=/tmp/contract-replay \
LEGACY_API_URL=http://127.0.0.1:8011 CONTRACT_ALLOW_WRITES=1 \
LEGACY_USER=... LEGACY_PASSWORD=... \
  go test -tags=contract ./tests/contract -count=1
CONTRACT_REPLAY_FILE=/tmp/contract-replay/replay.json \
  go test -tags=contract ./tests/contract -count=1
```

`CONTRACT_ALLOW_WRITES=1` is mandatory for a live run because the harness
creates, updates, and deletes resources. Use only a disposable legacy
instance and database. Never point it at production or at the user's existing
`inventory` database. Recorded replay files redact token values, but treat
them as test data and do not commit credentials.

`LEGACY_REGULAR_USER`/`LEGACY_REGULAR_PASSWORD` are optional. Without them
the regular-user `403` fixture is skipped with a recorded reason. Money and
timestamps are normalized only for comparison; the harness never rewrites
responses.

### Parity matrix

| Module | Endpoints | Status |
|---|---:|---|
| Auth | 3 | Passed |
| Users | 5 | Passed |
| Inventory — catalog | 18 | Passed |
| Inventory — products | 6 | Passed |
| Clients | 5 | Passed |
| Sales | 10 | Passed |
| Supply chain — providers | 5 | Passed |
| Supply chain — supplier catalogs | 2 | Passed |
| Supply chain — purchase orders | 9 | Passed |
| Dashboard | 4 | Passed |
| **Total** | **67** | **Passed** |

`TestFixtureCoverage` fails if a fixture file drops one of the 67 endpoints,
if a module declares the wrong count, or if an unlisted endpoint appears.
Update the status column only after a verified run.

### Sale payment ledger (Go-only)

`GET /api/v1/sales/{id}/payments`, `POST /api/v1/sales/{id}/payments`, and
`DELETE /api/v1/sales/{id}/payments/{payment_id}` are an approved additive
divergence. The legacy API has no such routes, so they stay outside the
67-endpoint matrix and no fixture targets them. Cover them with Go service,
handler, integration, and repository tests instead.

The legacy sale-level `payment_method` is normalized away on the legacy side
of sale comparisons because the Go sale response omits it; payment rows keep
their own `payment_method`.


### Client debt and client payments (Go-only)

`POST /api/v1/sales/clients/{id}/payments` and `clients.debt_amount` are part
of the same approved additive divergence, so they stay outside the 67-endpoint
parity matrix. Coverage:

- `internal/adapters/inbound/httpapi/client_payment_integration_test.go`
  against SQLite:
  - Cache reconciliation after sale create, item add/update/delete, sale
    delete, client reassignment, and per-sale payment create/delete. Each step
    asserts the cached `clients.debt_amount` equals `SUM(max(total - paid, 0))`
    and, on SQLite, is stored as integer cents.
  - Batch allocation oldest first (`created_at ASC, id ASC`), partial and full,
    one method per batch, authenticated creator, `remaining_debt`, and the
    response shape.
  - One `client_payments` event per batch: `payment_id`, stored amount equal to
    the sum of its allocations, and one linked `sale_payments` leg per affected
    sale. Sale payment rows expose `client_payment_id` (null for opening,
    per-sale, and pre-`00005` rows).
  - Client payment history is paginated and ordered `id DESC`; detail returns
    the event plus its allocations, and a payment id outside the client (or an
    unknown id) is `404 Client payment not found`.
  - `reference` (≤255) and `note` (≤1000) are trimmed and returned on create,
    history, and detail; over-limit values are `422 VALIDATION_ERROR`; missing
    or blank values are `null`. A rejected request writes no event and no leg.
  - Both delete guards: a linked sale payment is `409
    PAYMENT_LINKED_TO_CLIENT_PAYMENT`, and a sale with linked allocations is
    `409 SALE_HAS_CLIENT_PAYMENTS`; rows, `amount_paid`, and stock are
    unchanged. Unlinked payment and sale deletes still return `200`.
  - The five documented reconciliation queries (unbalanced events, orphan
    allocations, cross-client allocations, `sales.amount_paid` vs ledger, and
    `clients.debt_amount` vs derived debt) return zero rows after the flows.
  - `404` unknown client; `422` no debt, zero/negative, overpayment, invalid
    method, more than two decimals, exponent/string/NaN/Inf/malformed amount,
    amount over the money ceiling, and more than 1,000 open sales.
  - No partial writes on every rejected payment.
  - `clients.updated_at` and contact fields stay unchanged by a payment.
  - A deliberately stale `clients.debt_amount` (too low or too high) never
    drives validation: the full payment still succeeds against the derived
    debt and an overpayment beyond the derived debt is rejected.
- `internal/db/client_payments_migration_test.go` proves migration `00005` on a
  fresh database: goose records version 5, both indexes and all six
  append-only/allocation triggers exist, and `PRAGMA foreign_key_check` is
  clean. An up→down→up round-trip keeps every `sale_payments` id and amount and
  drops only the event grouping (no backfill).
- `internal/adapters/outbound/persistence/client_debt_contract_test.go` runs
  `Lock`, `SetClientDebt`, `DebtSum`, and limited `DebtorSales`, including
  integer-cents storage, derived sums, debtor
  ordering, and the debtor limit.
- `internal/adapters/outbound/persistence/client_debt_concurrency_test.go`
  proves two concurrent client payments cannot overpay, a payment racing an
  item edit leaves the cache equal to the derived debt, and a sale client
  reassignment racing a payment neither deadlocks nor loses a cache update.
- `internal/db/client_debt_migration_test.go` proves the squashed baseline
  stores `clients.debt_amount` as integer cents, defaults new clients to zero,
  and rejects negative debt.
- `frontend/src/pages/Clients/Clients.test.tsx`,
  `frontend/src/pages/ClientDetail/ClientDetail.test.tsx`,
  `frontend/src/components/ClientPaymentModal/ClientPaymentModal.test.tsx`, and
  `frontend/src/hooks/useClient.test.tsx` cover debt display, the clients-list
  `Pagar` visibility and accessible name, modal opening for the clicked client,
  client-list/detail invalidation after a payment, the client page
  filters/pagination/navigation, the payment modal validation and pending
  state, and the invalidation keys after a payment.

### User options (Go-only)

`GET /api/v1/users/options` is an approved additive divergence. The legacy API
has no equivalent, so it stays outside the 67-endpoint matrix. It is covered
by Go handler tests, the repository contract, and an
HTTP integration test: regular-user access, `id`/`full_name`-only payload,
active-only results, name-only search, and the superuser-only `/users` list.

## Remaining risks

- The squashed baselines carry no backfills or rebuilds. The schema tests
  exercise every `Up`/`Down` file on a throwaway SQLite database.
- SQLite is the only database, so a green `go test ./...` covers every Go
  suite; no environment variable can silently skip a backend.

## Accessibility checks

- Every input has a label.
- Dialogs have `role="dialog"`, `aria-modal`, a title, focus trap, and focus
  restore.
- Dropdowns expose `aria-expanded`, `aria-controls`, and keyboard navigation.
- Errors use `role="alert"`.
- Skip link targets `#main-content`.
- Contrast and focus rings survive the es-CO/COP changes.

## Definition of Done for tests

- The changed behavior has at least one test.
- A bug fix has a regression test that fails before the fix.
- Contract parity is updated when an endpoint changes.
- New tests are deterministic and do not depend on wall-clock time or remote
  services.
