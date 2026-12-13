$ErrorActionPreference = 'Stop'
. "$PSScriptRoot\Boundary.ps1"
. "$PSScriptRoot\..\package\Hold.ps1"

function Assert-Hold($Condition, [string]$Message) {
    if (!$Condition) { throw $Message }
}
function Read-StageAHoldField($Name) {
    if ($Name -ceq $script:unknownField -or !$script:holdFields.Contains($Name)) {
        throw 'Synthetic field unavailable'
    }
    return $script:holdFields[$Name]
}
function Assert-HoldReceipt($Receipt, [string]$Phase, [bool]$Safe, $Expected, $Unknown) {
    Assert-Hold ($null -ne $Receipt -and $Receipt.phase -ceq $Phase) 'Wrong receipt phase'
    Assert-Hold ($Receipt.safe -is [bool] -and $Receipt.safe -eq $Safe) 'Wrong safety result'
    if (!$Safe) { Assert-Hold ($Receipt.containment -ceq 'unsafe/unverified') 'Missing refusal containment' }
    Assert-Hold ($Receipt.observations -is [Collections.IDictionary]) 'Observations are not a dictionary'
    foreach ($name in $Expected.Keys) {
        Assert-Hold ($Receipt.observations.Contains($name)) "Missing observation $name"
        if ($name -ceq $Unknown) {
            Assert-Hold ($null -eq $Receipt.observations[$name]) "Unavailable observation $name is not null"
        } else {
            $actual = $Receipt.observations[$name]
            Assert-Hold ($null -ne $actual -and $actual.GetType() -eq $Expected[$name].GetType() -and $actual -ceq $Expected[$name]) "Wrong observation $name"
        }
    }
}

$good = [ordered]@{
    state = 'Disabled'; enabled = $false; instances = [int]0; lastTaskResult = [uint32]0
    externalApproval = 'absent'; legacyApproval = 'absent'; runsLog = 'absent'
    claimsLog = 'absent'; runLock = 'absent'; versions = [int]0
    pending = [int]0; restoreTests = [int]0
}
$drift = @{
    state = 'Running'; enabled = $true; instances = [int]1; lastTaskResult = [uint32]1
    externalApproval = 'present'; legacyApproval = 'present'; runsLog = 'present'
    claimsLog = 'present'; runLock = 'present'; versions = [int]1
    pending = [int]1; restoreTests = [int]1
}
$cases = @(@{ phase = 'Before'; kind = 'clean'; field = '' })
foreach ($phase in 'Before','After') {
    foreach ($field in $good.Keys) {
        foreach ($kind in 'drift','unknown') {
            $cases += @{ phase = $phase; kind = $kind; field = $field }
        }
    }
}
$cases += @{ phase = 'After'; kind = 'stable-nonzero'; field = 'lastTaskResult' }
foreach ($phase in 'Before','After') {
    foreach ($kind in 'null','missing') { $cases += @{ phase = $phase; kind = $kind; field = 'lastTaskResult' } }
}
foreach ($kind in 'before-missing','before-refused') {
    $cases += @{ phase = 'After'; kind = $kind; field = '' }
}
foreach ($case in $cases) {
    $boundary = $null
    try {
        Invoke-BoundaryCase {
            param($request, $root)
            $script:holdFields = [ordered]@{}
            foreach ($name in $good.Keys) { $script:holdFields[$name] = $good[$name] }
            if ($case.kind -eq 'stable-nonzero') { $script:holdFields.lastTaskResult = [uint32]17 }
            $script:unknownField = ''
            $before = $null
            $paired = $case.phase -eq 'After' -or $case.kind -eq 'clean'
            if ($paired) {
                $before = Invoke-StageAHoldCheck -Phase Before
                Assert-HoldReceipt $before 'Before' $true $script:holdFields ''
                $saved = $before | ConvertTo-Json -Depth 10 -Compress
            }
            switch ($case.kind) {
                'drift' { $script:holdFields[$case.field] = $drift[$case.field] }
                'unknown' { $script:unknownField = $case.field }
                'null' { $script:holdFields[$case.field] = $null }
                'missing' { $script:holdFields.Remove($case.field) }
            }
            $phase = if ($paired) { 'After' } else { 'Before' }
            $inputReceipt = $before
            if ($case.kind -eq 'before-missing') { $inputReceipt = $null }
            if ($case.kind -eq 'before-refused') {
                $script:holdFields.enabled = $true
                $inputReceipt = Invoke-StageAHoldCheck -Phase Before
                Assert-Hold (!$inputReceipt.safe) 'Unsafe baseline accepted'
                $script:holdFields.enabled = $false
            }
            $receipt = Invoke-StageAHoldCheck -Phase $phase -Before $inputReceipt
            $expectedSafe = $case.kind -in 'clean','stable-nonzero' -or
                (!$paired -and $case.kind -eq 'drift' -and $case.field -eq 'lastTaskResult')
            $unknown = $script:unknownField
            if ($case.kind -in 'missing','null') {
                $unknown = $case.field
                $script:holdFields[$unknown] = $null
            }
            Assert-HoldReceipt $receipt $phase $expectedSafe $script:holdFields $unknown
            # Even a successful simulated child needs both accepted hold checks.
            $childExit = 0
            if ($paired) {
                Assert-Hold (($before.safe -and $childExit -eq 0 -and $receipt.safe) -eq $expectedSafe) 'Wrong measurement decision'
                Assert-Hold (($before | ConvertTo-Json -Depth 10 -Compress) -ceq $saved) 'Before receipt changed'
            }
        } ([ref]$boundary)
    } finally {
        Assert-BoundaryObservation $boundary
        Assert-Hold ($boundary.targets.Count -eq 0 -and $boundary.created.Count -eq 0 -and $boundary.denied -eq 0) 'Unexpected target or effect'
        Remove-Variable holdFields,unknownField -Scope Script -ErrorAction SilentlyContinue
    }
    Write-Output "PASS $($case.phase) $($case.kind) $($case.field) targets=0 effects=0"
}
Write-Output "PASS $($cases.Count) synthetic cases"
