# V3-S1 local wire fixture runbook

Base: 473428f89839fa7ad8f47c3d412d5142b6ca3863. This is S1 infrastructure, not V3 acceptance or live verification.

## Interfaces and compatibility

Production source changes: none. The test launcher passes the existing ServerOptions.fetchImpl. Production adapters still construct official URLs and wire bodies and parse real HTTP responses. Only the test transport redirects the allowed official routes to the explicit numeric loopback origin. Normal server startup remains unchanged.

The fixture supplies OpenAI, Anthropic and Gemini synthetic model catalogs (synthetic-first and synthetic-second), with synthetic rates of 2,000,000 input and 7,000,000 output microdollars per million tokens. This does not qualify production models. Bailian wire envelopes are supported by the stub but Bailian eligibility remains empty. Never use a real credential here.

## Start from this worktree project directory

1. Run `npm --prefix server run build` using existing dependencies.
2. In a terminal, run `node scripts/v3-wire-stub.mjs`.
3. Configure these environment variable names for a second terminal: `AI_WIRE_TEST_MODE`, `V3_STUB_ORIGIN`, `V3_OBSERVATION_FILE`; optional `V3_APP_PORT`, `V3_UI_ORIGIN`. Optional stub configuration uses `V3_STUB_PORT`. Values are intentionally not listed. The explicit mode and numeric loopback validation are in scripts/v3-test-service.mjs and scripts/v3-wire-transport.mjs.
4. Run `node scripts/v3-test-service.mjs`. It imports the built real server, binds only numeric loopback, disables fallback, uses an in-memory SQLite database and runtime-generated encryption material. It does not load saved provider credentials. The launcher is separate from the production entry point and refuses to start without its explicit test mode.
5. Register/sign in through normal local application handlers. PATCH `/api/v1/tenants/:id/ai/settings` with provider, region and a credential constructed in the test process. Construct ordinary and plan-prefixed forms using runtime randomness, never logs, screenshots or persisted test inputs. The self-test shows the construction. Both forms go through the same real handlers and adapter.

## Configure and observe

All control endpoints live on the stub origin. POST `/__v3/config` accepts only status, identity, inputTokens, outputTokens, content and rationale. It returns only configured=true. Default success echoes the requested model identity. An explicit identity tests a matching or mismatched response; null tests missing identity. Success uses status 200. Denial uses 401 or 403; these go through the adapter to HTTP 502 / PROVIDER_HTTP_ERROR, the D4-11 upstream-denial code. Content can exercise length or empty-schema rejection. Usage is passed through the real adapter pricing calculation.

GET `/__v3/counts` returns count, rejectedNonLoopback and requests. Each request records exactly host, path, hasAuth (boolean) and outbound model. No header value or prompt is retained. Requests with a foreign Host are rejected before recording. Stub binds only 127.0.0.1.

The separate observation JSON file contains only loopbackAttempts, realHostAttempts, adapterRequests and substituteAttempts. Read it directly from Playwright's Node process. It remains available after stopping the stub. The test service intercepts global fetch before network, blocks real destinations and redirects, and rejects unexpected adapter routes without substitution. This guards fetch-based application transports, not arbitrary third-party raw sockets.

## Stop and clean up

Stop the stub with Ctrl+C, then submit once through the still-running test service. Expect HTTP 502 / PROVIDER_HTTP_ERROR, with unchanged zero realHostAttempts and substituteAttempts. Stop the service with Ctrl+C. In-memory users, credentials and encryption material are discarded. Keep the allow-listed observation JSON for evidence; remove only that explicitly selected file after review. No repository data or other worktree is removed.

## Verification and boundaries

`npm --prefix server test -- --run test/v3-wire-stub.test.ts`: four tests; both credential shapes cover success, exact identity, usage/cost, schema/length rejection, 401/403, safe request count, foreign Host rejection and service error after stub shutdown. Observer enforcement is separately tested using blocked destinations; these deliberate attempts are blocked before network and are separate from the two zero-attempt integration runs.

S2 must still drive the UI, batch, selector/reset and visible cost records. Launcher process smoke, complete provider wire matrix and repository lint remain to be verified separately if not recorded in the receipt. Do not label S1 as complete V1-V3 or start S2 before same-round dual approval.
