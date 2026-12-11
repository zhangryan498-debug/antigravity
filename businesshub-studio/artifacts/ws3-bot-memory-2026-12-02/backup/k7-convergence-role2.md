# WS3 Design r8 · K7 Framework Convergence — Role 2

## Task classification and scope
- **Track:** Track A (milestone / complex large requirement — WS3 design r8 framework convergence, item `K7`).
- **Inputs inspected (read-only):** `design-r8.md` (`E67E030576F06FBF782BE66A27A5A23B183033A98C55A946A71D8EC97DDE12A8`, lines `33`, `155–224`, `291–304`, `633`, `668`), `backup\WS3-Gates.ps1:31` (verified byte-identical to `design-r8.md:194`), `backup\tests\WS3-Gates.checks.ps1`, `backup\review-slice1-role1.md`, `backup\review-slice1-role2.md`.
- **Independence:** Written and probed in Windows PowerShell `5.1.26100.10248` (Desktop) in memory only, before reading any Role 1 convergence file. Neither `design-r8.md` nor any script was modified.

## Evaluation of Role 1's proposed K7 branch

Role 1 proposes replacing the final value branch inside the PowerShell single-quoted `K7` string (`design-r8.md:194`, `backup\WS3-Gates.ps1:31`):

- **Old PowerShell literal suffix:** `|[^\s,;\r\n})\]#''"`]+)`
- **Proposed PowerShell literal suffix:** `|[^\s,;\r\n})\]#''"`]+|(?<=^[\t\x20]*[a-z0-9_-]+[\t\x20]*[:=][\t\x20]*)["''`]?[})\]])`
- **Decoded `.NET` regex length:** `901` → `962` chars (`SHA-256`: `AA35261366705922AF98BA9AB728B78717E33250A56AA49D73F06DBA9868CD5E`)
- **PowerShell assignment line (`design-r8.md:194` / `backup\WS3-Gates.ps1:31`) `SHA-256`:** `DD8817BDD17768A6FB265C99F4D9687C5AA91AB1FE9F277EBDD9C52A234E1715`

### (a) Does it close the Markdown gap?
- **Closes the standalone / indented closing-bracket Markdown gap (`21/21` tested move `0 → 1`):** `token = }`, `token = ]`, `token = )`, `token: }`, `token: ]`, `token: )`, space/tab-indented forms, prefixed/uppercase keys (`api_key = }`, `my_token = }`, `TOKEN = }`), `pwd: }`, LF/CRLF multi-line forms, unclosed opening quote + closing bracket (`token = "}`, `token = '}`, ``token = `}``, `token = "}secret123`), and Role 2's named bare-line residual (`token = }secret123`, `token = ]secret123`, `token = )secret123`).
- **Documented bounded residual (remains `0`, covered by quoting, `C3b`, and `C3c`):**
  1. Non-start-of-line / Markdown-formatted closing-bracket assignments (`14/14` tested stay `0`): Markdown list/blockquote prefixes (`- token = }`, `* token = }`, `> token = }`, `1. token = }`, `- token = }secret123`, `- api_key: ]`, `  - password = )`), inline/delimited assignments (`note: token = }`, `a=1; token = }`, `a=1&token=}`), quoted-key `=` lines (`` `token` = } ``, `"token" = }`, `'token' = }`), and leading-hyphen key (`-token = }`).
  2. Unquoted values starting with other excluded syntax characters (`9/9` tested stay `0`): `#` (`token = #`, `token = #secret123`), `,` (`token = ,`, `token = ,secret123`), `;` (`token = ;`, `token = ;secret123`), and a lone unclosed quote (`token = "`, `token = '`, ``token = ` ``).

### (b) Does it avoid every false-positive control Role 2 listed?
- **Yes (`0/7` hits on every control listed in `review-slice1-role2.md:22–23`):** `{token: }`, `{token=}`, `(token: )`, `[token: ]`, `token: # comment`, `token: ; next`, `token: , next` all return `0` hits (`err=0`).
- **Additional controls (`0` hits, `0` errors):** malformed quoted-key JSON (`{"token":}`, `{"token": }`, `{"token": ]}`, `"token": }`, `"token":\n}`), empty-literal/placeholder + `}` (`token = ""}`, `token = ''}`, `token = null}`, `token = none}`, `token = {}}`, `token = []}`), token-count keys (`max_tokens: }`, `max_token: }`, `max-token: }`, `openai_max_token = }`), `pwd: D:\work\repo`, empty EOL (`token:`, `token = `), `F48` raw (`0/8`), `F48` parsed JSON (`0/5`), and `F10` pinned prose (`0/10`).
- **Noted boundary behavior (fail-closed, not in Role 2's single-line control list):** multi-line unquoted empty-value delimiter blocks (`{\n  token: }`, `(\n  token: )`, `[\n  token: ]`, `{\r\n  token: }`) move `0 → 1` because `(?m)` matches `^` on line 2. Such syntax is invalid JSON/YAML/JS and acceptable to fail closed.

### (c) Does it stay within the 2-second timeout on existing fixtures (and stress probes)?
- **Yes (`0` timeouts / `0` errors).**
- **Existing `WS3-Gates.checks.ps1` fixtures with proposed `K7`:** `12/12` class positives (`K1`–`K7`, `S1`–`S5`), `10/10` `K7` short/symbol positives, `0/8` `F48` raw controls, `0/5` `F48` parsed JSON controls, `0/10` `F10` pinned prose lines, decoded escaped JSON (`K7=3, K2=3, err=0`), and `{"token":"}"}` parsed JSON (`K7=2, total=2, err=0`). Total elapsed across all `K7` + `F48` + `F10` fixture scans (all 12 `$gate` classes): **`35.77 ms`**.
- **100 KB-class ReDoS stress probes (`13/13`, `0` errors):** worst-case elapsed **`41.76 ms`** (`10,000 × "- token = }\n"`), ~48× below the `2,000 ms` per-input timeout. The lookbehind `^[\t\x20]*[a-z0-9_-]+[\t\x20]*[:=][\t\x20]*` uses pairwise disjoint character classes, so right-to-left `.NET` evaluation is linear in line length.

## Convergence decision and trade-off rationale
- **Decision: `AMEND`** (converging on Role 1's exact regex).
- **Why `KEEP` does not hold under `design-r8.md`:** `design-r8.md:155` explicitly states that *"Pattern and field checks remain mandatory because a reviewer can miss a recognized credential."* Therefore `C3c` exact-buffer admission is defense-in-depth, not a justification for leaving raw `K7 = 0` on bare-line `token = }`, `token: ]`, or `token = }secret123` when `design-r8.md:33,210,633` require `K7` to block explicitly labelled text assignments regardless of character set.
- **Why Role 2 accepts Role 1's exact branch:** Both technical objections raised in `review-slice1-role2.md` (single-line structural/comment false positives and 2-second timeout safety) are empirically satisfied (`0/7` false positives, `0` errors, linear runtime). Accepting Role 1's exact regex delivers a strict improvement with zero regressions on existing fixtures and achieves clean Track A convergence without introducing a competing pattern; the remaining bounded residual (`- token = }`, inline non-BOL brackets, leading `,`/`;`/`#`, lone quote) is explicitly recorded above and gated by quoting/`C3b`/`C3c`.
- **Recommended test additions for the amendment slice (`WS3-Gates.checks.ps1`):** raw positives `token = }`, `token: ]`, `token = )`, `token = }secret123`, `token = "}`; negative controls `{"token":}`, `{token: }`, `(token: )`, `[token: ]`, `token: # comment`, `token: ; next`, `token: , next`.

## Windows PowerShell 5.1 probe results (`5.1.26100.10248`, in-memory)

### A1. Bare / indented start-of-line closing brackets (`21/21` closed: `0 → 1`)
| Input | Current K7 | Proposed K7 | Proposed ms | Errors |
|---|---:|---:|---:|---:|
| `token = }` | 0 | 1 | 0.16 | 0 |
| `token = ]` | 0 | 1 | 0.02 | 0 |
| `token = )` | 0 | 1 | 0.01 | 0 |
| `token: }` | 0 | 1 | 0.01 | 0 |
| `token: ]` | 0 | 1 | 0.01 | 0 |
| `token: )` | 0 | 1 | 0.01 | 0 |
| `  token = }` | 0 | 1 | 0.01 | 0 |
| `\ttoken = }` | 0 | 1 | 0.01 | 0 |
| `api_key = }` | 0 | 1 | 0.01 | 0 |
| `my_token = }` | 0 | 1 | 0.01 | 0 |
| `TOKEN = }` | 0 | 1 | 0.01 | 0 |
| `token = }secret123` | 0 | 1 | 0.01 | 0 |
| `token = ]secret123` | 0 | 1 | 0.01 | 0 |
| `token = )secret123` | 0 | 1 | 0.01 | 0 |
| `token = "}` | 0 | 1 | 0.01 | 0 |
| `token = '}` | 0 | 1 | 0.01 | 0 |
| ``token = `}`` | 0 | 1 | 0.01 | 0 |
| `token = "}secret123` | 0 | 1 | 0.01 | 0 |
| `line1\ntoken = }` | 0 | 1 | 0.01 | 0 |
| `line1\r\ntoken = }` | 0 | 1 | 0.01 | 0 |
| `pwd: }` | 0 | 1 | 0.01 | 0 |

### A2–A3. Documented unclosed raw-Markdown residual (`23/23` stay `0`)
| Input | Current K7 | Proposed K7 | Errors |
|---|---:|---:|---:|
| `- token = }` | 0 | 0 | 0 |
| `* token = }` | 0 | 0 | 0 |
| `> token = }` | 0 | 0 | 0 |
| `1. token = }` | 0 | 0 | 0 |
| `- token = }secret123` | 0 | 0 | 0 |
| `- api_key: ]` | 0 | 0 | 0 |
| `  - password = )` | 0 | 0 | 0 |
| `note: token = }` | 0 | 0 | 0 |
| `a=1; token = }` | 0 | 0 | 0 |
| `a=1&token=}` | 0 | 0 | 0 |
| `` `token` = } `` | 0 | 0 | 0 |
| `"token" = }` | 0 | 0 | 0 |
| `'token' = }` | 0 | 0 | 0 |
| `-token = }` | 0 | 0 | 0 |
| `token = #secret123` / `token = #` | 0 / 0 | 0 / 0 | 0 |
| `token = ,secret123` / `token = ,` | 0 / 0 | 0 / 0 | 0 |
| `token = ;secret123` / `token = ;` | 0 / 0 | 0 / 0 | 0 |
| `token = "` / `token = '` / ``token = ` `` | 0 / 0 / 0 | 0 / 0 / 0 | 0 |

### A4. Already-covered controls (`6/6` preserved at `1`)
| Input | Current K7 | Proposed K7 | Errors |
|---|---:|---:|---:|
| `{"token":"}"}` | 1 | 1 | 0 |
| `token = "}"` / `token = '}'` / ``token = `}` `` | 1 / 1 / 1 | 1 / 1 / 1 | 0 |
| `token = a}b` / `token = !` | 1 / 1 | 1 / 1 | 0 |

### B1. Role 2 explicit false-positive controls (`7/7` stay `0`)
| Input | Current K7 | Proposed K7 | Proposed ms | Errors |
|---|---:|---:|---:|---:|
| `{token: }` | 0 | 0 | 0.01 | 0 |
| `{token=}` | 0 | 0 | 0.01 | 0 |
| `(token: )` | 0 | 0 | 0.01 | 0 |
| `[token: ]` | 0 | 0 | 0.01 | 0 |
| `token: # comment` | 0 | 0 | 0.01 | 0 |
| `token: ; next` | 0 | 0 | 0.01 | 0 |
| `token: , next` | 0 | 0 | 0.01 | 0 |

### B2–B3. Additional syntax / placeholder / token-count / multi-line controls
| Input | Current K7 | Proposed K7 | Errors |
|---|---:|---:|---:|
| `{"token":}` / `{"token": }` / `{"token": ]}` | 0 / 0 / 0 | 0 / 0 / 0 | 0 |
| `"token": }` / `"token":\n}` | 0 / 0 | 0 / 0 | 0 |
| `token = ""}` / `token = ''}` / `token = null}` / `token = none}` / `token = {}}` / `token = []}` | 0 (6/6) | 0 (6/6) | 0 |
| `max_tokens: }` / `max_token: }` / `max-token: }` / `openai_max_token = }` | 0 (4/4) | 0 (4/4) | 0 |
| `pwd: D:\work\repo` / `token:` / `token = ` | 0 (3/3) | 0 (3/3) | 0 |
| `{\n  token: }` / `(\n  token: )` / `[\n  token: ]` / `{\r\n  token: }` | 0 (4/4) | 1 (4/4) | 0 |

### C1–C2. Existing fixtures and 100 KB timeout / ReDoS stress probes (`0` errors)
| Probe | Current hits (ms) | Proposed hits (ms) | Errors |
|---|---:|---:|---:|
| `WS3-Gates.checks.ps1` 12-class positives (`K1`–`K7`, `S1`–`S5`) | 12/12 | 12/12 | 0 |
| `WS3-Gates.checks.ps1` `K7` (10) + `F48` raw (8) + `F10` (10) | 10/10, 0, 0 | 10/10, 0, 0 (35.77 ms total) | 0 |
| `F48` parsed JSON controls (5) / escaped JSON / `{"token":"}"}` JSON | — | 0 / K7=3,K2=3 / K7=2 | 0 |
| `(' ' * 100000) + 'token = }'` | 0 (1.32 ms) | 1 (3.00 ms) | 0 |
| `'token = ' + (' ' * 100000) + '}'` | 0 (68.77 ms) | 1 (2.90 ms) | 0 |
| `('a_' * 50000) + 'token = }'` | 0 (40.46 ms) | 1 (22.19 ms) | 0 |
| `'token = ' + ('}' * 100000)` | 0 (1.34 ms) | 1 (1.34 ms) | 0 |
| `'{token: }' * 10000` | 0 (32.41 ms) | 0 (38.11 ms) | 0 |
| `"token = }\n" * 10000` | 0 (56.84 ms) | 10000 (21.97 ms) | 0 |
| `"- token = }\n" * 10000` | 0 (30.56 ms) | 0 (41.76 ms) | 0 |
| `"token:\n" * 10000` | 0 (26.00 ms) | 0 (26.66 ms) | 0 |
| `('a' * 50000) + ':' + (' ' * 50000) + '}'` | 0 (7.54 ms) | 0 (8.12 ms) | 0 |
| `('a_' * 25000) + 'token:' + (' ' * 50000) + '}'` | 0 (52.86 ms) | 1 (8.75 ms) | 0 |
| `('a_' * 25000) + 'token: none'` | 0 (18.81 ms) | 0 (18.96 ms) | 0 |
| `('a_' * 25000) + 'token: }'` | 0 (18.49 ms) | 1 (7.79 ms) | 0 |
| `('a_' * 25000) + 'token: '` | 0 (19.15 ms) | 0 (20.80 ms) | 0 |

## Post-read verification & convergence with Role 1
- After writing the independent evaluation above (prior SHA-256 `1A2CD9D44E49F3C1F50CA5E9D336F1158207242D5096F9853249DADB25C9F01D`), Role 2 read `backup\k7-convergence-role1.md` (`CD6A22D8834DCBDE974A8FB8D107AB034AB49E41CCCFA690DF97BD64BD67252D`).
- **Confirmed Role 1's quadratic backtracking finding in Windows PowerShell 5.1 (`MatchCollection.get_Count()`):** on `'token:' + (' ' * 65536) + '# harmless comment'`, the unguarded lookbehind **timed out** (`Timeout=True`, `1999.43 ms`), whereas r8 baseline returned `0` (`49.35 ms`) and Role 1's lookahead-guarded branch returned `0` (`51.09 ms`, `Timeout=False`). Why: when `[\t\x20]*` backtracks across 65,536 spaces before `#`, the unguarded lookbehind scans backward across all remaining spaces at every offset (`O(N^2)`), while prepending `(?=["'`]?[})\]])` rejects non-delimiter offsets in `O(1)` before invoking the lookbehind.
- **Confirmed PS 5.1 fail-closed timeout caveat (separate from K7 regex):** `[regex]::Matches(...).Count` returned `$null` (`IsNull=True`) on the timed-out collection instead of propagating `RegexMatchTimeoutException`, whereas `.get_Count()` threw. Recommend fixing `WS3-Gates.ps1:78` to use `.get_Count()` in the slice 1/2 revision so regex timeouts cannot silently become `0`.
- **Full re-verification of Role 1's guarded K7 regex (`978` chars, `SHA-256`: `296081C4D71C411B2620DCD3EF37D9D21BCAD2E458602D35CCD77C21AEEC69A4`):** `A1=21/21` (`1` hit each), `B1=0/7` Role 2 controls, `B2=0/18` additional controls, `K7` fixtures `10/10`, `F48` raw `0/8` + parsed JSON `0/5`, `F10` `0/10` (`128.02 ms` total, `0` errors), plus `8/8` 64 KiB spacing stress cases below (`0` timeouts).
- **Converged position:** Role 2 adopts Role 1's lookahead-guarded `K7` regex verbatim (`byte-identical` to `backup\k7-convergence-role1.md`).

| 64 KiB spacing probe (guarded K7, `.get_Count()`) | Guarded K7 hits | Guarded ms | Timeouts |
|---|---:|---:|---:|
| `token: + 65536 sp + # comment` | 0 | 51.11 | 0 |
| `token: + 65536 sp + }` | 1 | 2.02 | 0 |
| `token: + 65536 sp + ""}` | 0 | 48.12 | 0 |
| `token: + 65536 sp + null}` | 0 | 48.39 | 0 |
| `token: + 65536 sp + ; next` | 0 | 48.11 | 0 |
| `token: + 65536 sp + , next` | 0 | 46.64 | 0 |
| `token: + 65536 sp + "` | 0 | 47.81 | 0 |
| `token: + 65536 sp + "}` | 1 | 2.03 | 0 |

## Converged PowerShell single-quoted line (`design-r8.md:194` / `backup\WS3-Gates.ps1:31`, `SHA-256`: `F5C99F377F24989157AD00E0FFECEAD33CF9FD40D49F43D2EE14DD956AAF149D`)
```powershell
  K7 = '(?im)(?:^|(?<=[\s,{(\[;?&]))["''`]?(?:(?!(?:max|min|num|total|input|output|prompt|completion|cached|reasoning)[_-]?tokens?\b)[a-z0-9]+[_-])*(?:api[_-]?key|access[_-]?key(?:[_-]?id)?|secret(?:[_-]?key)?|client[_-]?secret|private[_-]?key|(?:access[_-]?|refresh[_-]?|auth[_-]?|bearer[_-]?|session[_-]?|id[_-]?|bot[_-]?|api[_-]?)?token|passw(?:or)?d|passwd|pwd(?![\t\x20]*:[\t\x20]*(?:[A-Za-z]:[\\/]|/))|passphrase|credential(?:s)?)["''`]?(?:(?<=["''`])[\t\x20]*:[\t\x20]*(?:\r?\n[\t\x20]*)?|[\t\x20]*[:=][\t\x20]*)(?!(?:$|[\r\n#]|(?:""|''''|``|\{\s*\}|\[\s*\])(?=$|[\t\x20,;\r\n})\]#])|["''`]?(?:null|nil|~|none|n/a|na|unset|empty|omitted|redacted|\[redacted\]|<redacted>|<placeholder>|<none>|<unset>|<omitted>|<empty>|<api[_-]?key>|<secret>|<token>|<password>|\*{3,}|\.{3})["''`]?(?=$|[\t\x20,;\r\n})\]#])))(?:"(?:\\.|[^"\\\r\n])+"|''(?:\\.|[^''\\\r\n])+''|`[^`\r\n]+`|["''`][^\s,;\r\n})\]#]+|[^\s,;\r\n})\]#''"`]+|(?=["''`]?[})\]])(?<=^[\t\x20]*[a-z0-9_-]+[\t\x20]*[:=][\t\x20]*)["''`]?[})\]])'
```

K7: AMEND (?im)(?:^|(?<=[\s,{(\[;?&]))["'`]?(?:(?!(?:max|min|num|total|input|output|prompt|completion|cached|reasoning)[_-]?tokens?\b)[a-z0-9]+[_-])*(?:api[_-]?key|access[_-]?key(?:[_-]?id)?|secret(?:[_-]?key)?|client[_-]?secret|private[_-]?key|(?:access[_-]?|refresh[_-]?|auth[_-]?|bearer[_-]?|session[_-]?|id[_-]?|bot[_-]?|api[_-]?)?token|passw(?:or)?d|passwd|pwd(?![\t\x20]*:[\t\x20]*(?:[A-Za-z]:[\\/]|/))|passphrase|credential(?:s)?)["'`]?(?:(?<=["'`])[\t\x20]*:[\t\x20]*(?:\r?\n[\t\x20]*)?|[\t\x20]*[:=][\t\x20]*)(?!(?:$|[\r\n#]|(?:""|''|``|\{\s*\}|\[\s*\])(?=$|[\t\x20,;\r\n})\]#])|["'`]?(?:null|nil|~|none|n/a|na|unset|empty|omitted|redacted|\[redacted\]|<redacted>|<placeholder>|<none>|<unset>|<omitted>|<empty>|<api[_-]?key>|<secret>|<token>|<password>|\*{3,}|\.{3})["'`]?(?=$|[\t\x20,;\r\n})\]#])))(?:"(?:\\.|[^"\\\r\n])+"|'(?:\\.|[^'\\\r\n])+'|`[^`\r\n]+`|["'`][^\s,;\r\n})\]#]+|[^\s,;\r\n})\]#'"`]+|(?=["'`]?[})\]])(?<=^[\t\x20]*[a-z0-9_-]+[\t\x20]*[:=][\t\x20]*)["'`]?[})\]])
