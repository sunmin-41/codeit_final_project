import test from 'node:test';
import assert from 'node:assert/strict';
import { createState, apply, validateAgent, TASKS, ACTION_ROLE } from '../lib/domain.js';
import { openStore, RETENTION_MS } from '../lib/store.js';
import { analyze, gaps, toCsv } from '../lib/metrics.js';

const secrets = { pin: '1111', code: '222222', qr: '3'.repeat(16) };
const run = (s, ...steps) => steps.reduce((st, [type, p]) => apply(st, secrets, type, p), s);
const blocked = (s, type, code, p) => assert.throws(() => apply(s, secrets, type, p), { code });
const arrive = [['kiosk_start'], ['kiosk_card'], ['kiosk_pin', { pin: '1111' }], ['kiosk_face']];

test('A1: 인증 후 준비 → 인계 완료', () => {
  const s = run(createState('A1'), ...arrive, ['kiosk_qr'], ['start_prep'], ['handover']);
  assert.equal(s.handover.state, 'done');
});
test('A2: 첫 방문은 인증 코드가 필요', () => {
  const s = run(createState('A2'), ...arrive);
  assert.equal(s.auth.step, 'code');
  blocked(s, 'start_prep', 'not_verified');
  assert.equal(run(s, ['kiosk_code', { code: '222222' }], ['kiosk_qr']).auth.status, 'verified');
});
test('A3·A4: 인증 실패·미등록은 모든 인계 동작을 차단', () => {
  for (const s of [run(createState('A3'), ...arrive), run(createState('A4'), ['kiosk_start'], ['kiosk_card'], ['kiosk_pin', { pin: '1111' }])]) {
    for (const t of ['start_prep', 'open_gate', 'handover']) blocked(s, t, 'not_verified');
  }
});
test('담당 불일치와 동명이인 미확인은 차단', () => {
  blocked(run(createState('T1'), ['change_assignment', { agentId: 'agent-grandma' }]), 'start_prep', 'assignee_mismatch');
  const t3 = createState('T3');
  blocked(t3, 'start_prep', 'identity_unconfirmed');
  blocked(t3, 'confirm_identity', 'wrong_child', { childId: 'child-2', birthDate: '2023-02-14' });
  assert.ok(run(t3, ['confirm_identity', { childId: 'child-1', birthDate: '2021-06-02' }], ['start_prep']));
});
test('대리인 검증: 18세 미만·가나·전화', () => {
  const ok = { name: '中村 莉子', kana: 'なかむら りこ', relation: '叔母', phone: '070-1234-5678', birthDate: '2000-01-01', occupation: '会社員' };
  assert.deepEqual(validateAgent(ok), {});
  assert.equal(validateAgent({ ...ok, birthDate: '2015-01-01' }).birthDate, 'underage');
  assert.equal(validateAgent({ ...ok, kana: 'abc' }).kana, 'kana');
  assert.equal(validateAgent({ ...ok, phone: '12' }).phone, 'phone');
});
test('모든 과업이 만들어지고 참가자는 자기 역할 동작만', () => {
  Object.values(TASKS).flat().forEach((t) => createState(t));
  assert.equal(ACTION_ROLE.handover, 'teacher');
  const st = openStore();
  const s = st.get(st.create('P3').id);
  assert.throws(() => st.action(s, 'participant', 'handover', {}), { code: 'forbidden' });
  st.action(s, 'admin', 'start_prep', {});
  assert.ok(st.events(s.id).some((e) => e.actor === 'admin' && e.type === 'start_prep'));
});
test('화면 기록: 미동의는 저장 안 함, 1달 지나면 삭제', () => {
  const st = openStore();
  const { id } = st.create('P1');
  const ev = [{ seq: 0, t: 1, kind: 'tap', screen: 'a', x: 1, y: 1 }];
  st.consent(st.get(id), false);
  assert.equal(st.record(st.get(id), 'r', ev), 0);
  st.consent(st.get(id), true);
  assert.equal(st.record(st.get(id), 'r', ev), 1);
  assert.equal(st.record(st.get(id), 'r', ev), 0); // 재전송 중복 제거
  assert.equal(st.purge(Date.now() + RETENTION_MS - 60_000), 0);
  assert.equal(st.purge(Date.now() + RETENTION_MS + 60_000), 1);
});
test('지표와 CSV', () => {
  const tap = (seq, t, extra) => ({ seq, t, run: 'r', kind: 'tap', screen: 'a', x: 10, y: 10, hit: false, ...extra });
  const m = analyze([tap(0, 0), tap(1, 200), tap(2, 400), tap(4, 5000, { screen: 'b', hit: true }), tap(5, 6000)]);
  assert.equal(m.rapid.length, 1);
  assert.equal(m.misses.length, 4);
  assert.equal(m.backtracks, 1);
  assert.deepEqual(gaps([tap(0, 0), tap(2, 1)]), [{ run: 'r', from: 1, to: 1 }]);
  assert.match(toCsv(['a'], [['=1+1']]), /'=1\+1/);
});
