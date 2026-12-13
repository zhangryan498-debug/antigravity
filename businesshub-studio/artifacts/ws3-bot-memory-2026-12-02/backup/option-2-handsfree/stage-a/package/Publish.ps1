# The caller supplies Seal.ps1 and the admitted watcher. All storage operations
# are injected. CreateExclusive owns the staging entry until Close. RenameNoReplace
# is one atomic same-directory operation and must fail if the destination exists.
function Assert-StageAPublishEntries($Watcher, $Directory, $Expected) {
    $remaining = [Collections.Generic.HashSet[string]]::new([StringComparer]::Ordinal)
    foreach ($name in $Expected) {
        if (!$remaining.Add($name)) { throw 'Duplicate publication entry' }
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

function Invoke-StageAPublish($Watcher, $Run, $Plan, $Io) {
    $ErrorActionPreference = 'Stop'
    $measurement = Invoke-StageASeal $null $Watcher $Run 'A' $Plan -VerifyOnly
    $returned = Invoke-StageASeal $null $Watcher $Run 'A-return' $Plan -VerifyOnly
    foreach ($seal in @($measurement, $returned)) {
        if ($seal.digest -isnot [string] -or $seal.digest -cnotmatch '\A[0-9a-f]{64}\z') {
            throw 'Invalid publication digest'
        }
    }

    $directory = "$Run\A-return"
    $stageLeaf = "RESULT_COMPLETE.$Run.tmp"
    $finalLeaf = 'RESULT_COMPLETE.json'
    $sealedEntries = @($Plan['A-return'].files) + @('return-SHA256SUMS','return-SHA256SUMS.sha256')
    if ($stageLeaf -in $sealedEntries -or $finalLeaf -in $sealedEntries) { throw 'Reserved publication entry' }
    Assert-StageAPublishEntries $Watcher $directory $sealedEntries

    $marker = [ordered]@{run=$Run; stage='A'; measurementDigest=$measurement.digest; returnDigest=$returned.digest}
    $json = ConvertTo-Json $marker -Compress
    $bytes = [Text.Encoding]::UTF8.GetBytes("$json`n")
    # Canonical byte equality checks all four fields including case and excludes extra claims.
    $encoded = [Convert]::ToBase64String($bytes)
    $path = "$directory\$stageLeaf"
    $null = & $Io.CreateExclusive $path
    try {
        $null = & $Io.Write $path $bytes
        $null = & $Io.Flush $path
    } finally {
        $null = & $Io.Close $path
    }
    $null = & $Io.Freeze $path
    Assert-StageAPublishMarker $Io $directory $stageLeaf $encoded
    Assert-StageAPublishEntries $Watcher $directory ($sealedEntries + $stageLeaf)
    $null = & $Io.RenameNoReplace $path "$directory\$finalLeaf"
    Assert-StageAPublishEntries $Watcher $directory ($sealedEntries + $finalLeaf)
    Assert-StageAPublishMarker $Io $directory $finalLeaf $encoded
    return $marker
}
