# Official public sources read

Access date for all entries: 2026-12-03 UTC. Short excerpts below are attributed; surrounding facts are audit notes rather than full-page captures. Pricing documentation can change. No authenticated consoles or API endpoints were visited.

## O1 — OpenAI model documentation

Requested URL: https://platform.openai.com/docs/models/gpt-4o-mini

Observed redirect: https://developers.openai.com/api/docs/models/gpt-4o-mini

Excerpt (model header and pricing): “Deprecated”; “Per 1M tokens”; “Input”; “$0.15”; “Output”; “$0.60”.

Observation: model page lists alias gpt-4o-mini and dated version gpt-4o-mini-2024-07-18. Input is standard uncached text, not the separately listed cached-input price. Model page line positions returned by research service: 979-1043 and 1177-1185.

## O2 — OpenAI lifecycle

Requested URL: https://platform.openai.com/docs/deprecations

Observed redirect: https://developers.openai.com/api/docs/deprecations

Excerpt (upcoming-deprecations row, shutdown-date column): “Jan 14, 2027”; “GPT-4o mini (`gpt-4o-mini-2024-07-18`)”; “Deprecated”.

Observation: notice date 2026-10-14, scheduled shutdown 2027-01-14. On the access date, this is future shutdown, not actual retirement. Returned row: 1012.

## A1 — Anthropic model overview

Requested URL: https://docs.anthropic.com/en/docs/about-claude/models/overview

Observed redirect: https://platform.claude.com/docs/en/models/overview

Observation: current-model overview did not provide the requested Haiku 3.5 alias mapping; links led to A2, A3 and A4 below.

## A2 — Anthropic lifecycle

URL: https://platform.claude.com/docs/en/about-claude/model-deprecations

Excerpt: “This model was retired February 19, 2026.”

Observation: section is Claude Haiku 3.5; table identifies claude-3-5-haiku-20241022. Status row labels it Retired, deprecated 2025-12-19, retired 2026-02-19. This confirms dated-snapshot retirement, not exact alias resolution. Returned lines 124 and 191-201.

## A3 — Anthropic pricing

URL: https://platform.claude.com/docs/en/about-claude/pricing

Observation: no Haiku 3.5 match in current pricing document. Current Haiku prices belong to different generations; they were not reused. Historical family rates were subsequently found in A7 below.

## A4 — Anthropic IDs and versioning

URL: https://platform.claude.com/docs/en/about-claude/models/model-ids-and-versions

Excerpt: “Every model ID, whether dated or dateless, has its own distinct deprecation and retirement schedule.”

Observation: no exact claude-3-5-haiku-latest mapping found. Generic alias semantics do not prove a particular alias target.

## A5 — Anthropic Haiku model page

URL: https://www.anthropic.com/claude/haiku

Observation: page now describes Haiku 5.5 and includes historical Haiku 3.5 announcement context. Its displayed price concerns 5.5, not the requested 3.5 alias. No sign-in or API-access links were followed.

## G1 — Google pricing

Requested URL: https://ai.google.dev/gemini-api/docs/pricing

Observed redirect: https://aistudio.google.com/docs/pricing

Excerpt (Gemini 3.5 Flash-Lite section): “Standard”; “Paid Tier, per 1M tokens in USD”; “$0.30 (text / image / video / audio)”; “$2.50”.

Observation: output header includes thinking tokens. These are automatic replacement rates from G2/G3, not a surviving exact Gemini 2.5 Flash price. Returned section 1608-1647. The original 2.5 Flash standard rate was not found in the pricing page; similarly named Flash-Lite, Image and Native Audio entries are different models.

## G2 — Google lifecycle

Requested URL: https://ai.google.dev/gemini-api/docs/deprecations

Observed redirect: https://aistudio.google.com/docs/deprecations

Excerpt (deprecated-model table): “Effective December 1, 2026, the endpoint automatically routes API requests to `gemini-3.5-flash-lite`.”

Observation: requested gemini-2.5-flash shutdown date is 2026-12-01, already passed on access date. Endpoint replacement does not preserve original response-model identity. Returned lines 261-301.

## G3 — Google model documentation

Requested URL: https://ai.google.dev/gemini-api/docs/models/gemini-2.5-flash

Observed redirect: https://aistudio.google.com/docs/models/gemini-2.5-flash

Excerpt: “automatically route to the replacement model”.

Observation: source explicitly links Gemini 3.5 Flash-Lite and its rates. Returned lines 6-17.

## Additional attempts and limits

- https://developers.openai.com/api/docs/pricing — opened successfully; no separate requested-model rate established from returned pricing excerpt. O1 supplies the model rate.
- https://www.anthropic.com/news/claude-3-5-haiku — attempted public model URL returned a research-service accessibility error. No content obtained, no redirect confirmed, no pricing claim based on it. No further news pages were requested.

## Network access log

Read operations were grouped into nine research calls across the initial and remediation rounds on 2026-12-03 UTC. No search query or third-party research source was used.

| Group | Public documentation operations | Result |
| --- | --- | --- |
| 1 | O1, A1, G1 opened | Success; redirects above |
| 2 | O1 rate/snapshot lookup; A1 Haiku lookup; G1 model lookup; A2/A3/A4 opened from A1; G2/O2 opened | Success; alias lookup not found |
| 3 | A2 model lookup, A3 price lookup, A4 alias lookup, G2 model lookup, G1 exact-model lookup, O2 model lookup | Success; missing matches recorded above |
| 4 | A2/O2 sections; A3/A4/G1 lookups; OpenAI pricing page; attempted Anthropic model-news URL | All documentation reads succeeded except stated inaccessible URL |
| 5 | G1 replacement standard rates; A2/A3/O2 sections; G3 and A5 opened; OpenAI pricing lookup | Success |
| 6 | A6 release notes; A7 original provider model announcement; attempted A8 dated-model documentation path | A6/A7 success, A8 accessibility error |
| 7 | A6 historical-date, price and Haiku lookups; A7 currency lookup | Successful reads; historical price was not established from those returned sections |
| 8 | A6 launch link to A5; A6 model-alias link to A4; A9 pricing page | Success, destinations recorded below |
| 9 | A9 legacy-generation lookup; A7 pricing update; A6/A4 exact-alias lookup | Historical family rate found in A7; no exact alias mapping established |

Provider inference API calls: **0**. Sign-ins: **0**. Credential/secret access: **0**. Remote git operations: **0**. Counts describe actions performed by this task; the documentation service is not an audited packet-capture surface. Redirect destinations were provider-owned official documentation hosts as shown; no console links were followed.

## A6 — Dated provider API release notes (remediation round)

Requested URL: https://platform.claude.com/docs/en/release-notes/api

Observed redirect: https://platform.claude.com/docs/en/release-notes/overview

Access: 2026-12-03 UTC. The 2024-11-04 entry records Haiku 3.5 launch. The 2026-02-19 entry confirms retired Haiku 3.5 on the Claude API. Neither establishes the exact `-latest` target. Its launch link currently resolves to A5, and its alias-documentation link resolves to A4; neither supplies that mapping. No API resolution was attempted.

Excerpt (2026 retirement entry): “Requests to Claude Haiku 3.5 on the Claude API will now return an error”.

## A7 — Dated provider model-release pricing update

URL: https://www.anthropic.com/news/3-5-models-and-computer-use

Access: 2026-12-03 UTC. Original provider announcement contains a dated price revision. Quoted excerpt (25 words):

> Update (12/03/2024): We have revised the pricing for Claude 3.5 Haiku. The model is now priced at $0.80 MTok input / $4 MTok output.

Audit transcription: historical family input USD 0.80 / million tokens, output USD 4.00 / million tokens; integer micros 800000 / 4000000. Source presents update date as `12/03/2024`; it is a historical 2024 update, not current pricing after retirement. It does not quote or map `claude-3-5-haiku-latest`.

## A8 — Bounded inaccessible official-model path

URL attempted: https://platform.claude.com/docs/en/about-claude/models/claude-3-5-haiku

Access attempt: 2026-12-03 UTC. Research service returned an accessibility error; no page, rate, alias target or HTTP status code is claimed. No redirect established.

## A9 — Provider pricing page

Requested URL: https://claude.com/pricing#api

Returned URL: https://claude.com/pricing (fragment omitted by the reader, not an asserted HTTP redirect).

Access: 2026-12-03 UTC. Page lists current/legacy generations but no Haiku 3.5 match. No sign-in, sales, or account link was followed.

## Bounded alias result

No official mapping found for `claude-3-5-haiku-latest` in A1/A4/A5/A6/A7/A9, including the current alias-documentation destination linked from the dated release notes. A8 was inaccessible. This is a bounded negative finding, not a claim that no historical mapping exists anywhere. Historical family pricing and dated-snapshot retirement are supported separately and do not qualify the alias.
