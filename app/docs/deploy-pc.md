# 내 PC로 무료 공개하기 (Tailscale Funnel)

PC에서 앱을 실행하고 Tailscale Funnel로 HTTPS 공개 주소를 만드는 방법입니다.
비용 0원, 카드 불필요. UT 세션 동안 PC가 켜져 있어야 합니다.

## 준비물

- Node.js 24 이상 (https://nodejs.org LTS)
- Tailscale 계정 (무료, https://tailscale.com) 과 PC용 앱
- 이 패키지의 `app` 폴더

## 1. 앱 실행

Windows (PowerShell, app 폴더에서):

```powershell
powershell -ExecutionPolicy Bypass -File .\start-windows.ps1
```

macOS: `start-mac.command`를 더블클릭합니다. 보안 경고가 나오면
우클릭 → 열기를 선택하세요.

실행 스크립트가 관리자 비밀번호를 물어봅니다. 충분히 긴 문자열로 정하세요.
브라우저에서 http://localhost:3000 이 열리고, 관리자 화면은
http://localhost:3000/admin 입니다. 이 창은 세션 동안 닫지 마세요.

## 2. 공개 주소 켜기

Tailscale 앱에 로그인한 상태에서 새 터미널을 열고:

```bash
tailscale funnel --bg 3000
tailscale funnel status
```

처음 실행하면 브라우저에서 Funnel 허용을 묻는 페이지가 열릴 수 있습니다.
허용하면 `https://<PC이름>.<테일넷>.ts.net` 주소가 표시됩니다.
이 주소가 참가자 링크의 앞부분이 됩니다.

관리자 화면에서 세션을 만들면 참가자 경로가 표시됩니다. 최종 링크는
`https://<PC이름>.<테일넷>.ts.net` + 참가자 경로입니다.
관리자 화면 자체도 이 주소의 `/admin`으로 접속할 수 있습니다.

## 3. 확인

1. 휴대폰(모바일 데이터)에서 공개 주소 접속
2. `/admin` 로그인 → 테스트 세션 생성 → 참가자 링크 접속
3. 한국어/일본어 전환, 대행 반영 확인
4. 테스트 세션 비활성화

## 4. 세션 운영

- 세션 중 PC 절전·화면 잠금 자동 전환을 꺼두세요. PC가 잠자면 접속이 끊깁니다.
- 앱 실행 창과 Tailscale이 계속 켜져 있어야 합니다.
- 참가자별로 세션을 새로 만들고, 끝나면 링크를 비활성화하세요.
- 기록은 관리자 화면에서 CSV/JSON으로 내보내 보관하세요. 데이터는
  `app/data` 폴더에 저장됩니다.

## 5. 공개 종료

```bash
tailscale funnel reset
```

앱 실행 창에서 Ctrl+C를 눌러 앱도 종료합니다. 다시 공개할 때는
1~2단계를 반복하면 같은 주소가 사용됩니다.
