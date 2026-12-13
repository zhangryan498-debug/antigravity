# The caller supplies Seal.ps1 and the admitted watcher. All storage operations
# are injected. CreateExclusive owns the staging entry until Close. RenameNoReplace
# is one atomic same-directory operation and must fail if the destination exists.
function Assert-StageAPublishEntries($Watcher, $Directory, $Expected) {
    $remaining = [Collections.Generic.HashSet[string]]::new([StringComparer]::Ordinal)
    $unique = [Collections.Generic.HashSet[string]]::new([StringComparer]::OrdinalIgnoreCase)
    foreach ($name in $Expected) {
        if ($name -isnot [string]) { throw 'Invalid publication entry' }
        if (!$unique.Add($name) -or !$remaining.Add($name)) { throw 'Duplicate publication entry' }
    }
    foreach ($name in @(& $Watcher.List $Directory)) {
        if ($name -isnot [string] -or !$remaining.Remove($name)) { throw 'Unexpected publication entry' }
    }
    if ($remaining.Count) { throw 'Missing publication entry' }
}

function Assert-StageAPublishMarker($Io, $Directory, $Leaf, $Encoded) {
    $file = & $Io.Read "$Directory\$Leaf"
    if (![object]::Equals($file.Name, $Leaf) -or ![object]::Equals($file.ReadOnly, $true) -or
        $file.Bytes -isnot [byte[]] -or
        ![string]::Equals([Convert]::ToBase64String($file.Bytes), $Encoded, [StringComparison]::Ordinal)) {
        throw 'Publication marker readback failed'
    }
}

# Each mutating adapter must return one Boolean true.
function Assert-StageAPublishMutation($Result, $Operation) {
    if ($Result -isnot [bool] -or !$Result) { throw "Publication $Operation failed" }
}

function Invoke-StageAPublish($Watcher, $Run, $Plan, $Io) {
    $ErrorActionPreference = 'Stop'
    if ($Run -isnot [string] -or $Run -cnotmatch '\A[0-9]{8}T[0-9]{6}Z-[A-Za-z0-9_-]{1,128}\z') {
        throw 'Invalid publication run'
    }
    $measurementDigest = (Invoke-StageASeal $null $Watcher $Run 'A' $Plan -VerifyOnly).digest
    $returnDigest = (Invoke-StageASeal $null $Watcher $Run 'A-return' $Plan -VerifyOnly).digest
    foreach ($digest in @($measurementDigest, $returnDigest)) {
        if ($digest -isnot [string] -or $digest -cnotmatch '\A[0-9a-f]{64}\z') {
            throw 'Invalid publication digest'
        }
    }
    $confirmed = (Invoke-StageASeal $null $Watcher $Run 'A' $Plan -VerifyOnly).digest
    if (![object]::Equals($measurementDigest, $confirmed)) { throw 'Publication seal digest mismatch' }

    $directory = "$Run\A-return"
    $stageLeaf = "RESULT_COMPLETE.$Run.tmp"
    $finalLeaf = 'RESULT_COMPLETE.json'
    $sealedEntries = @($Plan['A-return'].files) + @('return-SHA256SUMS','return-SHA256SUMS.sha256')
    foreach ($leaf in $Plan['A-return'].files) {
        if ($leaf -is [string] -and ($leaf -ieq $finalLeaf -or $leaf -ilike 'RESULT_COMPLETE.*.tmp')) {
            throw 'Reserved publication entry'
        }
    }
    Assert-StageAPublishEntries $Watcher $directory $sealedEntries

    $marker = [ordered]@{run=$Run; stage='A'; measurementDigest=$measurementDigest; returnDigest=$returnDigest}
    $json = ConvertTo-Json $marker -Compress
    $bytes = [Text.Encoding]::UTF8.GetBytes("$json`n")
    # Canonical byte equality checks all four fields including case and excludes extra claims.
    $encoded = [Convert]::ToBase64String($bytes)
    $path = "$directory\$stageLeaf"
    Assert-StageAPublishMutation (& $Io.CreateExclusive $path) 'CreateExclusive'
    $firstFailure = $null
    try {
        Assert-StageAPublishMutation (& $Io.Write $path $bytes) 'Write'
        Assert-StageAPublishMutation (& $Io.Flush $path) 'Flush'
    } catch {
        $firstFailure = $_
        throw
    } finally {
        try { Assert-StageAPublishMutation (& $Io.Close $path) 'Close' }
        catch { if ($null -eq $firstFailure) { throw } }
    }
    Assert-StageAPublishMutation (& $Io.Freeze $path) 'Freeze'
    Assert-StageAPublishMarker $Io $directory $stageLeaf $encoded
    Assert-StageAPublishEntries $Watcher $directory ($sealedEntries + $stageLeaf)
    Assert-StageAPublishMutation (& $Io.RenameNoReplace $path "$directory\$finalLeaf") 'RenameNoReplace'
    Assert-StageAPublishEntries $Watcher $directory ($sealedEntries + $finalLeaf)
    Assert-StageAPublishMarker $Io $directory $finalLeaf $encoded
    return $marker
}
