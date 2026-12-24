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
    echo [ERROR] yarn not found in PATH. Install Node.js 22+ and Yarn Classic and re-run this script.
    exit /b 1
)

pushd "%FRONTEND_DIR%"
echo [INFO] Installing frontend dependencies...
call yarn install --frozen-lockfile
set "YARN_EXIT=%ERRORLEVEL%"

if "%YARN_EXIT%"=="0" (
    echo [SUCCESS] Frontend setup complete.
) else (
    echo [ERROR] Frontend setup failed with exit code %YARN_EXIT%.
)

popd
exit /b %YARN_EXIT%
