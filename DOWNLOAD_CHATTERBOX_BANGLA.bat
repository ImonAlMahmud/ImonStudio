@echo off
setlocal enabledelayedexpansion
title ImonStudio - Bangladeshi Bangla Chatterbox (888k) Downloader
color 0B
echo ============================================================
echo   ImonStudio - Bangladeshi Bangla Chatterbox (888k)
echo   Repo : EMTIAZZ/bangladeshi-bangla-tts-chatterbox-888k
echo   Files: tokenizer.json (0.5 MB) + t3_bangla_888k.safetensors (2058 MB)
echo   Note : Base s3gen.pt & ve.pt are already cached!
echo ============================================================
echo.

set "HF_HOME=%~dp0storage\hf_cache"
set "BN_DIR=%HF_HOME%\bangla_chatterbox"
if not exist "%BN_DIR%" mkdir "%BN_DIR%"

set "HF_TOK="
if exist "%HF_HOME%\token" set /p HF_TOK=<"%HF_HOME%\token"
set "AUTH_HDR="
if defined HF_TOK set "AUTH_HDR=-H "Authorization: Bearer !HF_TOK!""

echo [1/2] Downloading tokenizer.json (0.5 MB)...
curl.exe -L -C - --progress-bar !AUTH_HDR! -o "%BN_DIR%\tokenizer.json" "https://huggingface.co/EMTIAZZ/bangladeshi-bangla-tts-chatterbox-888k/resolve/main/tokenizer.json"
if errorlevel 1 (
  echo [ERROR] tokenizer.json download failed.
  pause
  exit /b 1
)

echo.
echo [2/2] Downloading t3_bangla_888k.safetensors (2058 MB)...
curl.exe -L -C - --progress-bar !AUTH_HDR! -o "%BN_DIR%\t3_bangla_888k.safetensors" "https://huggingface.co/EMTIAZZ/bangladeshi-bangla-tts-chatterbox-888k/resolve/main/t3_bangla_888k.safetensors"
if errorlevel 1 (
  echo [ERROR] t3_bangla_888k.safetensors download interrupted. Re-run this .bat to resume!
  pause
  exit /b 1
)

echo.
echo [SUCCESS] Bangladeshi Bangla Chatterbox 888k is ready in Studio!
pause
