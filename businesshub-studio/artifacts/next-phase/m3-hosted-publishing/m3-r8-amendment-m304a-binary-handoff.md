# M3-04a binary stream handoff

This amendment supplements `m3-framework-converged-r8.md` at L1080 and L1097 (SHA-256 `C4FA95BAF8D1CBB8A8BD3F74F077A78D566DD4E0DF2A65CFE089A1DE729CDAF2`). L1080 requires reservation before streaming the upload. L1097 lists the M3-03 dependencies and omits the dispatch call that passes the unread request to the hosting handler.

M3-04a also consumes `app.ts` hosting dispatch at the handleHostingRoute call (binary stream handoff only, POST /sites/:id/hosting/assets)

This amendment excludes any CORS change. All other r8 scope limits remain in force.

## Decision record

- Role 1 consult `d77be9c0`
- Role 2 CONCUR_WITH_CONDITIONS `40923885`
- He authorization 2026-12-16
