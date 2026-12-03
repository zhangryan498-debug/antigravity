# V1-S2 official price basis — evidence for formal review

Access date: 2026-12-03 UTC. Source-only audit; no production fix or qualification decision.
Base: `21114bf8effee6af2a0c95bede4e8a0f7cfafcd7`; ancestor: `473428f89839fa7ad8f47c3d412d5142b6ca3863`.
Branch: `a1r2/v1-s2-price-basis`. Preserve every pre-existing V1 file and its synthetic tests.

## Official evidence rows

All regions are `global`. Unit: USD per 1,000,000 tokens; micros column is USD microdollars per 1,000,000 tokens, not per token.
All access dates below are 2026-12-03 UTC. URLs and short attributed source lines are preserved in `v1-s2-sources/official-excerpts.md`.

| Provider / exact requested ID | Official URLs | Standard input / output USD per million | Input / output micros per million | Lifecycle and applicability | Anthropic snapshot |
| --- | --- | --- | --- | --- | --- |
| OpenAI / `gpt-4o-mini` | [Model](https://developers.openai.com/api/docs/models/gpt-4o-mini), [lifecycle](https://developers.openai.com/api/docs/deprecations) | 0.15 / 0.60 | 150000 / 600000 | Deprecated; scheduled shutdown 2027-01-14, not already shut down on access date. Source lists `gpt-4o-mini-2024-07-18`; standard uncached text rates still listed. No Batch/cached-input discount used. | N/A |
| Anthropic / `claude-3-5-haiku-latest` | [Lifecycle](https://platform.claude.com/docs/en/about-claude/model-deprecations), [historical price update](https://www.anthropic.com/news/3-5-models-and-computer-use), [IDs](https://platform.claude.com/docs/en/about-claude/models/model-ids-and-versions) | **Historical Haiku 3.5 family only: 0.80 / 4.00**, provider update 12/03/2024; no verified currently applicable alias rate | Historical family: 800000 / 4000000; current alias: N/A | Dated Haiku 3.5 retired on 2026-02-19. Historical family pricing does not prove exact alias resolution or current availability. | **no official mapping found** in bounded source set. `claude-3-5-haiku-20241022` is a documented retired snapshot, not a proved alias resolution. |
| Google / `gemini-2.5-flash` | [Model](https://aistudio.google.com/docs/models/gemini-2.5-flash), [lifecycle](https://aistudio.google.com/docs/deprecations#gemini-2.5-flash-models), [rates](https://aistudio.google.com/docs/pricing#gemini-3.5-flash-lite) | 0.30 / 2.50 **for documented automatic replacement routing** | 300000 / 2500000 for replacement | Shutdown date 2026-12-01 has passed. Source says requests automatically route to `gemini-3.5-flash-lite` at its rates. These are not a price qualification for an exact `gemini-2.5-flash` response identity. Original-model historical rates NOT established in this slice. | N/A |

Lifecycle lines quoted in saved sources distinguish a scheduled shutdown, an actual retired status, and an automatic replacement. Public documentation is not a live API verification.

### Gemini modality and tier

`providers.ts:569-590` sends `systemInstruction.parts[].text` and `contents[].parts[].text` to `generateContent`, requesting JSON text. There is no audio, image, video, cache, grounding, Batch, or Live API payload. V1 uses the same text-only path. The comparison uses **Standard / Paid Tier / uncached text input / text output**, not the free tier or audio/Batch rate. The source says output billing includes thinking tokens. V1 supplies only `promptTokenCount=10` and `candidatesTokenCount=5`; it does not supply `thoughtsTokenCount`. The five output tokens below assume no additional billable thinking. This cannot establish full real Gemini billing completeness.

## Offline arithmetic using actual V1 fixture usage

`server/test/v1-adapter-contract.test.ts:config/envelope` supplies input=10 and output=5 for all three providers. The fixtures set synthetic rates 150000/600000 micros per million for **every** provider and assert a rounded cost of 5 micros. Their matching number for OpenAI does not turn synthetic evidence into verified evidence.

Formula from `providers.ts:390-397`: `N = inputTokens * inputRateMicrosPerMillion + outputTokens * outputRateMicrosPerMillion`; round combined amount once, half up: `(N + 500000) / 1000000` with integer division. This is the server's rounding rule, not an assertion about provider invoice rounding.

| Requested provider/model | Official-rate arithmetic for fixture (USD; exact micros; rounded micros) | Production configured price in frozen source | Existing V1 synthetic result | Server-managed legacy estimate (separate fallback) |
| --- | --- | --- | --- | --- |
| OpenAI / `gpt-4o-mini` | `(10 * 0.15 + 5 * 0.60) / 1000000 = 0.0000045 USD`; 4.5 micros; **5** | **no configured price** | 5 micros, synthetic 150000/600000 | `round((10 + 5*3)/1000*500)` = **13** micros |
| Anthropic / `claude-3-5-haiku-latest` | Historical family only: `(10 * 0.80 + 5 * 4.00) / 1000000 = 0.000028 USD`; 28 exact micros; **28** rounded. Current exact alias price remains **N/A**. | **no configured price** | 5 micros, synthetic 150000/600000; 23 below historical-family comparison | `round((10 + 5*3)/1000*800)` = **20** micros |
| Google / `gemini-2.5-flash` | Replacement only: `(10 * 0.30 + 5 * 2.50) / 1000000 = 0.0000155 USD`; 15.5 micros; **16**. Exact original-model charge remains unqualified. | **no configured price** | 5 micros, synthetic 150000/600000; **11 fewer** than replacement comparison | `round((10 + 5*3)/1000*350)` = **9** micros |

The reproduction script `v1-s2-arithmetic.mjs` independently checks the rational amounts, rounding boundaries, legacy numbers, fixture usage, unchanged source blobs and empty default qualification catalog. It does not execute missing/invalid selected-price tests. The separate `price-configuration` command runs the existing `server/test/a1-price-configuration.test.ts`: empty catalog, rejected missing/mismatched catalog rates, region isolation, and production cost-rounding boundaries. Individual commands, UTC times, outputs and exit codes are saved in `v1-s2-check-results.json` and matching `v1-s2-*.log` files.

## Configuration and cost trace

Inspected source only; no live environment, credential file, secret, or sealed key was opened.

- `server/src/modules/ai/configuration.ts:7-12`: official routes select defaults `gpt-4o-mini`, `claude-3-5-haiku-latest`, `gemini-2.5-flash`. `readAiRouteConfiguration:27-40` accepts caller-supplied `*_MODEL` overrides and validates official base URLs.
- `configuration.ts:23`: default `qualifiedModels=[]`. At lines 35-39, catalog prices pass through `captureModelPrice` before populating eligible models. No production official rates are populated. Merely documenting a price does not modify that catalog.
- `index.ts:15` calls `readAiStartupConfig(process.env)` and `index.ts:35-37` passes its result into `createBusinessHubServer`. These are source statements, not a read of this machine's live configuration. `startup-config.ts:5-7` calls `readAiRouteConfiguration(env, catalog)`, then `readAiModelConfiguration(env, catalog, routes)`, and forwards the optional catalog. No startup production price table is supplied when catalog is absent.
- `configuration.ts:55-65`: `AI_TENANT_ROUTES` is JSON parsed with a strict Zod object schema: tenant key length 1-200; provider and region length 1-100; input limit 65536 characters. Invalid JSON/schema throws `AI_CONFIGURATION_INVALID`. It selects a route, not a price. The `*_MODEL` overrides at lines 8-10/34 are trimmed strings with default fallback; no separate `env.ts` model-price schema exists in this startup path. This trace uses only tracked source, never live environment or credential values.
- `acceptance.ts:25-40`: explicit model takes precedence over saved tenant default, then context `serverModel`. Selection must be eligible. It captures selected `model.price` into `config.modelPrice`, with region, provider base URL and model. Empty production catalog keeps opt-in generation unavailable.
- `app.ts:586-609`: server-managed config reads provider-specific model fields; no model price is inserted here. `app.ts:1482/1511/1629/1650` records `selected.config.modelPrice` alongside cost for single/batch generation persistence and audit paths. Documentation does not change that data flow.
- `providers.ts:26-40`: `ModelPrice` rates are safe, nonnegative integers in micros per million. Capturing requires exact provider/region/model match and an evidence reference; verified evidence also requires parseable checkedAt and contractReference. `synthetic` remains accepted at this layer for testing; provenance labels must not be confused with qualification.
- `providers.ts:369-374` repeats the default model selection for adapter callers. At 399-403, missing both price and region selects legacy behavior; a selected region with a missing/mismatched price throws `PROVIDER_NOT_CONFIGURED` (400).
- `providers.ts:390-397` computes integer rational cost with combined half-up rounding. Adapter exits at 472/543/614 use legacy rates 500/800/350 respectively when no selected price exists. Those are compatibility estimates, not official prices.
- Source diff against `473428f` and frozen V1 is checked offline. No production fix is part of this slice.

## Findings for He (no remediation applied)

1. Production has **no configured verified price** for any of the three entries. Synthetic fixture success is separate.
2. OpenAI standard-price arithmetic matches the V1 number after rounding, but the model is deprecated with a future shutdown. Do not report it already retired.
3. Haiku 3.5 dated snapshot is retired. A dated provider model-release update establishes historical family rates 0.80/4.00 USD per million. The exact `-latest` mapping remains unproved. Neither historical family rates nor a related model qualify this alias today.
4. Gemini requested identity has been retired/replaced per public docs. Replacement billing is documented at 0.30/2.50 USD per million; the V1 exact-model identity assumption cannot qualify a replacement. No allowed-model edit is made.
5. Gemini fixture has no thinking-token field. Current source charges using candidatesTokenCount alone; full billed output-token reconciliation remains a finding for a later scoped decision.
6. Legacy estimates differ from official OpenAI and Gemini-replacement arithmetic. They are not configured model prices.
7. Bailian `cn-beijing` and `ap-southeast-1` remain **N/A under Condition 5/J-Q3**; no network access, price lookup, credentials or eligibility change for Bailian.

## Verification and scope

`v1-s2-run-checks.mjs` runs the commands saved in `v1-s2-check-results.json`; each command has its own log and fresh exit code. Full backend tests, repository lint and backend build are included. Frontend runtime/e2e tests are outside this evidence-only slice. The checks reuse installed local app/server dependencies through ignored junctions; no dependency installation occurred.

The first runner attempt failed before tests because backslashes in NODE_OPTIONS were interpreted as escapes. `v1-s2-initial-preload-failure.log` preserves that diagnostic; the guard path was normalized to forward slashes before rerunning. The arithmetic command is rerun after adding the newly verified Anthropic historical-family calculation. Do not treat a started or failed command as a passing check.

`v1-s2-integrity-checks.log` records the new-file-only secret scan (counts only), source-scope checks, unchanged V1 evidence and main baseline, and staged whitespace validation. `v1-s2-sources/artifact-sha256.txt` lists every S2 file except itself; the manifest hash is supplied separately in the handoff. HEAD/tree and final clean status are checked after commit and returned in the handoff to avoid self-referential commit hashes. Only a successful commit and those final checks establish frozen delivery.

### Pre-freeze rejection remediation

Input review: shared `review-v1-s2-role1-prefreeze-21114bf.md`, SHA256 `30AA2453844F5F92FFDF203716A2EA8276E91F944540DDBB746DC79124697E96` (verified locally). Review/outcome documents remain reviewer-owned.

| Review item | Remediation and proof |
| --- | --- |
| 1: script parent-path error | One project URL with six parent components is reused for all fixture/source reads. Arithmetic's fresh exit/output is in `v1-s2-arithmetic.log`. |
| 2: unsupported verification/freeze claims | Claims now name the actual separate commands, logs and manifest. No claim that the arithmetic script runs price-selection tests. Freeze state is determined by post-commit handoff checks. |

0 provider API calls and 0 sign-ins were performed in this slice. Only official public documentation was opened; see the network access log. These counts describe this task's actions, not packet captures of the research service. Repository tests run under the existing V1 egress guard with scrubbed child environment; documentation access is separate from test traffic.

Evidence limitations: no live API verification; no official Anthropic exact-alias mapping found in the bounded source set; no original Gemini 2.5 Flash historical-rate evidence obtained. Its documented replacement rate is kept separate. Findings remain for He; this document does not declare V1 qualification, provider readiness, reviewer approval or permission to enable eligible models.

## Fresh local check results

| Check | Exit | Saved output |
| --- | --- | --- |
| contract | 0 | v1-s2-contract.log |
| price-configuration | 0 | v1-s2-price-configuration.log |
| server | 0 | v1-s2-server.log |
| lint | 1 | v1-s2-lint.log |
| build | 0 | v1-s2-build.log |
| arithmetic | 0 | v1-s2-arithmetic.log |

Lint diagnostic (actual command output; production source is unchanged):

```text
{
  "name": "lint",
  "command": [
    "node",
    "server/test/v1-run-offline.mjs",
    "lint"
  ],
  "cwd": "D:\\work\\antigravity\\.worktrees\\v1-s2-price-basis\\businesshub-studio\\",
  "startedAtUtc": "2026-12-03T16:07:03.688Z",
  "finishedAtUtc": "2026-12-03T16:07:03.812Z",
  "exit": 1,
  "signal": null,
  "errorCode": null
}
V1_EGRESS {"externalAttempts":0,"rejectedAttempts":0,"controlAttempts":0,"controlRejected":0,"unexpectedAttempts":0,"delegatedTransports":0,"externalDelegations":0,"externalConnections":0,"loopbackConnections":0}
V1_EGRESS {"externalAttempts":0,"rejectedAttempts":0,"controlAttempts":0,"controlRejected":0,"unexpectedAttempts":0,"delegatedTransports":0,"externalDelegations":0,"externalConnections":0,"loopbackConnections":0}
node:internal/modules/cjs/loader:1607
  throw err;
  ^

Error: Cannot find module 'D:\work\antigravity\.worktrees\v1-s2-price-basis\businesshub-studio\app\node_modules\eslint\bin\eslint.js'
    at Module._resolveFilename (node:internal/modules/cjs/loader:1603:15)
    at wrapResolveFilename (node:internal/modules/cjs/loader:1145:27)
    at defaultResolveImplForCJSLoading (node:internal/modules/cjs/loader:1169:10)
    at resolveForCJSWithHooks (node:internal/modules/cjs/loader:1196:12)
    at Module._load (node:internal/modules/cjs/loader:1370:5)
    at wrapModuleLoad (node:internal/modules/cjs/loader:261:19)
    at Module.executeUserEntryPoint [as runMain] (node:internal/modules/run_main:171:5)
    at node:internal/main/run_main_module:33:47 {
  code: 'MODULE_NOT_FOUND',
  requireStack: []
}

Node.js v26.13.1

```

Round status: partial
Remaining: Repository lint failed; all other recorded checks passed. Formal review and model qualification remain pending.
Next slice: Inspect the saved lint diagnostic and resolve the check invocation or report the inherited production lint blocker within the existing evidence-only scope; rerun only the affected check and append a new local evidence commit.
