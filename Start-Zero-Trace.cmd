@echo off
setlocal
cd /d "%~dp0"
set "PY=python"
python -c "import sys; assert sys.version_info >= (3,10)" >nul 2>&1
if errorlevel 1 set "PY=py -3"
%PY% -c "import sys; assert sys.version_info >= (3,10)" >nul 2>&1
if errorlevel 1 (
  echo Install Python 3.10 or newer from python.org and try again.
  pause
  exit /b 1
)
if exist ".venv\Scripts\python.exe" set "PY=.venv\Scripts\python.exe"
%PY% -c "import flask; from importlib.metadata import version; assert version('flask').split('.')[0]=='3'" >nul 2>&1
if not errorlevel 1 goto launch
echo Preparing a local Python environment...
if not exist ".venv\Scripts\python.exe" %PY% -m venv .venv
if not exist ".venv\Scripts\python.exe" goto problem
set "PY=.venv\Scripts\python.exe"
%PY% -m pip install -r requirements.txt
if errorlevel 1 goto problem
:launch
%PY% start.py
if errorlevel 1 goto problem
exit /b 0
:problem
echo Could not launch. Check the messages above and the setup steps in README.md.
pause
exit /b 1
