# WS3 r8 K7 convergence · Role 1

## Classification and scope

Track A milestone framework convergence for slice 1, limited to the K7 pattern. The checks compare the script against r8, exercise the existing content assertions, and probe synthetic delimiter and timeout cases. The decision below uses Windows PowerShell 5.1.26100.10248 on worker1.

## Decision

**AMEND with a delimiter lookahead before the proposed lookbehind.** The original proposed suffix catches a bare line-start assignment whose value begins with `}`, `)` or `]`, including the disputed `token = }`. It gives zero hits on every inline empty-field and comment control Role 2 listed. It passes the existing content fixtures under the configured 2-second timeout. On the separate long-spacing control, the unguarded lookbehind repeatedly scans the same whitespace while the separator backtracks and reaches the timeout. The lookahead tests for the optional quote and closing delimiter before that backward scan.

[design-r8.md §3](../design-r8.md#L155) requires both content checks and exact-buffer approval because a reviewer can miss a recognized credential. [C3b](../design-r8.md#L295) applies to `team-memory.json`. C3c protects Markdown against a missing approval for the exact path, length and SHA-256. For a matching tuple approved in error, C3c supplies no independent content check. The labelled note positive needs a C3a hit to fulfill the behavior at [r8 lines 33](../design-r8.md#L33), [210](../design-r8.md#L210), and [633](../design-r8.md#L633).

The amendment covers the bracket-led bare-line case. The `#`-led, Markdown list item and quoted-key probes below still return zero. A bare field in a multiline flow layout can match even if its closing delimiter is structural. Those limits matter if the design keeps the claim of coverage regardless of character set or assignment layout.

## Probe evidence

Matched the source line at `backup/WS3-Gates.ps1:31` to `design-r8.md:194` with ordinal equality. The proposed suffix came from `backup/review-slice1-role1.md:30,36`. The negative controls came from `backup/review-slice1-role2.md:20–28` and the dispatch. Tested three patterns in memory with the gate's `RegexOptions.None` and a 2-second per-input timeout. The script and design were only read. The fixture run used the content assertions from `backup/tests/WS3-Gates.checks.ps1` in memory. Backup, restore, scheduler and fixture-tree execution were outside this check.

| Pattern | Class positives | K7 short and symbol positives | F48 controls with hits | F10 prose with hits | K7 calls | Slowest K7 call |
|---|---:|---:|---:|---:|---:|---:|
| r8 | 12/12 | 10/10 | 0/8 | 0/10 | 78 | 0.906 ms |
| Original proposal | 12/12 | 10/10 | 0/8 | 0/10 | 78 | 0.525 ms |
| Proposed with lookahead | 12/12 | 10/10 | 0/8 | 0/10 | 78 | 0.099 ms |

Decoded JSON assertions passed for all three patterns. Positive fixture assertions require at least one hit in the expected class. F10 and F48 require zero hits across all classes and zero errors.

The following counts use synthetic strings. CRLF and LF denote actual line breaks. The indentation case begins with a tab and one space. The backtick-quoted case has one ASCII backtick on each side of `}`.

| Input | r8 K7 hits | Original proposal K7 hits | Proposed with lookahead K7 hits |
|---|---:|---:|---:|
| `token = }` | 0 | 1 | 1 |
| `token: ]` | 0 | 1 | 1 |
| `tab+space+token = )` | 0 | 1 | 1 |
| `intro + CRLF + token = }` | 0 | 1 | 1 |
| `token = }secret123` | 0 | 1 | 1 |
| `token = )secret123` | 0 | 1 | 1 |
| `token = ]secret123` | 0 | 1 | 1 |
| `token = #secret123` | 0 | 0 | 0 |
| `Markdown bullet - token = }` | 0 | 0 | 0 |
| `quoted label "token": }` | 0 | 0 | 0 |
| `multiline flow { LF token: }` | 0 | 1 | 1 |
| `{token: }` | 0 | 0 | 0 |
| `{token=}` | 0 | 0 | 0 |
| `(token: )` | 0 | 0 | 0 |
| `[token: ]` | 0 | 0 | 0 |
| `token: # comment` | 0 | 0 | 0 |
| `token: ; next` | 0 | 0 | 0 |
| `token: , next` | 0 | 0 | 0 |
| `token=,` | 0 | 0 | 0 |
| `{"token": }` | 0 | 0 | 0 |
| `token: (empty)` | 0 | 0 | 0 |
| `{"token":"}"}` | 1 | 1 | 1 |
| `token = "}"` | 1 | 1 | 1 |
| `token = '}'` | 1 | 1 | 1 |
| `token = (backtick-quoted })` | 1 | 1 | 1 |
| `token = a}b` | 1 | 1 | 1 |
| `token = a#b` | 1 | 1 | 1 |
| `token: + 65536 spaces + # harmless comment` | 0 | timeout | 0 |

The long-spacing input is `'token:' + (' ' * 65536) + '# harmless comment'`. Explicit `MatchCollection.get_Count()` timed out with the unguarded proposal. The baseline returned zero in 43.608 ms and the guarded proposal returned zero in 46.401 ms. In Windows PowerShell 5.1, the existing `.Count` property access yielded null for that timed-out collection and `Test-ContentGate` reported `K7=0 total=0 errors=0`. The guarded proposal avoided that timeout in the probe. This leaves the general fail-closed timeout contract unverified. The same gate returned `K7=1 total=1 errors=0` for each guarded bare-bracket positive and `K7=0 total=0 errors=0` for the inline brace, comment and comma controls rechecked through it.

## Exact PowerShell source form

```powershell
  K7 = '(?im)(?:^|(?<=[\s,{(\[;?&]))["''`]?(?:(?!(?:max|min|num|total|input|output|prompt|completion|cached|reasoning)[_-]?tokens?\b)[a-z0-9]+[_-])*(?:api[_-]?key|access[_-]?key(?:[_-]?id)?|secret(?:[_-]?key)?|client[_-]?secret|private[_-]?key|(?:access[_-]?|refresh[_-]?|auth[_-]?|bearer[_-]?|session[_-]?|id[_-]?|bot[_-]?|api[_-]?)?token|passw(?:or)?d|passwd|pwd(?![\t\x20]*:[\t\x20]*(?:[A-Za-z]:[\\/]|/))|passphrase|credential(?:s)?)["''`]?(?:(?<=["''`])[\t\x20]*:[\t\x20]*(?:\r?\n[\t\x20]*)?|[\t\x20]*[:=][\t\x20]*)(?!(?:$|[\r\n#]|(?:""|''''|``|\{\s*\}|\[\s*\])(?=$|[\t\x20,;\r\n})\]#])|["''`]?(?:null|nil|~|none|n/a|na|unset|empty|omitted|redacted|\[redacted\]|<redacted>|<placeholder>|<none>|<unset>|<omitted>|<empty>|<api[_-]?key>|<secret>|<token>|<password>|\*{3,}|\.{3})["''`]?(?=$|[\t\x20,;\r\n})\]#])))(?:"(?:\\.|[^"\\\r\n])+"|''(?:\\.|[^''\\\r\n])+''|`[^`\r\n]+`|["''`][^\s,;\r\n})\]#]+|[^\s,;\r\n})\]#''"`]+|(?=["''`]?[})\]])(?<=^[\t\x20]*[a-z0-9_-]+[\t\x20]*[:=][\t\x20]*)["''`]?[})\]])'
```

K7: AMEND (?im)(?:^|(?<=[\s,{(\[;?&]))["'`]?(?:(?!(?:max|min|num|total|input|output|prompt|completion|cached|reasoning)[_-]?tokens?\b)[a-z0-9]+[_-])*(?:api[_-]?key|access[_-]?key(?:[_-]?id)?|secret(?:[_-]?key)?|client[_-]?secret|private[_-]?key|(?:access[_-]?|refresh[_-]?|auth[_-]?|bearer[_-]?|session[_-]?|id[_-]?|bot[_-]?|api[_-]?)?token|passw(?:or)?d|passwd|pwd(?![\t\x20]*:[\t\x20]*(?:[A-Za-z]:[\\/]|/))|passphrase|credential(?:s)?)["'`]?(?:(?<=["'`])[\t\x20]*:[\t\x20]*(?:\r?\n[\t\x20]*)?|[\t\x20]*[:=][\t\x20]*)(?!(?:$|[\r\n#]|(?:""|''|``|\{\s*\}|\[\s*\])(?=$|[\t\x20,;\r\n})\]#])|["'`]?(?:null|nil|~|none|n/a|na|unset|empty|omitted|redacted|\[redacted\]|<redacted>|<placeholder>|<none>|<unset>|<omitted>|<empty>|<api[_-]?key>|<secret>|<token>|<password>|\*{3,}|\.{3})["'`]?(?=$|[\t\x20,;\r\n})\]#])))(?:"(?:\\.|[^"\\\r\n])+"|'(?:\\.|[^'\\\r\n])+'|`[^`\r\n]+`|["'`][^\s,;\r\n})\]#]+|[^\s,;\r\n})\]#'"`]+|(?=["'`]?[})\]])(?<=^[\t\x20]*[a-z0-9_-]+[\t\x20]*[:=][\t\x20]*)["'`]?[})\]])
