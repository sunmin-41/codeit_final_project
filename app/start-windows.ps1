# Bujikaeru UT app starter for Windows (PowerShell)
$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot

$node = Get-Command node -ErrorAction SilentlyContinue
if (-not $node) {
  Write-Host 'Node.js가 없습니다. https://nodejs.org 에서 LTS(24 이상)를 설치한 뒤 다시 실행하세요.'
  exit 1
}
$major = [int]((node -v).TrimStart('v').Split('.')[0])
if ($major -lt 24) {
  Write-Host "Node.js 24 이상이 필요합니다. 현재: $(node -v)"
  exit 1
}
if (-not $env:ADMIN_PASSWORD) {
  $secure = Read-Host '관리자 비밀번호를 입력하세요 (화면에 표시되지 않음)' -AsSecureString
  $env:ADMIN_PASSWORD = [Runtime.InteropServices.Marshal]::PtrToStringAuto(
    [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure))
}
$env:PORT = '3000'
$env:DATA_DIR = './data'
Write-Host '앱 실행 중: http://localhost:3000  (관리자: http://localhost:3000/admin)'
Write-Host '종료하려면 Ctrl+C를 누르세요.'
node server.mjs
