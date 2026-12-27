<#
.SYNOPSIS
    Safely stops only the VoxBridge AI service processes started by .\start.ps1.

.DESCRIPTION
    Reads tmp\voxbridge-pids.json, verifies each launcher process StartTimeUtc
    to avoid PID-reuse accidents, and stops each verified launcher window and its
    child process tree. Leaves unrelated processes and the MySQL80 Windows
    service running.
#>

[CmdletBinding()]
param()

$ErrorActionPreference = "Stop"

$ProjectRoot = Split-Path -Parent $MyInvocation.MyCommand.Path
$PidFile     = Join-Path $ProjectRoot "tmp\voxbridge-pids.json"

function Write-Ok([string]$Message) {
    Write-Host "  [OK] $Message" -ForegroundColor Green
}

function Write-Skip([string]$Message) {
    Write-Host "  [SKIP] $Message" -ForegroundColor Yellow
}

function Write-Fail([string]$Message) {
    Write-Host "  [ERROR] $Message" -ForegroundColor Red
}

function Get-DescendantPids([int]$RootPid) {
    # Snapshot processes once via CIM so we walk only children of our verified launcher PID
    $allProcs = Get-CimInstance Win32_Process -ErrorAction SilentlyContinue
    if ($null -eq $allProcs) {
        return @()
    }
    $childrenByParent = @{}
    foreach ($p in $allProcs) {
        $ppid = [int]$p.ParentProcessId
        if (-not $childrenByParent.ContainsKey($ppid)) {
            $childrenByParent[$ppid] = New-Object System.Collections.Generic.List[int]
        }
        $childrenByParent[$ppid].Add([int]$p.ProcessId)
    }

    $result = New-Object System.Collections.Generic.List[int]
    $visited = New-Object System.Collections.Generic.HashSet[int]

    function Visit([int]$CurrentPid) {
        if (-not $visited.Add($CurrentPid)) {
            return
        }
        if ($childrenByParent.ContainsKey($CurrentPid)) {
            foreach ($childPid in $childrenByParent[$CurrentPid]) {
                Visit $childPid
                $result.Add($childPid)
            }
        }
    }

    Visit $RootPid
    # Returns descendants bottom-up (leaves first, deepest children before their parents)
    return $result
}

Write-Host "=================================================" -ForegroundColor Cyan
Write-Host "  VoxBridge AI - Safe Shutdown" -ForegroundColor Cyan
Write-Host "=================================================" -ForegroundColor Cyan

if (-not (Test-Path $PidFile)) {
    Write-Skip "No tracked VoxBridge AI processes found ($PidFile does not exist)."
    Write-Host "  MySQL80 and unrelated processes were left untouched." -ForegroundColor DarkGray
    exit 0
}

try {
    $raw = Get-Content -Path $PidFile -Raw -ErrorAction Stop
    $parsed = if ([string]::IsNullOrWhiteSpace($raw)) { @() } else { @($raw | ConvertFrom-Json) }
} catch {
    Write-Fail "Could not read PID tracking file ($PidFile): $($_.Exception.Message)"
    exit 1
}

if ($parsed.Count -eq 0) {
    Remove-Item -Path $PidFile -Force -ErrorAction SilentlyContinue
    Write-Skip "No tracked VoxBridge AI processes were listed."
    Write-Host "  MySQL80 and unrelated processes were left untouched." -ForegroundColor DarkGray
    exit 0
}

$remaining = @()
foreach ($entry in $parsed) {
    $name = if ($entry.name) { $entry.name } else { "Service (port $($entry.port))" }
    $procId = [int]$entry.pid

    $launcher = Get-Process -Id $procId -ErrorAction SilentlyContinue
    if ($null -eq $launcher) {
        Write-Skip "$name (PID $procId) is already stopped."
        continue
    }

    # Verify StartTimeUtc to guard against Windows PID reuse
    $verified = $false
    try {
        if (-not [string]::IsNullOrWhiteSpace($entry.startTimeUtc)) {
            $actualUtc = $launcher.StartTime.ToUniversalTime()
            $savedUtc  = [DateTime]::Parse($entry.startTimeUtc).ToUniversalTime()
            if ([Math]::Abs(($actualUtc - $savedUtc).TotalSeconds) -le 2) {
                $verified = $true
            }
        }
    } catch {
        $verified = $false
    }

    if (-not $verified) {
        Write-Skip "$name (PID $procId) start time does not match; skipping to avoid stopping an unrelated process."
        continue
    }

    try {
        $descendants = @(Get-DescendantPids -RootPid $procId)
        foreach ($childPid in $descendants) {
            Stop-Process -Id $childPid -Force -ErrorAction SilentlyContinue
        }
        Stop-Process -Id $procId -Force -ErrorAction SilentlyContinue
        Write-Ok "Stopped $name (window PID $procId and $($descendants.Count) child process(es))."
    } catch {
        Write-Fail "Failed to stop $name (PID $procId): $($_.Exception.Message)"
        $remaining += $entry
    }
}

if ($remaining.Count -eq 0) {
    Remove-Item -Path $PidFile -Force -ErrorAction SilentlyContinue
    Write-Host ""
    Write-Ok "VoxBridge AI shutdown complete. MySQL80 remains running."
} else {
    $json = ConvertTo-Json -InputObject @($remaining) -Depth 4
    Set-Content -Path $PidFile -Value $json -Encoding UTF8
    Write-Host ""
    Write-Fail "$($remaining.Count) process group(s) could not be stopped. Re-run .\stop.ps1 or close those windows manually."
    exit 1
}
Write-Host "=================================================" -ForegroundColor Cyan
