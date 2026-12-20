---
title: Gemini web dispatch
description: Decisions and verified status for driving tasks through the Gemini web interface (Gemini web dispatching channel).
aliases: [Gemini web, Gemini station, Gemlatch, web dispatch, test Chrome, scoped exec, Allow card, exit 7, W1-RETRO, test B, task slot]
---

- 2026-12-09 · Since 2026-12-09 (Person's decision), He's dispatching of tasks to Gemini must run in the background and never from the foreground in a way that occupies the line.
- 2026-12-09 · As of 2026-12-09, Gemini web dispatching is validated only for read-only work: a read-only test round trip passed at 11:32 (station completed, exit_code 0), but no station task record shows a file change, so the Gemini code-edit path with an Allow click has never succeeded.
- 2026-12-09 · Test Chrome launch command for Gemlatch-w1 (reuse after any restart; existing session, port \<local-port>): `powershell -NoProfile -ExecutionPolicy Bypass -File <local-path> -ChromePath <local-path> -CdpPort <local-port>` (profile defaults to \<profile-path>). It opens only the Chrome welcome tab; open a Gemini app tab in the same window (PUT to the local port \<local-port> /json/new with the Gemini app address), then `gemlatch.exe doctor --cdp-port <local-port>` must show all PASS incl. gemini_login. Verified 2026-12-09 13:45 MT.
- 2026-12-09 · A recon (read-only) slice that runs git show still raises a native Gemini card, Let Gemini use scoped exec?, so recon is not unattended when Gemini needs shell exec. The station reports this as exit 7 completed_unreported, not exit 4. A human must press Allow (Always allow for that conversation).
- 2026-12-09 · The project owner's standing rule for the Gemini web station: tasks of the same type are submitted one after another in the original existing window and chat. The station never opens a new window, tab or chat for them. Every lane (retrospective, programming and others) reuses its own single existing window and chat.
- 2026-12-09 · Gemini's "Always allow" permission grant is scoped to a single chat. Opening a new tab or chat loses the grant, and the permission card appears again.
- 2026-12-09 · The project owner pressed "Always allow" in the W1-RETRO chat used for retrospective slice 1.
- 2026-12-09 · Gemini web station facts, observed 2026-12-09 in He's own W1-RETRO thread (\<thread-id>): - Gemini raises a "Let Gemini use scoped exec?" Allow card even on read-only recon slices that read files with git show. The station reports this as exit 7 completed_unreported (\<task-id>), not exit 4. - So no Gemini slice, read-only or write, runs unattended until a human clicks Allow, or clicks Always allow for that conversation.
- 2026-12-09 · In the Gemini web station, the "Always allow" grant on a permission card applies per chat, so only a persistent chat lets one click by the project owner cover a whole test.
- 2026-12-09 · The Gemini web station forbids bots from pressing approval buttons, so permission cards must be clicked by the project owner.
- 2026-12-09 · Test B is the test that verifies whether Gemini web can actually change local code, and the project owner made it the single highest priority on 2026-12-09.
- 2026-12-09 · Test B must run in the original programming-type Gemini window and chat (the existing tab), never in a new window, new tab or new chat.
- 2026-12-09 · Gemini web write test B (task \<task-id>) passed on 2026-12-09 at 14:25:45 without any permission card appearing: the acceptance check passed on the first attempt, only the scratch test file changed, and the live project tree stayed at main \<id>.
- 2026-12-09 · The single active task limit on the Gemini station comes from gemlatch.exe v0.5.1's local task bus, which returns 409 Conflict on overlap; there is no config setting for it.
