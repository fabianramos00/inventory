# Release

## Prerequisites

| Tool | Version |
|---|---|
| Go | 1.26+ |
| Wails CLI | 2.16+ |
| Node | 22+ |
| pnpm | 12+ |
| Platform webview deps | WebView2 / WebKitGTK 4.1 / system WebKit |

SQLite is the only database. The app creates the database file under the OS
config directory on first run; the installer bundles no database server.
SQLite contains the auth tables and the full business schema, so every module
works with no network or external service.

On Linux, Wails must be built with `-tags webkit2_41`. Ubuntu 26.04 ships
WebKitGTK 4.1 (`libwebkit2gtk-4.1-dev`) only, so the 4.0 ABI is unavailable.
## Versioning

- Semantic versioning: `MAJOR.MINOR.PATCH`.
- The version is stored in `wails.json` and the Go build info.
- Database schema version is tracked by goose, independent of the app version.
- Every release notes the app version and schema version.

## Build

```bash
# Seeds the SQLite database at SQLITE_PATH (default under the OS config dir).
SEED_EMAIL=admin@example.com SEED_PASSWORD='change-me-now' make seed
make seed-catalogs

# Install frontend dependencies
cd frontend && pnpm install --frozen-lockfile && cd ..

# Checks
go test ./...
go vet ./...
gofmt -l .   # must be empty
cd frontend && pnpm lint && pnpm test && pnpm build && cd ..

# Build the desktop app (Linux; see the WebKitGTK note above)
wails build -tags webkit2_41
```

`wails build` does not require a database. Wails compiles a temporary binary
with the `bindings` build tag to generate `frontend/wailsjs`; that entry point
skips config loading, database connection, and migrations. The database is
opened only when the built app runs, or for seed and parity tests.

The `Makefile` wraps the same steps: `make dev`, `make build`, `make test`,
`make lint`, `make verify`, `make seed`, and `make seed-catalogs`. Those targets
source `.env` when present. `make dev` sets `APP_ENV=development`, while
`make build` unsets `APP_ENV` and `ALLOW_DEV_ORIGINS`. Seeding uses the same
SQLite file as the app; set `SQLITE_PATH` to target a different file.

Platform builds:

```bash
wails build -platform linux/amd64 -tags webkit2_41
wails build -platform windows/amd64
wails build -platform darwin/universal
```

Artifacts land in `build/bin/`. Wails regenerates the `build/**` scaffold on
build; do not commit scaffold files or binaries.

Optional packaging:

- Windows: NSIS installer via the Wails build flag.
- macOS: `.app` bundle, signed and notarized.
- Linux: binary plus a `.desktop` file and icon; `.deb` or AppImage if the
  release process adds it.

## Configuration at install time

The app needs:

- A writable OS config directory for the SQLite file and config.
- An optional `SQLITE_PATH` override for the database file.
- A generated `SECRET_KEY` if one is not supplied.

Never ship a `.env` file or a secret in the installer. The first-run screen or
a documented pre-seed step supplies `SQLITE_PATH` when a non-default location
is required. An unwritable path produces a readable error and does not open the
main window.

Inside the app, configuration precedence is environment > OS config file
(`<OS config dir>/inventory-desktop/config.env`) > built-in defaults, and
empty values are ignored. The `Makefile` targets source `.env` first, so for
them the order is `.env` > process environment > built-in default.

## Migrations

- Migrations run at startup when `AUTO_MIGRATE=true`.
- A failed migration aborts startup.
- Before a release that includes migrations:
  1. Back up the database.
  2. Restore the backup into a staging database.
  3. Run the new build against staging.
  4. Verify login, dashboard, inventory, sales, and orders.
- Forward-only: a downgrade requires a tested restore, not a hand-written
  down migration.

Upgrading from a pre-release PostgreSQL build: there is no automatic import.
The app starts on a new, empty SQLite database at `SQLITE_PATH`. The
PostgreSQL data is untouched and must be exported and re-entered, or imported
with a one-off script, outside the app. A pre-squash SQLite database is not
upgraded either; start fresh (see [BACKEND.md](BACKEND.md#migrations)).

## Signing

| Platform | Requirement |
|---|---|
| Windows | Authenticode certificate; timestamp the signature |
| macOS | Developer ID, hardened runtime, notarization |
| Linux | Detached signature or published checksum |

Publish SHA-256 checksums with every artifact.

## CI

`.github/workflows/ci.yml` is the source of truth. It runs `make verify`, one
`go test -race ./... -count=1`, and `govulncheck` via `go run`. All Go suites
run on SQLite, so CI needs no database service. A red step blocks the release;
do not skip tests to ship.

Wails platform builds and the FastAPI-vs-Go contract parity suite when
`LEGACY_API_URL` is available remain release-time steps, not part of CI.
Playwright E2E is a documented follow-up: add it once the service/database
setup is reliable in CI.

## Release checklist

- [ ] Version bumped in `wails.json`.
- [ ] Docs updated, including `API-CONTRACT.md` and `DECISIONS.md`.
- [ ] Full Go and frontend test suites pass.
- [ ] Contract parity matrix shows 67/67 passed or documented differences.
- [ ] Database backup taken and restore tested.
- [ ] Migrations applied to a staging copy.
- [ ] Wails smoke test: launch, login, create sale, restart, data persists.
- [ ] Manual smoke test on each target OS.
- [ ] Installer and binary signed.
- [ ] SHA-256 checksums published.
- [ ] Release notes list user-visible changes, schema changes, and known
      issues.
- [ ] Security checklist in [SECURITY.md](SECURITY.md) has no open Critical
      or High findings.

## Rollback

1. Stop the app.
2. Restore the pre-release database backup.
3. Reinstall the previous signed build.
4. Confirm login and dashboard data.
5. Record the incident and the failed version in the release notes.

Never roll back only the binary if the schema changed.
