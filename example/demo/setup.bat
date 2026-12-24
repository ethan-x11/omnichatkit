@echo off
set "SCRIPT_DIR=%~dp0"
wt.exe -d "%SCRIPT_DIR:~0,-1%" cmd /k "%SCRIPT_DIR%setup_backend.bat" ; split-pane -V -d "%SCRIPT_DIR:~0,-1%" cmd /k "%SCRIPT_DIR%setup_frontend.bat"