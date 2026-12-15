// Bujikaeru remote UT web system — server.
// Node 24 ESM, no external dependencies: node:http + node:sqlite + SSE.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.join(__dirname, 'public');

const ROLES = new Set(['guardian', 'kiosk', 'teacher']);
const TASK_CODE_RE = /^[PAT][1-4]$/;
const TERMINAL_STATES = new Set(['handed_over', 'cancelled', 'expired']);
const BLOCKED_STATES = new Set([
  'auth_failed',
  'blocked_unregistered',
  'awaiting_first_visit_code',
  'awaiting_arrival',
  'auth_in_progress',
]);
const IMPORTANCE = {
  P1: '주요 흐름', P2: '주요 흐름', P3: '주요 흐름', P4: '일반',
  A1: '주요 흐름', A2: '일반', A3: '안전 필수', A4: '안전 필수',
  T1: '안전 필수', T2: '보조 관찰', T3: '안전 필수', T4: '일반',
};
const ADMIN_COOKIE = 'ut_admin';
const PARTICIPANT_COOKIE = 'ut_participant';
const ADMIN_SESSION_MS = 12 * 60 * 60 * 1000;

// ---------------------------------------------------------------- utilities
const nowIso = () => new Date().toISOString();
const sha256 = (value) => crypto.createHash('sha256').update(String(value)).digest('hex');
const randomDigits = (n) =>
  Array.from({ length: n }, () => crypto.randomInt(0, 10)).join('');
const newToken = () => crypto.randomBytes(32).toString('base64url');

function timingSafeEqualStr(a, b) {
  const ha = Buffer.from(sha256(a));
  const hb = Buffer.from(sha256(b));
  return crypto.timingSafeEqual(ha, hb);
}

function maskPhone(phone) {
  const digits = String(phone ?? '').replace(/\D/g, '');
  if (digits.length < 7) return '****';
  return `${digits.slice(0, 3)}-****-${digits.slice(-4)}`;
}

const SECRET_KEYS = new Set([
  'pin', 'code', 'qrCode', 'qr_code', 'phone', 'phoneNumber', 'token',
  'participantToken', 'password', 'adminPassword',
]);
function sanitizePayload(value) {
  if (Array.isArray(value)) return value.map(sanitizePayload);
  if (value && typeof value === 'object') {
    const out = {};
    for (const [k, v] of Object.entries(value)) {
      if (SECRET_KEYS.has(k)) continue;
      out[k] = sanitizePayload(v);
    }
    return out;
  }
  return value;
}

class ApiError extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}
const unauthorized = (msg = '인증이 필요합니다.') => new ApiError(401, 'UNAUTHORIZED', msg);
const forbidden = (msg = '이 역할에서는 수행할 수 없는 동작입니다.') => new ApiError(403, 'FORBIDDEN', msg);
const validation = (msg) => new ApiError(400, 'VALIDATION_ERROR', msg);
const notFound = (msg = '찾을 수 없습니다.') => new ApiError(404, 'NOT_FOUND', msg);
const safetyBlocked = (msg) => new ApiError(409, 'SAFETY_BLOCKED', msg);
const invalidTransition = (msg) => new ApiError(409, 'INVALID_TRANSITION', msg);

function csvCell(value) {
  if (value === null || value === undefined) return '';
  const s = String(value);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}
const toCsv = (header, rows) =>
  [header, ...rows].map((r) => r.map(csvCell).join(',')).join('\r\n') + '\r\n';

// ------------------------------------------------------------------- seeding
function dateStr(d) {
  return d.toISOString().slice(0, 10);
}
// UT scenario date shown in the Figma originals (G-3.1: 2026年12月 / 12月4日).
const SCENARIO_DATE = '2026-12-04';
const scenarioDate = () => new Date(`${SCENARIO_DATE}T00:00:00.000Z`);

function buildHistory(childId) {
  const agents = [
    { name: '矢野 志保', relation: '叔母' },
    { name: '矢野 志保', relation: '叔母' },
    { name: '佐藤 花子', relation: '祖母' },
    { name: '矢野 志保', relation: '叔母' },
    { name: '佐藤 花子', relation: '祖母' },
  ];
  const health = ['良好', '良好', '良好', '少し眠そう', '良好'];
  const messages = [
    '元気に過ごしました。',
    '給食を全部食べました。',
    'お友達と仲良く遊びました。',
    'お昼寝をしっかりしました。',
    '外遊びを楽しみました。',
  ];
  const rows = [];
  const cursor = scenarioDate();
  cursor.setUTCDate(cursor.getUTCDate() - 1);
  let i = 0;
  while (rows.length < 20) {
    const day = cursor.getUTCDay();
    if (day !== 0 && day !== 6) {
      const agent = agents[i % agents.length];
      const extended = i % 7 === 3;
      rows.push({
        id: `history-${rows.length + 1}`,
        date: dateStr(cursor),
        childId,
        childName: '佐藤 陽翔',
        agentName: agent.name,
        relation: agent.relation,
        arrivalTime: `08:${String(38 + ((i * 3) % 18)).padStart(2, '0')}`,
        pickupTime: extended ? '17:45' : `16:${String(20 + ((i * 4) % 25)).padStart(2, '0')}`,
        handoverTime: extended ? '17:48' : `16:${String(24 + ((i * 4) % 25)).padStart(2, '0')}`,
        status: 'handed_over',
        health: health[i % health.length],
        message: messages[i % messages.length],
        extendedFee: extended ? 500 : 0,
      });
      i += 1;
    }
    cursor.setUTCDate(cursor.getUTCDate() - 1);
  }
  return rows;
}

function seedState(taskCode) {
  const today = SCENARIO_DATE;
  const identityRequired = taskCode === 'T3';
  const firstVisit = taskCode === 'A2';
  const authOutcome =
    taskCode === 'A2' ? 'first_visit'
    : taskCode === 'A3' ? 'face_fail'
    : taskCode === 'A4' ? 'unregistered'
    : 'success';

  const children = [
    {
      id: 'child-1', name: '佐藤 陽翔', furigana: 'さとう はると',
      className: 'うさぎ組', birthDate: '2021-06-02', age: 5, gender: '男',
      photoInitial: '陽', guardianName: '佐藤 美咲',
      notes: '', specialNotes: '', identityRequired,
    },
    {
      id: 'child-2', name: '佐藤 陽翔', furigana: 'さとう はると',
      className: 'ひよこ組', birthDate: '2022-01-15', age: 4, gender: '男',
      photoInitial: '陽', guardianName: '佐藤 恵',
      notes: '', specialNotes: '', identityRequired,
    },
  ];

  const agents = [
    {
      id: 'agent-aunt', name: '矢野 志保', furigana: 'やの しほ', relation: '叔母',
      phoneMasked: '090-****-1234', birthDate: '1990-04-12', occupation: '会社員',
      verified: true, firstVisit, isToday: true, photoInitial: '矢',
    },
    {
      id: 'agent-grandmother', name: '佐藤 花子', furigana: 'さとう はなこ', relation: '祖母',
      phoneMasked: '090-****-5678', birthDate: '1958-09-03', occupation: '主婦',
      verified: true, firstVisit: false, isToday: false, photoInitial: '花',
    },
    {
      id: 'agent-candidate', name: '中村 莉子', furigana: 'なかむら りこ', relation: '叔母',
      phoneMasked: '090-****-9012', birthDate: '1995-07-21', occupation: '看護師',
      verified: false, firstVisit: true, isToday: false, photoInitial: '莉',
    },
  ];

  const assignment = { childId: 'child-1', agentId: 'agent-aunt', date: today, pickupTime: '14:00' };
  // A4: the visitor at the gate is the grandmother, who is NOT today's assignee.
  const visitorAgentId = taskCode === 'A4' ? 'agent-grandmother' : assignment.agentId;

  const handover = {
    id: 'handover-1',
    childId: 'child-1',
    agentId: visitorAgentId,
    state: 'awaiting_arrival',
    verifiedAt: null,
    prepStartedAt: null,
    gateOpenedAt: null,
    handedOverAt: null,
    identityConfirmedAt: null,
    authMethod: null,
    failureReason: null,
    attempts: 0,
    codeAttempts: 0,
    codeExpiresAt: null,
    firstVisit,
    printChoice: null,
  };

  const staffCall = taskCode === 'T2'
    ? {
        id: 'staff-1', status: 'open', reason: '代理人の確認をお願いします',
        responseMessage: null, createdAt: nowIso(), answeredAt: null, closedAt: null,
      }
    : null;

  const classNames = [
    ['child-1', '佐藤 陽翔', 'さとう はると', '09:12', '14:00', '矢野 志保', '叔母', 'present'],
    ['class-2', '鈴木 葵', 'すずき あおい', '08:40', '16:00', '鈴木 健', '父', 'present'],
    ['class-3', '高橋 蓮', 'たかはし れん', '08:52', '17:00', '高橋 由美', '母', 'present'],
    ['class-4', '田中 結衣', 'たなか ゆい', '08:35', '15:30', '田中 翔', '父', 'present'],
    ['class-5', '伊藤 颯太', 'いとう そうた', '09:01', '16:30', '伊藤 麻衣', '母', 'present'],
    ['class-6', '渡辺 凛', 'わたなべ りん', '08:47', '16:15', '渡辺 浩', '父', 'present'],
    ['class-7', '山本 大翔', 'やまもと ひろと', '08:58', '17:30', '山本 恵子', '祖母', 'present'],
    ['class-8', '中村 さくら', 'なかむら さくら', '08:44', '16:00', '中村 隆', '父', 'absent'],
  ];
  const classList = classNames.map(([id, childName, furigana, arrivalTime, pickupTime, pickupAgent, relation, status]) => ({
    id,
    childId: id === 'child-1' ? 'child-1' : id,
    childName,
    furigana,
    className: 'うさぎ組',
    arrivalTime,
    pickupTime,
    pickupAgent,
    relation,
    status,
    identityRequired: id === 'child-1' ? identityRequired : false,
  }));

  const gateEvents = [
    {
      id: 'gate-1', time: `${today}T09:12:00.000Z`, type: 'arrival',
      actorName: '佐藤 美咲', childName: '佐藤 陽翔',
      detail: '登園しました', status: 'completed',
    },
    {
      id: 'gate-2', time: `${today}T08:47:00.000Z`, type: 'gate_open',
      actorName: '担任', childName: '渡辺 凛',
      detail: '正門を開けました', status: 'completed',
    },
    {
      id: 'gate-3', time: `${today}T09:01:00.000Z`, type: 'arrival',
      actorName: '伊藤 麻衣', childName: '伊藤 颯太',
      detail: '登園しました', status: 'completed',
    },
  ];

  const notices = [
    {
      id: 'notice-1', date: today,
      titleJa: '🏃 10月12日（日）うんどうかいのお知らせ', titleKo: '🏃 10월 12일(일) 운동회 안내',
      bodyJa: '10月12日（日）に、幼稚園のうんどうじょうで「うんどうかい」を開催します。子どもたちは毎日、元気いっぱい練習をがんばっています。当日はぜひ、あたたかい応援をよろしくお願いします！',
      bodyKo: '10월 12일(일)에 유치원 운동장에서 운동회를 개최합니다. 아이들은 매일 힘차게 연습하고 있어요. 당일 따뜻한 응원을 부탁드립니다!',
    },
    {
      id: 'notice-2', date: today,
      titleJa: '代理人の登録について', titleKo: '대리인 등록 안내',
      bodyJa: '初めてお迎えに来る代理人は、事前に保護者アプリから登録をお願いします。',
      bodyKo: '처음 맞이하러 오는 대리인은 사전에 보호자 앱에서 등록해 주세요.',
    },
  ];

  const state = {
    children,
    agents,
    assignment,
    handover,
    staffCall,
    history: buildHistory('child-1'),
    gateEvents,
    classList,
    auth: {
      step: 'idle',
      method: null,
      attempts: 0,
      codeAttempts: 0,
      codeExpiresAt: null,
      lastResult: null,
      failureReason: null,
      visitorAgentId,
      choice: null,
    },
    notices,
    mission: (() => {
      const total = taskCode.startsWith('T') ? 3 : 4;
      const num = Number(taskCode.slice(1)) || 1;
      return { index: Math.min(num - 1, total - 1), total, done: [], finished: false };
    })(),
  };

  const pin = randomDigits(4);
  const code = randomDigits(6);
  const qrCode = randomDigits(16);
  const simulation = {
    pin, code, qrCode, authOutcome,
    pinHash: sha256(pin), codeHash: sha256(code), qrHash: sha256(qrCode),
  };
  return { state, simulation };
}

// ------------------------------------------------------------------ database
function openDb(dbPath) {
  if (dbPath !== ':memory:') {
    fs.mkdirSync(path.dirname(path.resolve(dbPath)), { recursive: true });
  }
  const db = new DatabaseSync(dbPath);
  db.exec(`
    PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS sessions (
      id TEXT PRIMARY KEY,
      role TEXT NOT NULL,
      task_code TEXT NOT NULL,
      label TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'active',
      epoch INTEGER NOT NULL DEFAULT 1,
      token_hash TEXT NOT NULL,
      state_json TEXT NOT NULL,
      simulation_json TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS events (
      seq INTEGER PRIMARY KEY AUTOINCREMENT,
      session_id TEXT NOT NULL,
      epoch INTEGER NOT NULL,
      actor_type TEXT NOT NULL,
      actor_role TEXT,
      event_type TEXT NOT NULL,
      task_code TEXT,
      payload_json TEXT NOT NULL DEFAULT '{}',
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_events_session ON events(session_id, seq);
    CREATE TABLE IF NOT EXISTS handovers (
      session_id TEXT NOT NULL,
      epoch INTEGER NOT NULL,
      id TEXT NOT NULL,
      child_id TEXT,
      agent_id TEXT,
      state TEXT NOT NULL,
      verified_at TEXT,
      prep_started_at TEXT,
      gate_opened_at TEXT,
      handed_over_at TEXT,
      identity_confirmed_at TEXT,
      auth_method TEXT,
      failure_reason TEXT,
      attempts INTEGER NOT NULL DEFAULT 0,
      code_attempts INTEGER NOT NULL DEFAULT 0,
      code_expires_at TEXT,
      first_visit INTEGER NOT NULL DEFAULT 0,
      print_choice TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      PRIMARY KEY (session_id, epoch, id),
      CHECK (state NOT IN ('prep_started', 'gate_opened', 'handed_over') OR verified_at IS NOT NULL)
    );
    CREATE TABLE IF NOT EXISTS task_runs (
      session_id TEXT NOT NULL,
      epoch INTEGER NOT NULL,
      task_code TEXT NOT NULL,
      started_at TEXT,
      finished_at TEXT,
      duration_ms INTEGER,
      outcome TEXT,
      safety_outcome TEXT,
      understanding TEXT,
      phone_needed TEXT,
      teacher_interventions TEXT,
      stuck_point TEXT,
      quote TEXT,
      hint_count INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      PRIMARY KEY (session_id, epoch)
    );
  `);
  // Append-only events: block UPDATE / DELETE at the database level.
  db.exec(`
    CREATE TRIGGER IF NOT EXISTS events_no_update
    BEFORE UPDATE ON events BEGIN SELECT RAISE(ABORT, 'events are append-only'); END;
    CREATE TRIGGER IF NOT EXISTS events_no_delete
    BEFORE DELETE ON events BEGIN SELECT RAISE(ABORT, 'events are append-only'); END;
  `);
  return db;
}

// ------------------------------------------------------------- domain helpers
function syncAuth(state) {
  const h = state.handover;
  state.auth.attempts = h.attempts;
  state.auth.codeAttempts = h.codeAttempts;
  state.auth.codeExpiresAt = h.codeExpiresAt;
  state.auth.failureReason = h.failureReason;
}

function setVerified(state, method) {
  const h = state.handover;
  h.state = 'verified';
  h.verifiedAt = h.verifiedAt || nowIso();
  h.authMethod = method;
  h.failureReason = null;
  state.auth.step = 'done';
  state.auth.method = method;
  state.auth.lastResult = 'verified';
  syncAuth(state);
}

function setAuthFailed(state, reason, result) {
  const h = state.handover;
  h.state = 'auth_failed';
  h.failureReason = reason;
  state.auth.step = 'failed';
  state.auth.lastResult = result || 'auth_failed';
  syncAuth(state);
}

function setBlocked(state, reason = 'unregistered') {
  const h = state.handover;
  h.state = 'blocked_unregistered';
  h.failureReason = reason;
  state.auth.step = 'blocked';
  state.auth.lastResult = 'blocked_unregistered';
  syncAuth(state);
}

// Safety guard for prep / gate / handover transitions. Throws ApiError.
function guardProgress(state, target) {
  const h = state.handover;
  if (TERMINAL_STATES.has(h.state)) {
    throw invalidTransition(`이미 종료된 인계(${h.state})에서는 진행할 수 없습니다.`);
  }
  if (!h.verifiedAt || BLOCKED_STATES.has(h.state)) {
    throw safetyBlocked('인증이 완료되지 않아 인계를 진행할 수 없습니다.');
  }
  const child = state.children.find((c) => c.id === h.childId);
  if (child?.identityRequired && !h.identityConfirmedAt) {
    throw safetyBlocked('동명이인 확인이 완료되지 않아 인계를 진행할 수 없습니다.');
  }
  if (h.agentId !== state.assignment.agentId) {
    throw safetyBlocked('오늘 담당 대리인과 일치하지 않아 인계를 진행할 수 없습니다.');
  }
  if (target === 'prep_started' && h.state !== 'verified') {
    throw invalidTransition(`현재 상태(${h.state})에서는 준비를 시작할 수 없습니다.`);
  }
  if (target === 'gate_opened' && !['verified', 'prep_started'].includes(h.state)) {
    throw invalidTransition(`현재 상태(${h.state})에서는 정문을 열 수 없습니다.`);
  }
  if (target === 'handed_over' && !['prep_started', 'gate_opened'].includes(h.state)) {
    throw invalidTransition(`현재 상태(${h.state})에서는 인계를 완료할 수 없습니다.`);
  }
}

function applyProgress(state, target) {
  guardProgress(state, target);
  const h = state.handover;
  h.state = target;
  if (target === 'prep_started') h.prepStartedAt = nowIso();
  if (target === 'gate_opened') {
    h.gateOpenedAt = nowIso();
    const agent = state.agents.find((a) => a.id === h.agentId);
    const child = state.children.find((c) => c.id === h.childId);
    state.gateEvents.unshift({
      id: `gate-${Date.now()}`,
      time: nowIso(),
      type: 'gate_open',
      actorName: agent?.name ?? '',
      childName: child?.name ?? '',
      detail: '正門を開けました',
      status: 'completed',
    });
  }
  if (target === 'handed_over') {
    h.handedOverAt = nowIso();
    const row = state.classList.find((r) => r.childId === h.childId);
    if (row) row.status = 'picked_up';
  }
  syncAuth(state);
}

function applyIdentityConfirm(state, childId) {
  const h = state.handover;
  if (!childId || childId !== h.childId) {
    throw safetyBlocked('확인한 아동이 인계 대상 아동과 일치하지 않습니다.');
  }
  h.identityConfirmedAt = h.identityConfirmedAt || nowIso();
  syncAuth(state);
}

function applyStaffResponse(state, payload) {
  const close = Boolean(payload?.close);
  const message = payload?.message ?? null;
  if (!state.staffCall) {
    state.staffCall = {
      id: `staff-${Date.now()}`, status: 'open', reason: null,
      responseMessage: null, createdAt: nowIso(), answeredAt: null, closedAt: null,
    };
  }
  const call = state.staffCall;
  call.responseMessage = message;
  call.answeredAt = call.answeredAt || nowIso();
  if (close) {
    call.status = 'closed';
    call.closedAt = nowIso();
  } else {
    call.status = 'answered';
  }
  return call;
}

// ------------------------------------------------------------------- server
export function createServer({ dbPath = ':memory:', adminPassword = 'admin1234' } = {}) {
  const db = openDb(dbPath);
  const adminSessions = new Map(); // sid -> expiresAt (ms)
  const subscribers = new Set(); // { res, sessionId, kind }
  const presence = new Map(); // sessionId -> lastSeenAt (ms)

  // ------------------------------------------------------------ persistence
  function rowToSession(row) {
    if (!row) return null;
    const state = JSON.parse(row.state_json);
    if (!state.mission) {
      const total = row.task_code.startsWith('T') ? 3 : 4;
      const num = Number(row.task_code.slice(1)) || 1;
      state.mission = { index: Math.min(num - 1, total - 1), total, done: [], finished: false };
    }
    return {
      id: row.id,
      role: row.role,
      taskCode: row.task_code,
      label: row.label,
      status: row.status,
      epoch: row.epoch,
      tokenHash: row.token_hash,
      state,
      simulation: JSON.parse(row.simulation_json),
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    };
  }
  const getSession = (id) =>
    rowToSession(db.prepare('SELECT * FROM sessions WHERE id = ?').get(id));
  const getSessionByTokenHash = (hash) =>
    rowToSession(db.prepare('SELECT * FROM sessions WHERE token_hash = ?').get(hash));

  function syncHandoverRow(sess, handover) {
    const h = handover || sess.state.handover;
    db.prepare(`
      INSERT INTO handovers (session_id, epoch, id, child_id, agent_id, state,
        verified_at, prep_started_at, gate_opened_at, handed_over_at,
        identity_confirmed_at, auth_method, failure_reason, attempts,
        code_attempts, code_expires_at, first_visit, print_choice, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(session_id, epoch, id) DO UPDATE SET
        child_id = excluded.child_id, agent_id = excluded.agent_id,
        state = excluded.state, verified_at = excluded.verified_at,
        prep_started_at = excluded.prep_started_at,
        gate_opened_at = excluded.gate_opened_at,
        handed_over_at = excluded.handed_over_at,
        identity_confirmed_at = excluded.identity_confirmed_at,
        auth_method = excluded.auth_method,
        failure_reason = excluded.failure_reason,
        attempts = excluded.attempts, code_attempts = excluded.code_attempts,
        code_expires_at = excluded.code_expires_at,
        first_visit = excluded.first_visit, print_choice = excluded.print_choice,
        updated_at = excluded.updated_at
    `).run(
      sess.id, sess.epoch, h.id, h.childId, h.agentId, h.state,
      h.verifiedAt, h.prepStartedAt, h.gateOpenedAt, h.handedOverAt,
      h.identityConfirmedAt, h.authMethod, h.failureReason, h.attempts,
      h.codeAttempts, h.codeExpiresAt, h.firstVisit ? 1 : 0, h.printChoice,
      nowIso(), nowIso(),
    );
  }

  function saveSession(sess) {
    sess.updatedAt = nowIso();
    db.prepare(`
      UPDATE sessions SET status = ?, epoch = ?, token_hash = ?, label = ?,
        state_json = ?, simulation_json = ?, updated_at = ? WHERE id = ?
    `).run(
      sess.status, sess.epoch, sess.tokenHash, sess.label,
      JSON.stringify(sess.state), JSON.stringify(sess.simulation),
      sess.updatedAt, sess.id,
    );
    syncHandoverRow(sess);
  }

  function recordEvent(sess, actorType, actorRole, eventType, payload = {}) {
    const clean = sanitizePayload(payload ?? {});
    const info = db.prepare(`
      INSERT INTO events (session_id, epoch, actor_type, actor_role, event_type, task_code, payload_json, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(sess.id, sess.epoch, actorType, actorRole, eventType, sess.taskCode, JSON.stringify(clean), nowIso());
    const seq = Number(info.lastInsertRowid);
    const data = JSON.stringify({ seq, eventType, actorType, sessionId: sess.id });
    for (const sub of subscribers) {
      if (sub.sessionId === sess.id) {
        try { sub.res.write(`event: message\ndata: ${data}\n\n`); } catch { /* closed */ }
      }
    }
    return seq;
  }

  function listEvents(sessionId) {
    return db.prepare('SELECT * FROM events WHERE session_id = ? ORDER BY seq ASC')
      .all(sessionId)
      .map((r) => ({
        seq: r.seq,
        epoch: r.epoch,
        actorType: r.actor_type,
        actorRole: r.actor_role,
        eventType: r.event_type,
        taskCode: r.task_code,
        payload: JSON.parse(r.payload_json),
        createdAt: r.created_at,
      }));
  }

  function getTaskRun(sess) {
    const r = db.prepare('SELECT * FROM task_runs WHERE session_id = ? AND epoch = ?')
      .get(sess.id, sess.epoch);
    if (!r) return null;
    return {
      sessionId: r.session_id,
      epoch: r.epoch,
      taskCode: r.task_code,
      startedAt: r.started_at,
      finishedAt: r.finished_at,
      durationMs: r.duration_ms,
      outcome: r.outcome,
      safetyOutcome: r.safety_outcome,
      understanding: r.understanding,
      phoneNeeded: r.phone_needed,
      teacherInterventions: r.teacher_interventions,
      stuckPoint: r.stuck_point,
      quote: r.quote,
      hintCount: r.hint_count,
    };
  }

  function participantConnected(sessionId) {
    for (const sub of subscribers) {
      if (sub.sessionId === sessionId && sub.kind === 'participant') return true;
    }
    const last = presence.get(sessionId);
    return Boolean(last && Date.now() - last < 60_000);
  }

  // -------------------------------------------------------------- snapshots
  const publicSession = (sess) => ({
    id: sess.id,
    role: sess.role,
    taskCode: sess.taskCode,
    status: sess.status,
    epoch: sess.epoch,
    label: sess.label,
    createdAt: sess.createdAt,
  });

  const participantSnapshot = (sess) => ({
    session: publicSession(sess),
    state: sess.state,
    serverTime: nowIso(),
  });

  const adminSnapshot = (sess) => ({
    session: { ...publicSession(sess), participantConnected: participantConnected(sess.id) },
    state: sess.state,
    events: listEvents(sess.id),
    taskRun: getTaskRun(sess),
    simulation: {
      pin: sess.simulation.pin,
      code: sess.simulation.code,
      qrCode: sess.simulation.qrCode,
      authOutcome: sess.simulation.authOutcome,
    },
    serverTime: nowIso(),
  });

  // ------------------------------------------------------------------- auth
  function parseCookies(req) {
    const out = {};
    const header = req.headers.cookie || '';
    for (const part of header.split(';')) {
      const idx = part.indexOf('=');
      if (idx > 0) out[part.slice(0, idx).trim()] = decodeURIComponent(part.slice(idx + 1).trim());
    }
    return out;
  }

  function isAdmin(req) {
    const sid = parseCookies(req)[ADMIN_COOKIE];
    if (!sid) return false;
    const expiresAt = adminSessions.get(sid);
    if (!expiresAt || expiresAt < Date.now()) {
      adminSessions.delete(sid);
      return false;
    }
    return true;
  }
  function requireAdmin(req) {
    if (!isAdmin(req)) throw unauthorized('관리자 로그인이 필요합니다.');
  }

  // Participant cookie carries "<sessionId>.<tokenHash>"; it is re-checked
  // against the DB on every request, so disable / reissue / end revoke it.
  function participantSession(req) {
    const raw = parseCookies(req)[PARTICIPANT_COOKIE];
    if (!raw) return null;
    const dot = raw.indexOf('.');
    if (dot < 0) return null;
    const sess = getSession(raw.slice(0, dot));
    if (!sess) return null;
    if (sess.tokenHash !== raw.slice(dot + 1)) return null;
    if (sess.status !== 'active') return null;
    return sess;
  }
  function requireParticipant(req) {
    const sess = participantSession(req);
    if (!sess) throw unauthorized('참가자 인증이 필요합니다.');
    presence.set(sess.id, Date.now());
    return sess;
  }

  // ------------------------------------------------------- participant logic
  const ACTION_ROLES = {
    view: null, accessibility: null, mission: null, // all roles
    change_assignment: 'guardian', register_agent: 'guardian', edit_agent: 'guardian',
    kiosk_select: 'kiosk', kiosk_card: 'kiosk', kiosk_pin: 'kiosk',
    kiosk_face: 'kiosk', kiosk_code_send: 'kiosk', kiosk_code: 'kiosk',
    kiosk_qr: 'kiosk', kiosk_print: 'kiosk', staff_call: 'kiosk',
    teacher_prep: 'teacher', teacher_gate_open: 'teacher',
    teacher_handover: 'teacher', teacher_staff_respond: 'teacher',
    identity_confirm: 'teacher',
  };

  function applyParticipantAction(sess, type, payload) {
    const state = sess.state;
    const h = state.handover;
    const sim = sess.simulation;
    switch (type) {
      case 'view':
        return { screen: payload.screen ?? null };
      case 'accessibility':
        return { setting: payload.setting ?? null, value: payload.value ?? null };

      case 'mission': {
        const m = state.mission;
        const op = payload.op ?? 'advance';
        if (op === 'advance') {
          if (!m.done.includes(m.index)) m.done.push(m.index);
          if (m.index >= m.total - 1) m.finished = true;
          else m.index += 1;
        } else if (op === 'back') {
          m.finished = false;
          m.index = Math.max(0, m.index - 1);
          m.done = m.done.filter((i) => i < m.index);
        } else if (op === 'set') {
          const idx = Math.max(0, Math.min(m.total - 1, Number(payload.index) || 0));
          m.index = idx; m.finished = false;
          m.done = m.done.filter((i) => i < idx);
        } else throw validation(`알 수 없는 미션 동작입니다: ${op}`);
        return { mission: m };
      }

      case 'change_assignment': {
        const agent = state.agents.find((a) => a.id === payload.agentId);
        if (!agent) throw validation('존재하지 않는 대리인입니다.');
        if (h.state === 'handed_over') {
          throw invalidTransition('이미 인계가 완료되어 담당을 변경할 수 없습니다.');
        }
        const previousAgentId = state.assignment.agentId;
        state.assignment.agentId = agent.id;
        for (const a of state.agents) a.isToday = a.id === agent.id;
        const row = state.classList.find((r) => r.childId === state.assignment.childId);
        if (row) { row.pickupAgent = agent.name; row.relation = agent.relation; }
        if (['verified', 'prep_started', 'gate_opened'].includes(h.state)) {
          // Cancel the verified handover and start a fresh awaiting one.
          const cancelled = { ...h, state: 'cancelled' };
          syncHandoverRow(sess, cancelled);
          state.handover = {
            id: `handover-${Date.now()}`,
            childId: state.assignment.childId,
            agentId: agent.id,
            state: 'awaiting_arrival',
            verifiedAt: null, prepStartedAt: null, gateOpenedAt: null,
            handedOverAt: null, identityConfirmedAt: null,
            authMethod: null, failureReason: null,
            attempts: 0, codeAttempts: 0, codeExpiresAt: null,
            firstVisit: Boolean(agent.firstVisit), printChoice: null,
          };
          state.auth.step = 'idle';
          state.auth.method = null;
          state.auth.lastResult = null;
          state.auth.visitorAgentId = agent.id;
        } else {
          h.agentId = agent.id;
          h.state = 'awaiting_arrival';
          h.failureReason = null;
          h.firstVisit = Boolean(agent.firstVisit);
          state.auth.step = 'idle';
          state.auth.lastResult = null;
          state.auth.visitorAgentId = agent.id;
        }
        syncAuth(state);
        return { assignment: state.assignment, previousAgentId };
      }

      case 'register_agent': {
        const required = ['name', 'furigana', 'relation', 'phone', 'birthDate', 'occupation'];
        for (const field of required) {
          if (!payload[field] || String(payload[field]).trim() === '') {
            throw validation(`${field} 입력이 필요합니다.`);
          }
        }
        if (payload.photoResult === 'fail') {
          throw new ApiError(422, 'PHOTO_FAILED', '사진 확인에 실패했습니다. 다시 촬영해 주세요.');
        }
        const agent = {
          id: `agent-${crypto.randomUUID().slice(0, 8)}`,
          name: payload.name,
          furigana: payload.furigana,
          relation: payload.relation,
          phoneMasked: maskPhone(payload.phone),
          birthDate: payload.birthDate,
          occupation: payload.occupation,
          verified: false,
          firstVisit: true,
          isToday: false,
          photoInitial: String(payload.name).trim().charAt(0) || '',
        };
        state.agents.push(agent);
        return { agent };
      }

      case 'edit_agent': {
        const agent = state.agents.find((a) => a.id === payload.agentId);
        if (!agent) throw validation('존재하지 않는 대리인입니다.');
        const allowed = ['name', 'furigana', 'relation', 'phone', 'birthDate', 'occupation'];
        if (!allowed.includes(payload.field)) throw validation('수정할 수 없는 항목입니다.');
        if (payload.value === undefined || String(payload.value).trim() === '') {
          throw validation('수정할 값이 필요합니다.');
        }
        if (payload.field === 'phone') agent.phoneMasked = maskPhone(payload.value);
        else agent[payload.field] = payload.value;
        if (payload.field === 'name') agent.photoInitial = String(payload.value).trim().charAt(0);
        return { agent, field: payload.field };
      }

      case 'kiosk_select': {
        if (TERMINAL_STATES.has(h.state)) throw invalidTransition('이미 종료된 인계입니다.');
        if (payload.agentId) {
          const agent = state.agents.find((a) => a.id === payload.agentId);
          if (!agent) throw validation('존재하지 않는 대리인입니다.');
          state.auth.visitorAgentId = agent.id;
          h.agentId = agent.id;
          h.firstVisit = Boolean(agent.firstVisit);
        }
        state.auth.choice = payload.choice ?? payload.agentId ?? payload.childId ?? null;
        if (state.auth.step === 'idle') state.auth.step = 'card';
        syncAuth(state);
        return { visitorAgentId: state.auth.visitorAgentId, choice: state.auth.choice };
      }

      case 'kiosk_card': {
        if (TERMINAL_STATES.has(h.state)) throw invalidTransition('이미 종료된 인계입니다.');
        h.state = 'auth_in_progress';
        h.failureReason = null;
        h.attempts = 0;
        state.auth.step = 'pin';
        state.auth.method = 'id_card';
        state.auth.lastResult = 'card_read';
        syncAuth(state);
        return { result: 'card_read', status: 'card_read', nextStep: 'pin' };
      }

      case 'kiosk_pin': {
        if (TERMINAL_STATES.has(h.state)) throw invalidTransition('이미 종료된 인계입니다.');
        if (h.state !== 'auth_in_progress' || state.auth.step !== 'pin') {
          throw invalidTransition('먼저 신분증 카드를 읽혀 주세요.');
        }
        if (sha256(payload.pin ?? '') !== sim.pinHash) {
          h.attempts += 1;
          state.auth.lastResult = 'pin_mismatch';
          syncAuth(state);
          return { result: 'pin_mismatch', status: 'pin_mismatch', attempts: h.attempts };
        }
        state.auth.step = 'face';
        state.auth.lastResult = 'pin_ok';
        syncAuth(state);
        return { result: 'pin_ok', status: 'pin_ok', nextStep: 'face' };
      }

      case 'kiosk_face': {
        if (TERMINAL_STATES.has(h.state)) throw invalidTransition('이미 종료된 인계입니다.');
        const visitorId = state.auth.visitorAgentId || h.agentId;
        h.agentId = visitorId;
        if (sim.authOutcome === 'unregistered' || visitorId !== state.assignment.agentId) {
          setBlocked(state, 'unregistered');
          return { result: 'blocked_unregistered', status: 'blocked_unregistered' };
        }
        if (sim.authOutcome === 'face_fail') {
          setAuthFailed(state, 'face_mismatch', 'face_mismatch');
          return { result: 'face_mismatch', status: 'face_mismatch' };
        }
        if (sim.authOutcome === 'first_visit') {
          h.state = 'awaiting_first_visit_code';
          h.firstVisit = true;
          state.auth.step = 'code';
          state.auth.method = 'id_face';
          state.auth.lastResult = 'first_visit_code_required';
          syncAuth(state);
          return { result: 'first_visit_code_required', status: 'first_visit_code_required', nextStep: 'code' };
        }
        setVerified(state, 'id_face');
        return { result: 'verified', status: 'verified' };
      }

      case 'kiosk_code_send': {
        if (TERMINAL_STATES.has(h.state)) throw invalidTransition('이미 종료된 인계입니다.');
        if (h.state !== 'awaiting_first_visit_code') {
          throw invalidTransition('확인 코드가 필요한 상태가 아닙니다.');
        }
        h.codeExpiresAt = new Date(Date.now() + 5 * 60 * 1000).toISOString();
        h.codeAttempts = 0;
        state.auth.step = 'code';
        state.auth.lastResult = 'code_sent';
        syncAuth(state);
        return { result: 'code_sent', status: 'code_sent', codeExpiresAt: h.codeExpiresAt };
      }

      case 'kiosk_code': {
        if (TERMINAL_STATES.has(h.state)) throw invalidTransition('이미 종료된 인계입니다.');
        if (h.state !== 'awaiting_first_visit_code') {
          throw invalidTransition('확인 코드 입력 상태가 아닙니다.');
        }
        if (h.codeExpiresAt && Date.parse(h.codeExpiresAt) < Date.now()) {
          h.codeAttempts += 1;
          state.auth.lastResult = 'code_expired';
          syncAuth(state);
          return { result: 'code_expired', status: 'code_expired', codeAttempts: h.codeAttempts };
        }
        if (sha256(payload.code ?? '') !== sim.codeHash) {
          h.codeAttempts += 1;
          if (h.codeAttempts >= 5) {
            setAuthFailed(state, 'code_attempts_exceeded', 'code_mismatch');
          } else {
            state.auth.lastResult = 'code_mismatch';
            syncAuth(state);
          }
          return { result: 'code_mismatch', status: 'code_mismatch', codeAttempts: h.codeAttempts };
        }
        setVerified(state, 'first_visit_code');
        return { result: 'verified', status: 'verified' };
      }

      case 'kiosk_qr': {
        if (TERMINAL_STATES.has(h.state)) throw invalidTransition('이미 종료된 인계입니다.');
        const visitorId = state.auth.visitorAgentId || h.agentId;
        h.agentId = visitorId;
        if (sim.authOutcome === 'unregistered' || visitorId !== state.assignment.agentId) {
          setBlocked(state, 'unregistered');
          return { result: 'blocked_unregistered', status: 'blocked_unregistered' };
        }
        const given = String(payload.code ?? payload.qrCode ?? '').replace(/[^0-9]/g, '');
        if (sha256(given) !== sim.qrHash) {
          setAuthFailed(state, 'qr_invalid', 'qr_invalid');
          return { result: 'qr_invalid', status: 'qr_invalid' };
        }
        setVerified(state, 'qr');
        return { result: 'verified', status: 'verified' };
      }

      case 'kiosk_print': {
        h.printChoice = payload.choice ?? payload.printChoice ?? 'printed';
        syncAuth(state);
        return { result: 'printed', status: 'printed', printChoice: h.printChoice };
      }

      case 'staff_call': {
        if (!state.staffCall || state.staffCall.status === 'closed') {
          state.staffCall = {
            id: `staff-${Date.now()}`, status: 'open',
            reason: payload.reason ?? null, responseMessage: null,
            createdAt: nowIso(), answeredAt: null, closedAt: null,
          };
        } else if (payload.reason) {
          state.staffCall.reason = payload.reason;
        }
        return { staffCall: state.staffCall };
      }

      case 'teacher_prep':
        applyProgress(state, 'prep_started');
        return { result: 'prep_started', status: 'prep_started' };
      case 'teacher_gate_open':
        applyProgress(state, 'gate_opened');
        return { result: 'gate_opened', status: 'gate_opened' };
      case 'teacher_handover':
        applyProgress(state, 'handed_over');
        return { result: 'handed_over', status: 'handed_over' };
      case 'teacher_staff_respond':
        return { staffCall: applyStaffResponse(state, payload) };
      case 'identity_confirm':
        applyIdentityConfirm(state, payload.childId);
        return { result: 'identity_confirmed', status: 'identity_confirmed' };

      default:
        throw validation(`알 수 없는 동작입니다: ${type}`);
    }
  }

  // ------------------------------------------------------------- admin proxy
  const PROXY_ACTIONS = new Set([
    'auth_verified', 'auth_failed', 'unregistered', 'prep_started',
    'gate_opened', 'handed_over', 'staff_response', 'identity_confirmed',
    'mission_next', 'mission_prev', 'mission_reset',
  ]);

  function applyProxy(sess, action, payload) {
    const state = sess.state;
    const h = state.handover;
    switch (action) {
      case 'auth_verified': {
        if (TERMINAL_STATES.has(h.state)) {
          throw invalidTransition(`이미 종료된 인계(${h.state})에서는 인증할 수 없습니다.`);
        }
        const agentId = payload.agentId ?? state.assignment.agentId;
        if (agentId !== state.assignment.agentId) {
          h.agentId = agentId;
          state.auth.visitorAgentId = agentId;
          setBlocked(state, 'agent_mismatch');
          saveSession(sess);
          throw safetyBlocked('오늘 담당 대리인과 일치하지 않아 차단했습니다.');
        }
        h.agentId = agentId;
        state.auth.visitorAgentId = agentId;
        setVerified(state, payload.authMethod ?? 'admin_proxy');
        return;
      }
      case 'auth_failed': {
        if (TERMINAL_STATES.has(h.state)) {
          throw invalidTransition(`이미 종료된 인계(${h.state})에서는 상태를 바꿀 수 없습니다.`);
        }
        setAuthFailed(state, payload.reason ?? 'auth_failed');
        return;
      }
      case 'unregistered': {
        if (TERMINAL_STATES.has(h.state)) {
          throw invalidTransition(`이미 종료된 인계(${h.state})에서는 상태를 바꿀 수 없습니다.`);
        }
        if (payload.agentId) {
          h.agentId = payload.agentId;
          state.auth.visitorAgentId = payload.agentId;
        }
        setBlocked(state, 'unregistered');
        return;
      }
      case 'prep_started':
      case 'gate_opened':
      case 'handed_over':
        applyProgress(state, action);
        return;
      case 'staff_response':
        applyStaffResponse(state, payload);
        return;
      case 'identity_confirmed':
        applyIdentityConfirm(state, payload.childId ?? h.childId);
        return;
      case 'mission_next': {
        const m = state.mission;
        if (!m.done.includes(m.index)) m.done.push(m.index);
        if (m.index >= m.total - 1) m.finished = true;
        else m.index += 1;
        return;
      }
      case 'mission_prev': {
        const m = state.mission;
        m.finished = false;
        m.index = Math.max(0, m.index - 1);
        m.done = m.done.filter((i) => i < m.index);
        return;
      }
      case 'mission_reset': {
        const total = sess.taskCode.startsWith('T') ? 3 : 4;
        const num = Number(sess.taskCode.slice(1)) || 1;
        state.mission = { index: Math.min(num - 1, total - 1), total, done: [], finished: false };
        return;
      }
      default:
        throw validation(`알 수 없는 대행 동작입니다: ${action}`);
    }
  }

  // ------------------------------------------------------------------ http io
  function sendJson(res, status, body, extraHeaders = {}) {
    const text = JSON.stringify(body);
    res.writeHead(status, {
      'Content-Type': 'application/json; charset=utf-8',
      'Content-Length': Buffer.byteLength(text),
      ...extraHeaders,
    });
    res.end(text);
  }
  const sendError = (res, err) =>
    sendJson(res, err.status || 500, {
      error: { code: err.code || 'INTERNAL_ERROR', message: err.message || '서버 오류가 발생했습니다.' },
    });

  function readBody(req) {
    return new Promise((resolve, reject) => {
      const chunks = [];
      let size = 0;
      req.on('data', (chunk) => {
        size += chunk.length;
        if (size > 1024 * 1024) {
          reject(new ApiError(413, 'PAYLOAD_TOO_LARGE', '요청 본문이 너무 큽니다.'));
          req.destroy();
          return;
        }
        chunks.push(chunk);
      });
      req.on('end', () => {
        const text = Buffer.concat(chunks).toString('utf8').trim();
        if (!text) return resolve({});
        try { resolve(JSON.parse(text)); }
        catch { reject(validation('JSON 형식이 올바르지 않습니다.')); }
      });
      req.on('error', reject);
    });
  }

  const cookieHeader = (name, value, maxAgeSec) =>
    `${name}=${encodeURIComponent(value)}; HttpOnly; Path=/; SameSite=Lax; Max-Age=${maxAgeSec}`;

  // ------------------------------------------------------------------- export
  function handleExport(res, sess, format) {
    if (format === 'json') {
      const body = { ...adminSnapshot(sess), exportedAt: nowIso() };
      const text = JSON.stringify(body, null, 2);
      res.writeHead(200, {
        'Content-Type': 'application/json; charset=utf-8',
        'Content-Disposition': `attachment; filename="ut_session_${sess.id}.json"`,
      });
      return res.end(text);
    }
    if (format === 'events') {
      const header = ['seq', 'epoch', 'actor_type', 'actor_role', 'event_type', 'task_code', 'created_at', 'payload_json'];
      const rows = listEvents(sess.id).map((e) => [
        e.seq, e.epoch, e.actorType, e.actorRole, e.eventType, e.taskCode,
        e.createdAt, JSON.stringify(e.payload),
      ]);
      res.writeHead(200, {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="ut_events_${sess.id}.csv"`,
      });
      return res.end(toCsv(header, rows));
    }
    if (format === 'record' || !format) {
      const run = getTaskRun(sess);
      const header = [
        'participant_id', 'role', 'task_code', 'importance', 'outcome',
        'safety_outcome', 'understanding', 'phone_needed', 'teacher_interventions',
        'stuck_point', 'quote', 'hint_count', 'duration_ms', 'started_at', 'finished_at',
      ];
      const rows = [[
        sess.id, sess.role, sess.taskCode, IMPORTANCE[sess.taskCode] ?? '',
        run?.outcome ?? '', run?.safetyOutcome ?? '', run?.understanding ?? '',
        run?.phoneNeeded ?? '', run?.teacherInterventions ?? '',
        run?.stuckPoint ?? '', run?.quote ?? '', run?.hintCount ?? 0,
        run?.durationMs ?? '', run?.startedAt ?? '', run?.finishedAt ?? '',
      ]];
      res.writeHead(200, {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="ut_record_${sess.id}.csv"`,
      });
      return res.end(toCsv(header, rows));
    }
    throw validation(`알 수 없는 내보내기 형식입니다: ${format}`);
  }

  // ------------------------------------------------------------------- static
  const MIME = {
    '.html': 'text/html; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.js': 'text/javascript; charset=utf-8',
    '.mjs': 'text/javascript; charset=utf-8',
    '.json': 'application/json; charset=utf-8',
    '.svg': 'image/svg+xml',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.gif': 'image/gif',
    '.webp': 'image/webp',
    '.ico': 'image/x-icon',
    '.txt': 'text/plain; charset=utf-8',
    '.woff': 'font/woff',
    '.woff2': 'font/woff2',
    '.map': 'application/json; charset=utf-8',
  };

  function serveStatic(req, res, pathname) {
    let decoded;
    try { decoded = decodeURIComponent(pathname); }
    catch { throw validation('잘못된 경로입니다.'); }
    const rel = decoded === '/' ? 'index.html' : decoded.replace(/^\/+/, '');
    const filePath = path.resolve(PUBLIC_DIR, rel);
    if (filePath !== PUBLIC_DIR && !filePath.startsWith(PUBLIC_DIR + path.sep)) {
      throw notFound('파일을 찾을 수 없습니다.');
    }
    let target = filePath;
    if (!fs.existsSync(target) || fs.statSync(target).isDirectory()) {
      // SPA fallback for extensionless routes.
      if (path.extname(rel)) throw notFound('파일을 찾을 수 없습니다.');
      target = path.join(PUBLIC_DIR, 'index.html');
      if (!fs.existsSync(target)) throw notFound('파일을 찾을 수 없습니다.');
    }
    const ext = path.extname(target).toLowerCase();
    const data = fs.readFileSync(target);
    res.writeHead(200, {
      'Content-Type': MIME[ext] || 'application/octet-stream',
      'Content-Length': data.length,
      'Cache-Control': 'no-cache',
    });
    res.end(req.method === 'HEAD' ? undefined : data);
  }

  // ------------------------------------------------------------------- routes
  async function handle(req, res) {
    const url = new URL(req.url, 'http://localhost');
    const pathname = url.pathname;
    const method = req.method;

    if (!pathname.startsWith('/api/')) {
      if (method !== 'GET' && method !== 'HEAD') throw notFound('찾을 수 없습니다.');
      return serveStatic(req, res, pathname);
    }

    if (pathname === '/api/health' && method === 'GET') {
      return sendJson(res, 200, { ok: true });
    }

    // ---- admin auth
    if (pathname === '/api/admin/login' && method === 'POST') {
      const body = await readBody(req);
      if (!body.password || !timingSafeEqualStr(body.password, adminPassword)) {
        throw unauthorized('관리자 비밀번호가 올바르지 않습니다.');
      }
      const sid = newToken();
      adminSessions.set(sid, Date.now() + ADMIN_SESSION_MS);
      return sendJson(res, 200, { ok: true }, {
        'Set-Cookie': cookieHeader(ADMIN_COOKIE, sid, ADMIN_SESSION_MS / 1000),
      });
    }
    if (pathname === '/api/admin/logout' && method === 'POST') {
      const sid = parseCookies(req)[ADMIN_COOKIE];
      if (sid) adminSessions.delete(sid);
      return sendJson(res, 200, { ok: true }, {
        'Set-Cookie': cookieHeader(ADMIN_COOKIE, '', 0),
      });
    }

    // ---- participant join / snapshot / action
    if (pathname === '/api/join' && method === 'POST') {
      const body = await readBody(req);
      if (!body.token) throw unauthorized('참가 토큰이 필요합니다.');
      const sess = getSessionByTokenHash(sha256(body.token));
      if (!sess || sess.status !== 'active') {
        throw unauthorized('유효하지 않거나 비활성화된 토큰입니다.');
      }
      presence.set(sess.id, Date.now());
      recordEvent(sess, 'participant', sess.role, 'join', {});
      return sendJson(res, 200, { ok: true, snapshot: participantSnapshot(sess) }, {
        'Set-Cookie': cookieHeader(PARTICIPANT_COOKIE, `${sess.id}.${sess.tokenHash}`, 24 * 60 * 60),
      });
    }
    if (pathname === '/api/me/snapshot' && method === 'GET') {
      const sess = requireParticipant(req);
      return sendJson(res, 200, participantSnapshot(sess));
    }
    if (pathname === '/api/me/action' && method === 'POST') {
      const sess = requireParticipant(req);
      const body = await readBody(req);
      const type = body.type;
      const payload = body.payload ?? {};
      if (!type || !(type in ACTION_ROLES)) throw validation(`알 수 없는 동작입니다: ${type}`);
      const requiredRole = ACTION_ROLES[type];
      if (requiredRole && requiredRole !== sess.role) {
        recordEvent(sess, 'participant', sess.role, `${type}_blocked`, {
          blocked: true, errorCode: 'FORBIDDEN', requiredRole,
        });
        throw forbidden();
      }
      try {
        const result = applyParticipantAction(sess, type, payload);
        saveSession(sess);
        recordEvent(sess, 'participant', sess.role, type, {
          ...payload, handoverState: sess.state.handover.state,
        });
        return sendJson(res, 200, { ok: true, snapshot: participantSnapshot(sess), result });
      } catch (err) {
        if (err instanceof ApiError && (err.status === 409 || err.status === 422)) {
          saveSession(sess);
          recordEvent(sess, 'participant', sess.role, `${type}_blocked`, {
            ...payload, blocked: true, errorCode: err.code,
            handoverState: sess.state.handover.state,
          });
        }
        throw err;
      }
    }

    // ---- SSE stream
    if (pathname === '/api/events/stream' && method === 'GET') {
      let sess = participantSession(req);
      let kind = 'participant';
      if (!sess) {
        requireAdmin(req);
        const sessionId = url.searchParams.get('sessionId');
        if (!sessionId) throw validation('sessionId가 필요합니다.');
        sess = getSession(sessionId);
        if (!sess) throw notFound('세션을 찾을 수 없습니다.');
        kind = 'admin';
      }
      res.writeHead(200, {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-cache',
        Connection: 'keep-alive',
        'X-Accel-Buffering': 'no',
      });
      const sub = { res, sessionId: sess.id, kind };
      subscribers.add(sub);
      if (kind === 'participant') presence.set(sess.id, Date.now());
      res.write(`event: hello\ndata: ${JSON.stringify({ sessionId: sess.id, serverTime: nowIso() })}\n\n`);
      const heartbeat = setInterval(() => {
        try { res.write(': heartbeat\n\n'); } catch { /* closed */ }
      }, 25_000);
      heartbeat.unref?.();
      req.on('close', () => {
        clearInterval(heartbeat);
        subscribers.delete(sub);
      });
      return;
    }

    // ---- admin session management
    if (pathname === '/api/admin/sessions' && method === 'GET') {
      requireAdmin(req);
      const rows = db.prepare('SELECT * FROM sessions ORDER BY created_at ASC, id ASC').all();
      const sessions = rows.map((row) => {
        const sess = rowToSession(row);
        return {
          ...publicSession(sess),
          handoverState: sess.state.handover.state,
          participantConnected: participantConnected(sess.id),
        };
      });
      return sendJson(res, 200, { sessions });
    }
    if (pathname === '/api/admin/sessions' && method === 'POST') {
      requireAdmin(req);
      const body = await readBody(req);
      if (!ROLES.has(body.role)) throw validation('role은 guardian, kiosk, teacher 중 하나여야 합니다.');
      body.taskCode = body.taskCode || body.task;
      if (!TASK_CODE_RE.test(body.taskCode || '')) throw validation('taskCode는 P1..P4, A1..A4, T1..T4 중 하나여야 합니다.');
      const { state, simulation } = seedState(body.taskCode);
      const token = newToken();
      const sess = {
        id: crypto.randomUUID(),
        role: body.role,
        taskCode: body.taskCode,
        label: body.label ?? '',
        status: 'active',
        epoch: 1,
        tokenHash: sha256(token),
        state,
        simulation,
        createdAt: nowIso(),
        updatedAt: nowIso(),
      };
      db.prepare(`
        INSERT INTO sessions (id, role, task_code, label, status, epoch, token_hash,
          state_json, simulation_json, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        sess.id, sess.role, sess.taskCode, sess.label, sess.status, sess.epoch,
        sess.tokenHash, JSON.stringify(sess.state), JSON.stringify(sess.simulation),
        sess.createdAt, sess.updatedAt,
      );
      syncHandoverRow(sess);
      recordEvent(sess, 'admin', 'admin', 'session_created', { role: sess.role, taskCode: sess.taskCode });
      return sendJson(res, 201, {
        session: publicSession(sess),
        participantToken: token,
        participantPath: `/join#token=${token}`,
      });
    }

    const adminSessionMatch = pathname.match(/^\/api\/admin\/sessions\/([^/]+)(\/(control|proxy|task|export))?$/);
    if (adminSessionMatch) {
      requireAdmin(req);
      const sess = getSession(decodeURIComponent(adminSessionMatch[1]));
      if (!sess) throw notFound('세션을 찾을 수 없습니다.');
      const sub = adminSessionMatch[3];

      if (!sub && method === 'GET') {
        return sendJson(res, 200, adminSnapshot(sess));
      }

      if (sub === 'control' && method === 'POST') {
        const body = await readBody(req);
        const action = body.action;
        let extra = {};
        if (action === 'disable') sess.status = 'disabled';
        else if (action === 'end') sess.status = 'ended';
        else if (action === 'start') sess.status = 'active';
        else if (action === 'reissue') {
          const token = newToken();
          sess.tokenHash = sha256(token);
          sess.status = 'active';
          extra = { participantToken: token, participantPath: `/join#token=${token}` };
        } else if (action === 'reset') {
          sess.epoch += 1;
          const prevMission = sess.state.mission;
          const seeded = seedState(sess.taskCode);
          sess.state = seeded.state;
          if (prevMission) sess.state.mission = prevMission;
          sess.simulation = seeded.simulation;
          sess.status = 'active';
        } else {
          throw validation(`알 수 없는 제어 동작입니다: ${action}`);
        }
        saveSession(sess);
        recordEvent(sess, 'admin', 'admin', `session_${action}`, { status: sess.status, epoch: sess.epoch });
        return sendJson(res, 200, { ok: true, session: publicSession(sess), ...extra });
      }

      if (sub === 'proxy' && method === 'POST') {
        const body = await readBody(req);
        const action = body.action;
        const payload = body.payload ?? {};
        if (!PROXY_ACTIONS.has(action)) throw validation(`알 수 없는 대행 동작입니다: ${action}`);
        try {
          applyProxy(sess, action, payload);
          saveSession(sess);
          recordEvent(sess, 'admin', 'admin', action, {
            ...payload, handoverState: sess.state.handover.state,
          });
          return sendJson(res, 200, { ok: true, snapshot: adminSnapshot(sess) });
        } catch (err) {
          if (err instanceof ApiError && err.status === 409) {
            saveSession(sess);
            recordEvent(sess, 'admin', 'admin', `${action}_blocked`, {
              ...payload, blocked: true, errorCode: err.code,
              handoverState: sess.state.handover.state,
            });
          }
          throw err;
        }
      }

      if (sub === 'task' && method === 'POST') {
        const body = await readBody(req);
        const action = body.action;
        if (!['start', 'hint', 'finish'].includes(action)) {
          throw validation(`알 수 없는 과업 동작입니다: ${action}`);
        }
        const existing = getTaskRun(sess);
        const now = nowIso();
        if (action === 'start') {
          db.prepare(`
            INSERT INTO task_runs (session_id, epoch, task_code, started_at, finished_at,
              duration_ms, outcome, safety_outcome, understanding, phone_needed,
              teacher_interventions, stuck_point, quote, hint_count, created_at, updated_at)
            VALUES (?, ?, ?, ?, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, 0, ?, ?)
            ON CONFLICT(session_id, epoch) DO UPDATE SET
              started_at = excluded.started_at, finished_at = NULL, duration_ms = NULL,
              outcome = NULL, safety_outcome = NULL, understanding = NULL,
              phone_needed = NULL, teacher_interventions = NULL, stuck_point = NULL,
              quote = NULL, hint_count = 0, updated_at = excluded.updated_at
          `).run(sess.id, sess.epoch, sess.taskCode, now, now, now);
          recordEvent(sess, 'admin', 'admin', 'task_start', {});
        } else if (action === 'hint') {
          if (!existing) {
            db.prepare(`
              INSERT INTO task_runs (session_id, epoch, task_code, started_at, hint_count, created_at, updated_at)
              VALUES (?, ?, ?, NULL, 1, ?, ?)
            `).run(sess.id, sess.epoch, sess.taskCode, now, now);
          } else {
            db.prepare('UPDATE task_runs SET hint_count = hint_count + 1, updated_at = ? WHERE session_id = ? AND epoch = ?')
              .run(now, sess.id, sess.epoch);
          }
          recordEvent(sess, 'admin', 'admin', 'task_hint', { hintText: body.hintText ?? null });
        } else {
          // finish
          const startedAt = existing?.startedAt ?? null;
          const durationMs = startedAt ? Date.parse(now) - Date.parse(startedAt) : null;
          const fields = {
            outcome: body.outcome ?? existing?.outcome ?? null,
            safety_outcome: body.safetyOutcome ?? existing?.safetyOutcome ?? null,
            understanding: body.understanding ?? existing?.understanding ?? null,
            phone_needed: body.phoneNeeded ?? existing?.phoneNeeded ?? null,
            teacher_interventions: body.teacherInterventions ?? existing?.teacherInterventions ?? null,
            stuck_point: body.stuckPoint ?? existing?.stuckPoint ?? null,
            quote: body.quote ?? existing?.quote ?? null,
          };
          db.prepare(`
            INSERT INTO task_runs (session_id, epoch, task_code, started_at, finished_at,
              duration_ms, outcome, safety_outcome, understanding, phone_needed,
              teacher_interventions, stuck_point, quote, hint_count, created_at, updated_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(session_id, epoch) DO UPDATE SET
              finished_at = excluded.finished_at, duration_ms = excluded.duration_ms,
              outcome = excluded.outcome, safety_outcome = excluded.safety_outcome,
              understanding = excluded.understanding, phone_needed = excluded.phone_needed,
              teacher_interventions = excluded.teacher_interventions,
              stuck_point = excluded.stuck_point, quote = excluded.quote,
              updated_at = excluded.updated_at
          `).run(
            sess.id, sess.epoch, sess.taskCode, startedAt, now, durationMs,
            fields.outcome, fields.safety_outcome, fields.understanding,
            fields.phone_needed, fields.teacher_interventions, fields.stuck_point,
            fields.quote, existing?.hintCount ?? 0, now, now,
          );
          recordEvent(sess, 'admin', 'admin', 'task_finish', {
            outcome: fields.outcome, safetyOutcome: fields.safety_outcome,
          });
        }
        return sendJson(res, 200, { ok: true, taskRun: getTaskRun(sess), snapshot: adminSnapshot(sess) });
      }

      if (sub === 'export' && method === 'GET') {
        return handleExport(res, sess, url.searchParams.get('format'));
      }
      throw notFound('찾을 수 없습니다.');
    }

    throw notFound('찾을 수 없습니다.');
  }

  const server = http.createServer((req, res) => {
    handle(req, res).catch((err) => {
      if (res.headersSent) { res.end(); return; }
      if (!(err instanceof ApiError)) console.error(err);
      sendError(res, err);
    });
  });
  server.on('close', () => {
    for (const sub of subscribers) { try { sub.res.end(); } catch { /* noop */ } }
    subscribers.clear();
    try { db.close(); } catch { /* already closed */ }
  });
  return server;
}

export default createServer;

// ------------------------------------------------------------- direct execution
const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const port = Number(process.env.PORT || 3000);
  const dataDir = process.env.DATA_DIR || './data';
  const adminPassword = process.env.ADMIN_PASSWORD || 'admin1234';
  fs.mkdirSync(dataDir, { recursive: true });
  const server = createServer({ dbPath: path.join(dataDir, 'ut.db'), adminPassword });
  server.listen(port, () => {
    console.log(`UT server listening on http://localhost:${port} (data: ${dataDir})`);
  });
}
