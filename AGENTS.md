# AGENTS.md — Inventory Desktop

This file is the root rulebook for every agent working in this repository.
Read it before touching anything.

## Project

**Inventory Desktop** is a Wails v2 desktop application for a hardware store
(ferretería). It is based on two legacy web projects that are **read-only
references**:

- `../inventory-api` — FastAPI API (the contract source of truth).
- `../inventory-app` — React 19 + Vite web client (the UI source of truth).

The desktop app embeds a React frontend and runs a Go REST API on loopback.
The Go API mirrors the legacy FastAPI `/api/v1` contract. SQLite is the only
database, stored under the OS config directory.

Project status: **feature-complete.** Release is pending external
packaging and signing.

## Stack

| Layer | Technology |
|---|---|
| Desktop shell | Wails v2 (Go) |
| Backend | Go 1.26, standard library `net/http` |
| Database | SQLite; GORM in outbound adapters; `goose` migrations |
| Auth | JWT access + refresh tokens, bcrypt |
| Money | `shopspring/decimal` in Go, integer cents in SQLite |
| Frontend | React 19, TypeScript 6, Vite 8, pnpm |
| Data fetching | TanStack Query v5, axios |
| Forms | react-hook-form, zod |
| Styling | CSS Modules and design tokens |
| Testing | Go `testing`, Vitest, Playwright |

## Architecture invariants

- Wails embeds the frontend; the Go backend runs an HTTP server bound to
  `127.0.0.1` on a dynamic port.
- The React app calls the Go API through axios, not through Wails bindings.
- Only the base URL is delivered through a Wails binding (`GetAPIBaseURL`).
  In browser dev mode, `VITE_API_URL` is the fallback.
- The API prefix is `/api/v1` and must match `docs/API-CONTRACT.md`.
- Persistence and security are behind ports/adapters: services depend on
  `internal/ports/{inbound,outbound}`, never on GORM, SQLite drivers, JWT, or bcrypt.
  Outbound adapters live under `internal/adapters/outbound/`; inbound adapters
  live under `internal/adapters/inbound/`.
- Business data is never stored in browser storage.
- Migrations are versioned SQL files run by `goose`.
- SQLite contains the auth tables and the full business schema.
- Cross-device sync is not implemented. Do not invent sync behavior in a
  feature task; follow `docs/SYNC.md`.
- The loopback server must never bind to `0.0.0.0`.
- Tokens are sent as `Authorization: Bearer <access_token>`.

## Locale, money, and time

- Locale: `es-CO`.
- Currency: Colombian peso (COP), displayed as `$ 1.234,56`.
- Dates displayed as `DD/MM/YYYY`.
- Timestamps stored in UTC and serialized as RFC 3339.
- Dashboard day grouping uses `America/Bogota`.
- All UI copy is Spanish. Code, comments, commits, and docs are English.

## Repository layout

Current:

```text
AGENTS.md
README.md
opencode.json
.opencode/agents/
docs/
```

Current code:

```text
main.go, app.go, main_bindings.go, wails.json
cmd/             # server, seed
internal/
  domain/        # entities and domain errors
  ports/         # repository interfaces
  application/   # use cases; depends only on ports
  adapters/
    httpapi/     # inbound HTTP adapter
    persistence/
      gormstore/ # GORM repository adapters
  auth/          # JWT, passwords, refresh tokens
  config/        # env and app config
  db/            # connection + goose runners
  bootstrap/     # store wiring
migrations/
  sqlite/        # full business schema
frontend/        # copied React app
docs/
```

## Roles and permissions

Developer roles are the only roles allowed to write code or commit:
`frontend`, `backend`, `devops`, `qa`.

| Role | Edits | Commits | Scope |
|---|---|---|---|
| `manager` | Markdown only | No | `docs/work/manager/**` |
| `product` | Markdown only | No | `docs/work/product/**` |
| `ux-designer` | Markdown only | No | `docs/work/ux/**` |
| `frontend` | Code + docs | Yes | `frontend/**` |
| `backend` | Code + docs | Yes | `main.go`, `app.go`, `main_bindings.go`, `internal/**`, `cmd/**`, `migrations/**`, `go.mod`, `go.sum` |
| `database` | Markdown only | No | `docs/work/database/**` |
| `qa` | Tests only | Yes | `frontend/**/*.test.*`, `frontend/e2e/**`, `internal/**/*_test.go`, `tests/**`, `testdata/**` |
| `security` | Markdown only | No | `docs/work/security/**` |
| `devops` | Build/CI + docs | Yes | `wails.json`, `build/**`, `.github/**`, `scripts/**`, `Makefile` |

Non-developer agents produce reports and specifications under their
`docs/work/<role>/` folder. They never modify application code, migrations,
build scripts, or configuration.

Cross-boundary changes require the owning agent to make the change. If a
backend change needs a frontend adjustment, backend reports the required
change to `frontend`; it does not edit `frontend/`.

## Planning and commit gate

- Every batch starts with a short written plan: scope, files, agents, checks,
  and expected commit shape. Do not start implementation or delegate work
  until the user approves the plan.
- Approval to plan, improve, fix, review, document, continue, or investigate is
  **not** approval to commit.
- Before any commit, every AI agent (manager, frontend, backend, devops, qa, or
  any other role) must group changes into coherent logical commits and propose
  each commit message, exact file list, and checks for explicit user approval;
  if rejected, do not commit.
- A commit requires an explicit user instruction containing the word "commit"
  for the current batch.
- The manager must list the staged files and commit message before a developer
  runs `git commit`.
- Before each commit, every AI agent must run the Ponytail over-engineering
  review on the current diff. If Ponytail finds findings, report them and ask
  the user whether to apply them or continue with the proposed commit; do not
  silently apply or skip them. If the user chooses to continue, preserve the
  findings in the commit proposal/verification note. If there are no findings,
  proceed with the normal commit proposal gate.
- Approval to implement is not approval to commit. Already-created commits must
  not be amended, rebased, or otherwise rewritten; use follow-up commits.
- If the user does not mention committing, leave the work uncommitted and report
  it as ready for review.

## Commit policy

- **No agent commits unless the user explicitly asks.**
- Only `frontend`, `backend`, `devops`, and `qa` may commit.
- `qa` commits test code only.
- `devops` commits build, CI, packaging, and release changes only.
- `git push` is always denied.
- Commit only files inside the agent's owned scope.
- Before committing, run the relevant checks: formatter, linter, tests, build.
- Never commit secrets, `.env` files, tokens, database dumps, or credentials.
- Commit message format: `type(scope): imperative summary`
  (`feat(frontend): add product filters`, `fix(api): reject oversell`).
- Do not amend, rebase, force-push, or create empty commits.

## Agent context requirement

Every file in `.opencode/agents/` must contain role-specific context, not a
generic job description. At minimum:

1. Project context: stack, status, locale, and legacy references.
2. Owned paths and explicit read-only areas.
3. Required reading with exact file paths.
4. Domain context relevant to the role (business rules, schema, threat
   model, or design system as applicable).
5. Technical context relevant to the role (commands, patterns, known quirks,
   or build constraints).
6. Workflow and handoffs.
7. Permission and commit rules.
8. A concrete output format.

If an agent lacks the context it needs, stop and update its definition before
working.

## Read order

Every agent reads only what its role needs:

1. `AGENTS.md` (this file).
2. `docs/ARCHITECTURE.md` for system boundaries.
3. `docs/DOMAIN.md` for business rules.
4. `docs/API-CONTRACT.md` for endpoint behavior.
5. Its role document: `docs/FRONTEND.md`, `docs/BACKEND.md`,
   `docs/TESTING.md`, `docs/SECURITY.md`, or `docs/RELEASE.md`.
6. `docs/SYNC.md` when offline behavior, sync, or local SQLite is involved.
7. Legacy source files relevant to the task.

Do not bulk-read `node_modules`, `.venv`, build output, or the entire legacy
repositories.

## Workflow

1. `manager` frames the task, identifies affected modules, and delegates.
2. `product` defines requirements and acceptance criteria (when behavior
   changes).
3. `ux-designer` produces the interaction and visual spec (when UI changes).
4. `backend` changes the Go API and database access.
5. `frontend` changes the React app.
6. `qa` verifies behavior, adds tests, and checks API parity.
7. `security` reviews auth, data handling, and desktop boundaries.
8. `devops` updates build, packaging, and release steps.
9. `manager` confirms the Definition of Done.

Database schema changes are proposed by `database` and implemented by
`backend`. Security findings are implemented by the owning developer.

## Parallel execution and handoffs

The manager may run independent subagent tasks in parallel by emitting multiple
`task` calls in one message. Parallel work is allowed only when file scopes do
not overlap and the module contract is frozen.

- Freeze the module contract before implementation.
- `backend` and `frontend` may run concurrently after the freeze; neither edits
  the other's scope.
- Read-only reviews (`database`, `security`, `product`, `ux-designer`) may run
  alongside implementation when their inputs are defined.
- `qa` may author tests from the contract in parallel; integration verification
  starts after both implementations exist.
- Cap concurrent developer tasks at 2–3. Never parallelize agents that write
  the same file family.

Subagents do not message each other directly. If another scope must change,
return a `HANDOFF` block to the manager:

```text
HANDOFF
Target: frontend | backend | devops | qa | database | security | product | ux-designer
Reason: <one sentence>
Files: <exact paths>
Change: <what must change>
Acceptance: <how to verify>
Blocked: yes | no
```

The manager delegates the handoff to the owning agent and relays the result.
Subagents must not wait for direct messages and must not edit another agent's
scope.

## Definition of Done

A task is done only when:

- Behavior matches `docs/API-CONTRACT.md` and `docs/DOMAIN.md`.
- Money uses decimal arithmetic end to end; no float arithmetic in Go.
- Inputs are validated at the trust boundary.
- Errors use the documented shape and do not leak internals.
- Accessibility basics are preserved (labels, focus, keyboard, contrast).
- Tests cover the changed behavior.
- Formatting, linting, tests, and build pass.
- Relevant docs are updated in the same change.

## Engineering rules

- Prefer the standard library and installed dependencies over new packages.
- No dependency without a documented reason in `docs/DECISIONS.md`.
- No speculative abstractions, factories, or configuration for a single use.
- No comments unless they explain why, not what.
- Delete dead code instead of leaving it for later.
- Keep the shortest working diff that solves the root cause.
- Migrations: reversible by default (Down block required), immutable after
  release; see docs/BACKEND.md.
- Never simplify away validation, security, data-loss protection, or
  accessibility.
- Mark deliberate shortcuts with a `ponytail:` comment naming the ceiling and
  the upgrade path.

## Testing rules

- Go: table-driven unit tests for services; `httptest` for handlers;
  integration tests against a real SQLite database.
- Frontend: Vitest for hooks, utilities, and components; Playwright for
  critical flows.
- API parity: run the same request fixture against FastAPI and Go and compare
  status, shape, and values. Differences must be documented.
- New non-trivial logic leaves at least one runnable check behind.

## Security rules

- Bind the API to loopback only and use a random port.
- Require bearer auth on every endpoint except login, refresh, logout, and
  health.
- Never log passwords, tokens, secrets, or full request bodies.
- Validate all input server-side; never trust the frontend.
- Keep secrets out of source control; use environment variables or the OS
  config directory.
- Treat `localStorage` token storage as a known risk and document mitigations.
- Protect the local SQLite file (owner-only permissions) and document that it
  is not encrypted at rest yet.
- Follow `docs/SECURITY.md` for audits and severity reporting.

## Documentation rules

- `docs/` is the source of truth for this project.
- If code and docs disagree, stop and resolve the conflict explicitly.
- Update the affected docs in the same change as the code.
- Do not duplicate large sections; link to the owning document.
- Non-developer deliverables go under `docs/work/<role>/`.
