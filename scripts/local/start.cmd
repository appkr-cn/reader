@echo off
rem Reader local build - fallback launcher with a visible console (shows errors).
cd /d "%~dp0"
"%~dp0runtime\node.exe" "%~dp0launch.js"
if errorlevel 1 pause
