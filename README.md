# ブジカエル — Next.js 버전

보육원 대리 하원 인계 서비스의 사용성 테스트(UT)용 앱.

## 실행 (Node 24 이상)
```bash
npm install
cp .env.example .env.local
npm run dev                  # http://localhost:3000/admin
npm test                     # 규칙·저장·지표 테스트
npm run build && npm start
```
관리자에서 과업을 골라 세션을 만들면 참가자 링크가 한 번 표시된다. PIN·인증 코드는 세션 화면에 있다.
로컬에서는 `data/ut.db` 파일을 쓴다.

## Vercel 배포
1. Vercel 프로젝트의 Storage(Marketplace)에서 **Turso** 를 추가해 연결한다(지역은 도쿄 권장).
   `TURSO_DATABASE_URL`, `TURSO_AUTH_TOKEN` 환경 변수가 필요하다.
2. 다시 배포한다. 함수 지역은 `vercel.json` 에서 도쿄(`hnd1`)로 정했다.

실시간 보기는 짧은 주기로 새 내용을 가져오는 방식이다. 15명 동시 접속은 확인하지 않았다.

**관리자 화면(/admin)에는 인증이 없다.** 주소를 아는 사람은 누구나 세션을 만들고, 화면 기록을 보고 지울 수 있다.

## 구조
```
app/            페이지(/, /join, /briefing, /app, /admin)와 api/ 라우트
components/     GuardianApp · KioskApp · TeacherApp · 기록(useRecorder) · 재생/히트맵
lib/            domain(규칙) · store(SQLite/Turso) · metrics · server(참가자 확인) · texts.json
public/assets/  그림·아이콘
tests/          node:test
```

## 화면 기록
영상이 아니라 화면(HTML)과 터치를 저장해 관리자 화면에서 다시 그린다. 동의한 세션만 저장하고, 30일이 지난 기록은 관리자 화면을 열 때 삭제한다.
비밀번호·인증 코드 키패드의 터치는 키패드 중앙 좌표로만 남기고, 전화번호 입력값은 가린다. 다만 상태에 있는 다른 가상 정보는 그대로 보인다.

## 한계
- 화면은 디자인 토큰과 배치를 따라 React 로 새로 만든 것이라 Figma 와 픽셀 단위로 같지 않다. 키오스크가 가장 가깝다.
- 본인 인증·QR·카메라·도어·메시지는 시뮬레이션이다. QR 코드 직접 입력, 시간 변경·건강 입력 저장은 없다.
- 키오스크의 보호자·외부인 버튼은 직원 호출로 연결한다(PRD 범위 밖).
- 히트맵 PNG 는 사진이 아니라 누를 수 있는 영역의 윤곽 위에 그린다.
- 음성 녹음·카메라 녹화 기능은 없다(별도 도구 필요).
- Docker 이미지와 실제 배포는 확인하지 않았다.
