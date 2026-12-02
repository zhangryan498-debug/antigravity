# A1 B1 — tenant defaults and scoped model preferences

Branch: `a1/b1-model-preferences`
Required parent: `07b1c0f83cf5660db30f75ca6d051d0ed245a95e`
Work directory: `D:\work\antigravity\businesshub-studio\.worktrees\backend-a1-b1-model-preferences\businesshub-studio`
Signed amendment SHA-256 verified: `AD7BD45DB98BB0C883C75CB34E7B087D31DDF82458625245E20204F5DAF45E18`.

## Interface and compatibility

- `TenantRecord.defaultModel?: string`; nullable additive SQL column `tenants.default_model`. Existing tenants retain no opt-in/default.
- `AiModelPreferenceScope`: authenticated tenant ID, user ID, configured provider and region. Stored separately from tenant settings with `modelId` and last known `displayName`.
- `getAiModelPreference(scope)` returns the exact stored ID/label or null, without writes or discovery. It does not resolve generation models.
- `setTenantDefaultModel(tenantId, model | undefined)` sets/clears the default without touching personal preferences. The caller must enforce administrator permission and eligibility in B2/B3.
- `acceptAiModelPreference(scope & { model?: { modelId, displayName } })` is the single/whole-batch acceptance boundary. Call once after authorization/eligible-model validation and before transport. Explicit selection upserts once, including a pin equal to the default. Omission deletes once, including absent rows. Membership, circuit and current daily-spend checks execute within the transaction. Errors carry `MEMBERSHIP_REQUIRED`, `AI_CIRCUIT_OPEN`, or `BUDGET_EXCEEDED`; malformed internal selection/scope rejects before a transaction. No HTTP interface/error mapping is introduced in B1.
- SQLite uses BEGIN IMMEDIATE; PostgreSQL uses a dedicated transaction client and locks the tenant/membership before writing, including when resetting an absent row. No request timestamp or response-completion write can overwrite a later commit.
- `removeMembership(tenantId, userId)` deletes that membership; the composite FK cascades only its preferences. An inactive-status trigger also clears only those rows in both stores.
- SQLite migration 003 is additive and supports adopting an already-upgraded unversioned database. Existing migration identity checks remain unchanged. PostgreSQL adds the nullable column and preference table idempotently through its experimental schema.

## Changed paths

- `server/src/db/repository.ts`: types, defaults, scoped preference read/acceptance and membership removal in both repositories.
- `server/src/db/migrations.ts`: register migration 003 and compatible unversioned adoption.
- `server/sql/migrations/sqlite/003-ai-model-preferences.sql`: additive default, independent preference table, FK and inactive-membership trigger.
- `server/sql/postgres-schema.sql`: equivalent additive experimental schema and lifecycle trigger.
- `server/test/a1-model-preferences.test.ts`: SQLite acceptance contract and explicit real-PostgreSQL skip.
- `server/test/a1-model-preferences-postgres.test.ts`: PostgreSQL client-mocked transaction contract, explicitly not database evidence.
- `server/test/m1-migrations.test.ts`, `server/test/m1-migration-regression.test.ts`: migration-count expectations track the declared migrations; failure fixtures target the next version.
- `server/test/evidence/`: full raw logs, exit receipt and this report.

## Verification

All commands ran in the work directory above, with no provider credentials requested or read. No external provider traffic, including zero Bailian calls. No Codex CLI, route changes, pushes, merges, CI or dependency-manifest changes. Dependencies: server node_modules reuses the existing project dependency directory via a junction; app dependencies installed from the unchanged lockfile with `npm --prefix app ci --offline --ignore-scripts --no-audit --no-fund` (exit 0). The unavailable Python alias produced no code changes; edits used Node and file patches.

| Evidence | Command | Exit | Passed | Failed | Skipped |
| --- | --- | --- | --- | --- | --- |
| Focused combined | `npm --prefix server test -- a1-model-preferences m1-migrations m1-migration-regression` | 0 | 24 | 0 | 1 |
| SQLite new contract | Same focused run, SQLite describe block | 0 | 7 | 0 | 0 |
| SQLite migration regressions | Same focused run, two migration files | 0 | 10 | 0 | 0 |
| PostgreSQL mocked client | Same focused run, postgres test file | 0 | 7 | 0 | 0 |
| PostgreSQL real, experimental | Explicit skipped case | not executed | 0 | 0 | 1 |
| Unified check | `npm --prefix app run check` | 0 | 1015 | 0 | 1 |
| New PostgreSQL test lint | `node app/node_modules/eslint/bin/eslint.js --config app/eslint.config.mjs server/test/a1-model-preferences-postgres.test.ts --max-warnings 0` | 0 | n/a | 0 | 0 |
| Whitespace | `git diff --check` | 0 | n/a | 0 | 0 |

Unified breakdown: tooling 35, app 405, server 448 passed / 1 skipped, browser 127. All nine unified stages passed. The PostgreSQL mock file was added after the unified server-test discovery; its seven tests and lint were verified separately after addition. No production source changed during the unified run.

SQLite checks cover legacy absence and restart persistence, four independent isolation dimensions, replacement, repeated reset, an explicit pin equal to the default, one upsert/delete per single or whole-batch acceptance, no tenant-setting writes, circuit/budget/membership/validation denial, synthetic commit failure with rollback, membership deletion and deactivation isolation, and reversed response completion preserving the later committed pin/reset.

PostgreSQL simulated-client checks cover exact scoped parameters, remembered ID/label read, dedicated-client transaction ordering/row locking, one write per single/batch, zero tenant writes, pre-write failures, rollback and client release. They do not prove SQL execution, FK/trigger behavior, isolation or concurrency on a PostgreSQL engine. No isolated PostgreSQL service/client was available from the checked local commands; no connection string or credentials were opened. PostgreSQL remains experimental and unverified on a real database.

## Review and remaining scope

This is a B1 local deliverable for Role 1 first review, then same-revision Role 2 cross-review. No review approval is claimed. B2 list/settings authorization and B3 HTTP integration, model eligibility, captured batch models, transport timing and end-to-end acceptance tests remain separate dispatched slices. B1's storage tests use an acceptance operation for a whole batch; routes are deliberately unchanged. A real PostgreSQL run requires an isolated service and its own evidence. No live/API integration qualification is claimed; V1–V4 remain outside this storage slice.
