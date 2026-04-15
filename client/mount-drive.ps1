<#
.SYNOPSIS
    Maps the LM Studio Cloud Drive as a persistent Windows network drive.

.DESCRIPTION
    Connects to a WebDAV-based LM Studio Cloud Drive server and maps it as a
    drive letter that appears in Windows Explorer — just like OneDrive or a
    network share.  Works over the internet, not just the local network.

.PARAMETER ServerUrl
    Full URL of the server, e.g.  https://my-server.com:8443
    Include the port if not using the standard 443/80.

.PARAMETER DriveLetter
    Drive letter to assign.  Defaults to L (for LM Studio).

.PARAMETER Username
    Your cloud drive username.  Omit to be prompted.

.PARAMETER Password
    Your cloud drive password.  Omit to be prompted securely.

.EXAMPLE
    .\mount-drive.ps1 -ServerUrl https://192.168.1.100:8443
    .\mount-drive.ps1 -ServerUrl https://my-server.com -DriveLetter M -Username alice
#>
param(
    [Parameter(Mandatory = $true)]
    [string]$ServerUrl,

    [string]$DriveLetter = "L",

    [string]$Username,

    [string]$Password
)

$ErrorActionPreference = "Stop"

# ── Ensure WebClient service (required for WebDAV) is running ─────────────────
Write-Host "Checking WebClient service..." -ForegroundColor Cyan
$svc = Get-Service -Name WebClient -ErrorAction SilentlyContinue
if ($null -eq $svc) {
    Write-Error "WebClient service not found. Enable it via: Control Panel > Programs > Turn Windows features on/off > WebDAV"
    exit 1
}
if ($svc.Status -ne 'Running') {
    Write-Host "  Starting WebClient service..." -ForegroundColor Yellow
    Start-Service WebClient
    Start-Sleep -Seconds 2
}
Write-Host "  WebClient is running." -ForegroundColor Green

# ── Normalise inputs ──────────────────────────────────────────────────────────
$ServerUrl    = $ServerUrl.TrimEnd('/')
$DriveLetter  = $DriveLetter.TrimEnd(':').ToUpper()
$MappedPath   = "${DriveLetter}:"

# ── Prompt for credentials if not supplied ────────────────────────────────────
if (-not $Username -or -not $Password) {
    $cred     = Get-Credential -Message "Sign in to LM Studio Cloud Drive  ($ServerUrl)"
    $Username = $cred.UserName
    $Password = $cred.GetNetworkCredential().Password
}

# ── Remove any existing mapping on this drive letter ─────────────────────────
if (Test-Path "${MappedPath}\") {
    Write-Host "Removing existing mapping on ${MappedPath}..." -ForegroundColor Yellow
    net use $MappedPath /delete /yes 2>&1 | Out-Null
}

# ── Convert https://host:port  →  Windows WebDAV UNC path ────────────────────
#   HTTPS  →  \\host@SSL\DavWWWRoot             (port 443)
#          →  \\host@8443@SSL\DavWWWRoot        (custom port)
#   HTTP   →  \\host\DavWWWRoot                 (port 80)
#          →  \\host@8080\DavWWWRoot            (custom port)
$uri      = [System.Uri]$ServerUrl
$isHttps  = $uri.Scheme -eq 'https'
$hostName = $uri.Host
$port     = $uri.Port

if ($isHttps) {
    $uncPath = if ($port -eq 443) {
        "\\${hostName}@SSL\DavWWWRoot"
    } else {
        "\\${hostName}@${port}@SSL\DavWWWRoot"
    }
} else {
    $uncPath = if ($port -eq 80) {
        "\\${hostName}\DavWWWRoot"
    } else {
        "\\${hostName}@${port}\DavWWWRoot"
    }
    Write-Warning "Using plain HTTP — credentials are sent unencrypted."
    Write-Warning "You may need this registry change to allow Basic Auth over HTTP:"
    Write-Warning "  reg add HKLM\SYSTEM\CurrentControlSet\Services\WebClient\Parameters /v BasicAuthLevel /t REG_DWORD /d 2 /f"
    Write-Warning "  Then restart the WebClient service."
}

# ── Map the drive ─────────────────────────────────────────────────────────────
Write-Host ""
Write-Host "Mapping ${MappedPath}  to  $uncPath ..." -ForegroundColor Cyan

$result = net use $MappedPath $uncPath /user:$Username $Password /persistent:yes 2>&1
if ($LASTEXITCODE -ne 0) {
    Write-Error "Drive mapping failed:`n$result`n`nTroubleshooting tips:`n  - Verify the server is reachable: Test-NetConnection $hostName -Port $port`n  - If using a self-signed cert, see the README for trust instructions`n  - Check your username and password"
    exit 1
}

# ── Raise the per-file size limit so large models (>50 MB) transfer ───────────
#   Default Windows WebDAV limit is 50 MB.  Set to ~4 GB (max DWORD).
$regPath = "HKLM:\SYSTEM\CurrentControlSet\Services\WebClient\Parameters"
$current = (Get-ItemProperty -Path $regPath -Name FileSizeLimitInBytes -ErrorAction SilentlyContinue).FileSizeLimitInBytes
if ($null -eq $current -or $current -lt 0xFFFFFFFF) {
    try {
        Set-ItemProperty -Path $regPath -Name FileSizeLimitInBytes -Value 0xFFFFFFFF -Type DWord
        Write-Host "  Raised WebDAV file size limit to 4 GB." -ForegroundColor Green
        Write-Host "  (Restart WebClient service or reboot to apply: Restart-Service WebClient)" -ForegroundColor Yellow
    } catch {
        Write-Warning "Could not set FileSizeLimitInBytes — run as Administrator to allow large model transfers."
    }
}

Write-Host ""
Write-Host "  Drive ${MappedPath} mapped successfully!" -ForegroundColor Green
Write-Host ""
Write-Host "  Next steps:" -ForegroundColor Yellow
Write-Host "    • Open Windows Explorer — you'll see drive ${MappedPath} (LM Studio Cloud Drive)"
Write-Host "    • Run  .\setup-lm-studio.ps1 -DriveLetter $DriveLetter  to point LM Studio at it"
Write-Host "    • Or manually set the model directory in LM Studio to:  ${MappedPath}\"
Write-Host ""
