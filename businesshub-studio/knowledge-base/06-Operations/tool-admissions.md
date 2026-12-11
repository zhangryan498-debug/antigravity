---
title: Tool and Skill admission records
description: One record per GitHub Skill or tool assessed under rule T1 (development mature + no negative impact).
---
| Date | Name and source (pinned commit/tag) | Development mature: evidence | No negative impact: evidence | Decision | Installed where | Reviewer |
|---|---|---|---|---|---|---|
| 2026-12-10 | (none assessed in this run) | - | - | - | - | - |
| 2026-12-10 | [EDB PostgreSQL 17.12-4 Windows x64 binaries ZIP](https://www.enterprisedb.com/download-postgresql-binaries), pinned [vendor SHA-256](https://get.enterprisedb.com/postgresql/postgresql-17.12-4-windows-x64-binaries.zip.sha256) a8cc32b7b87f849fe02f53a07a08f5f3fea1941bd607d347f1454e0502806a08 | Current 17.x vendor release. [PostgreSQL License](https://www.postgresql.org/about/licence/) permits use without fee. [PostgreSQL 17 docs](https://www.postgresql.org/docs/17/app-pg-ctl.html) cover local operation. [Project history and adoption](https://www.postgresql.org/about/). | Anonymous vendor ZIP returns HTTP 200. Extract only, use absolute paths and a loopback-only scratch cluster, and remove the scratch folder after use. No account, fee, installer, service, PATH or registry edit, dependency change, CI change, or main change. | Admitted for W1-S9-F02, verify hash before extraction | worker1 project-local .worktrees/pg-w1-s9-f02 | Backend Lead |

**W1-S9-F02 closeout, 2026-12-10.** The task brief permits retention of the extracted runtime. The scratch directory was retained after the deletion command was blocked. The database was dropped, the cluster was stopped, no PostgreSQL processes remained, and the cluster data directory was absent. The retained directory contains the vendor ZIP, binaries, and run files. To uninstall, verify the scratch cluster is stopped and delete only `D:\work\antigravity\businesshub-studio\.worktrees\pg-w1-s9-f02`. The live test receipt is stored separately in `artifacts/w1-s9-f02-postgresql-live-20261210.txt`.

## 2026-12-11 — T1 assessment for Task 4

Rule T1 applies to the installation routes below. [Project operating rules, T1](../../docs/operations/project-operating-rules.md#t1-online-access-and-github-skilltool-installation-ryan-2026-12-10).

### Project needs

- **Part C / Task 5 rule documents.** A local, check-only Markdown linter can flag structural and style issues in the codification draft. The app's declared formatter targets its source directory and its local Prettier package was absent on this checkout. The recorded Part C blocker is the pending inventory handoff and publication path for local-only documents. That needs an owner and a publication decision. [He dispatch log, 2026-12-11](../../docs/operations/he-dispatch-log.md#table-3--per-round-cap-evidence), [app package manifest](../../app/package.json).
- **Video assembly fallback.** The audit records user-scope FFmpeg 9.1. Worker1 returned FFmpeg and FFprobe 9.1, with concat, subtitle and drawtext filters and H.264 and AAC encoders available. Reuse those binaries if the fallback is needed. The check covered capabilities only. [Tool audit, worker1](audit-2026-12-10-tools-prompts-constraints.md#tools-on-worker1), [video brief, slice 3](../../artifacts/video-production-2026-12-10/brief.md).
- **Other open work.** PR #19 Route A has an assigned Backend Lead and an existing PostgreSQL receipt. The audit describes Obsidian as optional because the vault already works as Markdown. Neither item surfaced a new tool dependency. [He dispatch log](../../docs/operations/he-dispatch-log.md), [PR #19 PostgreSQL receipt](../../artifacts/retro-b6-pr19-postgresql-live-20261210.txt), [tool audit](audit-2026-12-10-tools-prompts-constraints.md#tools-on-worker1).

### markdownlint-cli2 v0.24.2

- **Development mature — meets.** npm published 0.24.2 on 2026-11-20 UTC. GitHub tag `v0.24.2` and npm's `gitHead` both resolve to `d4df4cec471ce155946474590d7b95920f623ccb`. The MIT license permits project use. The pinned README documents check-only Markdown linting with file and glob input and an opt-in `--fix` option. The manifest requires Node.js 22 or later and provides a JavaScript CLI. Worker1 has Node.js 26.13.1. Public adoption evidence includes 3,337,012 npm downloads during 2026-12-03 through 2026-12-09 and a closed user issue with maintainer participation. [GitHub tag API](https://api.github.com/repos/DavidAnson/markdownlint-cli2/git/ref/tags/v0.24.2), [npm publication metadata](https://registry.npmjs.org/markdownlint-cli2), [pinned license](https://github.com/DavidAnson/markdownlint-cli2/blob/d4df4cec471ce155946474590d7b95920f623ccb/LICENSE), [pinned README](https://github.com/DavidAnson/markdownlint-cli2/blob/d4df4cec471ce155946474590d7b95920f623ccb/README.md), [npm download counts](https://api.npmjs.org/downloads/point/2026-12-03:2026-12-09/markdownlint-cli2), [upstream issue #771](https://github.com/DavidAnson/markdownlint-cli2/issues/771).
- **No negative impact — meets for isolated local use.** Fetch the exact public npm version anonymously. The MIT grant is free of charge. Use a dedicated, ignored prefix under `knowledge-base/.t1-tools/markdownlint-cli2-v0.24.2/` with a cache inside that prefix. Use a clean npm config and `--ignore-scripts`, `--no-audit`, and `--no-fund`. The pinned package has no install lifecycle hooks. Retain its resolved lockfile in the isolated prefix for repeat runs. Run only the local CLI against the Task 5 files with trusted configuration and `--fix` omitted. The route requires zero account authorizations or credentials and leaves project dependency versions, CI, main, and bot permissions untouched. Uninstall by removing only the dedicated prefix and its cache. This candidate is an npm tool, so the imported-Skill enablement rule is inapplicable. Package integrity pin: `sha512-bgxzhJkgR7t2puRgePHZYVqKzC90etPzxOC+9ZNATjAVJB2zs7EAolfF1inVsrkgYN+ykVIHIxk0WypG2VVLZA==`. [Exact npm manifest](https://registry.npmjs.org/markdownlint-cli2/0.24.2), [npm local folders](https://docs.npmjs.com/cli/v11/configuring-npm/folders), [npm install options](https://docs.npmjs.com/cli/v11/commands/npm-install/#ignore-scripts).

### Install candidates

- `markdownlint-cli2@0.24.2` for an optional local Task 5 style check using the isolated route above. Installed location for this assessment: none. Execution on the Task 5 files remains unverified.

### Ryan decides

- Adding a repository dependency, running Markdown lint in CI, or publishing local-only rule documentation to main. Local check-only lint and manual review are available while those decisions are pending.
- Any paid or account-backed tool or service. The assessment found no current blocker that requires one.

**Search receipt.** The single W1-SEARCH attempt with the recon template timed out with exit 5 (task `task_20261211_074713_d12208`) and returned no sources. The cited package facts were checked directly against the owning GitHub repository, npm registry, and npm documentation. No installation or package execution was performed.
