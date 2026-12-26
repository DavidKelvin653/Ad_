@echo off
title AI Commercial Studio
if not exist "%~dp0files\runtime\node.exe" (
  echo.
  echo   Please unpack the whole zip first: right-click it and choose "Extract All".
  echo.
  pause
  exit /b 1
)
"%~dp0files\runtime\node.exe" --no-warnings "%~dp0files\desktop\start.mjs"
if errorlevel 1 pause
