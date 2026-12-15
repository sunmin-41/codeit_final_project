#!/bin/bash
# Bujikaeru UT app starter for macOS (double-click to run)
cd "$(dirname "$0")" || exit 1

if ! command -v node >/dev/null 2>&1; then
  echo "Node.js가 없습니다. https://nodejs.org 에서 LTS(24 이상)를 설치한 뒤 다시 실행하세요."
  read -r -p "Enter를 누르면 닫힙니다."
  exit 1
fi
major="$(node -v | sed 's/^v//; s/\..*//')"
if [ "$major" -lt 24 ]; then
  echo "Node.js 24 이상이 필요합니다. 현재: $(node -v)"
  read -r -p "Enter를 누르면 닫힙니다."
  exit 1
fi
if [ -z "$ADMIN_PASSWORD" ]; then
  read -r -s -p "관리자 비밀번호를 입력하세요 (화면에 표시되지 않음): " ADMIN_PASSWORD
  echo
  export ADMIN_PASSWORD
fi
export PORT=3000
export DATA_DIR=./data
echo "앱 실행 중: http://localhost:3000  (관리자: http://localhost:3000/admin)"
echo "종료하려면 Ctrl+C를 누르세요."
exec node server.mjs
