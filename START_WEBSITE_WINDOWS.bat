@echo off
setlocal
cd /d "%~dp0"
echo.
echo =========================================
echo   VEL TECH CAMPUS LOST ^& FOUND - LOCAL
 echo =========================================
echo.
if not exist "compose.yaml" (
  echo ERROR: compose.yaml was not found.
  echo Extract the whole ZIP before running this file.
  pause
  exit /b 1
)
where docker >nul 2>nul
if errorlevel 1 (
  echo ERROR: Docker is not installed or is not on your PATH.
  echo Install Docker Desktop, open it, and restart VS Code.
  echo See START_HERE.md for alternate setup.
  pause
  exit /b 1
)
docker info >nul 2>nul
if errorlevel 1 (
  echo ERROR: The Docker engine is not running.
  echo Start Docker Desktop before running this script.
  pause
  exit /b 1
)
echo Starting the website and local MySQL database...
docker compose up --build -d
if errorlevel 1 (
  echo.
  echo Startup failed. Details:
  docker compose ps
  echo Run: docker compose logs --tail=120 website database
  pause
  exit /b 1
)
echo.
echo The website will be available at: http://localhost:3000
echo Demo accounts: DEMO0001 / DEMO0002 / DEMOSTAFF
echo See START_HERE.md for the local demo passwords.
echo If the first load fails, check the startup logs below.
echo.
docker compose ps
echo.
echo To stop it later, open VS Code terminal and run: docker compose down
echo.
pause
