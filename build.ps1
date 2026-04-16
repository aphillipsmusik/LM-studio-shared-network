<#
.SYNOPSIS
    Builds the LM Studio Cloud Drive Windows EXE.

.DESCRIPTION
    Requires the .NET 8 SDK: https://dotnet.microsoft.com/download
    Produces a single self-contained EXE in the dist/ folder.
    No .NET runtime installation required on end-user machines.

.EXAMPLE
    .\build.ps1
    .\build.ps1 -Configuration Debug
#>
param(
    [ValidateSet("Release","Debug")]
    [string]$Configuration = "Release"
)

$ErrorActionPreference = "Stop"
$project = Join-Path $PSScriptRoot "client-app\LMStudioCloudDrive.csproj"
$outDir  = Join-Path $PSScriptRoot "dist"

# ── Check .NET SDK ────────────────────────────────────────────────────────────
if (-not (Get-Command dotnet -ErrorAction SilentlyContinue)) {
    Write-Error ".NET SDK not found.`nDownload it from https://dotnet.microsoft.com/download (SDK, not Runtime)"
    exit 1
}

$sdkVersion = dotnet --version
Write-Host "Using .NET SDK $sdkVersion" -ForegroundColor Cyan

# ── Build ─────────────────────────────────────────────────────────────────────
Write-Host ""
Write-Host "Building $Configuration EXE..." -ForegroundColor Cyan

dotnet publish $project `
    --configuration $Configuration `
    --runtime win-x64 `
    --self-contained true `
    -p:PublishSingleFile=true `
    -p:IncludeNativeLibrariesForSelfExtract=true `
    --output $outDir

if ($LASTEXITCODE -ne 0) {
    Write-Error "Build failed (exit code $LASTEXITCODE)"
    exit 1
}

$exe = Join-Path $outDir "LMStudioCloudDrive.exe"
if (Test-Path $exe) {
    $size = [math]::Round((Get-Item $exe).Length / 1MB, 1)
    Write-Host ""
    Write-Host "  Build successful!" -ForegroundColor Green
    Write-Host "  Output : $exe"
    Write-Host "  Size   : ${size} MB"
    Write-Host ""
    Write-Host "  Distribute  dist\LMStudioCloudDrive.exe  to your Windows users."
    Write-Host "  Double-click to run (will prompt for UAC elevation on first launch)."
} else {
    Write-Error "EXE not found at expected path: $exe"
    exit 1
}
