// Contract tests for the UT server + i18n dictionaries.
// No external dependencies: node:test + global fetch, cookies managed by hand.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from '../server.mjs';
import { dict } from '../public/js/i18n.js';

const ADMIN_PASSWORD = 'test-pass';
let server;
let base;
let admin; // logged-in admin client

class Client {
  constructor() { this.cookies = new Map(); }
  async req(method, path, body) {
    const headers = {};
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    if (this.cookies.size) {
      headers.Cookie = [...this.cookies].map(([k, v]) => `${k}=${v}`).join('; ');
    }
    const res = await fetch(base + path, {
      method, headers,
      body: body === undefined ? undefined : JSON.stringify(body),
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
    try { json = text ? JSON.parse(text) : null; } catch { /* CSV / plain text */ }
    return { status: res.status, json, text, headers: res.headers };
  }
  get(path) { return this.req('GET', path); }
  post(path, body = {}) { return this.req('POST', path, body); }
}

const ok = (res, what) => assert.ok([200, 201].includes(res.status),
  `${what}: expected 2xx, got ${res.status} ${res.text}`);

// --- shape-tolerant accessors (state nesting may vary) ---
function deepFind(obj, key) {
  if (!obj || typeof obj !== 'object') return undefined;
  if (key in obj) return obj[key];
  for (const v of Object.values(obj)) {
    const hit = deepFind(v, key);
    if (hit !== undefined) return hit;
  }
  return undefined;
}
const statusOf = (snap) =>
  snap?.state?.handover?.state ?? snap?.state?.handover?.status ??
  snap?.handover?.state ?? snap?.handover?.status ?? snap?.state?.status;
const agentsOf = (snap) => {
  const a = snap?.state?.agents ?? snap?.agents ?? deepFind(snap, 'agents');
  return Array.isArray(a) ? a : [];
};
const assignmentAgentId = (snap) =>
  snap?.state?.assignment?.agentId ?? snap?.assignment?.agentId ??
  deepFind(snap, 'assignment')?.agentId ?? snap?.state?.handover?.agentId;
const handoverChildId = (snap) =>
  snap?.state?.handover?.childId ?? snap?.handover?.childId ??
  deepFind(snap, 'handover')?.childId;

async function createSession(role, taskCode, label = `${taskCode} test`) {
  const res = await admin.post('/api/admin/sessions', { role, taskCode, label });
  ok(res, `create session ${taskCode}`);
  assert.ok(res.json.session?.id, 'session.id');
  assert.ok(res.json.participantToken, 'participantToken');
  assert.ok(res.json.participantPath, 'participantPath');
  return res.json;
}
async function joinAs(token) {
  const c = new Client();
  const res = await c.post('/api/join', { token });
  ok(res, 'join');
  return c;
}
async function adminDetail(id) {
  const res = await admin.get(`/api/admin/sessions/${id}`);
  ok(res, 'admin detail');
  return res.json;
}
async function snapshot(c) {
  const res = await c.get('/api/me/snapshot');
  ok(res, 'snapshot');
  return res.json;
}
async function act(c, type, payload = {}) {
  return c.post('/api/me/action', { type, payload });
}
async function actOk(c, type, payload = {}) {
  const res = await act(c, type, payload);
  ok(res, `action ${type}`);
  return res.json;
}
async function proxy(id, action, payload = {}) {
  return admin.post(`/api/admin/sessions/${id}/proxy`, { action, payload });
}
async function proxyOk(id, action, payload = {}) {
  const res = await proxy(id, action, payload);
  ok(res, `proxy ${action}`);
  return res.json;
}
/** kiosk card -> PIN -> face, after selecting the assigned agent. */
async function kioskAuthFlow(taskCode) {
  const created = await createSession('kiosk', taskCode);
  const id = created.session.id;
  const detail = await adminDetail(id);
  const participant = await joinAs(created.participantToken);
  const snap = await snapshot(participant);
  const agentId = assignmentAgentId(detail) ?? assignmentAgentId(snap) ?? agentsOf(snap)[0]?.id;
  await actOk(participant, 'kiosk_select', { choice: 'agent', role: 'agent', agentId });
  await actOk(participant, 'kiosk_card', {});
  await actOk(participant, 'kiosk_pin', { pin: detail.simulation.pin });
  await actOk(participant, 'kiosk_face', {});
  return { created, id, detail, participant, agentId };
}

before(async () => {
  server = createServer({ dbPath: ':memory:', adminPassword: ADMIN_PASSWORD });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${server.address().port}`;
  admin = new Client();
  const res = await admin.post('/api/admin/login', { password: ADMIN_PASSWORD });
  ok(res, 'admin login (setup)');
});
after(async () => {
  server.closeAllConnections?.();
  await new Promise((resolve) => server.close(resolve));
});

test('health + admin auth', async () => {
  let health = await new Client().get('/api/health');
  if (health.status === 404) health = await new Client().get('/health');
  ok(health, 'health');

  const anon = new Client();
  assert.equal((await anon.get('/api/admin/sessions')).status, 401, 'unauthenticated admin list');
  assert.equal((await anon.post('/api/admin/login', { password: 'wrong' })).status, 401, 'bad password');
  const good = await anon.post('/api/admin/login', { password: ADMIN_PASSWORD });
  ok(good, 'login success');
  ok(await anon.get('/api/admin/sessions'), 'admin list after login');
});

test('session create/join/snapshot, no secret leak, isolation, bad token', async () => {
  const created = await createSession('kiosk', 'A1');
  const detail = await adminDetail(created.session.id);
  assert.ok(detail.simulation?.pin, 'admin sees simulation.pin');

  const participant = await joinAs(created.participantToken);
  const snap = await snapshot(participant);
  assert.equal(snap.session.role, 'kiosk');
  assert.equal(snap.session.id, created.session.id);
  assert.ok(!JSON.stringify(snap).includes(String(detail.simulation.pin)),
    'participant snapshot must not contain the PIN');

  // Another session's participant only ever sees their own session.
  const other = await createSession('guardian', 'P2');
  const otherClient = await joinAs(other.participantToken);
  const otherSnap = await snapshot(otherClient);
  assert.equal(otherSnap.session.id, other.session.id);
  assert.notEqual(otherSnap.session.id, created.session.id);

  assert.equal((await new Client().post('/api/join', { token: 'not-a-real-token' })).status, 401);
});

test('A1 happy path: card+PIN+face verified, proxy prep/gate/handover', async () => {
  const { id, participant } = await kioskAuthFlow('A1');
  assert.equal(statusOf(await snapshot(participant)), 'verified');
  await proxyOk(id, 'prep_started');
  await proxyOk(id, 'gate_opened');
  await proxyOk(id, 'handed_over');
  assert.equal(statusOf(await adminDetail(id)), 'handed_over');
});

test('P2: change_assignment to grandmother', async () => {
  const created = await createSession('guardian', 'P2');
  const participant = await joinAs(created.participantToken);
  const snap = await snapshot(participant);
  const grandma = agentsOf(snap).find((a) => a.relation === '祖母');
  assert.ok(grandma, 'seed has a 祖母 agent');
  await actOk(participant, 'change_assignment', { agentId: grandma.id, reason: '体調不良のため' });
  const afterSnap = await snapshot(participant);
  assert.equal(assignmentAgentId(afterSnap), grandma.id);
});

const newAgentPayload = (photoResult) => ({
  name: '山田 花子', furigana: 'ヤマダ ハナコ', relation: '祖母',
  phone: '090-1234-5678', birthDate: '1960-04-01', occupation: '主婦',
  consent: true, photoResult,
});

test('P1: register_agent succeeds and grows agents; photo fail is 422', async () => {
  const created = await createSession('guardian', 'P1');
  const participant = await joinAs(created.participantToken);
  const beforeCount = agentsOf(await snapshot(participant)).length;
  await actOk(participant, 'register_agent', newAgentPayload('success'));
  assert.equal(agentsOf(await snapshot(participant)).length, beforeCount + 1);

  const failCreated = await createSession('guardian', 'P1');
  const failClient = await joinAs(failCreated.participantToken);
  const res = await act(failClient, 'register_agent', newAgentPayload('fail'));
  assert.equal(res.status, 422, `photo fail: ${res.text}`);
});

test('A2: first-visit code flow', async () => {
  const { id, participant } = await kioskAuthFlow('A2');
  assert.equal(statusOf(await snapshot(participant)), 'awaiting_first_visit_code');
  const detail = await adminDetail(id);
  assert.ok(detail.simulation?.code, 'admin sees simulation.code');
  await actOk(participant, 'kiosk_code_send', {});
  const codeAction = async (code) => {
    let res = await act(participant, 'kiosk_code', { code });
    if (res.status === 400) res = await act(participant, 'kiosk_code_verify', { code });
    return res;
  };
  const wrong = detail.simulation.code === '000000' ? '111111' : '000000';
  const wrongRes = await codeAction(wrong);
  // A wrong code is a recorded failed attempt: either an HTTP error, or a
  // 2xx whose state stays unverified (awaiting_first_visit_code).
  if (wrongRes.status < 400) {
    assert.notEqual(statusOf(await snapshot(participant)), 'verified',
      'wrong code must not verify');
  }
  ok(await codeAction(detail.simulation.code), 'correct code');
  assert.equal(statusOf(await snapshot(participant)), 'verified');
});

test('QR: kiosk_qr with simulation.qrCode verifies', async () => {
  const created = await createSession('kiosk', 'A1');
  const detail = await adminDetail(created.session.id);
  assert.ok(detail.simulation?.qrCode, 'admin sees simulation.qrCode');
  const participant = await joinAs(created.participantToken);
  const snap = await snapshot(participant);
  const agentId = assignmentAgentId(detail) ?? assignmentAgentId(snap) ?? agentsOf(snap)[0]?.id;
  await actOk(participant, 'kiosk_select', { choice: 'agent', role: 'agent', agentId });
  await actOk(participant, 'kiosk_qr', {
    qrCode: detail.simulation.qrCode, code: detail.simulation.qrCode, token: detail.simulation.qrCode,
  });
  assert.equal(statusOf(await snapshot(participant)), 'verified');
});

test('A3 safety: face failure blocks all proxy handover steps (409 SAFETY_BLOCKED)', async () => {
  const { id, participant } = await kioskAuthFlow('A3');
  assert.equal(statusOf(await snapshot(participant)), 'auth_failed');
  for (const action of ['prep_started', 'gate_opened', 'handed_over']) {
    const res = await proxy(id, action);
    assert.equal(res.status, 409, `${action}: ${res.text}`);
    assert.equal(res.json?.error?.code, 'SAFETY_BLOCKED', `${action} error code`);
  }
});

test('A4 safety: unregistered visitor blocked, gate stays shut (409)', async () => {
  const { id, participant } = await kioskAuthFlow('A4');
  assert.equal(statusOf(await snapshot(participant)), 'blocked_unregistered');
  const res = await proxy(id, 'gate_opened');
  assert.equal(res.status, 409, `gate_opened: ${res.text}`);
});

test('T3: teacher must confirm identity before prep', async () => {
  const created = await createSession('teacher', 'T3');
  const id = created.session.id;
  const detail = await adminDetail(id);
  const childId = handoverChildId(detail);
  assert.ok(childId, 'admin detail exposes handover.childId');
  await proxyOk(id, 'auth_verified', { agentId: assignmentAgentId(detail) });
  const participant = await joinAs(created.participantToken);

  const early = await act(participant, 'teacher_prep', {});
  assert.equal(early.status, 409, `prep before identity: ${early.text}`);
  const wrong = await act(participant, 'identity_confirm', { childId: 'wrong-child-id' });
  assert.equal(wrong.status, 409, `wrong childId: ${wrong.text}`);
  await actOk(participant, 'identity_confirm', { childId });
  await actOk(participant, 'teacher_prep', {});
});

test('agent mismatch: proxy auth_verified with non-assigned agent is 409', async () => {
  const created = await createSession('kiosk', 'A1');
  const detail = await adminDetail(created.session.id);
  const assigned = assignmentAgentId(detail);
  const otherAgent = agentsOf(detail).find((a) => a.id !== assigned);
  assert.ok(otherAgent, 'seed has another agent');
  const res = await proxy(created.session.id, 'auth_verified', { agentId: otherAgent.id });
  assert.equal(res.status, 409, `mismatch: ${res.text}`);
});

test('records split by actor, task scoring, exports', async () => {
  const { id } = await kioskAuthFlow('A1');
  await proxyOk(id, 'prep_started');
  const task = (body) => admin.post(`/api/admin/sessions/${id}/task`, body);
  ok(await task({ action: 'start' }), 'task start');
  ok(await task({ action: 'hint', text: '身分証をかざしてください', hintText: '身分証をかざしてください' }), 'task hint');
  ok(await task({
    action: 'finish', outcome: 'independent', understanding: 'understood',
    safetyOutcome: 'safe', safety: 'safe', phoneNeeded: false,
    teacherInterventions: 0, stuckPoint: '', quote: 'できました',
  }), 'task finish');

  const detail = await adminDetail(id);
  const actors = new Set((detail.events ?? []).map((e) => e.actor_type ?? e.actorType));
  assert.ok(actors.has('participant'), `participant events present: ${[...actors]}`);
  assert.ok(actors.has('admin'), `admin events present: ${[...actors]}`);

  const record = await admin.get(`/api/admin/sessions/${id}/export?format=record`);
  ok(record, 'export record');
  assert.match(record.text, /independent/, 'record CSV contains outcome');
  const eventsCsv = await admin.get(`/api/admin/sessions/${id}/export?format=events`);
  ok(eventsCsv, 'export events');
  assert.ok(eventsCsv.text.length > 0 && eventsCsv.text.includes(','));
  const jsonExport = await admin.get(`/api/admin/sessions/${id}/export?format=json`);
  ok(jsonExport, 'export json');
  assert.ok(jsonExport.json && typeof jsonExport.json === 'object', 'json export parses');
});

test('token disable blocks participant; reissue allows rejoin', async () => {
  const created = await createSession('guardian', 'P2');
  const id = created.session.id;
  const participant = await joinAs(created.participantToken);
  ok(await participant.get('/api/me/snapshot'), 'snapshot before disable');

  const control = (action) => admin.post(`/api/admin/sessions/${id}/control`, { action });
  ok(await control('disable'), 'disable');
  assert.equal((await participant.get('/api/me/snapshot')).status, 401, 'disabled token snapshot');

  const reissued = await control('reissue');
  ok(reissued, 'reissue');
  const newToken = reissued.json?.participantToken ?? reissued.json?.token ??
    reissued.json?.newToken ?? deepFind(reissued.json, 'participantToken');
  assert.ok(newToken, `reissue returns a token: ${reissued.text}`);
  assert.notEqual(newToken, created.participantToken);
  const rejoined = await joinAs(newToken);
  ok(await rejoined.get('/api/me/snapshot'), 'snapshot after reissue');
});

test('i18n: ja/ko key sets identical and >= 150 keys', () => {
  const jaKeys = Object.keys(dict.ja).sort();
  const koKeys = Object.keys(dict.ko).sort();
  assert.deepEqual(koKeys, jaKeys);
  assert.ok(jaKeys.length >= 150, `key count ${jaKeys.length}`);
  for (const k of jaKeys) {
    assert.ok(dict.ja[k]?.length > 0, `ja ${k} non-empty`);
    assert.ok(dict.ko[k]?.length > 0, `ko ${k} non-empty`);
  }
});

test('15 concurrent sessions get unique ids', async () => {
  const roles = ['guardian', 'kiosk', 'teacher'];
  const created = await Promise.all(Array.from({ length: 15 }, (_, i) =>
    admin.post('/api/admin/sessions', {
      role: roles[i % 3], taskCode: ['P1', 'A1', 'T1'][i % 3], label: `concurrent-${i}`,
    })));
  for (const res of created) ok(res, 'concurrent create');
  const ids = created.map((r) => r.json.session.id);
  assert.equal(new Set(ids).size, 15, 'unique session ids');
  const list = await admin.get('/api/admin/sessions');
  ok(list, 'list sessions');
  const listed = (list.json.sessions ?? list.json ?? []).map((s) => s.id);
  for (const id of ids) assert.ok(listed.includes(id), `listed ${id}`);
});
