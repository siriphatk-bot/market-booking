@echo off
title Market Stall Booking Prototype
cd /d "%~dp0"
echo Starting Market Booking Prototype on http://localhost:8080 ...
start "" http://localhost:8080
python server.py
pause
