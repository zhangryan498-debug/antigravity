# A06. Read-only adapters for the fixed task and hold paths. Pins.ps1 supplies
# the fixed-volume and non-redirected ancestry check at the package entry.
function Read-StageAHoldField([string]$Name) {
    $ErrorActionPreference = 'Stop'
    $taskName = 'OpenMausBot-MemoryBackup'
    switch ($Name) {
        { $_ -in 'state','enabled' } {
            $tasks = @(ScheduledTasks\Get-ScheduledTask -TaskPath '\' -TaskName $taskName -ErrorAction Stop)
            if ($tasks.Count -ne 1 -or $tasks[0].TaskPath -cne '\' -or $tasks[0].TaskName -cne $taskName) {
                throw 'Task identity unavailable'
            }
            if ($Name -ceq 'state') { return [string]$tasks[0].State }
            return $tasks[0].Settings.Enabled
        }
        'instances' {
            $service = [Activator]::CreateInstance([type]::GetTypeFromProgID('Schedule.Service'))
            $service.Connect()
            $task = $service.GetFolder('\').GetTask($taskName)
            $instances = $task.GetInstances(0)
            if ($null -eq $instances) { throw 'Task instances unavailable' }
            return $instances.Count
        }
        'lastTaskResult' {
            $info = @(ScheduledTasks\Get-ScheduledTaskInfo -TaskPath '\' -TaskName $taskName -ErrorAction Stop)
            if ($info.Count -ne 1) { throw 'Task result unavailable' }
            return $info[0].LastTaskResult
        }
    }
    $parent = 'D:\omb-memory-backup'
    $leaf = switch ($Name) {
        'externalApproval' { $parent = 'C:\Program Files'; 'OpenMausBot-WS3-Approval' }
        'legacyApproval' { 'approval' }
        'runsLog' { 'runs.log' }
        'claimsLog' { 'claims.log' }
        'runLock' { 'run.lock' }
        'versions' { 'versions' }
        'pending' { 'pending' }
        'restoreTests' { 'restore-tests' }
        default { throw 'Unknown hold field' }
    }
    if ($Name -in 'versions','pending','restoreTests') {
        $directory = [IO.Path]::Combine($parent, $leaf)
        Assert-StageALocalDirectory $directory
        # A single entry proves non-empty. Do not retain entry names.
        foreach ($entry in [IO.Directory]::EnumerateFileSystemEntries($directory)) { return 1 }
        return 0
    }
    Assert-StageALocalDirectory $parent
    foreach ($entry in [IO.Directory]::EnumerateFileSystemEntries($parent, $leaf)) { return 'present' }
    return 'absent'
}

function Test-StageAHoldField([string]$Name, $Value) {
    switch ($Name) {
        'state' { return ($Value -is [string] -and $Value -ceq 'Disabled') }
        'enabled' { return ($Value -is [bool] -and !$Value) }
        'lastTaskResult' { return ($Value -is [uint32] -or $Value -is [int]) }
        { $_ -in 'instances','versions','pending','restoreTests' } {
            return (($Value -is [int] -or $Value -is [uint32]) -and $Value -eq 0)
        }
        default { return ($Value -is [string] -and $Value -ceq 'absent') }
    }
}

function Invoke-StageAHoldCheck {
    param([Parameter(Mandatory)][ValidateSet('Before','After')][string]$Phase, $Before)
    $after = $Phase -eq 'After'
    $baseline = $after -and $Before -is [System.Collections.IDictionary] -and
        $Before.phase -ceq 'Before' -and $Before.safe -is [bool] -and $Before.safe -and
        $Before.observations -is [System.Collections.IDictionary]
    $safe = !$after -or $baseline
    $observations = [ordered]@{}
    foreach ($name in 'state','enabled','instances','lastTaskResult','externalApproval','legacyApproval',
        'versions','pending','restoreTests','runsLog','claimsLog','runLock') {
        try { $value = Read-StageAHoldField $name } catch { $value = $null }
        $observations[$name] = $value
        if (!(Test-StageAHoldField $name $value)) { $safe = $false }
        if ($baseline) {
            $previous = $Before.observations[$name]
            if (!(Test-StageAHoldField $name $previous) -or $previous -cne $value) { $safe = $false }
        }
    }
    $containment = if ($safe) { 'hold-verified' } else { 'unsafe/unverified' }
    return @{ phase = $Phase; safe = $safe; containment = $containment; observations = $observations }
}
