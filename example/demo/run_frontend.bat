@echo off
setlocal

set "SCRIPT_DIR=%~dp0"
set "FRONTEND_DIR=%SCRIPT_DIR%frontend"

if not exist "%FRONTEND_DIR%" (
    echo [ERROR] Frontend directory not found at "%FRONTEND_DIR%".
    exit /b 1
)

where yarn >nul 2>&1
if errorlevel 1 (
    echo [ERROR] yarn not found in PATH. Install Node.js and rerun setup_frontend.bat.
    exit /b 1
)

if not exist "%FRONTEND_DIR%\node_modules" (
    echo [WARN] node_modules not found. Run setup_frontend.bat to install dependencies.
)

pushd "%FRONTEND_DIR%"
echo [INFO] Building frontend...
call yarn run build
if errorlevel 1 (
    echo [ERROR] Build failed.
    set "FRONTEND_EXIT=1"
    popd
    exit /b 1
)

echo [INFO] Starting frontend...
set "OMNI_LOCAL=1"
call yarn start --hostname 127.0.0.1
set "FRONTEND_EXIT=%ERRORLEVEL%"
popd
exit /b %FRONTEND_EXIT%
