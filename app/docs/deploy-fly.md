# 공개 배포 가이드 (Fly.io, 도쿄 리전)

참가자가 링크 하나로 접속할 수 있는 공개 URL을 만드는 절차입니다.
앱은 머신 1대 + 영속 볼륨 구조라 도쿄 리전(nrt)에 그대로 올리면 됩니다.
예상 비용은 가장 작은 구성 기준 월 약 5달러 안팎입니다(머신 512MB + 볼륨 1GB).
UT가 끝나면 앱을 삭제해 과금을 멈출 수 있습니다.

## 1. 계정 만들기 (직접 하셔야 하는 단계)

1. https://fly.io 에서 Sign up 합니다. GitHub 계정으로 가입하면 빠릅니다.
2. 결제 카드 등록을 요구할 수 있습니다. 무료 티어는 없고 사용한 만큼 과금됩니다.
3. 가입 후 대시보드에서 조직(organization)이 만들어졌는지 확인합니다.

## 2. flyctl 설치와 로그인

macOS:

```bash
brew install flyctl
```

Windows (PowerShell):

```powershell
iwr https://fly.io/install.ps1 -useb | iex
```

로그인:

```bash
fly auth login
```

브라우저가 열리면 방금 만든 계정으로 승인합니다.

## 3. 앱 준비

앱 폴더에서 실행합니다. `fly.toml`이 이미 포함되어 있습니다.

```bash
cd app
```

`fly.toml`의 `app = "bujikaeru-ut"` 이름이 이미 사용 중이면 다른 이름으로
바꾸세요(예: `bujikaeru-ut-2026`). 이 이름이 곧 주소가 됩니다:
`https://<앱이름>.fly.dev`

```bash
fly apps create bujikaeru-ut
fly volumes create ut_data --region nrt --size 1
```

## 4. 관리자 비밀번호 설정

충분히 긴 임의 문자열로 정하세요. 이 값이 `/admin` 로그인 비밀번호입니다.
채팅이나 문서에 적어 공유하지 마세요.

```bash
fly secrets set ADMIN_PASSWORD='여기에-긴-비밀번호'
```

## 5. 배포

```bash
fly deploy
fly scale count 1
fly status
```

배포가 끝나면 `https://<앱이름>.fly.dev` 주소가 열립니다. HTTPS는 자동입니다.

## 6. 배포 후 확인 (5분)

1. `https://<앱이름>.fly.dev/api/health` 가 `{"ok":true}` 인지 확인
2. `https://<앱이름>.fly.dev/admin` 에서 관리자 비밀번호로 로그인
3. 테스트 세션 1개 생성(예: 키오스크 A1) → 참가자 링크 복사
4. 시크릿 창이나 휴대폰에서 링크 접속 → 화면 표시와 한국어/일본어 전환 확인
5. 관리자 화면에서 대행 버튼 1회 실행 → 참가자 화면에 실시간 반영 확인
6. 테스트 세션 비활성화

여기까지 되면 참가자에게 링크를 보낼 준비가 끝난 것입니다.

## 7. UT 운영 중 주의

- 세션은 참가자별로 새로 만들고, 끝나면 비활성화하세요. 링크를 아는 사람은
  누구나 그 세션에 접속할 수 있습니다.
- 재배포(`fly deploy`)를 하면 접속 중인 참가자가 끊길 수 있으니 세션 중에는
  배포하지 마세요. 데이터는 볼륨에 남아 재배포 후에도 유지됩니다.
- 기록은 관리자 화면에서 CSV/JSON으로 내보내 보관하세요. 볼륨 백업은
  Fly 스냅샷이 자동으로 만들지만, 내보낸 파일이 최종 기록입니다.

## 8. UT 종료 후 정리

```bash
fly apps destroy bujikaeru-ut
```

앱과 볼륨이 삭제되어 과금이 멈춥니다. 삭제 전에 내보내기를 마쳤는지 확인하세요.

## 문제 해결

- `fly deploy`에서 이름 충돌: `fly.toml`의 app 이름을 바꾸고 다시 실행
- 헬스체크 실패: `fly logs`로 오류 확인. 대부분 `ADMIN_PASSWORD` 미설정이나
  볼륨 미생성입니다.
- 관리자 로그인이 안 됨: `fly secrets set ADMIN_PASSWORD=...`를 다시 실행하면
  머신이 재시작되며 새 비밀번호가 적용됩니다.
- 참가자 링크가 안 열림: 세션이 비활성화됐는지, 링크 전체(# 뒤 토큰 포함)를
  복사했는지 확인하세요.
