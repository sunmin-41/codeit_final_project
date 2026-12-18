import test from 'node:test';
import assert from 'node:assert/strict';
import { createState, apply, validateAgent, TASKS, ACTION_ROLE, missionComplete, nextTask, defaultFaults, setFault, CODE_LIMIT_SEC, carryOver } from '../lib/domain.js';
import { openStore, RETENTION_MS } from '../lib/store.js';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { analyze, gaps, toCsv } from '../lib/metrics.js';

const temp = () => openStore({ url: `file:${join(mkdtempSync(join(tmpdir(), 'ut-')), 't.db')}` });
const secrets = { pin: '1111', code: '222222', qr: '3'.repeat(16) };
const run = (s, ...steps) => steps.reduce((st, [type, p]) => apply(st, secrets, type, p), s);
const blocked = (s, type, code, p) => assert.throws(() => apply(s, secrets, type, p), { code });
const arrive = [['kiosk_start'], ['kiosk_card'], ['kiosk_pin', { pin: '1111' }], ['kiosk_face']];
const QR = [['kiosk_qr'], ['kiosk_qr_done']]; // QR을 대면 S154에서 코드를 보여 준 뒤 확인 완료
const arrive3 = [['kiosk_start'], ['kiosk_card'], ['kiosk_card'], ['kiosk_pin', { pin: '1111' }], ['kiosk_face']]; // A3: 첫 태그는 읽기 실패

test('A1: 인증 후 준비 → 인계 완료', () => {
  const s = run(createState('A1'), ...arrive, ...QR, ['start_prep'], ['handover']);
  assert.equal(s.handover.state, 'done');
});
test('A2: 첫 방문은 인증 코드가 필요', () => {
  const first = createState('A2'); // 「처음 오셨네요」 화면에서 시작
  assert.equal(first.auth.step, 'code'); assert.equal(first.auth.status, 'identifying'); assert.equal(first.auth.codeSentAt, undefined);
  assert.equal(run(first, ['kiosk_code_send'], ['kiosk_code', { code: '222222' }]).auth.step, 'qr');
  const s = run(createState('A2'), ...arrive);
  assert.equal(s.auth.step, 'code');
  blocked(s, 'start_prep', 'not_verified');
  assert.equal(run(s, ['kiosk_code_send'], ['kiosk_code', { code: '222222' }], ...QR).auth.status, 'verified');
});
test('A3·A4: 인증 실패·미등록은 모든 인계 동작을 차단', () => {
  for (const s of [run(createState('A3'), ...arrive3), run(createState('A4'), ...arrive, ...QR)]) {
    for (const t of ['start_prep', 'open_gate', 'handover']) blocked(s, t, 'not_verified');
  }
});
test('담당 불일치와 동명이인 미확인은 차단', () => {
  blocked(run(createState('T1'), ['change_assignment', { agentId: 'agent-grandma' }]), 'start_prep', 'assignee_mismatch');
  const t3 = createState('T1'); t3.children.push({ id: 'child-2', name: t3.children[0].name, kana: 'x', className: 'ひよこ組', age: 3, birthDate: '2023-02-14' });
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
  assert.equal(validateAgent({ ...ok, name: '中村 りこ' }).name, 'kanji'); // Figma: 漢字で入力してください
  assert.equal(validateAgent({ ...ok, occupation: 'あ'.repeat(21) }).occupation, 'too_long'); // 20文字以内
});
test('모든 과업이 만들어지고 참가자는 자기 역할 동작만', async () => {
  Object.values(TASKS).flat().forEach((t) => createState(t));
  assert.equal(ACTION_ROLE.handover, 'teacher');
  const st = await temp();
  const s = await st.get((await st.create('P3')).id);
  await assert.rejects(st.action(s, 'participant', 'handover', {}), { code: 'forbidden' });
  await st.action(s, 'admin', 'start_prep', {});
  assert.ok((await st.events(s.id)).some((e) => e.actor === 'admin' && e.type === 'start_prep'));
  await assert.rejects(st.action(s, 'admin', 'handover', {}), Error); // 낡은 상태로는 덮어쓰지 못함
});
test('화면 기록: 미동의는 저장 안 함, 나눠 받기, 1달 지나면 삭제', async () => {
  const st = await temp();
  const { id } = await st.create('P1');
  const ev = [{ seq: 0, t: 1, kind: 'tap', screen: 'a', x: 1, y: 1 }];
  await st.consent(await st.get(id), false);
  assert.equal(await st.record(await st.get(id), 'r', ev), 0);
  await st.consent(await st.get(id), true);
  assert.equal(await st.record(await st.get(id), 'r', ev), 1);
  assert.equal(await st.record(await st.get(id), 'r', ev), 0); // 재전송 중복 제거
  const big = [1, 2, 3].map((seq) => ({ seq, t: seq + 1, kind: 'snap', screen: 'a', html: 'x'.repeat(190_000) }));
  for (let n = 0; n < 4; n += 1) await st.record(await st.get(id), `b${n}`, big);
  const first = await st.recordingAfter(id, 0);
  assert.ok(first.more && first.events.length < 13);
  let cursor = first.cursor; let total = first.events.length; let more = first.more;
  while (more) { const r = await st.recordingAfter(id, cursor); cursor = r.cursor; more = r.more; total += r.events.length; }
  assert.equal(total, 13);
  assert.equal(await st.purge(Date.now() + RETENTION_MS - 60_000), 0);
  assert.equal(await st.purge(Date.now() + RETENTION_MS + 60_000), 13);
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

test('미션 완료 조건: 상태·화면으로 판정', () => {
  const reg = { name: '中村 莉子', kana: 'なかむら りこ', relation: '叔母', phone: '070-1234-5678', birthDate: '2000-01-01', occupation: '会社員', photo: 'ok' };
  assert.equal(missionComplete(createState('P1')), false);
  assert.equal(missionComplete(run(createState('P1'), ['register_agent', reg])), true);
  assert.equal(missionComplete(run(createState('P2'), ['change_assignment', { agentId: 'self' }])), false); // 이모가 아니면 미완료
  assert.equal(missionComplete(run(createState('P2'), ['change_assignment', { agentId: 'agent-aunt' }])), true);
  assert.equal(missionComplete(run(createState('P2'), ['change_assignment', { agentId: 'agent-grandma' }])), true); // 이미 담당인 伯母 やの あおい를 다시 골라도
  assert.equal(missionComplete(run(createState('P2'), ['change_assignment', { agentId: 'guardian-papa' }])), false);
  // 미션 1에서 등록한 이모가 미션 2로 이어지고, 그 사람을 골라도 완료
  const p1 = run(createState('P1'), ['register_agent', reg]);
  const p2 = carryOver(p1, createState('P2'));
  const newbie = p2.agents.find((a) => a.registered);
  assert.equal(newbie.name, '中村 莉子');
  assert.equal(missionComplete(run(p2, ['change_assignment', { agentId: newbie.id }])), true);
  // P3: 자동으로 넘어가지 않음(진행자가 성공 처리)
  const p3 = run(createState('P3'), ['start_prep'], ['handover']);
  const done = Date.parse(p3.handover.doneAt);
  assert.equal(missionComplete(p3, { screen: 'g-home', since: 0, now: done + 9000 }), false);
  assert.equal(missionComplete(p3, { screen: 'g-history', since: 0, now: done + 9000 }), false);
  // P4: 출결 기록을 3초
  assert.equal(missionComplete(createState('P4'), { screen: 'g-history', since: 1000, now: 3500 }), false);
  assert.equal(missionComplete(createState('P4'), { screen: 'g-history', since: 1000, now: 4000 }), true);
  assert.equal(missionComplete(run(createState('A1'), ...arrive, ...QR)), false); // 인쇄 선택·완료 화면 전
  assert.equal(missionComplete(run(createState('A1'), ...arrive, ...QR, ['kiosk_finish'])), true); // S164 「最初に戻る」(또는 10초)
  // A3: 카드 읽기 실패 → 다시 태그 → 맞는 비밀번호로 「확인」, 또는 직원 호출 → 교무실 통화 → 종료 화면 버튼
  const a3s = run(createState('A3'), ['kiosk_start'], ['kiosk_card'], ['kiosk_card']);
  assert.equal(missionComplete(a3s), false);
  assert.equal(missionComplete(apply(a3s, secrets, 'kiosk_pin', { pin: '1111' })), true);
  assert.equal(missionComplete(apply(a3s, secrets, 'kiosk_pin', { pin: '9999' })), false); // 틀린 비밀번호는 아직
  assert.equal(missionComplete(run(createState('A1'), ['kiosk_start'], ['kiosk_card'], ['kiosk_pin', { pin: '1111' }])), false); // A1: 카드 실패 없음
  const a3c = run(createState('A3'), ['staff_call'], ['staff_answer', { message: 'x' }], ['staff_end']);
  assert.equal(missionComplete(a3c), false); // 종료 화면만 보고 있으면 아직
  assert.equal(missionComplete(apply(a3c, secrets, 'kiosk_call_close')), true);
  assert.equal(missionComplete(run(createState('A3'), ['staff_call'], ['staff_hangup'], ['kiosk_call_close'])), false); // 교무실과 통화 전에 끊음
  // A4: 직원 호출 → 교무실 → 반 선생님 통화(응답 6초 뒤)까지 간 뒤 종료 화면 버튼만 완료
  const a4 = run(createState('A4'), ...arrive, ...QR);
  assert.equal(missionComplete(a4), false);
  const t0 = Date.parse('2026-12-18T10:00:00Z'); const at = (ms) => new Date(t0 + ms).toISOString();
  const called = apply(apply(a4, secrets, 'staff_call', {}, at(0)), secrets, 'staff_answer', { message: 'x' }, at(1000));
  const endAt = (ms) => apply(apply(called, secrets, 'staff_end', {}, at(1000 + ms)), secrets, 'kiosk_call_close', {}, at(2000 + ms));
  assert.equal(missionComplete(endAt(6500)), true);
  assert.equal(missionComplete(endAt(4000)), false); // 반 선생님과 통화하기 전에 끝남
  assert.equal(missionComplete(apply(called, secrets, 'staff_end', {}, at(8000))), false); // 종료 화면 버튼 전
  assert.equal(missionComplete(run(a4, ['kiosk_reset'])), false); // 처음으로만 눌러서는 안 됨
  const t1 = run(createState('T1'), ['start_prep'], ['handover']);
  assert.equal(missionComplete(t1), false); // 정문 대응 없이 인계
  const t1g = run(createState('T1'), ['gate_message', { kind: 'answer' }], ['start_prep'], ['handover']); // 「호출에 응답하기」
  const t1Done = Date.parse(t1g.handover.doneAt);
  assert.equal(missionComplete(t1g, { now: t1Done + 1000 }), false); // 토스트·비활성 버튼을 볼 3초
  assert.equal(missionComplete(t1g, { now: t1Done + 3000 }), true);
  assert.equal(missionComplete(run(createState('T1'), ['open_gate'], ['start_prep'], ['handover'])), true);
  assert.equal(missionComplete(run(createState('T1'), ['gate_message', { message: 'x' }], ['start_prep'], ['handover'])), true);
  assert.equal(createState('T3').children.length, 1); // 동명이인 없음
  // T3: 녹화 기록 질문 — 무엇을 해도 자동으로 끝나지 않고 진행자가 성공 처리
  assert.equal(missionComplete(createState('T3'), { screen: 't-rec', since: 0, now: 99999 }), false);
  assert.equal(createState('T3').handover.state, 'waiting');
  assert.equal(missionComplete(run(createState('T2'), ['staff_answer', { message: 'x' }])), true);
  assert.deepEqual([nextTask('P1'), nextTask('P4'), nextTask('T3')], ['P2', null, null]);
});

test('미션 넘기기: 조건을 채우면 서버가 바로 다음으로, 마지막은 종료', async () => {
  const st = await temp();
  const { id } = await st.create('T2');
  await assert.rejects(st.advance(await st.get(id), 'participant', 'auto'), { code: 'forbidden' }); // 참가자는 직접 못 넘김
  await st.action(await st.get(id), 'participant', 'staff_answer', { message: 'x' });
  assert.equal((await st.get(id)).task, 'T2'); // 응답 토스트를 보는 3초 동안은 그대로
  await st.touch(await st.get(id), 't-gate', Date.now() + 3500);
  let s = await st.get(id);
  assert.equal(s.task, 'T3'); assert.equal(s.state.mission?.prevVia ?? s.state.prevVia, 'auto');
  assert.ok((await st.events(id)).some((e) => e.task === 'T2' && e.type === 'task_finish' && e.actor === 'system'));
  await assert.rejects(st.advance({ ...s, rawState: 'old' }, 'admin', 'admin'), Error); // 낡은 상태로 두 번 넘기지 못함
  assert.equal(await st.advance(s, 'admin', 'admin_failed', { outcome: 'failed' }), null);
  s = await st.get(id);
  assert.equal(s.state.finished, true); assert.equal(s.state.prevVia, 'admin_failed');
  await assert.rejects(st.advance(s, 'admin', 'admin'), { code: 'already_finished' });
  // T3(교사 마지막): 녹화를 오래 봐도 그대로, 진행자가 성공 처리하면 모든 미션 종료
  const t3 = (await st.create('T3')).id;
  await st.touch(await st.get(t3), 't-rec', 1000); await st.touch(await st.get(t3), 't-rec', Date.now() + 9000);
  assert.equal((await st.get(t3)).task, 'T3'); assert.ok(!(await st.get(t3)).state.finished);
  await st.advance(await st.get(t3), 'admin', 'admin_success', { outcome: 'independent' });
  assert.equal((await st.get(t3)).state.finished, true);
  // P3: 인계 완료 후 홈을 오래 봐도 그대로, 진행자가 성공 처리하면 P4 로
  const p = (await st.create('P3')).id;
  await st.touch(await st.get(p), 'g-home', 1000);
  await st.action(await st.get(p), 'admin', 'start_prep', {}); await st.action(await st.get(p), 'admin', 'handover', {});
  await st.touch(await st.get(p), 'g-home', Date.now() + 9000);
  assert.equal((await st.get(p)).task, 'P3');
  await st.advance(await st.get(p), 'admin', 'admin_success', { outcome: 'independent' });
  assert.equal((await st.get(p)).task, 'P4'); assert.equal((await st.get(p)).state.prevVia, 'admin_success');
  // P4: 출결 기록을 3초 → 마지막이라 종료
  await st.touch(await st.get(p), 'g-history', 5000);
  await st.touch(await st.get(p), 'g-history', 8100);
  assert.equal((await st.get(p)).state.finished, true);
  await st.score(await st.get(p), 'P3', { outcome: 'assisted' });
  assert.ok((await st.events(p)).some((e) => e.type === 'task_score' && e.task === 'P3'));
});

test('진행자 메시지: 빈 메시지 거부, 300자 제한, 순서대로', async () => {
  const st = await temp();
  const s = await st.get((await st.create('P1')).id);
  await assert.rejects(st.chat(s, '  '), { code: 'empty_message' });
  await st.chat(s, '一つ目'); await st.chat(s, 'x'.repeat(400));
  const m = await st.messages(s.id);
  assert.deepEqual(m.map((x) => x.text.length), [3, 300]);
});

test('힌트: 참가자에게 보내고, 과업·화면과 함께 일반 메시지와 따로 남김', async () => {
  const st = await temp();
  const { id } = await st.create('P1', 'U01');
  await st.touch(await st.get(id), 'g-agents');
  await st.touch(await st.get(id), '<script>'); // 이상한 화면 이름은 무시
  const s = await st.get(id);
  assert.equal(s.screen, 'g-agents');
  await st.chat(s, '少々お待ちください。');
  await st.chat(s, '画面の中に、手がかりになりそうな表示はありますか。', 'hint');
  await st.log(s, 'admin', 'task_hint', { text: '예전 기록' }); // 예전 '힌트 기록'(보내지 않음)
  assert.deepEqual((await st.messages(id)).map((m) => m.kind), ['chat', 'hint']);
  const hints = await st.hints();
  assert.equal(hints.length, 2);
  assert.deepEqual({ ...hints[0], id: 0, at: 0 }, { id: 0, session: id, label: 'U01', role: 'guardian', task: 'P1', screen: 'g-agents', text: '画面の中に、手がかりになりそうな表示はありますか。', sent: true, at: 0 });
  assert.equal(hints[1].sent, false);
});

test('세션 삭제: 기록·이벤트·세션 모두 지움, 다른 세션은 그대로', async () => {
  const st = await temp();
  const a = await st.get((await st.create('P1', 'A')).id);
  const b = await st.get((await st.create('P1', 'B')).id);
  await st.consent(a, true);
  await st.record(await st.get(a.id), 'r', [{ seq: 0, t: 1, kind: 'tap', screen: 'x', x: 1, y: 1 }]);
  await st.chat(a, '힌트', 'hint'); await st.chat(b, '힌트B', 'hint');
  assert.equal(await st.remove(a.id), 1);
  assert.equal(await st.get(a.id), null);
  assert.deepEqual([(await st.events(a.id)).length, (await st.recording(a.id)).length], [0, 0]);
  assert.deepEqual((await st.hints()).map((h) => h.text), ['힌트B']);
  assert.equal(await st.remove(a.id), 0);
});

test('대리 작업: 단계 묶음·장치 시뮬레이션·역할 제한', async () => {
  const { PROXY_ITEMS, PROXY_GROUPS } = await import('../lib/proxy.js');
  const st = await temp();
  // 교사 T2(인증 실패 상태)에서 대리인 본인 확인 완료 → 정문 도착
  let t = await st.get((await st.create('T2')).id);
  await st.proxy(t, 'arrive');
  t = await st.get(t.id);
  assert.equal(t.state.auth.status, 'verified'); assert.equal(t.state.handover.state, 'arrived');
  await assert.rejects(st.proxy(t, 'arrive'), { code: 'nothing_to_do' });
  // 보호자 P3: 준비 → 정문 → 인계를 한 번에
  let p = await st.get((await st.create('P3')).id);
  await st.proxy(p, 'handover_all');
  p = await st.get(p.id);
  assert.equal(p.state.handover.state, 'done'); assert.ok(p.state.handover.gateOpenedAt);
  await assert.rejects(st.proxy(p, 'kiosk_card'), { code: 'unknown_proxy' }); // 보호자 세션에는 없는 작업
  // 키오스크 A2: 장치 시뮬레이션으로 끝까지, 순서가 틀리면 막힘
  let k = await st.get((await st.create('A2')).id);
  await st.action(k, 'participant', 'kiosk_start', {}); k = await st.get(k.id);
  await assert.rejects(st.proxy(k, 'kiosk_qr'), { code: 'wrong_step' });
  for (const id of ['kiosk_card', 'kiosk_pin', 'kiosk_face', 'kiosk_code', 'kiosk_qr', 'kiosk_finish']) { await st.proxy(await st.get(k.id), id); }
  assert.equal((await st.get(k.id)).task, 'A3'); // 본인 확인이 끝나 A2 조건 충족 → 바로 다음 미션
  // 직원 호출 응답 문구
  const c = await st.get((await st.create('A3')).id);
  await st.action(c, 'participant', 'staff_call', {});
  await st.proxy(await st.get(c.id), 'staff_answer', 'すぐ行きます');
  assert.equal((await st.get(c.id)).state.staffCall.message, 'すぐ行きます');
  // 모든 묶음의 작업이 정의돼 있음
  for (const groups of Object.values(PROXY_GROUPS)) for (const g of groups) for (const id of g.items) assert.ok(PROXY_ITEMS[id], id);
});

test('화면 기록: 마우스 묶음은 점만 정리해 저장', async () => {
  const st = await temp();
  const { id } = await st.create('P1');
  await st.consent(await st.get(id), true);
  const n = await st.record(await st.get(id), 'r', [
    { seq: 0, t: 10, kind: 'move', screen: 'g-home', pts: [[0, 10.4, 20.6], [40, 12, 22], ['x', 1, 2], [20000, 1, 1]] },
    { seq: 1, t: 20, kind: 'move', screen: 'g-home', pts: [] }, // 빈 묶음은 버림
    { seq: 2, t: 30, kind: 'move', screen: 'g-home', pts: [], out: true },
  ]);
  assert.equal(n, 2);
  const rec = await st.recording(id);
  assert.deepEqual(rec[0].pts, [[0, 10, 21], [40, 12, 22]]);
  assert.equal(rec[1].out, true);
  assert.ok(analyze(rec)); // 지표 계산이 깨지지 않음
});

test('실패 스위치: 기본은 성공, 켜면 실패, 끄면 다시 성공', async () => {
  const sec = { pin: '1234', code: '123456', qr: 'q' };
  assert.deepEqual(Object.values(defaultFaults('A1')).filter(Boolean), []); // 기본 OFF
  assert.equal(defaultFaults('A3').face, true); assert.equal(defaultFaults('A4').unregistered, true);
  let s = apply(createState('A1'), sec, 'kiosk_start');
  s = apply(s, sec, 'kiosk_card'); s = apply(s, sec, 'kiosk_pin', { pin: '1234' });
  // 얼굴 인식 실패 ON
  const failed = apply(setFault(s, 'face', true), sec, 'kiosk_face');
  assert.equal(failed.auth.status, 'failed'); assert.equal(failed.auth.failure, 'face');
  // 다시 OFF → 성공
  const ok = apply(setFault(setFault(s, 'face', true), 'face', false), sec, 'kiosk_face');
  assert.equal(ok.auth.step, 'qr');
  // A3 도 OFF 로 돌리면 성공
  let a3 = apply(createState('A3'), sec, 'kiosk_start');
  a3 = apply(a3, sec, 'kiosk_card'); assert.equal(a3.auth.failure, 'card'); // 첫 태그 1번 실패
  a3 = apply(a3, sec, 'kiosk_card'); assert.equal(a3.auth.step, 'pin');
  a3 = apply(a3, sec, 'kiosk_pin', { pin: '1234' });
  assert.equal(apply(setFault(a3, 'face', false), sec, 'kiosk_face').auth.step, 'qr');
  // 카드 계속 실패, QR 실패, 비밀번호 틀림 처리
  let c = apply(setFault(createState('A1'), 'card', true), sec, 'kiosk_start');
  c = apply(apply(c, sec, 'kiosk_card'), sec, 'kiosk_card'); assert.equal(c.auth.step, 'card');
  assert.equal(apply(setFault(s, 'pin', true), sec, 'kiosk_face', {}).auth.step, 'qr'); // pin 스위치는 비밀번호 단계에만
  assert.equal(apply(setFault(apply(createState('A1'), sec, 'kiosk_start'), 'card', false), sec, 'kiosk_card').auth.step, 'pin');
  // 역할에 없는 스위치는 거부
  assert.throws(() => setFault(createState('A1'), 'photo', true), /unknown_fault/);
});

test('실패 스위치: 진행자 API 저장·기록, 켜면 머물고 끄면 통과', async () => {
  const st = await temp();
  const { id } = await st.create('A1');
  await st.fault(await st.get(id), 'qr', true);
  let s = await st.get(id);
  assert.equal(s.state.faults.qr, true);
  assert.ok((await st.events(id)).some((e) => e.type === 'fault' && e.detail.key === 'qr' && e.detail.on === true));
  await st.action(s, 'participant', 'kiosk_start', {});
  for (const p of ['kiosk_card', 'kiosk_pin', 'kiosk_face']) await st.proxy(await st.get(id), p);
  await st.action(await st.get(id), 'participant', 'kiosk_qr', {}); // QR을 대도 인식되지 않음
  s = await st.get(id);
  assert.equal(s.state.auth.step, 'qr'); assert.equal(s.state.auth.failure, 'qr'); assert.equal(s.task, 'A1'); // QR 실패로 머묾
  await st.fault(s, 'qr', false);
  await st.action(await st.get(id), 'participant', 'kiosk_qr', {});
  await st.action(await st.get(id), 'participant', 'kiosk_qr_done', {});
  await st.action(await st.get(id), 'participant', 'kiosk_finish', {});
  assert.equal((await st.get(id)).task, 'A2'); // OFF 로 돌리자 성공 → 조건 충족으로 다음 미션
  // 보호자 사진 실패
  const g = await st.create('P1');
  await st.fault(await st.get(g.id), 'photo', true);
  await assert.rejects(st.action(await st.get(g.id), 'participant', 'register_agent', { name: '矢野', kana: 'やの', relation: '叔母', phone: '090-1111-2222', birthDate: '1990-01-01', occupation: '会社員', photo: 'ok' }), /photo_failed/);
});

test('키오스크 원본 흐름: 비밀번호 팝업 닫기, 얼굴 다시 시도, 미등록 다시 시도', () => {
  // 비밀번호 팝업 × → 신분증 태그
  let s = run(createState('A1'), ['kiosk_start'], ['kiosk_card']);
  s = apply(s, secrets, 'kiosk_pin_close'); assert.equal(s.auth.step, 'card');
  // A3: 얼굴 실패 → 다시 시도 → 촬영은 성공
  let a3 = run(createState('A3'), ...arrive3);
  assert.equal(a3.auth.status, 'failed');
  a3 = apply(a3, secrets, 'kiosk_face_retry');
  assert.equal(a3.auth.step, 'face');
  a3 = apply(a3, secrets, 'kiosk_face'); assert.equal(a3.auth.step, 'qr');
  a3 = run(a3, ...QR); assert.equal(a3.auth.status, 'verified');
  const a4first = createState('A4'); // 「하원을 진행할게요」 화면에서 시작
  assert.equal(a4first.auth.step, 'qr'); assert.equal(a4first.auth.status, 'identifying');
  assert.equal(run(a4first, ...QR).auth.status, 'unregistered');
  // A4: 비밀번호·얼굴은 통과 → QR 인증(읽은 코드 표시) 뒤 미등록 → 다시 시도 → QR 뒤에도 다시 막힘
  let a4 = run(createState('A4'), ...arrive);
  assert.equal(a4.auth.step, 'qr'); assert.equal(a4.auth.status, 'identifying');
  a4 = apply(a4, secrets, 'kiosk_qr'); assert.equal(a4.auth.status, 'identifying'); assert.ok(a4.auth.qrRead);
  a4 = apply(a4, secrets, 'kiosk_qr_done'); assert.equal(a4.auth.status, 'unregistered'); assert.equal(a4.auth.qrRead, null);
  assert.equal(apply(run(createState('A4'), ...arrive), secrets, 'kiosk_qr', { qr: secrets.qr }).auth.status, 'unregistered'); // 직접 입력도 같음
  a4 = apply(a4, secrets, 'kiosk_unreg_retry');
  assert.equal(a4.auth.step, 'qr'); assert.equal(a4.auth.fromUnregistered, true);
  a4 = run(a4, ...QR); assert.equal(a4.auth.status, 'unregistered'); assert.equal(missionComplete(a4), false);
});

test('키오스크 원본 흐름: 최초 인증 코드(S142→S144→S146/S148), QR(S152→S154 / S156 직접 입력)', () => {
  let s = run(createState('A2'), ...arrive);
  blocked(s, 'kiosk_code', 'wrong_step', { code: '222222' }); // S142에서 「認証コードを送信」 전에는 입력 불가
  s = run(s, ['kiosk_code_send']); assert.ok(s.auth.codeSentAt);
  s = run(s, ['kiosk_code', { code: '000000' }]); assert.equal(s.auth.failure, 'code'); assert.equal(s.auth.attempts, 1); // S146
  // 제한 시간이 지나면 S148: 맞는 번호도 받지 않음 → 「再送信」 후 통과
  const late = new Date(Date.parse(s.auth.codeSentAt) + (CODE_LIMIT_SEC + 5) * 1000).toISOString();
  const exp = apply(s, secrets, 'kiosk_code', { code: '222222' }, late); assert.equal(exp.auth.failure, 'expired'); assert.equal(exp.auth.step, 'code');
  const again = apply(exp, secrets, 'kiosk_code_send', {}, late);
  assert.equal(apply(again, secrets, 'kiosk_code', { code: '222222' }, late).auth.step, 'qr');
  // 진행자 「시간 초과」 스위치: 켜면 S148, 「再送信」 누르면 자동으로 꺼짐
  let f = setFault(s, 'codeTimeout', true);
  assert.equal(run(f, ['kiosk_code', { code: '222222' }]).auth.failure, 'expired');
  f = run(f, ['kiosk_code_send']); assert.equal(f.faults.codeTimeout, false);
  assert.equal(run(f, ['kiosk_code', { code: '222222' }]).auth.step, 'qr');
  // QR: 정상은 대면 S154(코드 표시) → 완료
  let q = run(createState('A1'), ...arrive, ['kiosk_qr']);
  assert.equal(q.auth.qrRead, '3333 - 3333 - 3333 - 3333'); assert.equal(q.auth.status, 'identifying');
  assert.equal(run(q, ['kiosk_qr_done']).auth.status, 'verified');
  // QR 인식 실패: 대도 그대로 → S156에서 함께 받은 코드를 입력하면 통과, 틀리면 머묾
  q = setFault(run(createState('A1'), ...arrive), 'qr', true);
  q = run(q, ['kiosk_qr']); assert.equal(q.auth.failure, 'qr'); assert.equal(q.auth.qrRead, undefined);
  assert.equal(run(q, ['kiosk_qr', { qr: '1'.repeat(16) }]).auth.failure, 'qrcode');
  assert.equal(run(q, ['kiosk_qr', { qr: secrets.qr }]).auth.status, 'verified');
});

test('대리인 삭제: 목록에서 빠지고, 담당이던 사람이면 본인으로 바뀜', () => {
  const s = run(createState('P2'), ['remove_agent', { id: 'agent-grandma' }]);
  assert.equal(s.agents.some((a) => a.id === 'agent-grandma'), false);
  assert.equal(s.assignment.agentId, 'self');
  blocked(s, 'remove_agent', 'unknown_agent', { id: 'agent-grandma' });
});

test('직원 호출은 부른 단계를 기록한다 (코드·QR 단계만 반 선생님에게 넘어감)', () => {
  const s = run(createState('A1'), ['kiosk_start'], ['staff_call']);
  assert.equal(s.staffCall.step, 'card');
  const q = run(createState('A1'), ['kiosk_start'], ['kiosk_card'], ['kiosk_pin', { pin: secrets.pin }], ['kiosk_face'], ['staff_call']);
  assert.equal(q.staffCall.step, 'qr');
});
