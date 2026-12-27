<#
.SYNOPSIS
    Starts VoxBridge AI locally in separate PowerShell log windows.

.DESCRIPTION
    1. Ensures MySQL80 Windows service is running (does not stop it on shutdown).
    2. Starts the Python Flask translation/OCR service (127.0.0.1:5001) if not running.
    3. Starts the Spring Boot backend (localhost:8080) if not running.
       Prompts securely for MySQL credentials only when needed and generates
       a temporary CSPRNG JWT_SECRET if one is not already configured.
       Secrets are inherited in memory and never written to disk or command lines.
    4. Starts the static frontend server (127.0.0.1:5500) if not running.
    5. Checks readiness of each service and opens http://127.0.0.1:5500.
    6. Records only the launcher PIDs started by this script in tmp\voxbridge-pids.json
       so .\stop.ps1 stops only those processes.
#>

[CmdletBinding()]
param()

$ErrorActionPreference = "Stop"

# --- Project Paths & Ports ---
$ProjectRoot = Split-Path -Parent $MyInvocation.MyCommand.Path
$FlaskScript = Join-Path $ProjectRoot "translation-service\app.py"
$BackendPom  = Join-Path $ProjectRoot "backend\pom.xml"
$FrontendDir = Join-Path $ProjectRoot "frontend"
$RuntimeDir  = Join-Path $ProjectRoot "tmp"
$PidFile     = Join-Path $RuntimeDir "voxbridge-pids.json"

$MySqlServiceName = "MySQL80"
$FlaskHost = "127.0.0.1"
$FlaskPort = 5001
$FlaskUrl  = "http://${FlaskHost}:${FlaskPort}/health"

$BackendPort = 8080
$BackendUrl  = "http://localhost:${BackendPort}/api/health"

$FrontendHost = "127.0.0.1"
$FrontendPort = 5500
$FrontendUrl  = "http://${FrontendHost}:${FrontendPort}"

# --- Helper Functions ---
function Write-Step([string]$Message) {
    Write-Host "`n==> $Message" -ForegroundColor Cyan
}

function Write-Ok([string]$Message) {
    Write-Host "  [OK] $Message" -ForegroundColor Green
}

function Write-Skip([string]$Message) {
    Write-Host "  [SKIP] $Message" -ForegroundColor Yellow
}

function Write-Warn([string]$Message) {
    Write-Host "  [WARN] $Message" -ForegroundColor Yellow
}

function Write-Fail([string]$Message) {
    Write-Host "  [ERROR] $Message" -ForegroundColor Red
}

function Escape-PsSingleQuote([string]$Value) {
    return $Value.Replace("'", "''")
}

function Test-PortListening([string]$TargetHost, [int]$Port) {
    $client = New-Object System.Net.Sockets.TcpClient
    try {
        $async = $client.BeginConnect($TargetHost, $Port, $null, $null)
        if ($async.AsyncWaitHandle.WaitOne(400, $false)) {
            $client.EndConnect($async)
            return $true
        }
        return $false
    } catch {
        return $false
    } finally {
        $client.Close()
    }
}

function Test-HttpOk([string]$Url, [int]$TimeoutSec = 3) {
    try {
        $response = Invoke-WebRequest -UseBasicParsing -Uri $Url -TimeoutSec $TimeoutSec -ErrorAction Stop
        return ($response.StatusCode -ge 200 -and $response.StatusCode -lt 300)
    } catch {
        return $false
    }
}

function Load-TrackedEntries {
    if (-not (Test-Path $PidFile)) {
        return @()
    }
    try {
        $raw = Get-Content -Path $PidFile -Raw -ErrorAction Stop
        if ([string]::IsNullOrWhiteSpace($raw)) {
            return @()
        }
        $parsed = $raw | ConvertFrom-Json
        if ($null -eq $parsed) {
            return @()
        }
        $items = @($parsed)
        # Keep only entries whose tracked process is still alive with matching StartTimeUtc
        $alive = @()
        foreach ($entry in $items) {
            if ($null -eq $entry.pid -or [string]::IsNullOrWhiteSpace($entry.startTimeUtc)) {
                continue
            }
            $proc = Get-Process -Id ([int]$entry.pid) -ErrorAction SilentlyContinue
            if ($null -eq $proc) {
                continue
            }
            try {
                $actualUtc = $proc.StartTime.ToUniversalTime()
                $savedUtc  = [DateTime]::Parse($entry.startTimeUtc).ToUniversalTime()
                if ([Math]::Abs(($actualUtc - $savedUtc).TotalSeconds) -le 2) {
                    $alive += $entry
                }
            } catch {
                continue
            }
        }
        return $alive
    } catch {
        return @()
    }
}

function Save-TrackedEntries([array]$Entries) {
    if (-not (Test-Path $RuntimeDir)) {
        New-Item -ItemType Directory -Path $RuntimeDir -Force | Out-Null
    }
    $json = ConvertTo-Json -InputObject @($Entries) -Depth 4
    Set-Content -Path $PidFile -Value $json -Encoding UTF8
}

function New-RandomJwtSecret {
    $bytes = New-Object byte[] 32
    $rng = [System.Security.Cryptography.RandomNumberGenerator]::Create()
    try {
        $rng.GetBytes($bytes)
        return [Convert]::ToBase64String($bytes)
    } finally {
        $rng.Dispose()
        [Array]::Clear($bytes, 0, $bytes.Length)
    }
}

function Wait-ForService {
    param(
        [string]$Name,
        [string]$Url,
        [int]$TimeoutSeconds,
        [System.Diagnostics.Process]$LauncherProcess
    )
    $deadline = (Get-Date).AddSeconds($TimeoutSeconds)
    Write-Host "  Waiting for $Name to become ready (up to ${TimeoutSeconds}s)..." -NoNewline
    while ((Get-Date) -lt $deadline) {
        if ($null -ne $LauncherProcess -and $LauncherProcess.HasExited) {
            Write-Host ""
            Write-Fail "$Name window exited early (exit code $($LauncherProcess.ExitCode)). Check its logs if still open."
            return $false
        }
        if (Test-HttpOk -Url $Url -TimeoutSec 3) {
            Write-Host ""
            return $true
        }
        Start-Sleep -Seconds 2
        Write-Host "." -NoNewline
    }
    Write-Host ""
    return $false
}

function Start-ServiceWindow([string]$Name, [int]$Port, [string]$CommandText) {
    $proc = Start-Process -FilePath "powershell.exe" `
        -ArgumentList @("-NoExit", "-ExecutionPolicy", "Bypass", "-Command", $CommandText) `
        -WorkingDirectory $ProjectRoot `
        -PassThru

    # Give Windows a brief moment to populate StartTime safely
    Start-Sleep -Milliseconds 150
    $proc.Refresh()
    $startUtc = (Get-Process -Id $proc.Id -ErrorAction Stop).StartTime.ToUniversalTime().ToString("o")

    return [PSCustomObject]@{
        name         = $Name
        pid          = $proc.Id
        port         = $Port
        startTimeUtc = $startUtc
        process      = $proc
    }
}

# --- Main Startup Flow ---
Write-Host "=================================================" -ForegroundColor Cyan
Write-Host "  VoxBridge AI - Local Startup" -ForegroundColor Cyan
Write-Host "=================================================" -ForegroundColor Cyan

# Validate required project files exist
foreach ($required in @($FlaskScript, $BackendPom, $FrontendDir)) {
    if (-not (Test-Path $required)) {
        Write-Fail "Required project path not found: $required"
        exit 1
    }
}

# Preserve still-running entries from an earlier start.ps1 run
$tracked = @(Load-TrackedEntries)
$newEntries = @()
$failed = $false

# 1. Verify / Start MySQL80 Service
Write-Step "Checking MySQL service ($MySqlServiceName)"
$mysqlSvc = Get-Service -Name $MySqlServiceName -ErrorAction SilentlyContinue
if ($null -eq $mysqlSvc) {
    Write-Fail "Windows service '$MySqlServiceName' was not found. Confirm MySQL Server 8 is installed."
    exit 1
}
if ($mysqlSvc.Status -eq "Running") {
    Write-Ok "$MySqlServiceName is already running."
} else {
    Write-Host "  Starting $MySqlServiceName..."
    try {
        Start-Service -Name $MySqlServiceName -ErrorAction Stop
        $mysqlSvc.WaitForStatus("Running", [TimeSpan]::FromSeconds(20))
        Write-Ok "$MySqlServiceName started."
    } catch {
        Write-Fail "Could not start '$MySqlServiceName': $($_.Exception.Message)"
        Write-Host "  Tip: Start '$MySqlServiceName' from an Administrator PowerShell (Start-Service MySQL80) or services.msc, then re-run .\start.ps1." -ForegroundColor Yellow
        exit 1
    }
}

# 2. Start Python Flask Translation & OCR Service (port 5001)
Write-Step "Checking Flask translation & OCR service (port $FlaskPort)"
if (Test-HttpOk -Url $FlaskUrl -TimeoutSec 3) {
    Write-Skip "Flask service is already running and healthy on http://${FlaskHost}:${FlaskPort}"
} elseif (Test-PortListening -TargetHost $FlaskHost -Port $FlaskPort) {
    Write-Fail "Port $FlaskPort is already in use, but $FlaskUrl did not return HTTP 200."
    Write-Host "  Check whether Flask is still loading the NLLB-200 model, or free port $FlaskPort before retrying." -ForegroundColor Yellow
    $failed = $true
} else {
    $pythonCmd = Get-Command python -ErrorAction SilentlyContinue
    if ($null -eq $pythonCmd) {
        Write-Fail "'python' was not found on PATH. Install Python 3.12 or add it to PATH."
        $failed = $true
    } else {
        # Preserve existing env var; default to local cache so the 2.3 GB model is never re-downloaded
        if ([string]::IsNullOrWhiteSpace($env:HF_LOCAL_FILES_ONLY)) {
            $env:HF_LOCAL_FILES_ONLY = "true"
        }
        $escRoot = Escape-PsSingleQuote $ProjectRoot
        $escFlask = Escape-PsSingleQuote $FlaskScript
        $flaskCmd = "`$Host.UI.RawUI.WindowTitle = 'VoxBridge AI - Flask (5001)'; Set-Location -LiteralPath '$escRoot'; Write-Host 'Starting VoxBridge AI Flask Translation & OCR Service...' -ForegroundColor Cyan; & python '$escFlask'"

        $flaskEntry = Start-ServiceWindow -Name "Flask Translation & OCR" -Port $FlaskPort -CommandText $flaskCmd
        $newEntries += $flaskEntry

        if (Wait-ForService -Name "Flask service (NLLB-200 model load)" -Url $FlaskUrl -TimeoutSeconds 120 -LauncherProcess $flaskEntry.process) {
            Write-Ok "Flask service is ready on http://${FlaskHost}:${FlaskPort}"
        } else {
            Write-Fail "Flask service did not become ready at $FlaskUrl within 120 seconds. Check the 'VoxBridge AI - Flask (5001)' window."
            $failed = $true
        }
    }
}

# 3. Start Spring Boot Backend (port 8080)
Write-Step "Checking Spring Boot backend (port $BackendPort)"
$originalDbPassword = $env:DB_PASSWORD
$originalJwtSecret  = $env:JWT_SECRET
$setTempDbPassword  = $false
$setTempJwtSecret   = $false

if (Test-HttpOk -Url $BackendUrl -TimeoutSec 3) {
    Write-Skip "Spring Boot backend is already running and healthy on http://localhost:${BackendPort}"
} elseif (Test-PortListening -TargetHost "127.0.0.1" -Port $BackendPort) {
    Write-Fail "Port $BackendPort is already in use, but $BackendUrl did not return HTTP 200."
    Write-Host "  Stop the conflicting process or wait for the backend to finish starting." -ForegroundColor Yellow
    $failed = $true
} else {
    $mvnCmd = Get-Command mvn -ErrorAction SilentlyContinue
    $javaCmd = Get-Command java -ErrorAction SilentlyContinue
    if ($null -eq $mvnCmd -or $null -eq $javaCmd) {
        Write-Fail "'java' and/or 'mvn' were not found on PATH. Ensure Java 21 and Maven 3.8+ are installed and on PATH."
        $failed = $true
    } else {
        # Prompt only for missing DB credentials; preserve any already-set environment variables
        if ([string]::IsNullOrWhiteSpace($env:DB_URL)) {
            $env:DB_URL = "jdbc:mysql://localhost:3306/voxbridge_db?useUnicode=true&characterEncoding=UTF-8&serverTimezone=UTC"
        }
        if ([string]::IsNullOrWhiteSpace($env:DB_USERNAME)) {
            $inputUser = Read-Host "  Enter MySQL username (press Enter for 'root')"
            if ([string]::IsNullOrWhiteSpace($inputUser)) {
                $env:DB_USERNAME = "root"
            } else {
                $env:DB_USERNAME = $inputUser.Trim()
            }
        }
        if ([string]::IsNullOrWhiteSpace($env:DB_PASSWORD)) {
            $securePwd = Read-Host "  Enter MySQL password for '$($env:DB_USERNAME)'" -AsSecureString
            $bstr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($securePwd)
            try {
                $env:DB_PASSWORD = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($bstr)
                $setTempDbPassword = $true
            } finally {
                [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr)
                if ($null -ne $securePwd) { $securePwd.Dispose() }
            }
        }
        if ([string]::IsNullOrWhiteSpace($env:JWT_SECRET) -or $env:JWT_SECRET.Length -lt 32) {
            if (-not [string]::IsNullOrWhiteSpace($env:JWT_SECRET) -and $env:JWT_SECRET.Length -lt 32) {
                Write-Warn "Existing JWT_SECRET is shorter than 32 characters; generating a temporary secure secret for this session."
            } else {
                Write-Host "  Generated temporary secure JWT_SECRET for this session (not saved to disk)." -ForegroundColor DarkGray
            }
            $env:JWT_SECRET = New-RandomJwtSecret
            $setTempJwtSecret = $true
        }
        if ([string]::IsNullOrWhiteSpace($env:MAVEN_OPTS)) {
            $env:MAVEN_OPTS = "-Xmx512m"
        }

        try {
            $escRoot = Escape-PsSingleQuote $ProjectRoot
            $escPom  = Escape-PsSingleQuote $BackendPom
            # Child PowerShell inherits DB_URL, DB_USERNAME, DB_PASSWORD, JWT_SECRET, MAVEN_OPTS directly in memory
            $backendCmd = "`$Host.UI.RawUI.WindowTitle = 'VoxBridge AI - Backend (8080)'; Set-Location -LiteralPath '$escRoot'; Write-Host 'Starting VoxBridge AI Spring Boot Backend...' -ForegroundColor Cyan; & mvn -f '$escPom' spring-boot:run"

            $backendEntry = Start-ServiceWindow -Name "Spring Boot Backend" -Port $BackendPort -CommandText $backendCmd
            $newEntries += $backendEntry
        } finally {
            # Clear temporary secrets from this parent shell immediately after launching the child process
            if ($setTempDbPassword) {
                $env:DB_PASSWORD = $originalDbPassword
            }
            if ($setTempJwtSecret) {
                $env:JWT_SECRET = $originalJwtSecret
            }
        }

        if (Wait-ForService -Name "Spring Boot backend" -Url $BackendUrl -TimeoutSeconds 90 -LauncherProcess $backendEntry.process) {
            Write-Ok "Spring Boot backend is ready on http://localhost:${BackendPort}"
        } else {
            Write-Fail "Spring Boot backend did not become ready at $BackendUrl within 90 seconds. Check the 'VoxBridge AI - Backend (8080)' window for database or startup errors."
            $failed = $true
        }
    }
}

# 4. Start Frontend HTTP Server (port 5500)
Write-Step "Checking Frontend web server (port $FrontendPort)"
if (Test-HttpOk -Url $FrontendUrl -TimeoutSec 3) {
    Write-Skip "Frontend server is already running on $FrontendUrl"
} elseif (Test-PortListening -TargetHost $FrontendHost -Port $FrontendPort) {
    Write-Fail "Port $FrontendPort is already in use, but $FrontendUrl did not return HTTP 200."
    $failed = $true
} else {
    $pythonCmd = Get-Command python -ErrorAction SilentlyContinue
    if ($null -eq $pythonCmd) {
        Write-Fail "'python' was not found on PATH. Cannot start the frontend static server."
        $failed = $true
    } else {
        $escRoot = Escape-PsSingleQuote $ProjectRoot
        $escFe   = Escape-PsSingleQuote $FrontendDir
        $feCmd = "`$Host.UI.RawUI.WindowTitle = 'VoxBridge AI - Frontend (5500)'; Set-Location -LiteralPath '$escRoot'; Write-Host 'Starting VoxBridge AI Frontend on http://${FrontendHost}:${FrontendPort} ...' -ForegroundColor Cyan; & python -m http.server $FrontendPort --bind $FrontendHost --directory '$escFe'"

        $feEntry = Start-ServiceWindow -Name "Frontend Web Server" -Port $FrontendPort -CommandText $feCmd
        $newEntries += $feEntry

        if (Wait-ForService -Name "Frontend server" -Url $FrontendUrl -TimeoutSeconds 15 -LauncherProcess $feEntry.process) {
            Write-Ok "Frontend server is ready on $FrontendUrl"
        } else {
            Write-Fail "Frontend server did not become ready at $FrontendUrl within 15 seconds. Check the 'VoxBridge AI - Frontend (5500)' window."
            $failed = $true
        }
    }
}

# Save PID metadata (no secrets, no passwords, no JWTs) so .\stop.ps1 stops only our launched windows
$allToSave = @()
foreach ($entry in ($tracked + $newEntries)) {
    $allToSave += [PSCustomObject]@{
        name         = $entry.name
        pid          = $entry.pid
        port         = $entry.port
        startTimeUtc = $entry.startTimeUtc
    }
}
if ($allToSave.Count -gt 0) {
    Save-TrackedEntries -Entries $allToSave
}

# Final Summary & Browser Launch
Write-Host ""
Write-Host "=================================================" -ForegroundColor Cyan
if (-not $failed) {
    Write-Ok "All VoxBridge AI services are running!"
    Write-Host "  Frontend : $FrontendUrl"
    Write-Host "  Backend  : http://localhost:${BackendPort}/api"
    Write-Host "  Flask AI : http://${FlaskHost}:${FlaskPort} (internal)"
    Write-Host "  MySQL    : $MySqlServiceName (Running)"
    Write-Host ""
    Write-Host "  To stop later, run: .\stop.ps1" -ForegroundColor DarkGray
    Write-Host "=================================================" -ForegroundColor Cyan
    Start-Process $FrontendUrl | Out-Null
} else {
    Write-Fail "One or more services failed to start. Review the error messages above and the opened log windows."
    Write-Host "  Run .\stop.ps1 to stop any windows started by this script." -ForegroundColor Yellow
    Write-Host "=================================================" -ForegroundColor Cyan
    exit 1
}
