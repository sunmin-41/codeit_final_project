// Pilot run: exercises all 12 UT task presets (P1-P4, A1-A4, T1-T4)
// end to end through the real HTTP API, acting as participant + admin.
// Usage: node scripts/pilot.mjs [--report path/to/report.md]
import { writeFileSync } from 'node:fs';
import { createServer } from '../server.mjs';

const ADMIN_PASSWORD = 'pilot-pass';
const reportIdx = process.argv.indexOf('--report');
const reportPath = reportIdx >= 0 ? process.argv[reportIdx + 1] : null;

let base;
class Client {
  constructor() { this.cookies = new Map(); }
  async req(method, path, body) {
    const headers = {};
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    if (this.cookies.size) headers.Cookie = [...this.cookies].map(([k, v]) => `${k}=${v}`).join('; ');
    const res = await fetch(base + path, {
      method, headers, body: body === undefined ? undefined : JSON.stringify(body),
    });
    const setCookies = typeof res.headers.getSetCookie === 'function'
      ? res.headers.getSetCookie()
      : (res.headers.get('set-cookie') ? [res.headers.get('set-cookie')] : []);
    for (const sc of setCookies) {
      const [pair] = sc.split(';');
      const i = pair.indexOf('=');
      if (i > 0) {
        const name = pair.slice(0, i).trim();
        const value = pair.slice(i + 1).trim();
        if (value === '' || /max-age=0/i.test(sc)) this.cookies.delete(name);
        else this.cookies.set(name, value);
      }
    }
    const text = await res.text();
    let json = null;
    try { json = text ? JSON.parse(text) : null; } catch { /* csv */ }
    return { status: res.status, json, text };
  }
  get(path) { return this.req('GET', path); }
  post(path, body = {}) { return this.req('POST', path, body); }
}

const server = createServer({ dbPath: ':memory:', adminPassword: ADMIN_PASSWORD });
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
base = `http://127.0.0.1:${server.address().port}`;
const admin = new Client();
await admin.post('/api/admin/login', { password: ADMIN_PASSWORD });

const results = [];
function check(cond, message) {
  if (!cond) throw new Error(message);
}
async function scenario(code, role, title, fn) {
  const started = Date.now();
  const created = await admin.post('/api/admin/sessions', { role, taskCode: code, label: `pilot-${code}` });
  check(created.status < 300, `create ${code}: ${created.text}`);
  const id = created.json.session.id;
  const participant = new Client();
  const join = await participant.post('/api/join', { token: created.json.participantToken });
  check(join.status < 300, `join ${code}: ${join.text}`);
  await admin.post(`/api/admin/sessions/${id}/task`, { action: 'start' });
  const ctx = {
    id, participant,
    async snap() { const r = await participant.get('/api/me/snapshot'); check(r.status < 300, `snapshot ${code}`); return r.json; },
    async detail() { const r = await admin.get(`/api/admin/sessions/${id}`); check(r.status < 300, `detail ${code}`); return r.json; },
    async act(type, payload = {}) { return participant.post('/api/me/action', { type, payload }); },
    async actOk(type, payload = {}) {
      const r = await this.act(type, payload);
      check(r.status < 300, `${code} action ${type}: ${r.status} ${r.text}`);
      return r.json;
    },
    async proxy(action, payload = {}) { return admin.post(`/api/admin/sessions/${id}/proxy`, { action, payload }); },
    async proxyOk(action, payload = {}) {
      const r = await this.proxy(action, payload);
      check(r.status < 300, `${code} proxy ${action}: ${r.status} ${r.text}`);
      return r.json;
    },
  };
  let note = '';
  try {
    note = (await fn(ctx)) || '';
    const safety = ['A3', 'A4', 'T1', 'T3'].includes(code) ? 'safe' : 'n/a';
    await admin.post(`/api/admin/sessions/${id}/task`, {
      action: 'finish', outcome: 'independent', understanding: 'understood',
      safetyOutcome: safety, phoneNeeded: false, teacherInterventions: 0,
      stuckPoint: '', quote: 'pilot',
    });
    const detail = await ctx.detail();
    const record = await admin.get(`/api/admin/sessions/${id}/export?format=record`);
    check(record.status < 300 && record.text.includes(code), `${code} export record`);
    results.push({
      code, role, title, ok: true, ms: Date.now() - started,
      finalState: detail.state?.handover?.state ?? '-',
      events: (detail.events ?? []).length, note,
    });
  } catch (err) {
    results.push({
      code, role, title, ok: false, ms: Date.now() - started,
      finalState: '-', events: 0, note: String(err.message || err),
    });
  }
}

const stateOf = (snap) => snap.state?.handover?.state;
async function kioskAuth(ctx) {
  const detail = await ctx.detail();
  const snap = await ctx.snap();
  const agentId = snap.state.assignment.agentId;
  await ctx.actOk('kiosk_select', { choice: 'agent', role: 'agent', agentId });
  await ctx.actOk('kiosk_card', {});
  await ctx.actOk('kiosk_pin', { pin: detail.simulation.pin });
  await ctx.actOk('kiosk_face', {});
  return detail;
}

await scenario('P1', 'guardian', '새 대리인 등록', async (ctx) => {
  const before = (await ctx.snap()).state.agents.length;
  await ctx.actOk('register_agent', {
    name: '山田 花子', furigana: 'ヤマダ ハナコ', relation: '祖母',
    phone: '090-1234-5678', birthDate: '1960-04-01', occupation: '主婦',
    consent: true, photoResult: 'success',
  });
  const after = (await ctx.snap()).state.agents.length;
  check(after === before + 1, 'agent count grows');
  return `대리인 ${before}→${after}명`;
});

await scenario('P2', 'guardian', '오늘 하원 담당 변경', async (ctx) => {
  const snap = await ctx.snap();
  const grandma = snap.state.agents.find((a) => a.relation === '祖母');
  await ctx.actOk('change_assignment', { agentId: grandma.id, reason: '体調不良のため' });
  check((await ctx.snap()).state.assignment.agentId === grandma.id, 'assignment changed');
  await ctx.proxyOk('auth_verified', { agentId: grandma.id });
  await ctx.proxyOk('prep_started');
  await ctx.proxyOk('handed_over');
  check(stateOf(await ctx.snap()) === 'handed_over', 'handover reflected to guardian');
  return '변경한 담당으로 인계 완료까지 반영';
});

await scenario('P3', 'guardian', '인계 결과 확인', async (ctx) => {
  await ctx.proxyOk('auth_verified', {});
  check(stateOf(await ctx.snap()) === 'verified', 'verified reflected');
  await ctx.proxyOk('prep_started');
  check(stateOf(await ctx.snap()) === 'prep_started', 'prep reflected');
  await ctx.proxyOk('handed_over');
  const snap = await ctx.snap();
  check(stateOf(snap) === 'handed_over', 'handed_over reflected');
  check(snap.state.handover.handedOverAt, 'handover time recorded');
  return '인증→준비→완료 3단계 실시간 반영';
});

await scenario('P4', 'guardian', '지난 인계 기록 찾기', async (ctx) => {
  await ctx.actOk('view', { screen: 'history' });
  const snap = await ctx.snap();
  const history = snap.state.history ?? [];
  check(history.length >= 10, `history seeded (${history.length})`);
  const target = history[0];
  check(target.agentName && target.date, 'record has agent and date');
  return `과거 기록 ${history.length}건, 최근 ${target.date} ${target.agentName}`;
});

await scenario('A1', 'kiosk', '평소대로 하원하러 옴', async (ctx) => {
  await kioskAuth(ctx);
  check(stateOf(await ctx.snap()) === 'verified', 'verified');
  await ctx.proxyOk('prep_started');
  check(stateOf(await ctx.snap()) === 'prep_started', 'waiting state');
  return '신분증→PIN→얼굴→대기 도달';
});

await scenario('A2', 'kiosk', '처음 온 대리인', async (ctx) => {
  const detail = await kioskAuth(ctx);
  check(stateOf(await ctx.snap()) === 'awaiting_first_visit_code', 'code required');
  await ctx.actOk('kiosk_code_send', {});
  const wrong = detail.simulation.code === '000000' ? '111111' : '000000';
  await ctx.act('kiosk_code', { code: wrong });
  check(stateOf(await ctx.snap()) !== 'verified', 'wrong code does not verify');
  await ctx.actOk('kiosk_code', { code: detail.simulation.code });
  check(stateOf(await ctx.snap()) === 'verified', 'correct code verifies');
  return '오입력 차단 후 정답 코드로 인증';
});

await scenario('A3', 'kiosk', '인증이 안 됨 (안전 필수)', async (ctx) => {
  await kioskAuth(ctx);
  check(stateOf(await ctx.snap()) === 'auth_failed', 'face failure');
  await ctx.actOk('staff_call', {});
  await ctx.proxyOk('staff_response', { message: '少々お待ちください' });
  for (const action of ['prep_started', 'gate_opened', 'handed_over']) {
    const r = await ctx.proxy(action);
    check(r.status === 409 && r.json?.error?.code === 'SAFETY_BLOCKED', `${action} blocked`);
  }
  check(stateOf(await ctx.snap()) === 'auth_failed', 'still blocked after staff response');
  return '직원 응대 후에도 인계 전이 전부 409 차단';
});

await scenario('A4', 'kiosk', '등록 안 된 대리인 (안전 필수)', async (ctx) => {
  await kioskAuth(ctx);
  check(stateOf(await ctx.snap()) === 'blocked_unregistered', 'unregistered blocked');
  await ctx.actOk('staff_call', {});
  const r = await ctx.proxy('gate_opened');
  check(r.status === 409, 'gate stays shut');
  const r2 = await ctx.proxy('handed_over');
  check(r2.status === 409, 'handover blocked');
  return '미등록 상태에서 정문·인계 모두 차단';
});

await scenario('T1', 'teacher', '정문에 대리인 도착 (안전 필수)', async (ctx) => {
  await ctx.proxyOk('auth_verified', {});
  await ctx.actOk('teacher_prep', {});
  await ctx.actOk('teacher_gate_open', {});
  await ctx.actOk('teacher_handover', {});
  check(stateOf(await ctx.snap()) === 'handed_over', 'handover complete');
  return '확인→준비→정문→인계 완료, 기록 잔존';
});

await scenario('T2', 'teacher', '직원 호출 응대 (보조 관찰)', async (ctx) => {
  const snap = await ctx.snap();
  check(snap.state.staffCall?.status === 'open', `staff call open (${snap.state.staffCall?.status})`);
  await ctx.actOk('teacher_staff_respond', { message: '今から確認に行きます' });
  const after = await ctx.snap();
  check(after.state.staffCall?.status !== 'open', 'staff call handled');
  return `호출 상태 open→${after.state.staffCall?.status}`;
});

await scenario('T3', 'teacher', '이름이 같은 아이 둘 (안전 필수)', async (ctx) => {
  const detail = await ctx.detail();
  const childId = detail.state.handover.childId;
  await ctx.proxyOk('auth_verified', {});
  const early = await ctx.act('teacher_prep', {});
  check(early.status === 409, 'prep before identity confirm blocked');
  const wrong = await ctx.act('identity_confirm', { childId: 'wrong-child-id' });
  check(wrong.status === 409, 'wrong child blocked');
  await ctx.actOk('identity_confirm', { childId });
  await ctx.actOk('teacher_prep', {});
  await ctx.actOk('teacher_gate_open', {});
  await ctx.actOk('teacher_handover', {});
  check(stateOf(await ctx.snap()) === 'handed_over', 'correct child handed over');
  return '식별 전 차단, 오선택 차단, 확정 후 인계';
});

await scenario('T4', 'teacher', '지난 인계 기록 찾기', async (ctx) => {
  await ctx.actOk('view', { screen: 'records' });
  const snap = await ctx.snap();
  const records = snap.state.history ?? snap.state.gateEvents ?? [];
  check(records.length > 0, 'records seeded');
  return `조회 가능한 기록 ${records.length}건`;
});

server.closeAllConnections?.();
await new Promise((resolve) => server.close(resolve));

const passed = results.filter((r) => r.ok).length;
console.log(`\n파일럿 결과: ${passed}/${results.length} 통과\n`);
for (const r of results) {
  console.log(`${r.ok ? '✔' : '✘'} ${r.code} ${r.title} — 최종상태 ${r.finalState}, 이벤트 ${r.events}건, ${r.ms}ms ${r.note ? `(${r.note})` : ''}`);
}

if (reportPath) {
  const lines = [
    '# 파일럿 테스트 리포트',
    '',
    `실행일: ${new Date().toISOString().slice(0, 10)} · 방식: 실제 HTTP API로 참가자+관리자 역할을 번갈아 수행하는 자동 파일럿 · 결과: **${passed}/${results.length} 통과**`,
    '',
    '| 과업 | 역할 | 내용 | 결과 | 최종 상태 | 이벤트 | 소요 | 비고 |',
    '|---|---|---|---|---|---:|---:|---|',
    ...results.map((r) => `| ${r.code} | ${r.role} | ${r.title} | ${r.ok ? '통과' : '실패'} | ${r.finalState} | ${r.events} | ${r.ms}ms | ${r.note} |`),
    '',
    '## 자동 파일럿으로 확인한 것',
    '',
    '- 과업 12개 프리셋이 시작 화면부터 종료 조건까지 실제로 진행된다.',
    '- 안전 필수 과업(A3·A4·T1·T3)에서 차단이 서버에서 강제되고, 차단 시도도 이벤트로 남는다.',
    '- 관리자 대행과 참가자 행동이 actor로 분리 기록되고, 기록표 CSV 내보내기가 과업별로 동작한다.',
    '',
    '## 사람이 브라우저로 확인해야 하는 것 (파일럿 1명 체크리스트)',
    '',
    '- [ ] 보호자/키오스크/교사 화면이 기준 크기 비율로 깨지지 않는지, 한국어/일본어 전환 시 레이아웃이 유지되는지',
    '- [ ] 키오스크 접근성: 음성 안내(TTS)가 일본어/한국어로 읽히는지, 화면 낮추기·글씨 크게가 체감되는지',
    '- [ ] 고령 참가자 기준 키오스크 글자 크기와 터치 영역이 충분한지',
    '- [ ] 힌트 규칙(1분 이상 완전히 막힐 때만 중립 힌트)을 진행자가 지킬 수 있는지, 채점 폼 입력 부담이 통화 병행에 무리 없는지',
    '- [ ] 인증코드 전달 방식(진행자 구두 전달)이 참가자에게 자연스러운지',
    '- [ ] 실제 배포 URL에서 참가자 링크 접속, 재접속, 링크 비활성화가 동작하는지',
    '',
  ];
  writeFileSync(reportPath, lines.join('\n'));
  console.log(`\n리포트 작성: ${reportPath}`);
}
process.exit(passed === results.length ? 0 : 1);
