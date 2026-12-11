# WS3 design r8 amendment for F39

He ruled on 2026-12-10 that WS3 §14 step 3, registration round 2, may accept an explicit UTC offset in the raw `StartBoundary` when Windows rewrites a submitted literal `Z`. This amends the registration read-back criteria in design r8 §7 line 513 and §10 F39 line 659.

1. Keep each raw `StartBoundary` value verbatim in the delivery receipt. Each value must carry an explicit offset or `Z`.
2. Convert each raw value to UTC and require exactly `2026-12-10T20:00:00Z`, the approved setup boundary for this registration.
3. Convert the scheduler-reported `NextRunTime` to Asia/Jakarta and require `03:00`.

The rest of §7 and F39 still apply. This amendment covers registration read-back. Fixture execution and enablement remain later setup steps under §14. Design r8 remains pinned to `5BACE4249C6C8655B169346AF8CDA588FEC29F3BAC2036AC52E28D572BB28D94`.

Ruling source: He's round 2 assignment `d11c4e1f-67a4-4b8d-878e-172ef566ba1e`. The ruling is conditional on first submitting the literal `Z` and observing Windows rewrite it in a raw read-back view.