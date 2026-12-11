---
title: Audit of tools, prompt assets and running constraints (pass 1)
description: He, 2026-12-10 08:3x MT. Pass 1 of 2. Every disposition below marked applied was made and read back; pass 2 entries are not yet audited.
---
# Audit 2026-12-10, pass 1

Disposition key: keep / optimize / remove. Reason key: NI = negative impact, CC = compresses model capability, OUT = outdated for the current AI stage, OK = still needed.

## Tools on worker1
| Name | Disposition | Reason | Change made |
|---|---|---|---|
| ffmpeg 9.1 (user scope) | keep | OK: video assembly lane | none |
| Gemini web station (gemlatch v0.5.1, delegate script, lanes retro/prog) | keep | OK; scope widened by rule G1 | rule G1 added (applied) |
| gflow render lane (100 credits per run) | keep | OK | none |
| Colab CLI (CPU, 50 CU cap) | keep | OK | none |
| chrome-devtools, notebooklm, gflow MCP servers | keep | OK, pass 2 checks actual use | none |
| Obsidian desktop app | not installed | the vault is plain Markdown and works without it | none; optional install listed as pending |

## Prompt assets
| Name | Disposition | Reason | Change made |
|---|---|---|---|
| He MEMORY.md WS3 entry (said r3 pending) | optimize | OUT | superseded with r6 status (applied, read back) |
| Frontend & Art shared description (said no video work) | optimize | OUT | fixed 07:51 MT, re-verified 08:1x MT (0 occurrences) |
| Art Director, Frontend Lead, Backend Lead standing instructions | keep | updated 2026-12-10 (video, push permission), read back | none in this pass |
| He SOUL: Gemini station call example (no -Lane, retro and programming only) | optimize | OUT | pass 2 (not yet applied) |
| Enabled Skills index for He (about 120 enabled; 44 omitted by the 32 KB index cap) | optimize | CC: relevant skills can drop out of the index | pass 2: disable skills unrelated to this project, merge duplicates (code-review vs code-review-and-quality; grill-me, grilling, grill-with-docs; chrome-devtools vs chrome-devtools-cli) - not yet applied |
| Other 10 bots' SOUL.md files (5-13 KB each) | not yet audited | - | pass 2 |

## Running constraints
| Name | Disposition | Reason | Change made |
|---|---|---|---|
| No host install outside He's remit (2026-12-09) | optimize | CC: blocked free mature tools | replaced for free mature tools by rule T1 (applied) |
| Gemini web for retrospectives and programming only | optimize | OUT | widened by rule G1 to online search (applied) |
| One tab per lane, no new chats | keep | OK: prevents lost context and duplicate runs | none |
| Round cap 15 tool calls / 8 minutes with partial reports | keep | OK: partial reports keep long work recoverable; pass 2 reviews the numbers | none |
| PRs draft, no merge to main without Ryan | keep | OK: Ryan's standing hold | none |
| Track A / Track B review chain | keep | OK | none |
| Team-wide pause note (2026-12-05) in team memory | remove | OUT: lifted 2026-12-09 | removed from team memory 2026-12-10 ~08:35 MT (applied, tool confirmed) |
| Stray review and probe folders in the repo root (.review-*, .verify-*, .ws1-*, cardbd-r18, cardbd-r26, write-probe, debug.log) | not yet audited | may hold review evidence | pass 2: check each before any removal |

## Memory system check (item 1)
- Store: memory_update supersede on MEMORY.md succeeded.
- Retrieve: search found the new entry by its words. Pass.
- Team notes: two new decisions saved (rules G1, T1); found by title words. Deficiency: a search using alias or body words (tool admission development mature) found nothing; only title words match. Mitigation applied: titles carry the key words. Not fixable from the bot side.