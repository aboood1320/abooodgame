@echo off
chcp 65001 >nul
title Board Games - LAN Server
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js is not installed. Download it from https://nodejs.org then run this file again.
  pause
  exit /b 1
)
echo.
echo  Starting the local game server...
echo.
echo  IMPORTANT - read before opening the game on other devices:
echo.
echo   * This window shows two addresses:
echo       Local:  http://127.0.0.1:8790/board-games/   works ONLY on this PC
echo       LAN:    http://192.168.x.x:8790/board-games/ use THIS on phones/other PCs
echo.
echo   * The host page opens automatically on this PC and creates a room.
echo   * On every other device on the same Wi-Fi, open the LAN address shown
echo     below (never "localhost") and enter the room code.
echo   * If another device still cannot connect, allow Node.js through
echo     Windows Firewall for Private networks when Windows asks.
echo.
set "OPEN_LAN_BROWSER=1"
node board-games\server.js
pause
