# 무료 공개 배포 가이드

결론부터: **Oracle Cloud Always Free VM + Tailscale Funnel** 조합이 이 앱에
가장 맞는 무료 구성입니다. 서버 비용 0원, 데이터 영속, HTTPS 자동,
도메인 구매 불필요입니다.

| 방법 | 비용 | 데이터 유지 | 상시 접속 | 비고 |
|---|---|---|---|---|
| Oracle Always Free + Funnel | 0원 | 유지 | 가능 | 가입 시 카드 본인확인(과금 없음), 홈 리전 선택 중요 |
| 내 PC + Tailscale Funnel | 0원 | 유지 | PC 켜진 동안만 | 카드 불필요, 세션 시간에 PC를 켜둬야 함 |
| Render 무료 | 0원 | **재시작 시 소실** | 15분 무접속 시 잠자기 | UT 기록이 사라질 수 있어 비추천 |

Render 무료는 파일시스템이 임시라 재시작·재배포·잠자기 후 로컬 데이터가
사라지고, 15분 무접속이면 잠들어 다음 접속에 약 1분이 걸립니다. 세션과
기록이 SQLite 파일에 있는 이 앱에는 맞지 않습니다.

## 방법 A. Oracle Always Free (추천)

### 1. 계정 만들기

1. https://www.oracle.com/cloud/free/ 에서 가입합니다.
2. **홈 리전은 오사카(ap-osaka-1) 또는 도쿄(ap-tokyo-1)** 로 선택하세요.
   홈 리전은 나중에 바꿀 수 없고, Always Free 자원은 홈 리전에서만
   만들 수 있습니다. 오사카가 도쿄보다 ARM 용량 확보가 쉬운 편입니다.
3. 카드 등록은 본인확인용입니다. Always Free 범위 안에서는 과금되지
   않으며, 유료 업그레이드를 하지 않는 한 청구되지 않습니다.
   선불·가상카드는 거절될 수 있습니다.

### 2. VM 만들기

콘솔에서 Compute → Instances → Create instance:

- Image: Ubuntu 24.04 (aarch64)
- Shape: VM.Standard.A1.Flex, 1 OCPU / 6GB 또는 2 OCPU / 12GB
  (Always Free 한도 안. 용량 부족 오류가 나면 시간대를 바꿔 재시도하거나
  AMD Micro 1GB로 시작해도 이 앱은 동작합니다)
- SSH 키 등록 후 생성, 공인 IP 확인

용량 부족(Out of capacity)은 흔한 일입니다. 오사카 리전, 작은 사양,
다른 시간대 순으로 시도하세요.

### 3. 앱 올리기

```bash
ssh ubuntu@<VM 공인 IP>
sudo apt update && sudo apt install -y docker.io docker-compose-v2 unzip
sudo usermod -aG docker ubuntu
# 다시 로그인 후
unzip UT_app_only.zip && cd app
ADMIN_PASSWORD='긴-비밀번호' docker compose up -d --build
curl http://localhost:3000/api/health
```

`docker-compose.yml`은 앱을 `127.0.0.1:3000`에만 열고 데이터는 Docker
볼륨에 보관합니다. 외부 공개는 다음 단계의 Funnel이 담당하므로
Oracle 방화벽(보안 목록)을 열 필요가 없습니다.

### 4. HTTPS 공개 주소 만들기 (Tailscale Funnel)

```bash
curl -fsSL https://tailscale.com/install.sh | sh
sudo tailscale up
sudo tailscale funnel --bg 3000
sudo tailscale funnel status
```

표시되는 `https://<머신이름>.<테일넷>.ts.net` 주소가 공개 주소입니다.
참가자 링크는 이 주소 뒤에 관리자 화면에서 복사한 경로가 붙습니다.
Funnel은 Tailscale 계정(무료)에서 활성화가 필요할 수 있으며, 안내가
나오면 링크를 눌러 허용하세요.

### 5. 확인

1. `https://<주소>/api/health` → `{"ok":true}`
2. `https://<주소>/admin` 로그인 → 테스트 세션 생성 → 링크 접속 확인
3. 한국어/일본어 전환과 대행 반영 확인 후 테스트 세션 비활성화

## 방법 B. 내 PC + Tailscale Funnel (카드 없이)

UT 세션 시간에만 PC를 켜둘 수 있으면 가장 간단합니다.

1. PC에 Node 24 또는 Docker 설치
2. 앱 실행: `ADMIN_PASSWORD='긴-비밀번호' npm start`
   또는 `ADMIN_PASSWORD='긴-비밀번호' docker compose up -d --build`
3. Tailscale 설치 후 `tailscale funnel --bg 3000`
4. 표시된 `https://...ts.net` 주소 사용

주의: PC가 잠자기·종료되면 참가자 접속이 끊깁니다. 세션 중에는 절전을
끄세요. 주소는 PC를 바꿔도 같은 테일넷이면 유지됩니다.

## 운영 주의

- 관리자 비밀번호는 환경변수로만 설정하고 공유하지 마세요.
- 세션 종료 후 참가자 링크를 비활성화하세요.
- 기록은 관리자 화면에서 CSV/JSON으로 내보내 보관하세요.
- Oracle Always Free VM은 장기간 유휴하면 회수될 수 있습니다. UT 일정이
  정해지면 직전에 접속해 상태를 확인하세요.
