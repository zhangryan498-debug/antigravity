# WS3 design r8 amendment for K7

This amendment replaces the K7 expression in design-r8.md section 3, line 194, for WS3 step 1 slice 1 rounds 3 and 4. The implementation is in backup/WS3-Gates.ps1.

The guarded branch recognizes standalone closing delimiters as values following a bare key. The lookahead checks for a closer before the lookbehind checks the assignment prefix. This avoids repeated prefix scans across long runs of whitespace before a comment.

The pinned expression returns one K7 hit each for `token = }`, `token: ]`, `token: )`, and `token: ")`. The standalone closer branch requires a bare key, so quoted-key bare closers `"token": )`, `"token": }`, and `"token" = }` are outside K7 raw-text scope and return K7=0. Inline bare closers `{token: }`, `(token: )`, and `[token: ]` also return K7=0. For valid JSON such as `{"token":")"}`, both raw K7 and `Test-JsonCredentialFields` recognize the non-empty value.

The decoded expression below matches the final K7 amendment in both reviewer convergence files under backup/.

Decoded pin length is 978 characters (978 UTF-8 bytes). Decoded UTF-8 SHA-256: `296081C4D71C411B2620DCD3EF37D9D21BCAD2E458602D35CCD77C21AEEC69A4`.

```regex
(?im)(?:^|(?<=[\s,{(\[;?&]))["'`]?(?:(?!(?:max|min|num|total|input|output|prompt|completion|cached|reasoning)[_-]?tokens?\b)[a-z0-9]+[_-])*(?:api[_-]?key|access[_-]?key(?:[_-]?id)?|secret(?:[_-]?key)?|client[_-]?secret|private[_-]?key|(?:access[_-]?|refresh[_-]?|auth[_-]?|bearer[_-]?|session[_-]?|id[_-]?|bot[_-]?|api[_-]?)?token|passw(?:or)?d|passwd|pwd(?![\t\x20]*:[\t\x20]*(?:[A-Za-z]:[\\/]|/))|passphrase|credential(?:s)?)["'`]?(?:(?<=["'`])[\t\x20]*:[\t\x20]*(?:\r?\n[\t\x20]*)?|[\t\x20]*[:=][\t\x20]*)(?!(?:$|[\r\n#]|(?:""|''|``|\{\s*\}|\[\s*\])(?=$|[\t\x20,;\r\n})\]#])|["'`]?(?:null|nil|~|none|n/a|na|unset|empty|omitted|redacted|\[redacted\]|<redacted>|<placeholder>|<none>|<unset>|<omitted>|<empty>|<api[_-]?key>|<secret>|<token>|<password>|\*{3,}|\.{3})["'`]?(?=$|[\t\x20,;\r\n})\]#])))(?:"(?:\\.|[^"\\\r\n])+"|'(?:\\.|[^'\\\r\n])+'|`[^`\r\n]+`|["'`][^\s,;\r\n})\]#]+|[^\s,;\r\n})\]#'"`]+|(?=["'`]?[})\]])(?<=^[\t\x20]*[a-z0-9_-]+[\t\x20]*[:=][\t\x20]*)["'`]?[})\]])
```
