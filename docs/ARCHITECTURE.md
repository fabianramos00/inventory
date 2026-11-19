# Architecture

## Context

Inventory Desktop packages the existing GestiónStock web UI and replaces the
hosted FastAPI service with a Go service that runs inside the desktop app.
SQLite is the only database and is embedded in the application's data
directory.

Goals:

- Reuse the React application and its data-fetching patterns.
- Preserve the `/api/v1` contract used by the current frontend.
- Run without a remote API server.
- Keep the backend on loopback and the database external to the UI process.
- Support standalone operation with no external database server.

Non-goals:

- Cross-device synchronization (future work, not implemented).
- Multi-tenant hosting of the desktop app.
- Rewriting the UI from scratch.

## Runtime model

```text
Wails process
├── Go main goroutine
│   ├── load config
│   ├── bootstrap stores
│   ├── run goose migrations
│   ├── start HTTP server on 127.0.0.1:<ephemeral>
│   └── run Wails event loop
├── HTTP handler goroutines
└── WebView process
    └── React app → axios → http://127.0.0.1:<port>/api/v1
```

There is exactly one Go process and one React app per running instance. SQLite
runs in-process against a local file.

## Startup sequence

1. Wails starts `main.go`.
2. Config loads from, in order: environment variables, the OS config file,
   built-in defaults.
3. The SQLite database opens at `SQLITE_PATH` (default under the OS config
   directory); an open failure is fatal.
4. `goose` migrations run when `AUTO_MIGRATE=true` (default). A failed
   migration stops startup and leaves the database unchanged.
5. The HTTP server listens on `127.0.0.1:0`; the OS assigns a free port.
6. The server URL is stored for the `GetAPIBaseURL` binding.
7. Wails opens the window and serves the embedded frontend.
8. React bootstraps the API base URL through the binding, then renders.

Shutdown closes the HTTP server, waits for in-flight requests, and closes the
active store. Wails window close is the trigger.

## API boundary

- Prefix: `/api/v1`.
- Transport: HTTP/JSON over loopback.
- Authentication: `Authorization: Bearer <access_token>`.
- Public endpoints: login, refresh, logout, and `GET /healthz`.
- `GET /healthz` returns `{"status":"ok","database":"sqlite"}`; it exposes no
  business data.
- Access tokens carry `iss=inventory-desktop/sqlite`, `iat`, and a random
  `jti`. Verification requires the expected issuer and HS256.
- The server never binds `0.0.0.0`.
- CORS always allows the Wails webview origin. In dev mode
  (`APP_ENV=development` or `ALLOW_DEV_ORIGINS=true`) it also allows the Vite
  origin (`:5173`), the Wails dev webview origin
  (`wails://wails.localhost:34115`, plus `http://wails.localhost:34115`), and
  the Playwright preview origin (`:4173`).
- The API is the only way React reads or writes business data. Wails bindings
  are limited to the base URL and window lifecycle.

A loopback server is reachable by other local processes. The threat model
therefore relies on bearer authentication, a random port, and not exposing
the port in logs. See [SECURITY.md](SECURITY.md).

## Frontend bootstrap

The legacy app reads `import.meta.env.VITE_API_URL` at module load time. The
desktop app cannot use a build-time port, so bootstrap changes:

```text
main.tsx
  └── await GetAPIBaseURL()            # Wails binding
        └── setApiBaseUrl(url)         # axios.defaults.baseURL
              └── render(<App />)
```

- In the Wails runtime, `GetAPIBaseURL()` is the source.
- In browser dev, if the binding is unavailable, use `VITE_API_URL`, then
  `http://127.0.0.1:8787/api/v1`.
- The API base URL must be set before the first request. No component may
  import axios and fire a request during module evaluation.

Routing uses `HashRouter` in the desktop build. The Wails asset server does
not need SPA history fallback, and deep links keep working after reloads.
Browser dev may keep `BrowserRouter` behind a compile-time switch; tests must
cover the desktop router.

## Database

Persistence and security sit behind ports/adapters. `internal/domain` holds
entities and domain errors, `internal/ports/inbound` holds use-case interfaces,
`internal/ports/outbound` holds repository and security interfaces,
`internal/application` depends only on those interfaces, and adapters live under
`internal/adapters/{inbound,outbound}`. See [DECISIONS.md](DECISIONS.md)
ADR-0011 and ADR-0014.

One GORM store in `internal/adapters/outbound/persistence/gormstore` implements
the outbound repository ports. GORM appears only in that
adapter and in the DB open helpers under `internal/db`; domain, ports,
application, and inbound HTTP stay GORM-free. `internal/bootstrap` may hold the
opaque `*gorm.DB` handle while wiring. Migrations remain goose SQL, never GORM
AutoMigrate. Raw SQL stays available inside the adapter for dashboard
aggregates, stock locking, and any query where a hand-written statement is
clearer or faster.

SQLite:

- GORM driver `github.com/glebarez/sqlite` (pure Go, no CGO).
- Opened through GORM with foreign keys, a 5-second busy timeout, and WAL
  enabled. The parent directory is always tightened to `0700`, a symlink at the
  database path is rejected, and the database file plus any existing
  `-wal`/`-shm` sidecars are best-effort set to `0600`.
- Migrations in `migrations/sqlite/`, embedded in the binary and run through
  goose.
- The auth tables and the full business schema exist today
  (`00001_core.sql` through `00004_purchases.sql`).
- SQLite is not encrypted at rest (see
  [DECISIONS.md](DECISIONS.md#adr-0021--sqlite-offline-mode-is-visible-and-unencrypted-in-v1)).
- Booleans are stored as `0`/`1`; timestamps are stored as fixed-width UTC
  text so lexical comparisons stay correct, and parsing accepts RFC 3339
  with variable fractional seconds.

The default SQLite location is
`<OS config dir>/inventory-desktop/data/inventory.sqlite`; `SQLITE_PATH`
overrides it.

Future sync is **not implemented**. Supporting it later will require stable
sync identifiers, reliable timestamps, tombstones, and an outbox for local
changes. See [SYNC.md](SYNC.md) for the constraints that future work must
respect.

## Configuration

Configuration keys and defaults live in [`.env.example`](../.env.example).
Precedence is environment > OS config file > defaults. The config file lives in
the OS config directory, never in the repository, and secrets are never logged.
See [BACKEND.md](BACKEND.md#configuration).

## Layout

Repository layout lives in [AGENTS.md](../AGENTS.md#repository-layout).

Dependency direction: `adapters/inbound/httpapi → ports/inbound ← application →
ports/outbound ← adapters/outbound/{persistence,security}`. Persistence adapters
sit on `db`. The domain package is shared by all layers. `application` never
imports SQLite drivers, concrete adapters, or security implementations.
`adapters/inbound/httpapi` never issues SQL and never imports `application`.

## Failure modes

| Failure | Behavior |
|---|---|
| SQLite open or migration failure | Startup aborts; app does not open |
| Migration failure | Startup aborts; database left at the last successful version |
| Port unavailable | Retry with a new ephemeral port |
| Frontend bootstrap failure | Error screen; no unauthenticated requests are fired |
| Expired access token | Frontend refresh flow; logout on refresh failure |
| Refresh token reuse | Token rotation invalidates the old token |

## Decisions

Architecture decisions and their rationale live in
[DECISIONS.md](DECISIONS.md).

## Agent workflow

Reviews of project code are delegated to the agent that owns the file:
`frontend`, `backend`, `devops`, `qa`, or `ux-designer`. Each owner inspects
the code in its scope, runs the checks for that scope, and reports its findings.

The manager does not run project-code inspection commands (grep, cat, tests, or
builds) to investigate. It collects the agent findings, resolves scope
overlaps, and decides what ships.
