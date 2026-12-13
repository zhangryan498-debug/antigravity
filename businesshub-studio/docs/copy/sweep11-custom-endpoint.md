# Sweep #11 — Canonical UI Copy & Error Specification (`S11-C1`)

- **Slice:** `S11-C1` (Wave 1a · Track A)
- **Owner:** Art Director
- **Status:** Draft ready for Track A review (`Role 2 -> Role 1 -> Role 2 confirmation`)
- **Authoritative Read-Only Inputs:**
  - Locked Amendment B1 (`b1-converged-r5.md`, SHA-256 `3F1F9363BE89A1A17E3609758A96461A3EB76B8441DDD8755577AA8101C3826D`, notably L303, L304, L321, L355, and §§3.1–3.4, §4, §6.1)
  - Companion Base Plan (`sweep11-converged-r4.md`, SHA-256 `6E58C98637A84E2F53176B0260B6E6711D75BFD4A356EA1FC60F498644F3DE2B`, preserved L233–L240 & L298 copy rules)
  - Confirmed `part3` Section B.1 & B.2 Decisions (`sweep11-s8-decisions-20261212-part3.md`, SHA-256 `AC25E499ADAB62404018A3AC3171092926FFE11588CAEA08A0ECF4E5DB814387`, B.1 L59–L62 & B.2 L66–L72)
  - Wave 1a Engineering Release (`sweep11-engineering-release-he-20261212.md`, SHA-256 `2AFF52B17709CDD17E0E472B3511B25742E38C7CA8088DA064B1A6F7827ADE08`)
- **Governing Copy Rules (`J-Q4` & Security Hygiene):**
  - **Zero vendor or plan copy (`J-Q4`):** All user-facing UI strings are strictly neutral. Zero vendor marketing copy, zero plan/tier/package labels, and zero assumptions about key billing types.
  - **Zero credential text:** No real or synthetic secret/token/key literals anywhere in UI strings or this specification. Credential inputs are write-only, cleared after submit, and never echoed in errors, logs, or read views.
  - **Zero raw upstream echo:** Never display raw upstream HTTP error bodies or raw Test reply text in UI copy.
  - **Placeholder notation:** Angle-bracket tokens such as `<endpointOrigin>`, `<modelId>`, `<ownerName>`, `<totalSpendUsd>`, `<dailyCeilingUsd>`, `<workspaceTimezone>`, `<cliName>`, `<requestedModelId>`, `<returnedModelId>`, and `<maxChars>` denote runtime-substituted, sanitized values.

---

## 1. Deterministic 1:1 Coverage Table (`r5` L321 & Preserved `r4` L298)

Every required item from `b1-converged-r5.md` L321 and preserved `sweep11-converged-r4.md` L298 maps deterministically 1:1 to an exact section heading below (**zero unmapped rows**).

| # | `r5` L321 / Preserved `r4` L298 Requirement | Governing Reference | Exact Section Heading in This Spec |
|---|---|---|---|
| 1 | `Q07(c)` byte-exact post-save copy (`"Saved. Models listed; generation not yet tested."`, amending `r4` L298) | `r5` L321, L147, L349 (`Q07(a)–(c)`) | `### 2.4 Post-Save Status Copy (Q07(c) Byte-Exact & Local Offline Save)` |
| 2 | `Q07(c)` setup-only credential/connection disclosure (shown at connection setup only) | `r5` L321, L146–L147, L349 (`Q07(c)`) | `### 2.3 Settings Form Labels, Credential Re-Entry & Field Validation` |
| 3 | Preserved `r4` L298 `"Use tenant default"` & personal owner naming (`OQ-1 B`) | `r4` L112, L298; `r5` L69, L140 | `### 2.2 Ownership, Private Key Isolation & Default Naming (OQ-1 B)` |
| 4 | Workspace `tenant:manage` opt-in messaging (`J1 Condition 6`, `Q12(A)`) | `r5` L321, L128, L140, L354 (`Q12(A)`) | `### 2.1 Workspace Opt-In Messaging (J1 Condition 6, Q12(A))` |
| 5 | Settings fields, protocol helper text, `Q08(a)` credential re-entry notice & validation copy (`Q06(a)`, `Q10`, `Q11`) | `r4` L95–L105, L130–L140; `r5` L141, L148–L151 | `### 2.3 Settings Form Labels, Credential Re-Entry & Field Validation` |
| 6 | `S-2` discovery errors (`502 PROVIDER_MODEL_LIST_INVALID`, `422 PROVIDER_MODEL_LIST_EMPTY`, reused transport/policy codes, `Q06`–`Q07`, `Q08(d)` Option 1) | `r5` L321, L162–L164, L348–L350 | `## 3. S-2 Model-List Discovery Errors` |
| 7 | Held-host (`dashscope*.aliyuncs.com`) offline save (`Q05(a)(i)`) & blocked Test / generation messages (`Q05(b)(i)`, `OQ-9a(ii)`) | `r5` L321, L145, L223, L347 (`Q05`) | `## 4. Held-Host Messages (Condition 5 Hold, Q05)` |
| 8 | Preserved `r4` L298 outbound data disclosure (`r4` L233–L240 `buildSafePrompts(ctx)` fields & exclusions) | `r4` L233–L240, L298; `r5` L226 | `### 5.1 Outbound Data Disclosure (buildSafePrompts(ctx) Inventory & Exclusions)` |
| 9 | `10b(ii)` consent disclosure (recipient & approved data categories; reuse on non-recipient bumps per `Q09(a)`) | `r5` L321, L155, L227, L351 (`Q09(a)`) | `### 5.2 Per-Destination-Revision Consent Disclosure (10b(ii), Q09(a))` |
| 10 | Generation form selection, freehand override (`Q06(c)`), single-request override (`Q08(c)`), reasoning effort (`Q10`) & pin revalidation (`3b(ii)`) | `r4` L109–L117; `r5` L153–L154, L202 | `### 5.3 Generation Selection, Freehand Override & Pin Revalidation` |
| 11 | Pre-acceptance denials (`422 VALIDATION_FAILED`, `422 OUTBOUND_DESTINATION_DENIED`, `422 LLM_MODEL_NOT_ALLOWED`, `422 INVALID_AI_CONTEXT`, `409`, `403`) | `r4` L150, L298; `r5` L161 | `### 6.1 Pre-Acceptance Denials` |
| 12 | Runtime DNS policy refusal (`422 OUTBOUND_DESTINATION_DENIED`), unreachable server (`502 OUTBOUND_NETWORK_ERROR`), upstream redirect (`502 OUTBOUND_REDIRECT_DENIED`) & encoding denied (`502 OUTBOUND_ENCODING_DENIED`) | `r4` L151–L153, L156, L298; `r5` L165–L167, L170 | `### 6.2 Runtime DNS Policy, Unreachable Server, Redirect & Encoding Errors` |
| 13 | Request oversize (`413 PROVIDER_BODY_TOO_LARGE`, 0 network) vs response oversize (`502 PROVIDER_BODY_TOO_LARGE`) | `r5` L321, L169–L170; `r4` L155–L156, L218–L219 | `### 6.3 Request Oversize (413) vs Response Oversize (502)` |
| 14 | Timeout billing-uncertainty warning (`504 PROVIDER_TIMEOUT`, `r4` L157 / `8b(c)`, 25s/20s gen/`S-2` vs 15s Test) | `r5` L321, L171, L220; `r4` L157, L220 | `### 6.4 Timeout Billing-Uncertainty Warning (504 PROVIDER_TIMEOUT)` |
| 15 | Unknown model (`502 PROVIDER_MODEL_NOT_FOUND`) vs ambiguous `404`/`400`/`422` vs upstream auth (`401`/`403`) & quota/server error (`429`/`5xx`, `502 PROVIDER_HTTP_ERROR`) | `r4` L158–L160, L298; `r5` L172–L174 | `### 6.5 Unknown Model, Ambiguous 404/400/422, Upstream Auth & Quota/Server Errors` |
| 16 | `"unverified model identity"` prominent warning (`part3 item 10`) & missing/empty identity `502 PROVIDER_IDENTITY_INVALID` (`Q03(A)`) | `r5` L321, L175, L345 (`Q03(A)`); `part3` L38 | `### 6.6 Returned Model Identity: Unverified Mismatch & Missing/Empty Identity (502 PROVIDER_IDENTITY_INVALID)` |
| 17 | Generation output schema / length invalid (`502 OUTPUT_SCHEMA_INVALID`) | `r4` L162, L298; `r5` L176 | `### 6.7 Generation Output Schema & Length Invalid (502 OUTPUT_SCHEMA_INVALID)` |
| 18 | `"token counts were not returned"` (`8b(b)`) & dedicated `"malformed usage"` copy (`Q04(C)`, all 4 cases) | `r5` L321, L177–L178, L218–L219, L346 (`Q04(C)`); `part3` L31 | `### 7.1 Absent Token Counts (8b(b)) & Malformed Usage (Q04(C))` |
| 19 | `$0` free vs unpriced (`null`, no price entered — spend not calculated, not blocked, excluded from daily ceiling/alerts per `8b(a)` & `part3` B.3) | `r5` L321, L216–L217, L294; `part3` L30, L34, L76 | `### 7.2 $0 Free vs Unpriced (null) Status Copy (8b(a) & part3 B.3)` |
| 20 | 80% / 100% non-blocking once-per-day-per-threshold in-app notification + modal/popup alerts showing total spend only (`Q02(c)–(d)`) | `r5` L321, L179, L212–L215, L344 (`Q02`) | `### 7.3 Daily Budget Ceiling & Non-Blocking 80% / 100% Spend Alerts (Q02(c)–(d))` |
| 21 | Mid-batch pause prompt (`Q09(b)`) & non-halting edit adoption (`S-3(c)`) | `r5` L321, L156, L182, L351 (`Q09(b)`) | `### 8.1 Mid-Batch Non-Halting Edit & Pause Prompt (S-3(c), Q09(b))` |
| 22 | Mid-batch immediate halt (`S-3(d)` key revoke/delete/rotate incl. `Q08(a)`/`Q08(d)`, membership removal `Q15(a)(i)`, destination denial, `413 PROVIDER_BODY_TOO_LARGE`, ordinary item failure `r4` L163) | `r4` L163; `r5` L148, L156, L182, L350, L357 | `### 8.2 Mid-Batch Immediate Halt Copy (S-3(d), Q08, Q15(a)(i), r4 L163)` |
| 23 | Prompt-to-pick-model on Test when `defaultModelId` is unset (`Q17(a)`) & owner-only gate (`part3` B.2 item 1) | `r5` L321, L180, L233, L359 (`Q17(a)`); `part3` L66 | `### 9.1 Test Eligibility & Prompt-to-Pick-Model (Q17(a))` |
| 24 | Confirmed `S-10` B.2 item 5 inline Test notice word-for-word + separate keyless line (`Q17(b)`) | `r5` L321, L233, L288, L359 (`Q17(b)`); `part3` L70 | `### 9.2 Inline Test Disclosure Notice (S-10 B.2 Item 5 Word-for-Word) & Separate Keyless Line (Q17(b))` |
| 25 | Confirmation button copy before sending Test (`Q17(c)`, `r4` L297/L365) & Test result lifetime (`24 hours` / retiring revision change, kept on non-retiring edits `Q17(d)(ii)`) | `r5` L321, L180–L181, L233, L289, L359 (`Q17(c)–(d)`) | `### 9.3 Test Confirmation Button & Result Lifetime (Q17(c)–(d))` |
| 26 | Test-only `429 TEST_RATE_LIMITED` copy (`Q16(a)–(b)`, `10 tests/config/hour`, one at a time, counting only upstream-sent Tests) | `r5` L321, L101, L180, L233, L290, L358 (`Q16`) | `### 9.4 Test-Only Throttle Copy (429 TEST_RATE_LIMITED, Q16)` |
| 27 | `"Test failed"` / `502 TEST_RESPONSE_INVALID` (`json_parse`, `ok_field_mismatch`), `502 PROVIDER_IDENTITY_INVALID` & reused transport/HTTP/timeout check-failure copy on Test (`Q17(c)`, `part3` B.2 item 3) | `r5` L321, L180–L181, L233, L286, L359 (`Q17(c)`) | `### 9.5 Test Pass, Unverified Identity & Failed-Check Error Catalog (part3 B.2 Item 3, Q17(c))` |
| 28 | Restricted `11a(ii)` audit & retired keyless metadata views (`11a(ii)` fields + opaque IDs only, 90-day retention, owner/admin only, zero keys, zero server-operator read, membership-removal retirement & no rejoin restoration, `Q15(a)–(c)`) | `r5` L321, L229–L231, L277–L280, L357 (`Q15`); `part3` L59–L62 | `## 10. Restricted Audit & Retired Keyless Metadata Views (S-9 B.1, Q15)` |
| 29 | `J-Q4`-neutral CLI quota dashboard, manual refresh, status-only on unreadable or 0%/exhausted quota, per-invocation direct model & reasoning effort (`Q14(a)–(e)`) | `r5` L321, L246–L247, L356 (`Q14(a)–(e)`) | `### 11.1 J-Q4-Neutral CLI Quota Dashboard, Model & Reasoning Effort Copy (Q14(a)–(e))` |
| 30 | Binding `Q13(d)` second-half rule copy (9 covered `Q13(a)` CLIs accept only `Q14(b)` reviewed static list models, reject outside list, use CLI default when omitted; keep `A1 r2 §A` supplied-model rejection copy unchanged on every non-CLI mode) | `r5` L321, L249, L355 (`Q13(d)` second half) | `### 11.2 Binding Q13(d) Second-Half Model Selection & Rejection Copy (r5 L355)` |

---

## 2. Workspace Opt-In, Ownership, Settings & Post-Save Copy

### 2.1 Workspace Opt-In Messaging (J1 Condition 6, Q12(A))

Workspace-level tenant administrator opt-in (`tenant:manage`, `J1 Condition 6`) is required before `ai:generate` users may configure private custom endpoints. Enabling or disabling custom endpoints does not modify official catalog routes or server-managed defaults.

| State / Actor | Placement | Canonical UI Copy |
|---|---|---|
| Opt-in toggle label (`tenant:manage`) | Workspace AI Settings -> Custom Endpoints section | `Allow members to configure private custom endpoints` |
| Opt-in toggle helper (`tenant:manage`) | Beneath opt-in toggle | `When enabled, workspace members with generation permission can connect their own private endpoint configurations using standard text-generation protocols. Existing official routes remain unchanged.` |
| Opt-in enabled status (`tenant:manage`) | Section status badge / banner | `Private custom endpoints are enabled for this workspace. Only each account holder can view status, replace, or revoke their own credentials.` |
| Opt-in disabled status (`tenant:manage`) | Section status badge / banner | `Private custom endpoints are disabled for this workspace. Existing official routes remain unaffected.` |
| Opt-in disabled view (`ai:generate`, non-admin) | Custom Endpoints settings panel | `Custom endpoints are not enabled for this workspace. Ask a workspace owner or administrator to enable private custom endpoints before adding a configuration.` |
| Opt-in required denial (`403`, pre-acceptance) | Action error banner | `Private custom endpoints are not enabled for this workspace. Contact a workspace owner or administrator.` |

### 2.2 Ownership, Private Key Isolation & Default Naming (OQ-1 B)

Preserves `r4` L298 default-naming semantics and enforces `OQ-1 B` strict per-user private credential isolation.

| UI Element / State | Placement | Canonical UI Copy |
|---|---|---|
| Tenant-owned default option (preserved `r4` L298) | Model / route selector | `Use tenant default` |
| Personal default option (`OQ-1 B`, owner-named) | Model / route selector | `Use <ownerName>'s default` |
| Personal configuration badge (`OQ-1 B`) | Settings card & generation selector | `Private configuration (<ownerName>)` |
| Masked credential status — configured (owner only) | Owner settings card | `Credential: Configured (hidden)` |
| Masked credential status — not configured (owner only) | Owner settings card | `Credential: Not configured` |
| Keyless loopback credential status (owner only, `5d(ii)`) | Owner settings card | `Credential: Not configured (keyless local loopback)` |
| Owner-only key privacy helper | Settings credential field | `Only you can view credential status, replace, or revoke your credential. No other workspace member or administrator can access it.` |
| Non-owner / admin access denial (`403`, `OQ-1 B`) | Restricted action error | `Only the account holder who owns this private configuration can view its credential status, replace, or revoke it.` |

### 2.3 Settings Form Labels, Credential Re-Entry & Field Validation

| Control / Condition | Placement | Canonical UI Copy |
|---|---|---|
| Configuration name field | Settings form | Label: `Configuration name` · Helper: `Choose a unique name to identify this private configuration.` |
| Protocol selector (`Q06(a)`, `openai-compatible` prioritized by default) | Settings form | Label: `Protocol` · Options: `OpenAI-compatible Chat Completions (default)`, `Anthropic Messages`, `Gemini Generate Content` |
| Protocol path helper — `openai-compatible` | Beneath protocol selector | `Sends generation requests to POST {baseUrl}/chat/completions and fetches available models from GET {baseUrl}/models.` |
| Protocol path helper — `anthropic-messages` | Beneath protocol selector | `Sends generation requests to POST {baseUrl}/v1/messages and fetches available models from GET {baseUrl}/v1/models.` |
| Protocol path helper — `gemini-generate-content` | Beneath protocol selector | `Sends generation requests to POST {baseUrl}/models/{model}:generateContent and fetches available models from GET {baseUrl}/models.` |
| Server base URL field | Settings form | Label: `Server base URL` · Placeholder: `https://api.example.com/v1` · Helper: `Enter a valid https:// base URL (any valid port 1-65535; optional gateway path prefix allowed). Do not include userinfo, query strings, or fragments.` |
| Opted-in local loopback helper (`5d(ii)` & `Q11(c)`, shown only when server loopback flag is on) | Beneath Server base URL | `Local loopback mode is enabled on this server: 127.0.0.1, ::1, and localhost (validated to loopback) are allowed over http:// or https:// on ports 1-65535, with optional credentials.` |
| Default model ID field (`S-1`, optional) | Settings form | Label: `Default model ID (optional)` · Helper: `Leave blank to choose a model when generating or testing.` |
| Preset model list (`2c(iii)`) | Settings form | Label: `Preset models` · Helper: `Models returned when connecting are deduplicated and appended here. You can edit presets locally without re-fetching.` |
| Reasoning-effort support toggle (`Q10(a)–(b)`) | Settings form | Label: `Endpoint supports standard reasoning effort` · Helper: `Enable only if your endpoint accepts standard reasoning-effort fields (low, medium, high). When disabled, no reasoning-effort field is sent.` |
| Default reasoning-effort selector (`Q10(b)`, shown when toggle is on) | Settings form | Label: `Default reasoning effort` · Options: `Low`, `Medium`, `High` |
| Credential input (write-only, `4c(i)`) | Settings form | Label: `API credential` · Helper: `Write-only. Cleared after submit and never shown again. Required for public endpoints.` |
| Keyless loopback checkbox (shown only on opted-in loopback `5d(ii)`) | Beneath credential input | `Connect without a credential (keyless local loopback only; sends no authentication header)` |
| Connection-setup disclosure (`Q07(c)`, shown at connection setup only) | Connection setup form footer | `Your credential is encrypted at rest and bound strictly to this configuration, protocol, and base URL. Saving connects to the endpoint to list available models; no store data is sent when listing models.` |
| Credential re-entry notice on `baseUrl` or `protocol` edit (`r4` L101, L205, `Q08(a)`) | Inline warning when URL or protocol is edited | `Changing the server base URL or protocol invalidates the previous credential binding. Enter a fresh credential (or choose keyless local loopback if enabled) before saving. Re-entering a credential replaces the prior key and halts queued batch items once the save succeeds.` |
| Unit price inputs (`Q02(b)`, `8b(a)`) | Per-model-ID pricing table | Label: `Unit price (USD per 1M tokens, optional)` · Columns: `Model ID`, `Input (USD / 1M tokens)`, `Output (USD / 1M tokens)` · Helper: `Enter 0 for free usage, or leave blank for unpriced usage (spend will not be calculated). User-entered prices are never labeled as verified.` |
| Validation — control characters (`Q11(a)`, pre-trim) | Field error (`422 VALIDATION_FAILED`) | `This field cannot contain line breaks or control characters.` |
| Validation — whitespace note (`Q11(a)`) | Field helper | `Leading and trailing ASCII spaces are trimmed automatically.` |
| Validation — invalid `baseUrl` syntax | Field error (`422 VALIDATION_FAILED`) | `Enter a valid base URL (1 to 2,048 UTF-8 bytes) without userinfo, query parameters, fragments, or path traversal segments.` |
| Validation — invalid `model` / `defaultModelId` syntax | Field error (`422 VALIDATION_FAILED`) | `Enter a valid model ID (1 to 200 characters) without control characters, "?", "#", "..", or ambiguous percent-encoding. For Gemini Generate Content, use a single path segment without "/".` |
| Validation — invalid/missing `apiKey` (never echoes input) | Field error (`422 VALIDATION_FAILED`) | `Enter a valid credential (1 to 8,192 UTF-8 bytes) with no control characters. A credential is required for public endpoints.` |
| Validation — stale revision conflict (`409`) | Form error banner | `This configuration was updated in another session. Reload the latest configuration before saving your changes.` |
| Validation — query-string context override (`422 INVALID_AI_CONTEXT`) | Request error banner | `Request rejected because workspace or user context cannot be overridden in the URL.` |

### 2.4 Post-Save Status Copy (Q07(c) Byte-Exact & Local Offline Save)

Amends `r4` L298 strictly for eligible live `S-2` saves (`Q07(a)`): create, reconnect, or `baseUrl` / `protocol` / `apiKey` change. Credential/connection disclosure is shown at connection setup only (see `### 2.3 Settings Form Labels, Credential Re-Entry & Field Validation`). Opening settings, typing, passive reads, unit-price/preset-only saves, held-host offline saves, reset, and revocation remain strictly offline (0 outbound calls).

| Save Outcome | Governing Rule | Canonical UI Copy |
|---|---|---|
| **Eligible live `S-2` save succeeded (BYTE-EXACT)** | `Q07(c)`, `r5` L147, L321, L349 | `Saved. Models listed; generation not yet tested.` |
| Preset merge summary (secondary helper after `S-2` save) | `Q07(b)` | `Available models were deduplicated and added to your preset list.` *(When `baseUrl` or `protocol` changed: `Previous endpoint presets were cleared and replaced with the newly listed models.`)* |
| Local offline save — unit-price-only or preset-only edit | `Q07(a)`, `Q08(b)` | `Saved locally. No endpoint request was sent, and your active revision was not changed.` |
| Revoke / delete key confirmation & receipt (offline) | `OQ-1 B`, `S-3(d)`, `11b(ii)` | Confirm: `Revoke this credential? The encrypted key will be wiped immediately and any queued batch items for this configuration will halt.` · Receipt: `Credential revoked and wiped. Revoked keyless metadata is retained for 90 days for workspace owner and administrator audit views.` |

---

## 3. S-2 Model-List Discovery Errors

Every `S-2` discovery failure blocks saving, stores **zero** failed candidate credentials, and preserves the prior saved record (including on failed candidate key replacement under `Q08(d)` Option 1; failed candidate is discarded, and late discovery responses never undo a prior revocation, deletion, or membership removal).

| HTTP Status & Code | `retryable` | Condition | Canonical UI Copy |
|---|---|---|---|
| `502 PROVIDER_MODEL_LIST_INVALID` | `false` | HTTP `2xx` response failed JSON parsing or did not match the protocol's model-list envelope (`Q06(a)–(b)`) | `Save blocked. The endpoint returned an invalid model-list response. Your previous saved configuration was kept unchanged, and no candidate credential was stored. Check the selected protocol and server base URL, then try again.` |
| `422 PROVIDER_MODEL_LIST_EMPTY` | `false` | Valid model-list envelope contained `0` valid usable model IDs (after skipping invalid entries, `Q06(b)`) | `Save blocked. The endpoint returned no usable models. Your previous saved configuration was kept unchanged, and no candidate credential was stored. Confirm that this endpoint exposes at least one valid model ID.` |
| `422 VALIDATION_FAILED` | `false` | Pre-send syntax, protocol, or credential validation failed (0 outbound bytes) | `Save blocked. Fix the highlighted configuration fields and try again. Your previous saved configuration was kept unchanged.` |
| `422 OUTBOUND_DESTINATION_DENIED` | `false` | Static URL/IP policy or runtime DNS policy denied the destination (0 bytes sent to target; no resolved IPs shown) | `Save blocked. This destination is not permitted by outbound security policy. Your previous saved configuration was kept unchanged, and no candidate credential was stored.` |
| `502 OUTBOUND_NETWORK_ERROR` | `true` | DNS lookup failure, TCP refused/reset, TLS/SNI/certificate error, or socket drop | `Save blocked. The server could not be reached to list models. Check the base URL and TLS certificate status, then try again. Your previous saved configuration was kept unchanged, and no candidate credential was stored.` |
| `502 OUTBOUND_REDIRECT_DENIED` | `false` | Endpoint returned an HTTP `3xx` redirect while listing models | `Save blocked. Redirects are blocked for security, and your credential was not forwarded. Check the exact server base URL and try again. Your previous saved configuration was kept unchanged.` |
| `502 PROVIDER_BODY_TOO_LARGE` | `false` | Model-list response exceeded the 6 MiB limit | `Save blocked. The endpoint's model-list response exceeded the 6 MiB size limit. Your previous saved configuration was kept unchanged, and no candidate credential was stored.` |
| `502 OUTBOUND_ENCODING_DENIED` | `false` | Endpoint returned a compressed (non-`identity`) model-list response | `Save blocked. The endpoint returned an unsupported compressed response encoding while listing models. Your previous saved configuration was kept unchanged, and no candidate credential was stored.` |
| `502 PROVIDER_HTTP_ERROR` (upstream `401`/`403`) | `false` | Endpoint rejected authentication or access when listing models (neutral; zero billing-type inference) | `Save blocked. The endpoint denied access while listing models. Verify your credential and endpoint permissions, then try again. Your previous saved configuration was kept unchanged, and no candidate credential was stored.` |
| `502 PROVIDER_HTTP_ERROR` (ambiguous `400`/`404`/`422`) | `false` | Endpoint returned an ambiguous client error when listing models | `Save blocked. The endpoint rejected the model-list request. Verify both the server base URL path and the selected protocol, then try again. Your previous saved configuration was kept unchanged.` |
| `502 PROVIDER_HTTP_ERROR` (upstream `429`/`5xx`) | `true` | Endpoint reported upstream quota limit or temporary server error | `Save blocked. The endpoint reported a temporary availability or upstream quota error while listing models. Try saving again later. Your previous saved configuration was kept unchanged, and no candidate credential was stored.` |
| `504 PROVIDER_TIMEOUT` | `true` | Model-list request timed out (`25 s` server / `20 s` direct) | `Save blocked. The server did not respond in time while listing models (timeout). Do not assume the endpoint charged nothing: the provider may still have processed the request. Because the outcome is unclear, this attempt is not counted in your spend or usage totals. Your previous saved configuration was kept unchanged, and no candidate credential was stored. Try again later.` |

---

## 4. Held-Host Messages (Condition 5 Hold, Q05)

Applies strictly to direct `dashscope*.aliyuncs.com` configurations while J1 Condition 5 holds (`OQ-9a(ii)`, `Q05(a)(i)`, `Q05(b)(i)`). Compliant public gateways (`OQ-9b(iii)`) are admitted without upstream identity attestation and show no held-host banner or special provider label.

### 4.1 Held-Host Offline Save (`Q05(a)(i)`)

| Element | Placement | Canonical UI Copy |
|---|---|---|
| Post-save status banner | Settings form after saving a held-host config | `Saved offline (inactive). Live model listing was skipped because this host is currently held pending qualification checks. No outbound request was sent.` |
| Inactive configuration badge | Settings card & selector | `Inactive (held host)` |
| Activation helper | Settings card detail | `This configuration will remain inactive until the host hold clears and a live model-list fetch succeeds.` |

### 4.2 Held-Host Blocked Test (`Q05(b)(i)`)

| Element | Placement | Canonical UI Copy |
|---|---|---|
| Disabled Test button tooltip / inline reason | Settings card Test section | `Testing is blocked while this host is held pending qualification checks. No outbound request can be sent.` |
| Pre-send denial message (`403` / `422`, 0 outbound bytes) | Test action error banner | `Test blocked. This host is currently held pending qualification checks, so no test request was sent.` |

### 4.3 Held-Host Blocked Generation (`OQ-9a(ii)`)

| Element | Placement | Canonical UI Copy |
|---|---|---|
| Selector / submit pre-acceptance block (`403` / `422`, 0 outbound bytes) | Generation form error banner | `Generation is unavailable for this configuration while its host is held pending qualification checks. Choose another configuration or wait until the hold clears and model listing succeeds.` |

---

## 5. Outbound Data Disclosure, Consent & Generation Selection

### 5.1 Outbound Data Disclosure (buildSafePrompts(ctx) Inventory & Exclusions)

Preserves `r4` L233–L240 & L298 verbatim in plain, scannable user-facing copy (`10a(i)`).

| Disclosure Section | Placement | Canonical UI Copy |
|---|---|---|
| Section heading | Settings disclosure & consent dialog | `Data sent to your custom endpoint` |
| Product copy target fields (`status !== "archived"`) | Disclosure list | `Product copy generation sends only non-archived product fields: brand, product name, SKU, category, price (USD), existing description (truncated to 500 characters), existing SEO title, target field description, language, tone, character limit, and JSON formatting instructions.` |
| Site hero copy target fields | Disclosure list | `Site hero copy generation sends only: brand, template name, current kicker, current headline, current description, current CTA, up to 5 ready featured products (name and category only), target field description, language, tone, character limit, and JSON formatting instructions.` |
| Explicit exclusions | Disclosure list | `Never sent: other tenants' data, archived products, customer identities, member lists or email addresses, tenant or user IDs, session cookies, store integration tokens, internal headers, server environment variables, internal file paths, audit logs, or credentials.` |
| Untrusted output boundary note | Disclosure footer | `Responses from your endpoint are validated against the required JSON copy schema and character limits before saving. Returned instructions are never executed.` |

### 5.2 Per-Destination-Revision Consent Disclosure (10b(ii), Q09(a))

| UI Element | Placement | Canonical UI Copy |
|---|---|---|
| Consent modal / inline gate heading | Generation form before first send on a destination revision | `Confirm outbound data sharing for this endpoint` |
| Consent summary body | Consent gate | `You are about to send approved product or site hero copy fields to <endpointOrigin> using the <protocol> protocol. Review the data categories above before confirming.` |
| Consent checkbox / confirm button | Consent gate | Checkbox: `I confirm that approved product and site hero copy fields may be sent to <endpointOrigin>.` · Button: `Confirm and continue` · Secondary: `Cancel` |
| Re-consent trigger notice (`10b(ii)`) | Shown when recipient or data categories change | `Consent is required again because the destination origin or approved outbound data categories changed.` |
| Non-recipient bump consent reuse note (`Q09(a)`) | Settings edit / batch status helper | `Your existing consent for <endpointOrigin> remains valid because the destination and outbound data categories did not change.` |

### 5.3 Generation Selection, Freehand Override & Pin Revalidation

| UI Element / State | Placement | Canonical UI Copy |
|---|---|---|
| Configuration selector label | Generation form (`cloudFeatures.tsx`, `features.tsx`) | `Custom endpoint configuration` |
| Model dropdown + freehand override (`2c(iii)`, `S-1`, `Q06(c)`) | Generation form | Label: `Model ID` · Helper: `Pick a preset model or enter any valid model ID. Valid freehand model IDs outside the fetched list run directly.` |
| Per-generation reasoning-effort control (`Q10(a)–(b)`, shown only when config declares support) | Generation form | Label: `Reasoning effort` · Options: `Low`, `Medium`, `High` |
| Single-request override helper (`Q08(c)`) | Beneath model / reasoning-effort overrides | `Overrides entered here apply to this single request only and do not modify your saved configuration or retire its revision.` |
| Pre-submit summary line | Above Generate button | `Destination: <endpointOrigin> · Protocol: <protocol> · Model: <modelId> · Pricing: <pricingStatus>` |
| Missing model when `defaultModelId` is unset | Inline validation (`422 VALIDATION_FAILED`) | `Select a preset model or enter a model ID before generating. This configuration has no default model.` |
| Explicit pin revalidation prompt (`3b(ii)`) | Banner when pinned revision retired | `Your previously pinned selection belongs to an older revision of this configuration. Revalidate this pin for the current revision, choose a different selection, or cancel.` · Buttons: `Revalidate pin`, `Choose another`, `Cancel` |
| Recovery controls (`r4` L114, L126) | Error / incomplete state bar | `Edit settings` · `Return to previous selection` · `Cancel` *(Zero automatic resubmission.)* |

---

## 6. Generation Runtime Error Catalog & Recovery Copy

All runtime errors preserve saved settings, committed preferences, and any already-completed batch suggestions; perform zero automatic retries and zero silent fallbacks; and omit raw upstream response text.

### 6.1 Pre-Acceptance Denials

Rejected before DNS/transport and before the acceptance transaction (0 outbound bytes, 0 spend, 0 preference or suggestion writes).

| HTTP Status & Code | Condition | Canonical UI Copy |
|---|---|---|
| `422 VALIDATION_FAILED` | Invalid request shape, mixed official/custom inputs, invalid syntax/bounds, or omitted `model` with no `defaultModelId` | `Request could not be submitted. Check your selected configuration, model ID, and input fields, then try again.` |
| `422 OUTBOUND_DESTINATION_DENIED` | Stored destination failed static URL/IP policy check on execution-time revalidation | `Request blocked. This configuration's destination is not allowed by outbound security policy. Edit the server base URL or cancel.` |
| `422 LLM_MODEL_NOT_ALLOWED` | Custom-endpoint mode only (`r4` L137): disallowed custom model ID syntax on generation (does not alter unchanged `A1 r2 §A` `D4-06A` copy on non-CLI catalog/server-managed modes; see §11.2) | `The entered model ID is not valid for this protocol. Correct the model ID and try again.` *(Applies strictly to custom-endpoint mode; non-CLI modes preserve `A1 r2 §A` `D4-06A` verbatim per §11.2.)* |
| `422 INVALID_AI_CONTEXT` | Query-string tenant/user scope override rejected | `Request rejected because workspace or user context cannot be overridden in the URL.` |
| `409` (conflict / stale revision) | Expected `revision` no longer matches active configuration revision | `This configuration changed before your request was accepted. Reload the updated configuration, revalidate your selection if prompted, and submit again.` |
| `403` (missing `ai:generate` permission) | Caller lacks `ai:generate` permission (including an opted-in user or configuration owner without generation permission) | `You need generation permission in this workspace. Ask a workspace administrator for access.` |
| `403` (forbidden / missing opt-in / missing consent / foreign ref / held host) | Workspace opt-in is disabled, `10b(ii)` consent is missing, `configRef` belongs to another user, or host is held | Use the specific sub-state message: opt-in (§2.1), non-owner (§2.2), held host (§4.3), or consent (`Consent is required for <endpointOrigin> before sending data. Review and confirm consent to continue.`). |
| `403` / `409` / `422` (revoked or deleted `configRef`, locked `r5` L161 pre-acceptance status set; 0 outbound calls) | Referenced private configuration was revoked or deleted | `This custom configuration is no longer active because it was revoked or deleted. No request was sent. Choose another configuration or create a new one.` |

### 6.2 Runtime DNS Policy, Unreachable Server, Redirect & Encoding Errors

| HTTP Status & Code | `retryable` | Condition | Canonical UI Copy |
|---|---|---|---|
| `422 OUTBOUND_DESTINATION_DENIED` | `false` | Runtime DNS policy refusal (empty A/AAAA, malformed address, family mismatch, `localhost` resolving outside loopback, or any disallowed IP in mixed answers; never leaks resolved IPs) | `Request blocked before connecting because the endpoint's resolved address is not permitted by outbound security policy. Verify the server base URL or contact your administrator.` |
| `502 OUTBOUND_NETWORK_ERROR` | `true` | DNS lookup failure, TCP refused/reset, TLS/SNI/certificate error, or dropped connection (single pinned connect; no retry/failover) | `Could not reach the custom endpoint server. Verify the server base URL, network availability, and TLS certificate status, then submit again manually.` |
| `502 OUTBOUND_REDIRECT_DENIED` | `false` | Endpoint returned any `3xx` redirect (including relative or same-origin `Location`) | `Request blocked because the endpoint returned a redirect. Redirects are not followed, and your credential and prompts were not forwarded. Check the exact server base URL.` |
| `502 OUTBOUND_ENCODING_DENIED` | `false` | Endpoint returned a compressed (non-`identity`) response body | `Request failed because the endpoint returned a compressed response encoding that is not permitted. Configure the endpoint to support uncompressed (identity) responses.` |

### 6.3 Request Oversize (413) vs Response Oversize (502)

| HTTP Status & Code | `retryable` | Condition | Canonical UI Copy |
|---|---|---|---|
| `413 PROVIDER_BODY_TOO_LARGE` | `false` | Outbound request exceeded `6 MiB` UTF-8 before DNS/network send (0 outbound bytes; immediately halts remaining batch items) | `Request was not sent because the payload exceeded the 6 MiB size limit. Shorten the input text and try again.` |
| `502 PROVIDER_BODY_TOO_LARGE` | `false` | Endpoint response exceeded `6 MiB` (advertised or streamed; stream aborted immediately; 0 suggestions saved) | `Generation failed because the endpoint's response exceeded the 6 MiB size limit and was aborted. No suggestion was saved.` |

### 6.4 Timeout Billing-Uncertainty Warning (504 PROVIDER_TIMEOUT)

| Operation & Deadline | `retryable` | Canonical UI Copy |
|---|---|---|
| Generation timeout (`25 s` server / `20 s` direct, `r4` L157, `8b(c)`) | `true` | `The server did not respond in time (timeout). Do not assume this request was free upstream: the provider may still have processed and billed it. Because the outcome is unclear, this attempt is not counted in your spend or usage totals. No suggestion was saved; submit again manually if needed.` |
| `S-2` discovery timeout (`25 s` server / `20 s` direct) | `true` | See Section 3 (`504 PROVIDER_TIMEOUT` — states the model-list request timed out, warns against assuming the endpoint charged nothing upstream, notes it is not counted in spend/usage, keeps save blocked, preserves the prior saved record, and discards any candidate credential). |
| Explicit `"Test"` timeout (`15 s`, confirmed `part3` B.2 item 4) | `true` | See Section 9.5 (`504 PROVIDER_TIMEOUT` — warns against assuming zero upstream charge and is not counted in spend/usage). |

### 6.5 Unknown Model, Ambiguous 404/400/422, Upstream Auth & Quota/Server Errors

| HTTP Status & Code | `retryable` | Condition | Canonical UI Copy |
|---|---|---|---|
| `502 PROVIDER_MODEL_NOT_FOUND` | `false` | Closed-set structured upstream unknown-model error (never echoes raw upstream text) | `The endpoint reported that model "<modelId>" was not found. Check the exact model ID spelling or choose another model from your preset list.` |
| `502 PROVIDER_HTTP_ERROR` (ambiguous `404` or `400`/`422`) | `false` | Ambiguous `404` or other `400`/`422` without closed-set unknown-model indicator (never claims model-only cause) | `The endpoint rejected this request. Check both your server base URL path and the selected model ID "<modelId>", then try again.` |
| `502 PROVIDER_HTTP_ERROR` (upstream `401`/`403`) | `false` | Upstream authentication or authorization failure (strictly neutral; zero billing-type inference per `J-Q4`) | `The endpoint denied access to this request. Verify that your saved credential is valid and has permission to call this endpoint and model.` |
| `502 PROVIDER_HTTP_ERROR` (upstream `429`/`5xx`) | `true` | Upstream quota limit or upstream server error (strictly neutral; zero billing-type inference per `J-Q4`) | `The endpoint reported an upstream quota limit or temporary server error. Check your upstream service status or submit again manually later.` |

### 6.6 Returned Model Identity: Unverified Mismatch & Missing/Empty Identity (502 PROVIDER_IDENTITY_INVALID)

Applies identically to custom generation and explicit `"Test"` (`Q17(c)`).

| Case & HTTP Status | Placement | Canonical UI Copy |
|---|---|---|
| **Non-empty mismatched returned model ID** (`200 OK`, `identityStatus: "unverified_model_identity"`, `OQ-7 D` / `part3 item 10`) | Prominent warning badge + banner above result | Badge: `unverified model identity` · Banner: `Warning — unverified model identity: you requested "<requestedModelId>", but the endpoint returned "<returnedModelId>". This output is allowed, but it is never counted as a verified result. Both model IDs were recorded in restricted audit history.` *(Pricing note if priced: `Spend was calculated using your entered unit prices.`)* |
| **Missing or empty/whitespace returned model ID** (`502 PROVIDER_IDENTITY_INVALID`, `retryable: false`, `Q03(A)`) | Error banner (generation; see §9.5 for Test wrapper) | `Generation failed because the endpoint did not return a valid model identity (missing or empty model ID). No suggestion was saved, and this result cannot be treated as matched or verified.` |

### 6.7 Generation Output Schema & Length Invalid (502 OUTPUT_SCHEMA_INVALID)

| HTTP Status & Code | `retryable` | Canonical UI Copy |
|---|---|---|
| `502 OUTPUT_SCHEMA_INVALID` | Per existing contract (`true`/`false`) | `Generation failed because the endpoint's response did not match the required JSON copy schema or exceeded the <maxChars>-character field limit. No suggestion was saved.` |

---

## 7. Token Usage, Pricing, Daily Budget Ceiling & Non-Blocking Alerts

### 7.1 Absent Token Counts (8b(b)) & Malformed Usage (Q04(C))

Absent token counts (`8b(b)`) and malformed token counts (`Q04(C)`) are distinct from each other and distinct from confirmed `$0` free. In both cases, output is allowed without estimation and spend is not calculated or added to the daily ceiling.

| Usage Condition | Status Badge | Canonical UI Copy |
|---|---|---|
| **Absent token counts (`8b(b)`)** — reply returned no token counts | `Token counts not returned` | `Token counts were not returned by this endpoint. Output was accepted without estimating tokens. Spend was not calculated and was not added to your daily total.` |
| **Malformed token counts (`Q04(C)`) — all 4 cases:** partial (only one of input/output returned), negative, decimal/non-integer, or non-numeric | `malformed usage` | `Malformed usage: the endpoint returned invalid token counts (partial, negative, non-integer, or non-numeric). Output was accepted, but cost was not estimated or calculated and was not added to your daily total.` |

### 7.2 $0 Free vs Unpriced (null) Status Copy (8b(a) & part3 B.3)

Official models that have official verified pricing keep official verified `ModelPrice` and existing budgets separately (`Q02(a)`). User-entered pricing and alert-only rules apply where official pricing is absent and for custom endpoints.

| Pricing State | Status Badge | Canonical UI Copy |
|---|---|---|
| **`$0` (free)** — user entered `0` for input and output prices (`8b(a)`) | `$0.00 (Free · user-entered)` | `Priced at $0.00 (user-entered free rate). Spend is recorded as $0.00.` |
| **Priced (non-zero user-entered, `Q02(b)`)** | `User-entered rate` | `Estimated spend uses your user-entered split input/output rates (USD per 1M tokens) and is not a verified provider invoice.` |
| **Unpriced (`null`, no unit price entered, `part3 items 5, 7`, `part3` B.3)** | `Unpriced` | `No unit price is entered for this model. Spend is not calculated, generation is not blocked, and usage on this unpriced model is excluded from the daily budget ceiling and 80% / 100% spend alerts.` |

### 7.3 Daily Budget Ceiling & Non-Blocking 80% / 100% Spend Alerts (Q02(c)–(d))

Workspace/store owner and admin roles configure the daily ceiling and receive alerts. Spend accumulates per user and resets daily at midnight in `<workspaceTimezone>`. Alerts fire **once per day per threshold** via **both in-app notification and modal/popup**, showing **total spend only** (preserving `OQ-1 B` private config isolation: zero private config names, origins, credentials, or model IDs). Generation is **never blocked**, even at or above 100%.

| Element / Threshold | Audience & Delivery | Canonical UI Copy |
|---|---|---|
| Daily ceiling setting label & helper | Workspace owner & admin settings | Label: `Daily spend alert ceiling (USD)` · Helper: `Applies to user-entered pricing on custom and unpriced endpoints. Spend accumulates per user and resets daily at midnight (<workspaceTimezone>). Alerts fire at 80% and 100% without blocking generation. Unpriced, absent-token, malformed-usage, and timed-out calls are excluded.` |
| **80% threshold — in-app notification** | Owner & admin roles (once/day) | `Daily spend alert (80%): total recorded daily spend has reached <totalSpendUsd> of your <dailyCeilingUsd> daily ceiling. Generation continues without interruption.` |
| **80% threshold — modal / popup** | Owner & admin roles (once/day) | Title: `80% of daily spend ceiling reached` · Body: `Total recorded daily spend has reached <totalSpendUsd> of the <dailyCeilingUsd> daily ceiling (resets at midnight <workspaceTimezone>). This alert is informational only and does not block generation. Unpriced, absent-token, malformed-usage, and timed-out calls are not included in this total.` · Button: `Dismiss` |
| **100% threshold — in-app notification** | Owner & admin roles (once/day) | `Daily spend alert (100%): total recorded daily spend has reached <totalSpendUsd> of your <dailyCeilingUsd> daily ceiling. Alert only — generation is not blocked.` |
| **100% threshold — modal / popup** | Owner & admin roles (once/day) | Title: `100% of daily spend ceiling reached (alert only)` · Body: `Total recorded daily spend has reached <totalSpendUsd> of the <dailyCeilingUsd> daily ceiling (resets at midnight <workspaceTimezone>). Alert only — generation is not blocked. Unpriced, absent-token, malformed-usage, and timed-out calls are not included in this total.` · Button: `Dismiss` |

---

## 8. Batch Generation Pause & Halt Copy

### 8.1 Mid-Batch Non-Halting Edit & Pause Prompt (S-3(c), Q09(b))

When a non-halting configuration edit occurs, queued batch items run with the updated configuration (`S-3(c)`). Non-recipient/non-category revision bumps reuse existing `10b(ii)` consent (`Q09(a)`). When fresh consent or `3b(ii)` pin revalidation is needed, remaining queued items **pause** rather than halt (`Q09(b)`).

| Batch State | Placement | Canonical UI Copy |
|---|---|---|
| Non-halting edit adopted (`S-3(c)`, `Q09(a)`) | Batch progress banner | `Configuration updated. Remaining queued items will run with the updated settings; your existing consent for <endpointOrigin> still applies.` |
| **Mid-batch pause — pending `10b(ii)` consent (`Q09(b)`)** | Batch pause prompt | Title: `Batch paused — consent required` · Body: `Your configuration changed while items were queued. Completed items (<completedCount>) were saved. Review and confirm outbound data consent for <endpointOrigin> to resume the remaining <remainingCount> queued items, or cancel them.` · Buttons: `Review consent and resume`, `Cancel remaining items` |
| **Mid-batch pause — pending `3b(ii)` pin revalidation (`Q09(b)`)** | Batch pause prompt | Title: `Batch paused — revalidate selection` · Body: `Your configuration revision changed while items were queued. Completed items (<completedCount>) were saved. Revalidate your pinned selection against the new revision to resume the remaining <remainingCount> queued items, or cancel them.` · Buttons: `Revalidate and resume`, `Cancel remaining items` |

### 8.2 Mid-Batch Immediate Halt Copy (S-3(d), Q08, Q15(a)(i), r4 L163)

All halt triggers stop remaining queued sends immediately (**0 further sends**) while preserving all already-completed suggestions.

| Halt Trigger | Code(s) | Canonical UI Copy |
|---|---|---|
| Key revoked, deleted, or rotated/replaced (`S-3(d)`, incl. `Q08(a)` key re-entry after `baseUrl`/`protocol` change committed on `S-2` success per `Q08(d)` Option 1) | `403` / `409` / `422` | `Batch halted immediately because the configuration's credential was revoked, deleted, or replaced. No further items were sent; <completedCount> already-completed suggestions were kept.` |
| Workspace membership removed (`Q15(a)(i)`, confirmed `part3` B.1 item 4) | `403` | `Batch halted immediately because workspace membership was removed and this private configuration was retired. No further items were sent; <completedCount> already-completed suggestions were kept.` |
| Membership removal simultaneous with a non-halting edit (`Q15(a)(i)`) | `403` | `Batch halted immediately because workspace membership was removed while a configuration edit was in progress (both causes recorded). No further items were sent; <completedCount> already-completed suggestions were kept.` |
| Destination policy denial during batch | `422 OUTBOUND_DESTINATION_DENIED` | `Batch halted immediately because the endpoint destination was denied by outbound security policy. No further items were sent; <completedCount> already-completed suggestions were kept.` |
| Oversized batch item input (`> 6 MiB` UTF-8) | `413 PROVIDER_BODY_TOO_LARGE` | `Batch halted immediately because item "<itemLabel>" exceeded the 6 MiB request size limit (not sent). No subsequent items were sent; <completedCount> already-completed suggestions were kept.` |
| Ordinary item failure (`r4` L163) | Failing item's mapped code (`403`/`409`/`422`/`502`/`504`) | `Batch halted after an item failed (<mappedErrorSummary>). No further items were sent; <completedCount> already-completed suggestions were kept.` |

---

## 9. Explicit `"Test"` Connectivity Action Copy

### 9.1 Test Eligibility & Prompt-to-Pick-Model (Q17(a))

| State | Placement | Canonical UI Copy |
|---|---|---|
| Test button label (owner-only, `part3` B.2 item 1) | Owner settings card | `Test connection` *(Not shown to non-owners.)* |
| **Prompt to pick a model when `defaultModelId` is unset (`Q17(a)`)** | Test modal / drawer before confirmation | Label: `Choose a model to test` · Body: `This configuration has no default model ID. Pick a preset model or enter a valid model ID to run the connection test.` · Validation if blank: `Select or enter a model ID before confirming the test.` |

### 9.2 Inline Test Disclosure Notice (S-10 B.2 Item 5 Word-for-Word) & Separate Keyless Line (Q17(b))

The confirmed `S-10` B.2 item 5 inline notice MUST appear **word-for-word** on every test. For explicitly keyless opted-in loopback configurations (`5d(ii)` & `Q11(c)`), display the separate keyless line directly below it (`Q17(b)`).

| Element | Condition | Canonical UI Copy |
|---|---|---|
| **Confirmed `S-10` B.2 item 5 inline Test notice (WORD-FOR-WORD)** | Every Test (`part3` L70) | `Sends one short made-up message to <endpointOrigin> using your key. None of your store data is sent. The provider may charge for about 200 tokens.` |
| **Separate keyless line (`Q17(b)`)** | Explicitly keyless opted-in loopback setups only (shown as a separate line below the notice above) | `Keyless local loopback mode is enabled for this configuration: no API key header will be sent with this test.` |

### 9.3 Test Confirmation Button & Result Lifetime (Q17(c)–(d))

Zero outbound calls occur until the owner clicks the explicit confirmation button (`r4` L297, L365, `Q17(c)`).

| Element | Governing Rule | Canonical UI Copy |
|---|---|---|
| Confirmation button & cancel button | `Q17(c)`, `r4` L297, L365 | Primary button: `Confirm and send test` · Secondary button: `Cancel` · Helper: `No request is sent until you confirm. Sends one synthetic {"ok":true} check with no retries and a 15-second timeout.` |
| Result lifetime helper (`part3` B.2 item 6, `Q17(d)(ii)`) | Shown with stored Test status | `Test result stays visible for 24 hours or until a retiring configuration change (model, reasoning effort, base URL, protocol, or configuration name), whichever comes first. Unit-price and preset-only edits keep this result visible until its existing expiry.` |
| Expired result status | Shown after 24 hours or retiring revision change | `No current test result (expired or configuration revision changed).` |

### 9.4 Test-Only Throttle Copy (429 TEST_RATE_LIMITED, Q16)

Enforced strictly at the Test action boundary (`10 tests per configuration per hour, one at a time`, `Q16(a)`). Counts only Tests actually sent upstream (`Q16(b)`). Does not reintroduce any general rate limit on generation, `S-2` discovery, official catalog, or legacy API (`Q01(A)`).

| Condition | HTTP Status & Code | Canonical UI Copy |
|---|---|---|
| Hourly Test cap reached (`10/hour`) or concurrent Test already running | `429 TEST_RATE_LIMITED` (`retryable: true`, 0 outbound bytes) | `Test limit reached for this configuration (10 tests per configuration per hour, one at a time). Only tests actually sent to the endpoint count toward this limit. Wait before running another test; normal generation is not affected.` |

### 9.5 Test Pass, Unverified Identity & Failed-Check Error Catalog (part3 B.2 Item 3, Q17(c))

Raw reply text is never stored or displayed. Spend follows `8b` / `Q02(b)` / `Q04(C)` rules (using Section 7's absent-token, `"malformed usage"`, `$0` free, and unpriced copy).

| Test Outcome / Code | `failedCheck` / Check Label | Canonical UI Copy |
|---|---|---|
| **Pass — matched non-empty model identity** (`200 OK`, `testPassed: true`) | `JSON {"ok": true} & model identity passed` | `Test passed. The endpoint returned {"ok": true} and matched model "<modelId>".` |
| **Pass — non-empty mismatched model identity** (`200 OK`, `testPassed: true`, `identityStatus: "unverified_model_identity"`, `Q17(c)`) | `JSON {"ok": true} passed · unverified model identity` | `Test passed — unverified model identity. The endpoint returned {"ok": true}, but returned model "<returnedModelId>" instead of requested "<requestedModelId>". This result is never counted as verified.` |
| **`502 TEST_RESPONSE_INVALID`** (`retryable: false`) | `json_parse` — `JSON parse check` | `Test failed (JSON parse check): the endpoint's reply could not be parsed as a JSON object. Raw reply text is not stored.` |
| **`502 TEST_RESPONSE_INVALID`** (`retryable: false`) | `ok_field_mismatch` — `Required {"ok": true} field check` | `Test failed (required {"ok": true} field check): the endpoint returned JSON, but it did not contain "ok": true. Raw reply text is not stored.` |
| **`502 PROVIDER_IDENTITY_INVALID`** (`retryable: false`, `Q03(A)`, `Q17(c)`) | `Model identity check` | `Test failed (model identity check): the endpoint returned a missing or empty model identity.` |
| **`422 OUTBOUND_DESTINATION_DENIED`** (`retryable: false`, 0 upstream count per `Q16(b)`) | `Destination policy check` | `Test failed (destination policy check): the destination is not permitted by outbound security policy. This blocked attempt does not count toward your hourly test limit.` |
| **`502 OUTBOUND_NETWORK_ERROR`** (`retryable: true`) | `Network and TLS reachability check` | `Test failed (network and TLS reachability check): the endpoint server could not be reached. Verify the base URL and TLS certificate status.` |
| **`502 OUTBOUND_REDIRECT_DENIED`** (`retryable: false`) | `Redirect policy check` | `Test failed (redirect policy check): the endpoint returned a redirect, which is blocked. Your credential was not forwarded.` |
| **`502 PROVIDER_BODY_TOO_LARGE`** (`retryable: false`) | `Response size limit check` | `Test failed (response size limit check): the endpoint's response exceeded the 6 MiB limit.` |
| **`502 OUTBOUND_ENCODING_DENIED`** (`retryable: false`) | `Response encoding check` | `Test failed (response encoding check): the endpoint returned an unsupported compressed response encoding.` |
| **`502 PROVIDER_MODEL_NOT_FOUND`** (`retryable: false`) | `Model lookup check` | `Test failed (model lookup check): the endpoint reported that model "<modelId>" was not found.` |
| **`502 PROVIDER_HTTP_ERROR`** (upstream `401`/`403`, `retryable: false`) | `Endpoint access check` | `Test failed (endpoint access check): the endpoint denied access. Verify your saved credential and endpoint permissions.` |
| **`502 PROVIDER_HTTP_ERROR`** (ambiguous `400`/`404`/`422`, `retryable: false`) | `Endpoint HTTP response check` | `Test failed (endpoint HTTP response check): the endpoint rejected the test request. Check both the server base URL path and model ID "<modelId>".` |
| **`502 PROVIDER_HTTP_ERROR`** (upstream `429`/`5xx`, `retryable: true`) | `Endpoint availability check` | `Test failed (endpoint availability check): the endpoint reported an upstream quota limit or temporary server error.` |
| **`504 PROVIDER_TIMEOUT`** (`retryable: true`, `15 s` Test deadline) | `15-second timeout check` | `Test failed (15-second timeout check): the server did not respond within 15 seconds. Do not assume this test was free upstream; because the outcome is unclear, it is not counted in your spend or usage totals.` |
| Pre-send denial (`403` non-owner, `409` stale revision, `Q05(b)(i)` held host, `422` missing model; 0 upstream count per `Q16(b)`) | `Pre-send eligibility check` | Display the specific pre-send message (§2.2, §4.2, §6.1, or §9.1) plus: `No request was sent, and this attempt does not count toward your hourly test limit.` |

---

## 10. Restricted Audit & Retired Keyless Metadata Views (S-9 B.1, Q15)

Readable **only** by workspace/store owner and admin roles (`part3` B.1 item 1). Server operators get no product read access. Zero credentials, zero key-status controls, zero prompts, and zero raw upstream response bodies are ever shown.

### 10.1 Restricted `11a(ii)` Audit Table Copy

| Element | Placement | Canonical UI Copy |
|---|---|---|
| Section heading | Owner & admin audit view | `Custom endpoint restricted audit metadata` |
| Access & retention notice (`part3` B.1 items 1–2, `Q15(c)`) | Header banner | `Visible only to workspace owners and administrators. Server operators have no product read access. Custom endpoint audit metadata (sanitized origin and requested/returned model IDs) is deleted automatically after 90 days; opaque references in immutable audit history remain under existing obligations.` |
| Allowed column labels (strictly `11a(ii)` fields + opaque IDs) | Audit table header | `Timestamp` · `Audit Reference ID` · `Config Ref` · `User Ref` · `Operation` · `Endpoint Origin` · `Requested Model ID` · `Returned Model ID` · `Identity Status` · `Outcome / Code` · `Failed Check` |
| Identity status values | `Identity Status` column | `Verified match` · `unverified model identity` · `Identity invalid` · `Not applicable` *(for `S-2` discovery)* |
| Empty state | Audit table | `No custom endpoint audit records within the last 90 days.` |

### 10.2 Retired Keyless Metadata View (`11b(ii)`, `Q15(a)–(b)`)

Displays **only `11a(ii)` fields plus opaque IDs** (`Q15(b)` — strictly opaque `Config Ref` and `Owner Ref`, sanitized `Endpoint Origin`, and bounded `Requested Model ID` / `Returned Model ID`, matching `part3` L24). Simultaneous retirement causes (such as workspace membership removal racing a non-halting edit) remain recorded internally per `Q15(a)(i)`, but are **never displayed** in this view — no displayed row reveals membership removal, concurrent edits, retirement cause, or timestamps.

| Element | Placement | Canonical UI Copy |
|---|---|---|
| Section heading | Owner & admin audit view | `Retired private configurations (keyless metadata)` |
| Policy & retention banner (`part3` B.1 items 3–4, `Q15(a)–(b)`) | Above retired table | `Visible only to workspace owners and administrators. Encrypted credentials were wiped immediately on retirement and are never shown or restorable. Only sanitized origin, model ID metadata, and opaque IDs are retained for 90 days before deletion. Rejoining the workspace does not restore wiped keys.` |
| Allowed column labels (strictly `11a(ii)` fields + opaque IDs) | Retired table header | `Config Ref` · `Owner Ref` · `Endpoint Origin` · `Requested Model ID` · `Returned Model ID` |
| Empty state | Retired table | `No retired configuration metadata within the last 90 days.` |

---

## 11. Official Subscription CLI Copy (`Q13` & `Q14`)

Covers the 9 first-batch subscription CLIs (`Q13(a)` + `Q13(b)` scoped exception): `Codex`, `Antigravity`, `Claude Code`, `Workbuddy`, `Qoder`, `Kimi Code`, `OpenCode`, `Command Code`, and `Hermes` via the local worker bridge (`Q13(c)`), preferring each CLI's native structured output (`Q13(d)` first half). Custom-endpoint controls are never shown in CLI mode.

### 11.1 J-Q4-Neutral CLI Quota Dashboard, Model & Reasoning Effort Copy (Q14(a)–(e))

All labels are strictly `J-Q4`-neutral (zero plan/tier names or marketing copy).

| Element / State | Governing Rule | Canonical UI Copy |
|---|---|---|
| Dashboard heading | CLI Quota panel | `CLI quota status` |
| Visibility helper (`Q14(c)`) | Panel subheading | `Visible to the account holder and to workspace owners and administrators.` |
| Neutral metric labels (`Q14(e)`) | Quota cards / table | `CLI` · `Quota window` · `Window usage` · `Remaining balance` · `Window resets` · `Last refreshed` |
| Manual refresh action (`Q14(d)`) | Panel toolbar | Button: `Refresh quota` · Loading state: `Refreshing quota status...` |
| **Unreadable / unavailable quota state (`Q14(d)`, status-only, non-blocking)** | CLI status row / banner | Badge: `Status unavailable` · Copy: `Quota status could not be read from the local CLI bridge. Submission is not blocked. Use Refresh quota to check again.` |
| **0% / exhausted quota state (`Q14(d)`, status-only, non-blocking)** | CLI status row / banner | Badge: `0% remaining` · Copy: `Reported remaining quota for this window is 0%. Submission is not blocked by BusinessHub Studio; use Refresh quota to check for updates.` |
| Per-invocation model selector (`S-1`, `Q14(a)–(b)`) | CLI generation form | Label: `CLI model (this invocation only)` · Helper: `Applies to this request only and is not saved as a preference. Only models from this CLI's reviewed static list can be selected.` |
| Per-invocation reasoning-effort selector (`S-3(a)`, `Q14(a)–(b)`) | CLI generation form | Label: `Reasoning effort (this invocation only)` · Helper: `Applies to this request only using this CLI's reviewed static reasoning-effort options.` |

### 11.2 Binding Q13(d) Second-Half Model Selection & Rejection Copy (r5 L355)

Implements Ryan's binding 2026-12-12 `Q13(d)` second-half rule (`r5` L355) while keeping `A1 r2 §A` user-supplied model rejection unchanged on every non-CLI mode.

| Mode & Case | Code / Disposition | Canonical UI Copy |
|---|---|---|
| **Covered CLI (`Q13(a)` 9 CLIs) — model on `Q14(b)` reviewed static list** | Accepted (direct invocation) | `Selected model "<modelId>" will be invoked directly on <cliName> for this request.` |
| **Covered CLI (`Q13(a)` 9 CLIs) — no model named (`Q13(d)` second half `(b)`)** | Accepted (uses CLI default model) | Dropdown default option: `Use CLI default model` · Helper: `When no model is specified, <cliName> uses its default model.` |
| **Covered CLI (`Q13(a)` 9 CLIs) — supplied model outside `Q14(b)` reviewed static list (`Q13(d)` second half `(a)`)** | Rejected (`409 / 422 LLM_MODEL_NOT_ALLOWED` or `422 VALIDATION_FAILED`, aligning with `server/src/app.ts` `AiGenerationSelectionError` `409` and validation `422`; 0 execution) | `Model "<modelId>" is not on the reviewed static model list for <cliName>. Choose an allowed model from the list, or leave the model unset to use <cliName>'s default model.` |
| **Every non-CLI mode governed by `A1 r2 §A` (unchanged)** | Rejected (`409 LLM_MODEL_NOT_ALLOWED` on generation submit via `AiGenerationSelectionError` in `server/src/app.ts:2612-2614`; `422 LLM_MODEL_NOT_ALLOWED` on settings save at `server/src/app.ts:1418`; `A1 r2 §A` unchanged) | **Preserve signed `A1 r2` `D4-06A` copy verbatim without modification** (`app/src/domain/modelSelectorWiring.ts:39,197` & `app/src/domain/defaultModelSettings.ts:32,48`): `所选模型 {model} 不在当前租户、服务商与区域的已授权列表中；请从列表中改选可用模型后重试。` *(Do not replace, translate, or modify this string on any non-CLI mode.)* |

---

## 12. Copy QA & Compliance Checklist (Art Director Sign-Off Gate)

1. **Zero unmapped rows:** All 30 rows in Section 1 map 1:1 to exact section headings in Sections 2–11, and every mapped heading directly contains the copy listed in its row.
2. **Byte-exact mandatory strings verified:**
   - `Q07(c)`: `Saved. Models listed; generation not yet tested.`
   - `S-10` B.2 item 5: `Sends one short made-up message to <endpointOrigin> using your key. None of your store data is sent. The provider may charge for about 200 tokens.`
   - `Q17(b)` separate keyless line present without altering the word-for-word B.2 item 5 notice.
   - Preserved `r4` L298: `Use tenant default` + personal owner naming (`Use <ownerName>'s default`).
   - Preserved signed `A1 r2` `D4-06A` (unchanged on every non-CLI mode): `所选模型 {model} 不在当前租户、服务商与区域的已授权列表中；请从列表中改选可用模型后重试。`
   - Confirmed labels: `unverified model identity`, `malformed usage`, `Token counts not returned`, `Test failed`.
3. **Zero vendor or plan copy (`J-Q4`):** No plan/tier marketing labels or billing-type assumptions appear in any UI copy string.
4. **Zero credential text:** No secret, API key, bearer token, or key-prefix literal appears anywhere in this document.
5. **Zero raw upstream echo:** Every error and Test message omits raw upstream response bodies and raw Test reply text.

---

## 13. Addendum 1 — S11-F1 Settings Panel Chrome, Actions & Client Validation Copy

Addendum 1 appends the **16** canonical English UI strings required by `S11-F1` Slice 2 inside `ApiSettingsSection` so that 100% of `S11-F1` UI copy originates from canonical `S11-C1` with zero invented frontend strings. Existing lines `L1–L479` are preserved byte-identical, no meaning in locked Amendment B1 (`b1-converged-r5.md`, SHA-256 `3F1F9363BE89A1A17E3609758A96461A3EB76B8441DDD8755577AA8101C3826D`) is altered, and `Cancel` remains governed by §§5.2–5.3 & §9.3 without redefinition. Each row below defines **exactly one** unambiguous, backtick-quoted canonical UI string (zero slash-separated alternatives, zero vendor/plan/tier copy per `J-Q4`, zero credential/secret text, and zero raw upstream echo).

### 13.1 Panel Heading & Empty Configuration-List State (2 Entries)

| # | UI Element / State | Placement | Canonical UI Copy |
|---|---|---|---|
| 1 | Panel heading inside `ApiSettingsSection` | `ApiSettingsSection` custom-endpoints panel header | `Private custom endpoints` |
| 2 | Empty configuration-list state (owner has 0 private configurations) | Owner private-configuration list when count is 0 (opt-in enabled) | `No private configurations yet. Select Add configuration to create one.` |

### 13.2 Settings Panel Action Buttons (11 Entries)

All 11 action button labels are distinct from one another, distinct from §9.1 (`Test connection`) and §2.4 confirmation/receipt text, and reuse §§5.2–5.3 / §9.3 (`Cancel`) without redefinition.

| # | Action | Placement | Canonical UI Copy |
|---|---|---|---|
| 3 | Add / New configuration (start creating a new private configuration) | Custom endpoints panel toolbar | `Add configuration` |
| 4 | Save configuration (submit/save the configuration form) | Configuration form primary action | `Save configuration` |
| 5 | Edit / Select configuration (open an existing private configuration from the list for editing) | Saved private configuration row / card | `Edit configuration` |
| 6 | Remove / Delete configuration (delete an existing private configuration from the list) | Saved private configuration row / card | `Delete configuration` |
| 7 | Revoke credential trigger (triggers existing §2.4 revoke confirmation flow; distinct from §9.1 `Test connection` and §2.4 confirmation text) | Owner saved private configuration card | `Revoke credential` |
| 8 | Add preset model (add an entry to `Preset models`) | `Preset models` section toolbar | `Add preset model` |
| 9 | Remove preset model (remove an entry from `Preset models`) | `Preset models` item row | `Remove preset model` |
| 10 | Add unit price row (add a model pricing row to `Unit price`) | `Unit price` table toolbar | `Add unit price row` |
| 11 | Remove unit price row (remove a model pricing row from `Unit price`) | `Unit price` table row | `Remove unit price row` |
| 12 | Save daily spend alert ceiling (save the `Daily spend alert ceiling (USD)` input) | Workspace owner & admin daily ceiling form | `Save daily spend ceiling` |
| 13 | Clear daily spend alert ceiling (clear/unset the `Daily spend alert ceiling (USD)` input) | Workspace owner & admin daily ceiling form | `Clear daily spend ceiling` |

### 13.3 Dedicated Client Field Validation Errors (3 Entries)

Matches §2.3 validation tone, with zero credential/input echo and zero raw upstream echo.

| # | Validation Condition | Placement | Canonical UI Copy |
|---|---|---|---|
| 14 | Empty or duplicate `Configuration name` | `Configuration name` field error | `Enter a unique configuration name. This name cannot be blank or match another private configuration.` |
| 15 | Duplicate `Model ID` in `Unit price` rows | `Unit price` table field error | `Each model ID can appear only once in the unit price table. Remove or update the duplicate row.` |
| 16 | Invalid numeric input for `Unit price` (input/output USD per 1M tokens) or `Daily spend alert ceiling (USD)` | `Unit price` or `Daily spend alert ceiling (USD)` field error | `Enter a valid USD amount: use 0 or a positive number for unit price, or a positive number for the daily spend alert ceiling.` |

---

## 14. Addendum 2 — Q13(c) Local Worker Bridge & CLI Flow Copy (OQ-C1–OQ-C7)

Addendum 2 appends **67** canonical `J-Q4`-neutral English UI strings for the `Q13(c)` local worker bridge and covered subscription CLI flows (`OQ-C1`–`OQ-C7`), locked against `q13c-bridge-contract-converged-r4.md` (SHA-256 `67EDAB9F23212A135BC958BCFC7671119787E66515227BE53F4BC4B0ACF7F795`, §6 Item 3 L509, §§2.1–2.3, and §§3.2–3.5). Existing lines `L1–L520` are preserved byte-identical with zero edits to §§1–13. Existing §11 strings (`CLI quota status`, `CLI`, `Quota window`, `Window usage`, `Remaining balance`, `Window resets`, `Last refreshed`, `Refresh quota`, `Refreshing quota status...`, `Status unavailable`, `0% remaining`, `Use CLI default model`, `422 LLM_MODEL_NOT_ALLOWED` at L462, and untouched non-CLI `A1 r2` `D4-06A` at L463) and `Cancel` (§§5.2–5.3 & §9.3) remain verbatim without redefinition. Each table row locks **exactly one** unambiguous, backtick-quoted canonical UI string with a concrete placement rule (zero slash-separated alternatives, zero vendor/plan/tier marketing copy per `J-Q4`, zero credential/token/prompt/raw-upstream echo, and zero custom-endpoint wording). Runtime placeholders (`<cliName>`, `<requestedModel>`, `<effectiveModel>`, `<itemLabel>`, `<completedCount>`, `<totalCount>`, `<remainingCount>`, `<failedCount>`, `<maxChars>`) denote sanitized, bounded plain-text values rendered without executing markup.

### 14.1 `OQ-C3` `M2` Model-Identity Warnings & Neutral Identity Labels (`r4` §3.2 Item 6, 8 Entries)

Applies identically to single-item previews (`CloudWorkbench`, `Catalog`, `Builder`, `SiteWorkspace`) and every per-item entry in `3c` batch previews. When `effectiveModel` is absent or differs case-sensitively from `requestedModel`, the editable local preview is always retained and never presented as a verified match or assigned an invented model identity.

| # | UI Element / State | Placement | Canonical UI Copy |
|---|---|---|---|
| 1 | Neutral default-model preview label (`cli_default`, paired alongside §11.2 `Use CLI default model` selector option) | Single-item & per-item batch preview metadata header when `modelResolution` is `cli_default` | `CLI default model` |
| 2 | Missing-identity warning badge (`explicit_static` and `cli_default` when `effectiveModel` is absent) | Single-item & per-item batch preview item header whenever `effectiveModel` is omitted (displayed alongside `CLI default model` for `cli_default`) | `Model identity missing` |
| 3 | Missing-identity warning banner — explicit model (`explicit_static`, `effectiveModel` absent) | Directly attached to single-item or per-item batch preview item | `Warning: <cliName> did not report a model identity for requested: <requestedModel>. The editable local preview is retained, and this result is not a verified model match.` |
| 4 | Missing-identity warning banner — omitted/default model (`cli_default`, `effectiveModel` absent) | Directly attached to single-item or per-item batch preview item alongside `CLI default model` | `Warning: <cliName> used its default model path and did not report which model produced this output. The editable local preview is retained, and the model identity is not verified.` |
| 5 | Explicit mismatch warning badge (`explicit_static`, reported `effectiveModel` differs case-sensitively from `requestedModel`) | Prominent badge on single-item or per-item batch preview item header | `Model identity mismatch` |
| 6 | Explicit mismatch warning banner (`explicit_static`, reported `effectiveModel` differs case-sensitively from `requestedModel`) | Prominent warning banner directly attached to single-item or per-item batch preview item | `Warning: model identity mismatch on <cliName> (requested: <requestedModel>, reported: <effectiveModel>). The editable local preview is retained, and this result is not a verified model match.` |
| 7 | Verified exact-match identity label (`explicit_static`, reported `effectiveModel` equals `requestedModel` case-sensitively; non-warning) | Single-item & per-item batch preview metadata header | `Verified model: <effectiveModel>` |
| 8 | CLI-reported identity label (`cli_default`, `effectiveModel` present and validated; non-warning) | Single-item & per-item batch preview metadata header alongside `CLI default model` | `CLI-reported model: <effectiveModel>` |

### 14.2 `OQ-C3` Pre-Send Minimal Disclosure, `3c` Batch Halt & `D1` Local-Preview Apply Copy (`r4` §3.2 Items 1–5, 18 Entries)

Covers pre-send minimal single-item field disclosure (naming both `product` or `site` target kind and target field, without IDs or cross-item data), `3c` client-side per-item batch progress and immediate halt notices (explicitly paired with `§14.5` `C1` uncertainty warnings as Rows `17+51` on dispatched batch cancel, `16+53` on dispatched batch timeout, and `18+54` on dispatched batch disconnect or unparseable reply), and `D1` local client-side editable preview handoff to normal workspace save (zero separate server suggestion recording).

| # | UI Element / State | Placement | Canonical UI Copy |
|---|---|---|---|
| 9 | Pre-send disclosure heading | Single-item & batch CLI generation forms above submit action | `Local CLI data disclosure` |
| 10 | Pre-send minimal-disclosure banner — single-item | Single-item CLI generation forms (`CloudWorkbench`, `Catalog`, `Builder`, `SiteWorkspace`) before submit (covers both `product` and `site` targets; zero IDs or cross-item data) | `Sending to local <cliName>: only this item's target kind (product or site), target field, character limit, optional tone and language, and (for product targets) this single product's name and category. No item IDs, tenant, customer, cross-item, or secret data is sent.` |
| 11 | Pre-send minimal-disclosure banner — batch (`3c`) | `CloudWorkbench` covered CLI batch generation form before submit (covers both `product` and `site` targets; zero IDs or cross-item data) | `Sending to local <cliName> one item at a time: each request includes only that single item's target kind (product or site), target field, character limit, optional tone and language, and (for product targets) that single product's name and category. No item IDs, tenant, customer, cross-item, or secret data is sent.` |
| 12 | `3c` per-item batch progress status | `CloudWorkbench` active covered CLI batch banner | `Generating locally with <cliName> (<completedCount> of <totalCount> completed). Each item runs as an independent local request.` |
| 13 | Active batch cancel button (`C1`) | `CloudWorkbench` active covered CLI batch toolbar | `Cancel batch` |
| 14 | Active single-item cancel button (`C1`) | Single-item & inline covered CLI generation toolbar while request is in flight | `Cancel generation` |
| 15 | `3c` batch completion status | `CloudWorkbench` covered CLI batch summary after all items complete | `Batch finished: <completedCount> of <totalCount> local preview items are ready for review. Your one-shot model and reasoning-effort selection has been cleared.` |
| 16 | `3c` batch immediate halt notice — item failure | `CloudWorkbench` covered CLI batch halt banner when an item fails (required alongside **Row 53** as **Rows 16+53** for dispatched batch timeout `504 CLI_TIMEOUT`, or alongside the failing item's corresponding `§14.5` error banner) | `Batch halted because item "<itemLabel>" failed. Remaining <remainingCount> unstarted items were not started, <completedCount> completed local preview items were preserved, no automatic retries will run, and your one-shot model and reasoning-effort selection was cleared.` |
| 17 | `3c` batch immediate halt notice — cancellation (`499 CLI_CANCELLED`) | `CloudWorkbench` covered CLI batch halt banner after user cancels (required alongside **Row 51** as **Rows 17+51** for dispatched batch cancellation) | `Batch halted after cancellation. Remaining <remainingCount> unstarted items were not started, <completedCount> completed local preview items were preserved, no automatic retries will run, and your one-shot model and reasoning-effort selection was cleared.` |
| 18 | `3c` batch immediate halt notice — mid-flight disconnect or unparseable reply (`BRIDGE_UNAVAILABLE` `delivery: "unknown"`) | `CloudWorkbench` covered CLI batch halt banner when worker connection drops or returns a truncated/unparseable reply mid-batch (required alongside **Row 54** as **Rows 18+54** for dispatched batch disconnect or unparseable reply) | `Batch halted after the local worker connection dropped or returned an unparseable reply. Remaining <remainingCount> unstarted items were not started, <completedCount> completed local preview items were preserved, no automatic retries will run, and your one-shot model and reasoning-effort selection was cleared.` |
| 19 | `D1` local preview panel heading | Single-item, inline, and batch local preview section header | `Local draft preview` |
| 20 | `D1` unapplied local preview badge | Attached to each unapplied local preview card or batch preview item | `Local preview (unsaved)` |
| 21 | `D1` read-only rationale context label | Above optional read-only `suggestion.rationale` text in local preview | `Rationale (read-only)` |
| 22 | `D1` editable preview field label | Accessible label for the local client-side editable preview textarea | `Editable preview text` |
| 23 | `D1` apply-to-draft action button | Primary action on a local preview card or batch preview item | `Apply to local draft` |
| 24 | `D1` discard preview action button | Secondary action on a local preview card or batch preview item | `Discard preview` |
| 25 | `D1` local preview save-boundary helper | Beneath editable preview editor prior to applying | `This preview stays in your browser until you apply it to your local draft. Changes are persisted only when you use the normal workspace save action; no separate suggestion record is created on the server.` |
| 26 | `D1` applied-to-draft status notice | Inline confirmation after clicking `Apply to local draft` | `Applied to your local draft. Use the normal workspace save action to persist this change.` |

### 14.3 `OQ-C4` Disabled Reasoning-Effort Hint & Validation Error Copy (`r4` §3.3 Item 3, §3.5.3 L439, 4 Entries)

Applies strictly to covered CLI per-invocation reasoning-effort controls (`Q14(a)–(b)`, `OQ-C4`) with zero custom-endpoint wording.

| # | UI Element / State | Placement | Canonical UI Copy |
|---|---|---|---|
| 27 | Partial disabled reasoning-effort option hint | `aria-describedby` helper beneath CLI reasoning-effort control when specific option(s) are disabled for `(cli, model \| defaultPath)` | `Disabled reasoning-effort options are not supported for this CLI and model selection.` |
| 28 | Entire reasoning-effort control disabled hint | `aria-describedby` helper beneath CLI reasoning-effort control when zero reviewed overrides exist for `(cli, model \| defaultPath)` | `Reasoning effort is fixed by <cliName> for the current model selection and cannot be overridden here.` |
| 29 | Default unset reasoning-effort option (`OQ-C4` omit override when unset) | CLI reasoning-effort selector default option | `Use CLI default reasoning effort` |
| 30 | `422 CLI_REASONING_EFFORT_NOT_ALLOWED` error banner | CLI generation form error banner (0 execution; zero raw input echo) | `The selected reasoning effort is not allowed for <cliName> with this model selection. Choose an enabled option or leave reasoning effort unset to use the CLI default.` |

### 14.4 `OQ-C6` `R3` All-9 Quota Refresh, `D1` Window Degradation & `E2` Exhausted Metadata Copy (`r4` §3.4 Items 1–4, 7 Entries)

Extends §11.1 without modifying or redefining `CLI quota status`, `CLI`, `Quota window`, `Window usage`, `Remaining balance`, `Window resets`, `Last refreshed`, `Refresh quota`, `Refreshing quota status...`, `Status unavailable` (L449), or `0% remaining` (L450). Zero stale usage or remaining numeric counts are shown on degraded or exhausted states, and submission is never blocked (`submissionBlocked: false`).

| # | UI Element / State | Placement | Canonical UI Copy |
|---|---|---|---|
| 31 | Explicit all-9 manual refresh button (`OQ-C6` `R3`) | `CliQuotaDashboard` toolbar | `Refresh all 9` |
| 32 | All-9 refresh loading progress status (`OQ-C6` `R3`) | `CliQuotaDashboard` toolbar live status region while `R3` fan-out requests run | `Refreshing quota status across all 9 CLIs (<completedCount> of 9 complete)...` |
| 33 | All-9 partial-failure / independent-result banner (`OQ-C6` `R3`) | `CliQuotaDashboard` summary banner when one or more CLIs fail or report `Status unavailable` while healthy sibling cards succeed | `Quota refresh finished with partial results: <completedCount> of 9 CLIs updated and <failedCount> unavailable. Healthy CLI cards remain displayed; each CLI updates independently.` |
| 34 | `D1` window-scoped degradation helper | Inside a CLI card when an individual window degrades while healthy sibling windows remain `status: "ok"` | `Only the affected quota window is degraded; healthy sibling windows for <cliName> remain displayed. Submission is not blocked.` |
| 35 | `D1` card-level fallback degradation helper | Inside a CLI card only on whole-CLI error (`outputSource: "none"` or CLI-level unavailability), clearing prior figures for that CLI card only | `Previous quota figures for <cliName> were cleared because this CLI could not be read. Other CLI cards remain unaffected, and submission is not blocked.` |
| 36 | `E2` exhausted-window neutral metadata companion helper | Inside an `exhausted` quota window alongside §11.1 L450 `0% remaining`, `Last refreshed`, and (when reported) `Quota window` and `Window resets` (zero stale usage or remaining numeric counts; never blocks submission) | `No usage or remaining counts are shown while this window is exhausted. Last refresh time remains visible along with window and reset metadata when reported, and submission is not blocked.` |
| 37 | `Q1` native-quota-unsupported detail (`unreadableReason: "native_quota_unsupported"`) | Inside a CLI card alongside §11.1 `Status unavailable` badge (`200 OK`, zero spawn) | `<cliName> does not provide native structured quota output. Status remains unavailable without blocking submission.` |

### 14.5 `OQ-C1` / `OQ-C2` / `OQ-C7` Pairing, Unpaired Guidance & CLI Error/Cancel Copy (`r4` §§2.1–2.2, §§3.5.2–3.5.3, 30 Entries)

Covers launcher-assisted local pairing (`1b`), unpaired/stopped local-worker non-blocking guidance (`2a`), `C1` uncertain-outcome cancel/timeout/disconnect/unparseable-reply warnings (distinct from proven pre-send `delivery: "unsent"` in Row 48, which alone may claim no send), neutral `403` transport/binding fallback (Row 57) versus established role denials (Rows 58–59), all-JSON-`POST` `413` handling (Row 60), and every remaining §3.5.3 client-facing CLI error disposition. For `422 LLM_MODEL_NOT_ALLOWED` on covered CLIs, render §11.2 L462 verbatim; on every non-CLI mode, preserve signed `A1 r2` `D4-06A` at §11.2 L463 verbatim without modification. Authorized quota read failures (`cli_not_installed`, `cli_not_authenticated`, `timeout`, `parse_error`, `process_error`, `output_too_large`, `missing_data`) return `200 OK` `status: "unreadable"` and render §11.1 L449 `Status unavailable` (with Row 37 for `native_quota_unsupported`); a cancelled quota refresh returns `499 CLI_CANCELLED` and renders Row 52 (uncertain outcome, zero stale figures, non-blocking, zero automatic retry). Dispatched batch halts require Rows `17+51` (cancel), `16+53` (timeout), and `18+54` (disconnect or unparseable reply). Zero bootstrap codes, pairing tokens, prompt text, or raw CLI stdout/stderr are ever echoed.

| # | UI Element / Code / State | Placement | Canonical UI Copy |
|---|---|---|---|
| 38 | Local pairing panel heading (`OQ-C1` `1b`) | `CliQuotaDashboard` & CLI pairing prompt header | `Pair local CLI worker` |
| 39 | Local pairing instructions helper (`OQ-C1` `1b`) | Beneath pairing panel heading | `Start the BusinessHub Studio local launcher on this workstation and enter the one-time pairing code shown in the launcher terminal.` |
| 40 | Bootstrap pairing code input label (`POST /pair`, write-only, cleared on submit) | Pairing form input | `One-time pairing code` |
| 41 | Pair submit action button (`POST /pair`) | Pairing form primary button | `Pair local worker` |
| 42 | Paired local worker status badge | `CliQuotaDashboard` & CLI bridge status bar when paired | `Local worker paired` |
| 43 | Bootstrap code rejected (`401 ACCESS_DENIED` on `POST /pair` — invalid, expired, consumed, or 5-attempt lockout) | Pairing form error banner (zero code echo) | `Pairing failed because the one-time pairing code is invalid, expired, already used, or locked after too many failed attempts. Restart the local launcher to generate a fresh code and try again.` |
| 44 | Pairing token expired or revoked (`401 ACCESS_DENIED` on protected routes) | CLI bridge re-pair banner (clears in-memory pairing & readings; zero figures; zero token echo) | `Your local worker pairing has expired or was revoked. Cached quota readings were cleared; pair with the local launcher again to continue.` |
| 45 | Disconnect / revoke pairing action button (`POST /pair/revoke`) | Paired worker status bar | `Disconnect local worker` |
| 46 | Disconnect / revoke pairing confirmation notice | Status banner after `POST /pair/revoke` completes | `Local worker disconnected. The pairing token was revoked, active local CLI processes were stopped, and cached quota readings were cleared.` |
| 47 | Non-blocking unpaired / stopped local-worker quota guidance (`OQ-C2` `2a`) | `CliQuotaDashboard` guidance banner alongside §11.1 L449 `Status unavailable` badge | `CLI quota status is available only on a paired local workstation. Status is unavailable on unpaired devices or when the local worker is stopped, and submission is not blocked.` |
| 48 | Proven pre-send worker unavailable on generation (`BRIDGE_UNAVAILABLE` `delivery: "unsent"`) | CLI generation error banner when unpaired, worker stopped, or refused before connect (distinct from `delivery: "unknown"`) | `Could not reach the local CLI worker before sending, so no request was sent to <cliName>. BusinessHub Studio will not fall back to a cloud server; start and pair the local worker, then submit again manually.` |
| 49 | `429 CLI_CONCURRENCY_LIMITED` (`L2` per-CLI or global concurrency cap exceeded) | CLI generation or quota error banner (0 spawn; zero automatic retry) | `The local worker concurrency limit for <cliName> or active CLI requests has been reached. No request was started and no automatic retry will run; wait for active runs to finish, then try again manually.` |
| 50 | `422 CLI_NATIVE_OUTPUT_UNSUPPORTED` (`OQ-C5` `G1` generation fail-closed) | CLI generation error banner (0 spawn; zero fallback scraping) | `<cliName> does not support native structured output for copy generation. Execution was blocked before launch with no fallback scraping.` |
| 51 | `499 CLI_CANCELLED` (`OQ-C7` `C1` `invoke` uncertain-outcome cancel warning) | CLI generation status banner after user cancels an active `invoke` request (required alongside **Row 17** as **Rows 17+51** for dispatched batch cancellation; immediate `C1` child termination; zero automatic retry) | `Generation was cancelled and termination was requested for the local <cliName> process. Because the request was already dispatched, delivery, execution, and usage outcome may be uncertain. No automatic retry will run; submit again manually if needed.` |
| 52 | `499 CLI_CANCELLED` (`OQ-C7` `C1` `readQuota` uncertain-outcome cancel warning) | `CliQuotaDashboard` CLI card or error banner after user cancels an active `readQuota` request (clears prior quota figures for that CLI card; zero stale figures; non-blocking; immediate `C1` child termination; zero automatic retry) | `Quota refresh for <cliName> was cancelled and termination was requested for the local process. Because the request was already dispatched, delivery, execution, and usage outcome may be uncertain; prior quota figures were cleared without blocking submission. No automatic retry will run; use Refresh quota manually if needed.` |
| 53 | `504 CLI_TIMEOUT` (`OQ-C7` `C1` `invokeTimeoutMs` uncertain-outcome timeout warning) | CLI generation error banner after `invoke` deadline expires (required alongside **Row 16** as **Rows 16+53** for dispatched batch timeout; immediate `C1` child termination; zero automatic retry) | `Local generation with <cliName> timed out and the local process was stopped. Because the request was already dispatched, delivery, execution, and usage outcome may be uncertain. No automatic retry will run; submit again manually if needed.` |
| 54 | Mid-flight disconnect or truncated/unparseable reply (`BRIDGE_UNAVAILABLE` `delivery: "unknown"` uncertain-outcome warning) | CLI generation or quota error banner on mid-flight socket reset, truncated reply, or unparseable/malformed HTTP reply after dispatch (required alongside **Row 18** as **Rows 18+54** for dispatched batch disconnect or unparseable reply; degrades affected quota scope locally with zero stale figures; zero automatic retry or cloud fallback) | `The local CLI worker connection was lost or returned an unparseable reply after dispatch. Delivery, execution, process state, and usage outcome for <cliName> are uncertain. No automatic retry or cloud fallback will run; check local worker status before trying again manually.` |
| 55 | `400` / `404` / `405` / `415` `INVALID_REQUEST` (malformed payload, control chars in ID, extra keys, length cap, or invalid route/method) | CLI bridge pre-execution error banner (0 spawn; zero raw echo; zero retries) | `This local CLI request was rejected before execution because the request parameters are invalid. Check your inputs and try again manually.` |
| 56 | Client `CLI_UNSUPPORTED` (unknown CLI outside the 9 covered CLIs) | CLI selector pre-execution error banner (0 spawn) | `The selected CLI is not supported by the local worker bridge. Choose one of the covered CLIs and try again.` |
| 57 | `403 ACCESS_DENIED` — neutral transport (`(A1)`–`(A4)`) or `A1` session/account binding denial (fallback on any surface) | Any CLI bridge surface (`POST /pair`, `POST /pair/revoke`, `invoke`, `readQuota`, `GET /health`, `GET /catalog`) when denied by transport/origin/host/header checks, stale or mismatched `A1` session/account binding, or any `403` without an established role diagnosis (0 spawn; zero quota figures; zero inferred role diagnosis; zero disclosure) | `Access to the local CLI worker was denied before execution. No quota figures are displayed; verify you are using the local app in your active session and re-pair the local worker if needed.` |
| 58 | `403 ACCESS_DENIED` — established `ai:generate` permission denial (`invoke`) | CLI generation error banner strictly when `ai:generate` permission denial is established on `invoke` (0 spawn; zero disclosure; use Row 57 for transport or binding denial) | `You do not have permission to generate copy with the local CLI worker in this workspace. Contact a workspace or store owner or administrator if you need generation access.` |
| 59 | `403 ACCESS_DENIED` — established `Q14(c)` quota visibility denial (`readQuota`) | `CliQuotaDashboard` denied state strictly when `Q14(c)` role denial is established on `readQuota` (zero figures; zero quota details; use Row 57 for stale quota binding or transport denial) | `You do not have permission to view CLI quota status in this workspace. Only the local account holder and applicable workspace or store owners or administrators can view quota status.` |
| 60 | `413 BRIDGE_BODY_TOO_LARGE` (`L2` `maxRequestBodyBytes` exceeded pre-parse on any JSON `POST` route) | Pre-execution error banner on all JSON `POST` bridge operations (`POST /pair`, `POST /pair/revoke`, `POST /invoke`, `POST /read-quota`) when request bytes exceed `maxRequestBodyBytes` before parse (0 spawn; zero automatic retry; zero raw echo) | `This local worker request was rejected before execution because the payload exceeded the local worker size limit. No automatic retry will run; shorten any editable input if applicable, or check the local worker size limit before trying again manually.` |
| 61 | `502 CLI_OUTPUT_SCHEMA_INVALID` (`failedCheck: "json_parse"`) | CLI generation error banner (zero raw CLI output) | `Generation failed because <cliName> returned output that could not be parsed as valid JSON. Raw CLI output is not displayed; no draft was changed.` |
| 62 | `502 CLI_OUTPUT_SCHEMA_INVALID` (`failedCheck: "output_schema"`) | CLI generation error banner (zero raw CLI output) | `Generation failed because <cliName> returned output that did not match the required copy schema. Raw CLI output is not displayed; no draft was changed.` |
| 63 | `502 CLI_OUTPUT_SCHEMA_INVALID` (`failedCheck: "max_length"`) | CLI generation error banner (zero raw CLI output) | `Generation failed because <cliName> returned copy exceeding the <maxChars>-character limit. Raw CLI output is not displayed; no draft was changed.` |
| 64 | `502 CLI_OUTPUT_TOO_LARGE` (`L2` `maxOutputBytes` exceeded) | CLI generation error banner (immediate child termination; zero raw CLI output) | `Generation failed because the output from <cliName> exceeded the local worker output size limit and the process was stopped. Raw CLI output is not displayed.` |
| 65 | `502 CLI_PROCESS_ERROR` (nonzero exit or signal) | CLI generation error banner (zero raw CLI stdout/stderr) | `Generation failed because the local <cliName> process exited with an error. Raw CLI output is not displayed; try again manually.` |
| 66 | `502 CLI_NOT_AUTHENTICATED` (local CLI not signed in) | CLI generation error banner (zero auth or credential echo) | `<cliName> is not authenticated on this workstation. Sign in to <cliName> locally, then submit again manually.` |
| 67 | `503 CLI_NOT_INSTALLED` (covered CLI binary missing locally or worker shutting down) | CLI generation error banner (zero cloud fallback) | `<cliName> is not installed or is unavailable on this workstation. Install the CLI locally or ensure the local worker is running; BusinessHub Studio does not fall back to a cloud server.` |

### 14.6 Addendum 2 Verification & Preservation Checklist

1. **Byte-identical prefix (`L1–L520`):** All 520 existing lines of `docs/copy/sweep11-custom-endpoint.md` remain untouched and byte-identical to `e5bdf663605d9639a64f411384faa721b9e2fc56`, preserving all §§1–13 strings, `Q13(d)` L462, and non-CLI `A1 r2` `D4-06A` L463 verbatim.
2. **Complete 5-area `OQ-C1`–`OQ-C7` coverage (67 rows):** `§14.1` (`M2` explicit + `cli_default` missing-identity warnings, mismatch warning, neutral match/reported labels, single + batch; Rows 1–8), `§14.2` (`OQ-C3` minimal disclosure naming `product`/`site` target kind and target field without IDs, `3c` batch progress/halt/clear with required `C1` pairings `17+51`, `16+53`, `18+54`, `D1` editable preview & normal workspace save boundary; Rows 9–26), `§14.3` (`OQ-C4` partial/full disabled reasoning-effort hints + `422 CLI_REASONING_EFFORT_NOT_ALLOWED`; Rows 27–30), `§14.4` (`OQ-C6` `Refresh all 9`, independent partial results, `D1` window vs card degradation, `E2` exhausted metadata qualified with `"when reported"` alongside `Last refreshed` and §11.1 L450, `Q1` `native_quota_unsupported`; Rows 31–37), and `§14.5` (`1b` pairing/re-pair/revoke, `2a` unpaired non-blocking guidance, `429 CLI_CONCURRENCY_LIMITED`, `422 CLI_NATIVE_OUTPUT_UNSUPPORTED`, `C1` uncertain cancel for `invoke` & `readQuota` / timeout / disconnect & unparseable reply vs proven `delivery: "unsent"`, neutral `403` transport/binding fallback Row 57 vs established role denials Rows 58–59 including store owners/admins, all-JSON-`POST` `413` Row 60, and all remaining §3.5.3 client-facing CLI error codes; Rows 38–67).
3. **Strict single-string & hygiene compliance:** Exactly one backtick-quoted canonical UI string per row (zero slash-separated alternatives), zero `J-Q4` vendor/plan/tier marketing copy, zero custom-endpoint wording in CLI strings, and zero credential/token/prompt/raw-CLI output echo.

---

## 15. Addendum 3 — Post-Commit Configuration Sync Failure Copy (S11-F2 Q08(d))

Addendum 3 appends **3** canonical `J-Q4`-neutral English UI strings for post-commit configuration sync failures and manual reload (`S11-F2` Round 2 Item 2, `Q08(d)`). Existing lines `L1–L634` are preserved byte-identical to `ed0acb39f923bd49133caef7a8dc7d3cc82c94f8` with zero edits to §§1–14. When a create, update, or rotation save commits on the server and a follow-up masked readback or unit-price update fails, the UI must truthfully report that the configuration change was saved on the server without implying rollback, a blocked save, unchanged prior state, or another-session conflict, and offer the dedicated reload action matching the existing `L113` clause verbatim. Each table row locks **exactly one** unambiguous, backtick-quoted canonical UI string in the `Canonical UI Copy` column (zero slash-separated alternatives, zero vendor/plan/tier/marketing copy per `J-Q4`, zero CLI wording, and zero secret or raw-upstream text).

### 15.1 Post-Commit Sync Failure Banners & Dedicated Reload Action (3 Entries)

| # | UI Element / State | Placement | Canonical UI Copy |
|---|---|---|---|
| 1 | Post-commit masked readback failure (create, update, or rotation write succeeded on server; follow-up masked readback failed) | Settings form post-commit status banner alongside dedicated reload action | `Your configuration change was saved on the server, but the latest configuration could not be reloaded yet. Reload the latest configuration to view the active revision.` |
| 2 | Post-commit unit-price update failure (create, update, or rotation write succeeded on server; one or more follow-up unit-price updates failed) | Settings form post-commit status banner alongside dedicated reload action | `Your configuration change was saved on the server, but one or more unit-price updates could not be finished. Reload the latest configuration to check status and re-apply any unsaved unit prices.` |
| 3 | Dedicated reload button label (`L113` clause verbatim) | Post-commit sync-failure banner action button & stale-revision recovery button | `Reload the latest configuration` |

### 15.2 Addendum 3 Verification & Preservation Checklist

1. **Byte-identical prefix (`L1–L634`):** All 634 existing lines of `docs/copy/sweep11-custom-endpoint.md` remain untouched and byte-identical to `ed0acb39f923bd49133caef7a8dc7d3cc82c94f8` (committed git blob LF SHA-256 `3039536CDB8C9B24EF05200FA4AE0FD724D4059BC1268FAE51F751D5B9DDBCB9`, 97,142 bytes; Windows CRLF checkout SHA-256 `07190C660F28C785D293BF1854470026B960A83DEB74DABC6E70C3AF2D7818C1`, 97,776 bytes), preserving all §§1–14 strings verbatim.
2. **Post-commit non-rollback truthfulness (`S11-F2` `Q08(d)`, Rows 1–3):** Rows 1 and 2 accurately state that the configuration change was already saved on the server while only the follow-up masked readback (Row 1) or one or more follow-up unit-price updates (Row 2) failed, never claiming rollback, a blocked save, unchanged prior state, a discarded candidate write, or another-session conflict; Row 3 locks the dedicated reload action label `Reload the latest configuration` verbatim to the existing `L113` clause.
3. **Strict single-string & `J-Q4` hygiene compliance:** Exactly one backtick-quoted canonical UI string per row in the `Canonical UI Copy` column (zero slash-separated alternatives or extra backtick-quoted strings), strictly `J-Q4`-neutral English with zero vendor/plan/tier/marketing copy, zero CLI wording, and zero credential, token, key, secret, prompt, or raw-upstream text in any canonical UI string.
