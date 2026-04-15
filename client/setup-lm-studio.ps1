<#
.SYNOPSIS
    Configures LM Studio to use the cloud drive as its model directory.

.DESCRIPTION
    Two modes:

    Default (no -SymlinkMode):
        Prints the path to paste into LM Studio's Settings > Model Directory.

    -SymlinkMode:
        Replaces LM Studio's local model folder with a junction (symlink)
        pointing at the cloud drive.  LM Studio needs NO reconfiguration —
        it automatically uses the cloud drive as if it were local storage.
        Any existing local models are moved to a backup folder first.

.PARAMETER DriveLetter
    Drive letter the cloud drive is mapped to (default: L).

.PARAMETER SymlinkMode
    Replace the local models folder with a junction to the cloud drive.

.EXAMPLE
    .\setup-lm-studio.ps1 -DriveLetter L
    .\setup-lm-studio.ps1 -DriveLetter L -SymlinkMode
#>
param(
    [string]$DriveLetter = "L",
    [switch]$SymlinkMode
)

$DriveLetter  = $DriveLetter.TrimEnd(':').ToUpper()
$CloudDrive   = "${DriveLetter}:"
$CloudModels  = "${CloudDrive}\models"

# LM Studio default model path on Windows
$LMBaseDir    = "$env:USERPROFILE\.cache\lm-studio"
$LocalModels  = "$LMBaseDir\models"
$BackupModels = "$LMBaseDir\models_local_backup"

# ── Verify drive is mounted ───────────────────────────────────────────────────
if (!(Test-Path "${CloudDrive}\")) {
    Write-Error "Drive ${CloudDrive} is not mounted.`nRun  .\mount-drive.ps1  first."
    exit 1
}

# ── Create /models folder on the drive if absent ─────────────────────────────
if (!(Test-Path $CloudModels)) {
    New-Item -ItemType Directory -Path $CloudModels -Force | Out-Null
    Write-Host "Created  $CloudModels  on the cloud drive." -ForegroundColor Green
}

# ────────────────────────────────────────────────────────────────────────────
if ($SymlinkMode) {
    Write-Host ""
    Write-Host "=== Symlink Mode ===" -ForegroundColor Cyan
    Write-Host ""
    Write-Host "  This replaces your local LM Studio models folder with a junction"
    Write-Host "  to the cloud drive.  Existing local models will be moved to:"
    Write-Host "    $BackupModels"
    Write-Host ""

    $confirm = Read-Host "Continue? [y/N]"
    if ($confirm -notin @('y','Y')) {
        Write-Host "Cancelled." -ForegroundColor Yellow
        exit 0
    }

    if (Test-Path $LocalModels) {
        $item       = Get-Item $LocalModels -Force
        $isJunction = [bool]($item.Attributes -band [System.IO.FileAttributes]::ReparsePoint)

        if ($isJunction) {
            Write-Host "  Existing junction found — removing it..." -ForegroundColor Yellow
            Remove-Item $LocalModels -Force
        } else {
            Write-Host "  Moving local models to backup..." -ForegroundColor Yellow
            if (Test-Path $BackupModels) {
                Write-Warning "Backup already exists at $BackupModels — will not overwrite. Move or delete it first."
                exit 1
            }
            Move-Item $LocalModels $BackupModels -Force
            Write-Host "  Backed up to  $BackupModels" -ForegroundColor Green
        }
    }

    New-Item -ItemType Junction -Path $LocalModels -Target $CloudModels | Out-Null

    Write-Host ""
    Write-Host "  Junction created:" -ForegroundColor Green
    Write-Host "    $LocalModels  →  $CloudModels"
    Write-Host ""
    Write-Host "  LM Studio will now use the cloud drive automatically — no settings change needed." -ForegroundColor Green
    Write-Host ""
    Write-Host "  IMPORTANT: The junction only works while ${CloudDrive} is mounted."
    Write-Host "  Run mount-drive.ps1 (or install.bat) on each login to keep it connected."

} else {
    Write-Host ""
    Write-Host "=== Manual LM Studio Configuration ===" -ForegroundColor Cyan
    Write-Host ""
    Write-Host "  Set your model directory in LM Studio to:"
    Write-Host ""
    Write-Host "    $CloudModels" -ForegroundColor Green
    Write-Host ""
    Write-Host "  Steps:"
    Write-Host "    1. Open LM Studio"
    Write-Host "    2. Click the gear icon (Settings)"
    Write-Host "    3. Navigate to  My Models > Model Directory"
    Write-Host "    4. Click 'Change' and select:  $CloudModels"
    Write-Host ""
    Write-Host "  Tip: Re-run with -SymlinkMode to skip this step entirely."
}
