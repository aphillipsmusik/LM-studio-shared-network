<#
.SYNOPSIS
    Unmounts the LM Studio Cloud Drive.

.PARAMETER DriveLetter
    Drive letter to remove (default: L).
#>
param(
    [string]$DriveLetter = "L"
)

$DriveLetter = $DriveLetter.TrimEnd(':').ToUpper()
$MappedPath  = "${DriveLetter}:"

if (!(Test-Path "${MappedPath}\")) {
    Write-Host "Drive ${MappedPath} is not currently mapped." -ForegroundColor Yellow
    exit 0
}

Write-Host "Unmounting ${MappedPath}..." -ForegroundColor Cyan
net use $MappedPath /delete /yes

if ($LASTEXITCODE -eq 0) {
    Write-Host "  Drive ${MappedPath} unmounted." -ForegroundColor Green
} else {
    Write-Error "Failed to unmount ${MappedPath}. Try running as Administrator."
}
