# WS3 §14 step 1, slice 1 · Role 1 Track A review

Verdict: REJECTED

## Subject of review

Backend Lead's hash-pinned working files under `artifacts/ws3-bot-memory-2026-12-02`. All three SHA-256 hashes checked against the dispatch.

| File | SHA-256 |
|---|---|
| `design-r8.md` | `E67E030576F06FBF782BE66A27A5A23B183033A98C55A946A71D8EC97DDE12A8` |
| `backup/WS3-Gates.ps1` | `B29211834BC7E9F7A5561E6785F03255975E94F79DBFAB7097AB99F50375528F` |
| `backup/tests/WS3-Gates.checks.ps1` | `6A73B470E42567ED83A96B4E6988B1FACA36DCFB9ADA937498E072B9B98796DC` |

## Review basis

- **§§1–2.** `WS3-Gates.ps1:3–19,139–164` matches the pinned IDs, shallow file and directory allowlists, and deny pattern in `design-r8.md:81–92,122–125`. Rule DS normalizes separators and compares ordinal sets, requires all 21 base directories, and accepts only the permitted optional `memory/log` directories.
- **§3.** `WS3-Gates.ps1:21–37` matches the approved definition block line for line. The raw and decoded scans return class counts and error counts. The recursive field check enforces the approved empty and placeholder rules. The K7 implementation reproduces an inconsistency inside r8, described below.
- **§4 W8.** `WS3-Gates.ps1:184–268` compares the source and manifest tuples and skipped paths, then checks an independent staged walk for path, stream, length, digest, and directory-set equality. An instrumented F24 check confirmed that a log entry omitted from the manifest fails before the walk. The exact manifest reached the stubbed walk boundary.
- **§4.3 and §11.** `WS3-Gates.ps1:167–181,272–296` checks the folder name pattern, claims and release balance, and reparse attributes before accepting ownership. On Windows PowerShell 5.1, its culture-sensitive comparisons accepted a textually distinct root, a distinct parent folder name, and a non-identical claim line in synthetic probes with stubbed filesystem metadata. Each should be rejected under the exact ownership rule at `design-r8.md:428–433,684–692`.
- **Windows PowerShell 5.1.26100.10248.** Ran `backup/tests/WS3-Gates.checks.ps1`. Parser errors 0. File allowlist 5 accepts and 8 rejects, directory allowlist 4 accepts and 3 rejects, OQ5 9/9 for pinned and shape paths, and deny controls passed. K1–K7/S1–S5 12/12, K7 fixture positives 10/10, F48 0/8 hits, and F10 0/10 hits. Decoded JSON, F25/F44 and the F24 omission check passed.

## K7 disposition

**A design amendment is required.** The pinned regex returns `K7=0 total=0 errors=0` for the raw Markdown assignment `token = }`. The closing brace is excluded by the unquoted value branch. The valid JSON sample `{"token":"}"}` gives a raw hit and one parsed-field violation. C3b uses the parsed-field check only for `team-memory.json`, so it cannot cover the Markdown case (`design-r8.md:295–300`). Exact-buffer approval at C3c is a separate gate. The raw result conflicts with r8's explicit coverage of non-empty labelled text values regardless of character set (`design-r8.md:33,210,633`).

Amend K7 by replacing this exact final value branch and closing group inside its PowerShell string:

```text
|[^\s,;\r\n})\]#''"`]+)
```

with:

```text
|[^\s,;\r\n})\]#''"`]+|(?<=^[\t\x20]*[a-z0-9_-]+[\t\x20]*[:=][\t\x20]*)["''`]?[})\]])
```

The added branch treats a leading closing bracket as text after a bare credential assignment at the start of a line, allowing indentation and an opening value quote. It preserves the existing scan result for a missing value in quoted-key JSON. The in-memory amendment passed the existing fixture assertions, five additional delimiter positives, and eight controls covering empty values, placeholders, token-count settings, and punctuation used as syntax.

## Remediation items

1. `design-r8.md:194,633` and `backup/WS3-Gates.ps1:31`. Obtain both reviewers' approval of the K7 amendment on the same revised design hash, then synchronize the canonical regex and add raw `token = }` and `token: ]` positives and the malformed quoted-key JSON control to `backup/tests/WS3-Gates.checks.ps1:74–87`. Verify one K7 hit and zero gate errors for each positive, zero hits for the malformed control, and unchanged F10/F48 results.
2. `backup/WS3-Gates.ps1:171,279–289`. Compare normalized absolute ancestor paths using `StringComparison.OrdinalIgnoreCase` and compare the literal parent names and full claim/release lines using `StringComparison.Ordinal`. Verify valid open claims for both permitted parents still pass, and that a released claim, a distinct root, a distinct parent spelling, and a non-identical claim line all fail before enumeration.

The review used in-memory inputs and stubbed filesystem metadata. Physical NTFS reparse/stream behavior, entry-point orchestration, uninstall, and end-to-end F1–F55 remain unverified. The report is the sole file written.

Round status: complete
Remaining: Revise slice 1 and obtain same-round approval. Slices 2–3 and the full three-script review remain.
Next slice: §14 step 1 slice 2, Backup-BotMemory.ps1, after revised slice 1 clears review.
