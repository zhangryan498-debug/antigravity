# S11-F4 v3 offline proof receipt

Sweep 11, Amendment B1, b1-converged-r5.md line 326. Local verification on 2026-12-15.
Branch `sweep11/s11-f4-offline-wire-e2e` started at origin/main `9b0347c9a7465f7aa48e4344791e2cfa104c1017`.
R2 tested revision: `7cabe379c72178a19a89b7bfb0a1fb1b4bf83aa3` on Windows with Node 26.13.1. The following commit changes only this receipt.

| Revision | Commit | Change |
| --- | --- | --- |
| Slice 6 | `80684bfbd2bb69b9c9db8ac1bdec15685de33191` | Original receipt. Node 22 CI run 49640855521 failed six checks in groups 3 and 4 because SQLite serialization was unavailable. |
| R2 | `7cabe379c72178a19a89b7bfb0a1fb1b4bf83aa3` | Checkpoint SQLite and scan the required database and optional WAL and SHM files. Verify a stored configRef in group 3 and tenantId in group 4 before testing for absent canaries. |

A separate local probe disabled serialization on the SQLite instance. The helper rejected an empty needle, found a stored value and rejected an absent value. The full local suites used the standard runtime. Hosted Node 22 verification remains pending.

## Verification boundary

- Custom endpoints - API integration: contract-verified, NOT live-verified
- 9 first-batch CLIs - API integration: contract-verified, NOT live-verified

Live providers, live CLI binaries, live Shopify, live PostgreSQL, and `worker1` are NOT live-verified.
The local stack used SQLite, a loopback wire stub and simulated CLI responses.
The CLI fixtures cover Codex, Antigravity, Claude Code, Workbuddy, Qoder, Kimi Code, OpenCode, Command Code and Hermes.
The results below describe the local runs. They do not establish hosted CI or release readiness.

## Implementation and flow coverage

| Flow group | Implementation commit | What the tests checked | One worker, twice | Two workers |
| --- | --- | --- | ---: | ---: |
| 1 | `fa748a5a26e2e88cd4cee24d9f18ba8c618ea6f3` | Workspace opt-in, discovery, consent, uncatalogued single generation and restart persistence | 2/2 | 1/1 |
| 2 | `591244fe5a28671e8256796303b9b24f57bc6ef9` | Usage, pricing, timeout, private daily alerts and rate removal across four routes including upstream failures | 4/4 | 2/2 |
| 3 | `5c253515b75eb69b34dd415ce73a70182938047b` | Confirmed private Test action, quota and lifetime, held-host denial before sending and preservation of all ten slots | 2/2 | 1/1 |
| 4 | `0c3dfa37decdd976eabe3bfea9a8b96d842d5a0a` | Batch override, adoption, pin revalidation, consent, rotation, origin and protocol changes, failed and late discovery, three membership cases, denial, oversize, failure and 11a(ii) retirement audit retention | 30/30 | 15/15 |
| 5 | `fa05af5d1b2e412184a2f406405bde0a8b85b6a0` | Paired quota, one-shot bridge for owner, admin, editor and viewer, Q13(d) model isolation and custom pinning | 10/10 | 5/5 |
| Total | | Zero failures and zero skips in both runs | 48/48 | 24/24 |

## Worktree root checks

| Command | Exit | Result |
| --- | ---: | --- |
| `npm --prefix businesshub-studio/app run lint -- --max-warnings 0` | 0 | No lint warnings |
| `npm --prefix businesshub-studio/app run typecheck` | 0 | TypeScript passed |
| `npm --prefix businesshub-studio/app run build:check` | 0 | Build passed with Zod annotation warnings and a bundle size warning (820.78 kB minified JavaScript) |
| `npm --prefix businesshub-studio/app run check:rules` | 0 | Rule checks passed |
| `npm --prefix businesshub-studio/server test -- test/s11-b10-cli-boundary.test.ts` | 0 | Vitest passed 25/25 in one file |

## Playwright runs from businesshub-studio/app

```sh
npx playwright test --config=playwright.check.config.ts 's11-f4-0[1-5]' --workers=1 --repeat-each=2 --reporter=line --trace=off
npx playwright test --config=playwright.check.config.ts 's11-f4-0[1-5]' --reporter=line --trace=off
npx playwright test --config=playwright.check.config.ts a1r2-v3 a1r2-f1-default-model-setting a1r2-f2-s2-selector-wiring model-selector-keyboard ws1-contrast s11-f2-custom-settings s11-f3-a-single-generation-custom s11-f3-b-batch-generation-custom s11-f5-cli-quota-and-controls --reporter=line --trace=off
```

| Run | Exit | Passed | Failed | Skipped | Duration |
| --- | ---: | ---: | ---: | ---: | ---: |
| F4, one worker twice | 0 | 48 | 0 | 0 | 1.6 min |
| F4, default two workers | 0 | 24 | 0 | 0 | 29.3 s |
| Nine regressions together, default two workers | 0 | 133 | 0 | 0 | 1.5 min |

### F4 offline counters

The first two runs produced 48 and 24 egress rows respectively. Both reported
`browserExternal=0 realHostAttempts=0 nonLoopbackRejected=0 realCliSpawns=0`.
The spawn counter covers the eight and four CLI role runs respectively.
The repeated run logged 8,850 stub sends, 78 simulated quota reads and 36 simulated invocations.
The default run logged 4,425 stub sends, 39 simulated quota reads and 18 simulated invocations.
Shared debits summed to zero in both runs. Each rate test logged
`routes=4 requestsPerRoute=1085 buckets=1025 local429=0`.

### Regression coverage

| Spec filter | Coverage | Passed | Failed | Skipped |
| --- | --- | ---: | ---: | ---: |
| a1r2-v3 | Offline wire and egress accounting | 8 | 0 | 0 |
| a1r2-f1-default-model-setting | Default model setting | 5 | 0 | 0 |
| a1r2-f2-s2-selector-wiring | Model selection and submission | 23 | 0 | 0 |
| model-selector-keyboard | Keyboard navigation | 3 | 0 | 0 |
| ws1-contrast | Contrast | 8 | 0 | 0 |
| s11-f2-custom-settings | Custom settings | 9 | 0 | 0 |
| s11-f3-a-single-generation-custom | Single custom generation | 28 | 0 | 0 |
| s11-f3-b-batch-generation-custom | Batch custom generation | 18 | 0 | 0 |
| s11-f5-cli-quota-and-controls | CLI quota and controls | 31 | 0 | 0 |

The regression run emitted the following a1r2-v3 measurements. These counters cover that fixture only.

```text
[v3-egress] browserExternal=0 realHostAttempts=0 substituteAttempts=0 adapterRequests=17 expectedWireRows=17 stubRequests=17 rejectedNonLoopback=0
```

## Receipt integrity

The scanner was extracted byte-for-byte from `9b0347c9:businesshub-studio/server/test/v1-scan-evidence.mjs`.
Scanner SHA-256 `6314D718F633BCB04384AA466AD63E32F5B099C8EC454F2F6F081A9E0FB2FBEF`.
The scan covered this saved receipt in the v3 directory. Node ran the pinned scanner from standard input without creating a temporary file.

```text
UTF-8 BOM=False CR=0 CTRL=0 EndLF=True URL=0
V1_SECRET_SCAN files=1 hits=0 selfChecks=4
EXIT=0
TMP_EXISTS=False
```
