# Outbound requests (U-04)

This policy covers tenant-controlled Shopify store destinations and scheduler
notification URLs, for both manual and background operations. It also bounds AI
provider requests through the common adapter path. AI provider base URLs remain
trusted operator configuration: custom hosts, ports and protocols supported by
the existing Fetch adapter are preserved, without the tenant-URL/DNS restrictions
below. There is no new provider-address environment override or live endpoint probe.

## Custom provider transport (S11-B2)

`OutboundClient.requestCustom` implements the checked server transport for
custom generation, model-list discovery, and the explicit Test action. Caller
integration is pending.
The operator-configured provider exemption above remains limited to the existing
operator/official routes. Shopify and notification policies below are unchanged.

- Public custom endpoints use HTTPS on any valid port (1–65535), with validated
  gateway path prefixes. The final joined URL stays strictly beneath the approved
  base path and retains its canonical authority.
- The server operator flag `ALLOW_CUSTOM_AI_LOOPBACK=1` enables loopback for single-user local installations;
  it defaults off. When enabled, `127.0.0.1`, `::1`, and `localhost` are allowed
  on any valid port, including HTTP. Every `localhost` resolution must be loopback.
  Private LAN, link-local and cloud metadata addresses, including Azure
  `168.63.129.16`, remain blocked regardless of the flag.
- Public endpoints require credentials and one protocol-fixed authorization
  header. Credentialed loopback also sends one; explicitly keyless loopback
  sends none. Never send credentials in a query string or user-selected headers.
- Immediately before connecting, resolve and validate all A/AAAA answers. Reject
  mixed unsafe, malformed, wrong-family or empty answers. Connect to one checked
  address without another DNS lookup, retry or fallback, preserving Host, TLS SNI
  and certificate validation. Reject redirects and require identity encoding.
- Requests and responses are limited to 6 MiB each. Oversized requests fail
  before network access with `413 PROVIDER_BODY_TOO_LARGE`; oversized responses
  fail with `502 PROVIDER_BODY_TOO_LARGE` and abort or destroy the stream.
  Generation and discovery have total deadlines of 25,000 ms server / 20,000 ms
  direct; the explicit Test action has a 15,000 ms total deadline.
- Unsafe or empty DNS results return `422 OUTBOUND_DESTINATION_DENIED`;
  DNS/connection failures return `502 OUTBOUND_NETWORK_ERROR` or
  `502 PROVIDER_HTTP_ERROR`; redirects return `502 OUTBOUND_REDIRECT_DENIED`;
  non-identity encoding returns `502 OUTBOUND_ENCODING_DENIED`; deadline expiry
  returns `504 PROVIDER_TIMEOUT`.

Q01(A) plans removal of the general local AI rate counter across custom generation,
model discovery, official generation and the legacy API. The separate Test-only
limit is 10 sent tests per configuration per hour, one at a time, enforced at the
Test action boundary (`429 TEST_RATE_LIMITED`). These are planned caller changes;
the existing AI rate budget described below remains current until those changes
are implemented. Existing official pricing and budgets remain separate.

## Destination rules

- Shopify connections, authorization-link generation and real catalog pull/push
  accept one store label followed by `.myshopify.com`. The store label is 1–63
  ASCII letters, digits or hyphens, with no leading/trailing hyphen. Inputs are
  trimmed and lowercased. Custom storefront domains, nested store subdomains,
  userinfo, paths and ports are not supported store hostnames. Sandbox operations
  remain offline and retain approval checks.
- Notifications accept public HTTP or HTTPS URLs on the protocol's default port
  (80 or 443). Explicit default ports work. Empty notification settings still
  disable delivery. Userinfo, fragments, nondefault ports, non-HTTP schemes,
  single-label hosts and local-use suffixes are rejected. Existing stored settings
  are checked again at execution; unsafe old data cannot bypass the new boundary.
- Immediately before connecting, resolve all A/AAAA answers. Reject the entire
  result if any answer is nonpublic, malformed or has the wrong address family.
  Empty answers and lookup failures fail closed. No DNS cache is introduced.
- IPv4 denies unspecified, private, loopback, link-local/metadata, shared carrier,
  special-purpose, documentation, benchmark, multicast and reserved space. Azure's
  platform address `168.63.129.16` is also denied. IPv6 permits native `2000::/3`
  global unicast except `2001::/23`, documentation `2001:db8::/32` and `3fff::/20`,
  and 6to4 `2002::/16`. Mapped IPv4, NAT64, compatible, local, link-local and
  multicast IPv6 are denied. Some special-purpose globally reachable exceptions
  are deliberately not supported. URL-normalized integer/octal/hex IPv4 forms
  pass through the same IP check.
- Connect directly to the selected checked address. Preserve the original Host
  header, HTTPS SNI and normal certificate validation; disable connection pooling.
  A second DNS lookup cannot rebind the connection. One checked address is used
  per attempt; there is no automatic retry or multi-address fallback.
- Reject every 3xx response. Do not follow even relative or same-origin locations.
  Tokens and notification bodies cannot be forwarded to redirect targets. Invalid
  final response status codes fail safely instead of reaching stream callbacks. Require
  identity response encoding so compressed bodies cannot evade the byte ceiling.

## Limits and rationale

Draft v2 fixes the destination coverage and retains the existing **5000 ms**
notification timeout. It does not lock a new size or request-count value.
The following are implementation defaults, not newly locked requirements:

| Limit | Default | Rationale |
| --- | --- | --- |
| Notification total deadline | 5000 ms | Preserve the existing value; now covers DNS, connect, headers and body. |
| Shopify total deadline | 20,000 ms | Reuse the existing provider adapter's bounded network deadline, allowing catalog latency. |
| AI total deadline | Existing `requestTimeoutMs`: server 25,000 ms; direct adapter default 20,000 ms | Preserve both existing values; cover headers and streamed body consumption, including transports that ignore abort. |
| Request and response body | 6 MiB each | Reuse the server's existing HTTP body ceiling; bound buffered catalog and notification memory. UTF-8 bytes count. |
| Shopify traffic | 60 requests/minute/tenant | Conservative pilot allowance; each product push and each pull consumes one request. |
| Notification traffic | 10 requests/minute/tenant | Bound repeated manual/background notification bursts. |
| AI traffic | 60 requests/minute/tenant | Reuse the Shopify pilot allowance; single/batch generation and all configured providers share one tenant counter. Offline Mock does not consume it. |
| Active rate buckets | 1024 per process | Bound memory; prune expired entries and fail closed for new buckets at capacity. Never evict an unexpired allowance. |

Rates use a fixed 60-second window starting on the tenant's first attempt, shared
across hostnames and manual/background entrypoints, but separate by purpose and
tenant. Attempts that reach DNS consume an allowance even if DNS, transport or
delivery fails. URL/body rejection happens before rate consumption. A process
restart resets counters; multi-process/distributed enforcement is outside this
local pilot. Quota exhaustion does not retry external writes. Large product pushes
can stop partway through the existing push loop; per-product checkpoint/recovery
remains the separately scheduled U-08 work. The policy does not promise rollback
of remote effects.

AI uses a separate 1024-bucket budget owned by the server instance. The common
validated-generation entrypoint requires `tenantId` and receives that budget from
both single and batch routes. Each selected real-provider attempt consumes one
allowance, including network, schema and size failures. Provider switching cannot
reset it. In-process direct calls use the module's default budget unless supplied
their own. Request bodies are checked before Fetch. Response `Content-Length` is
checked early; actual streamed bytes (including Fetch-decoded data) are always
counted. Overflow or deadline aborts the request and cancels the reader. Unread
error and late responses are cancelled too. No unbounded `response.json()` is used
on a network stream: adapters parse only the bounded, fully received body.

An exhausted AI batch keeps suggestions already saved by that batch, returns the
existing error envelope, and sends no further provider requests. This retains the
existing partial-batch error behavior; it does not provide atomic batch rollback.

## Interface and error behavior

HTTP paths and successful response shapes are unchanged. Invalid connection,
OAuth or scheduler inputs return the existing `422 VALIDATION_FAILED`. Stored
Shopify destinations are checked when used, as well as when new input is saved.
Connector calls now carry a `tenantId` for budget accounting and can receive an
`OutboundClient` for synthetic DNS/native-transport tests. `fetchImpl` continues
to serve AI adapters; it is no longer a Shopify/notification transport bypass.
No schema, SQL, credentials, dependency or lockfile migration is required.

AI successful responses keep their existing shapes. Existing timeout/network
errors remain `PROVIDER_TIMEOUT` (504) and `PROVIDER_HTTP_ERROR` (502). New safe
codes are `PROVIDER_BODY_TOO_LARGE` (413 request / 502 response, nonretryable) and
`PROVIDER_RATE_LIMITED` (429, retryable after window reset). Failed attempts keep
the existing audit/cost records and never include upstream bodies, URLs or keys
in these messages.

| Code | HTTP status | Meaning |
| --- | --- | --- |
| `OUTBOUND_DESTINATION_DENIED` | 422 | Unsafe URL/host/address or empty/invalid DNS result. |
| `OUTBOUND_RATE_LIMITED` | 429 | Tenant allowance or active bucket capacity reached. |
| `OUTBOUND_BODY_TOO_LARGE` | 413 request / 502 response | Byte ceiling exceeded. |
| `OUTBOUND_REDIRECT_DENIED` | 502 | Upstream returned a redirect. |
| `OUTBOUND_ENCODING_DENIED` | 502 | Upstream ignored identity encoding. |
| `OUTBOUND_NETWORK_ERROR` | 502 | Lookup/transport failure, with a generic safe message. |
| `OUTBOUND_TIMEOUT` | 504 | Total deadline expired. |

Notification failures remain nonfatal after the automation workspace and summary
have been saved. This preserves the existing behavior. Delivery-status recording
belongs to U-19. Shopify upstream nonredirect error statuses retain the connector's
existing error handling.

## Verification

`npm --prefix app run check` runs all server `test/` fixtures without an extra gate
or live service. New suites cover destination rejection and supported domains,
stored settings, mixed A/AAAA and rebinding, IPv6, redirects, timeout at DNS/headers/
body, exact and over-limit byte boundaries, independent tenant/purpose rate windows,
bucket capacity, and temporary in-memory SQLite HTTP compatibility. All external
transports and DNS responses in these tests are synthetic; local server requests
bind port 0 on loopback. Real Shopify, live public notification delivery and
PostgreSQL are not implied by these checks.

The same AI regression assertions run on the locked baseline and the repaired
branch: three real adapters with synthetic Fetch, exact/one-byte-over request and
response limits, advertised size, stalled headers/body with cancellation, fixed
windows and tenant independence. SQLite HTTP fixtures exercise the shared
single/batch allowance, persistence after partial failure, a second tenant and
offline Mock. Additional tests cover bounded bucket capacity and failed attempts.

Implementation references: Node's [HTTPS request options](https://nodejs.org/api/https.html#httpsrequestoptions-callback)
and [IP BlockList](https://nodejs.org/api/net.html#class-netblocklist). These describe
the standard-library primitives; the destination and default-limit choices above
are this implementation's policy.
