@echo off
set "SCRIPT_DIR=%~dp0"
wt.exe -d "%SCRIPT_DIR:~0,-1%" cmd /k "%SCRIPT_DIR%run_backend_dev.bat" ; split-pane -V -d "%SCRIPT_DIR:~0,-1%" cmd /k "%SCRIPT_DIR%run_frontend_dev.bat"