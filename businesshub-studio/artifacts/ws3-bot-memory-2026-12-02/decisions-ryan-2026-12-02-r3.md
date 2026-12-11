# WS3 — Ryan's decisions, round 3 (recorded by He, 2026-12-02 ~23:10 Jakarta)

Source: front-desk relay of Ryan's decisions for thread bda54762 (follow-up of 2ebff6f3). Wording below is the upstream English, unchanged.

| # | Upstream text | Effect on `joint/plan.md` (v2) |
|---|---|---|
| D4(a) | "SynapseVault trial condition: If the test of the team's existing memory passes, do NOT run the SynapseVault trial." | Stage 3 runs only if Stage 2 (blind handoff test on the native path) fails. If Stage 2 passes, Stage 3 is cancelled. Clarifications (b) and (c) stay open but matter only if Stage 2 fails. |
| D1 scope | "Scope of 'the supervisor's memory': Include He and all chiefs (not He alone — covering all three chiefs: He, Role 1, and Role 2)." | The plan's reading of "supervisor" is now confirmed: step 1.0 covers He, Role 1 and Role 2. The "pending Ryan's confirmation" notes (plan lines 25, 49, 165) are closed. |
| D3 | "Bot memory backup: Set up a backup for bot memory." | Replaces "Setting up a backup was not authorised" (plan lines 27, 176). Backup is now in scope. Design goes to Role 1 and Role 2 in parallel, then cross-review and both must approve in the same round. |

## Guardrails carried from the request
- No secrets in any backup: no API keys, tokens, passwords, `.env` contents, or `config.json` from the OpenMausBot data folder.
- No change to any bot's model or engine. `main` stays at `5aec980`. PR #2 stays open and unmerged.

## State at time of recording
- Stage 1: filing list r2 accepted (both APPROVED). Batch 1 filing (pinned entries) is assigned to Role 1 and Role 2 and still running. Nothing confirmed written yet.
- Stage 2: not started. It runs after Stage 1 filing and step 1.3 comparison.
- Stage 3: cancelled if Stage 2 passes.
- Backup: design round 1 dispatched to Role 1 and Role 2 (independent drafts in `backup/role1/` and `backup/role2/`).

Plan v3 (folding these three rows into `joint/plan.md`) is compiled together with the converged backup design, so the plan changes once.
