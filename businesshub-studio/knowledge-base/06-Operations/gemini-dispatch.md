---
title: Gemini web dispatch
description: Decisions and verified status for driving tasks through the Gemini web interface (Gemini web dispatching channel).
aliases: [Gemini web, Gemini station, Gemlatch, web dispatch, test Chrome, scoped exec, Allow card, exit 7, W1-RETRO, test B, task slot]
---

- 2026-12-09 · from chat "Decision: start the full Mac r4 retest now. It …" (noticed) · Since 2026-12-09 (Person's decision), He's dispatching of tasks to Gemini must run in the background and never from the foreground in a way that occupies the line.
- 2026-12-09 · Test Chrome launch command for Gemlatch-w1 (reuse after any restart; existing signed-in profile, port 9222): `powershell -NoProfile -ExecutionPolicy Bypass -File C:\tools\gemlatch\gemlatch-v0.5.1-windows-x86_64\scripts\start-chrome.ps1 -ChromePath C:\tools\cft\chrome-win64\chrome.exe -CdpPort 9222` (profile defaults to %LOCALAPPDATA%\gemlatch-chrome-profile). It opens only the Chrome welcome tab; open a Gemini app tab in the same window (PUT to the local port 9222 /json/new with the Gemini app address), then `gemlatch.exe doctor --cdp-port 9222` must show all PASS incl. gemini_login. Verified 2026-12-09 13:45 MT.
- 2026-12-09 · A recon (read-only) slice that runs git show still raises a native Gemini card, Let Gemini use scoped exec?, so recon is not unattended when Gemini needs shell exec. The station reports this as exit 7 completed_unreported, not exit 4. A human must press Allow (Always allow for that conversation).
- 2026-12-09 · from chat "Decision: start the full Mac r4 retest now. It …" (noticed) · Gemini's "Always allow" permission grant is scoped to a single chat. Opening a new tab or chat loses the grant, and the permission card appears again.
- 2026-12-09 · from chat "Decision: start the full Mac r4 retest now. It …" (noticed) · Ryan pressed "Always allow" in the Gemini chat "[W1-RETRO] BusinessHub retrospective - slice 1".
- 2026-12-09 · from chat "Decision: start the full Mac r4 retest now. It …" (noticed) · The Gemini web station forbids bots from pressing approval buttons, so permission cards must be clicked by Ryan.
- 2026-12-09 · from chat "Decision: start the full Mac r4 retest now. It …" (noticed) · Gemini web write test B (task task_20261209_212348_3dae31) passed on 2026-12-09 at 14:25:45 without any permission card appearing: the acceptance check passed on the first attempt, only the scratch test file changed, and the live project tree stayed at main 5aec9807.
- 2026-12-09 · from chat "Decision: start the full Mac r4 retest now. It …" (noticed) · The single active task limit on the Gemini station comes from gemlatch.exe v0.5.1's local task bus, which returns 409 Conflict on overlap; there is no config setting for it.
