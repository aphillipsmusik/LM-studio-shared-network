@echo off
setlocal enabledelayedexpansion

echo.
echo  =====================================================
echo   LM Studio Cloud Drive  -  Windows Client Setup
echo  =====================================================
echo.

REM ── Check for PowerShell ──────────────────────────────────────────────────
where powershell >nul 2>&1
if %errorlevel% neq 0 (
    echo  ERROR: PowerShell not found.
    pause
    exit /b 1
)

REM ── Server URL ────────────────────────────────────────────────────────────
echo  Enter the Cloud Drive server URL.
echo  Example:  https://my-server.com:8443
echo.
set /p SERVER_URL=  Server URL:

if "!SERVER_URL!"=="" (
    echo  ERROR: Server URL is required.
    pause
    exit /b 1
)

REM ── Drive letter ──────────────────────────────────────────────────────────
echo.
set DRIVE_LETTER=L
set /p DRIVE_LETTER=  Drive letter to use [L]:
if "!DRIVE_LETTER!"=="" set DRIVE_LETTER=L

echo.
echo  Mounting !DRIVE_LETTER!: from !SERVER_URL! ...
echo.

REM ── Run PowerShell mount script ───────────────────────────────────────────
powershell -ExecutionPolicy Bypass -File "%~dp0mount-drive.ps1" ^
    -ServerUrl "!SERVER_URL!" -DriveLetter "!DRIVE_LETTER!"

if %errorlevel% neq 0 (
    echo.
    echo  ERROR: Drive mapping failed. See message above.
    echo.
    pause
    exit /b 1
)

REM ── Optionally configure LM Studio ───────────────────────────────────────
echo.
echo  =====================================================
echo   Drive !DRIVE_LETTER!: is now mapped!
echo  =====================================================
echo.
echo  Would you like to configure LM Studio to use this
echo  drive automatically? (Recommended)
echo.
set CONFIGURE=y
set /p CONFIGURE=  Configure LM Studio now? [Y/n]:
if /i "!CONFIGURE!"=="n" goto :done

echo.
echo  Choose setup mode:
echo    1) Show me the path to paste into LM Studio settings  (default)
echo    2) Auto-link: replace the models folder with the cloud drive
echo.
set MODE=1
set /p MODE=  Enter choice [1]:
if "!MODE!"=="" set MODE=1

if "!MODE!"=="2" (
    powershell -ExecutionPolicy Bypass -File "%~dp0setup-lm-studio.ps1" ^
        -DriveLetter "!DRIVE_LETTER!" -SymlinkMode
) else (
    powershell -ExecutionPolicy Bypass -File "%~dp0setup-lm-studio.ps1" ^
        -DriveLetter "!DRIVE_LETTER!"
)

:done
echo.
echo  =====================================================
echo   Done!  Your LM Studio Cloud Drive is ready.
echo  =====================================================
echo.
pause
