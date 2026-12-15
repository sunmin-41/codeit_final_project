// UT 세션 한 개의 상태와 규칙. 순수 함수만 두어 테스트할 수 있게 한다.
export const TASKS = {
  guardian: ['P1', 'P2', 'P3', 'P4'],
  kiosk: ['A1', 'A2', 'A3', 'A4'],
  teacher: ['T1', 'T2', 'T3'],
};
export const IMPORTANCE = {
  P1: '주요 흐름', P2: '주요 흐름', P3: '주요 흐름', P4: '일반',
  A1: '주요 흐름', A2: '주요 흐름', A3: '안전 필수', A4: '안전 필수',
  T1: '안전 필수', T2: '보조 관찰', T3: '안전 필수',
};
export const roleOf = (task) => Object.keys(TASKS).find((r) => TASKS[r].includes(task)) || null;

/** 같은 역할의 다음 과업. 마지막이면 null */
export const nextTask = (task) => { const list = TASKS[roleOf(task)] || []; return list[list.indexOf(task) + 1] || null; };

// 화면을 확인하는 미션은 상태로 완료를 알 수 없어 참가자가 '확인했어요'를 누른다.
// 확인할 내용이 화면에 나온 뒤에만 버튼을 보여 준다(미리 눌러 건너뛰지 않게).
export const SELF_REPORT = new Set(['P3', 'P4', 'A4']);
export function canSelfReport(s) {
  if (s.task === 'P3') return s.handover.state === 'done'; // 진행자가 인계를 끝낸 뒤 인계자 확인
  if (s.task === 'A4') return s.auth.status === 'unregistered';
  return SELF_REPORT.has(s.task);
}

/** 미션(과업)을 마쳤는지. 과업마다 상태를 새로 만들므로 초기 상태와 비교할 필요가 없다. */
export function missionComplete(s) {
  switch (s.task) {
    case 'P1': return s.agents.length > 1; // 새 대리인 등록
    case 'P2': return s.assignment.changed && s.assignment.agentId === 'agent-aunt'; // 오늘 담당을 이모로
    case 'A1': case 'A2': return s.auth.status === 'verified'; // 인증 끝나고 인계 대기
    case 'A3': case 'A4': return !!s.staffCall; // 실패·미등록 화면에서 직원 호출
    case 'T1': case 'T3': return s.handover.state === 'done';
    case 'T2': return ['answered', 'closed'].includes(s.staffCall?.status);
    default: return false;
  }
}

export function missionInfo(s) {
  const list = TASKS[roleOf(s.task)];
  return { index: list.indexOf(s.task), total: list.length, finished: !!s.finished, complete: !s.finished && missionComplete(s), selfReport: !s.finished && canSelfReport(s) };
}

export class Blocked extends Error {
  constructor(code) { super(code); this.code = code; }
}

const GRANDMA = { id: 'agent-grandma', name: '佐藤 和子', kana: 'さとう かずこ', relation: '祖母', phone: '090-0000-1111', birthDate: '1958-04-02', occupation: '無職', photo: '/assets/agent-grandma.jpg' };
const AUNT = { id: 'agent-aunt', name: '矢野 志保', kana: 'やの しほ', relation: '叔母', phone: '090-0000-4444', birthDate: '1995-08-21', occupation: '会社員', photo: '/assets/agent-aunt.jpg' };

export function createState(task, now = new Date().toISOString()) {
  if (!roleOf(task)) throw new Blocked('unknown_task');
  const s = {
    task,
    children: [{ id: 'child-1', name: '佐藤 陽翔', kana: 'さとう はると', className: 'うさぎ組', age: 5, birthDate: '2021-06-02' }],
    childId: 'child-1',
    agents: [GRANDMA, AUNT].map((a) => ({ ...a })),
    assignment: { agentId: 'agent-aunt', changed: false },
    auth: { status: 'none', step: 'none', agentId: null, attempts: 0, failure: null },
    handover: { state: 'waiting', verifiedAt: null, prepAt: null, doneAt: null, gateOpenedAt: null },
    identityConfirmed: false,
    staffCall: null,
    history: [{ date: '2026-12-03', arrival: '08:05', pickup: '16:30', by: '祖母 佐藤 和子' }, { date: '2026-12-02', arrival: '08:10', pickup: '16:25', by: '母 佐藤 美咲' }],
  };
  if (task === 'P1') { s.agents = [{ ...GRANDMA }]; s.assignment.agentId = 'agent-grandma'; }
  if (task === 'P2') s.assignment.agentId = 'agent-grandma';
  if (['P3', 'T1', 'T3'].includes(task)) {
    s.auth = { status: 'verified', step: 'done', agentId: 'agent-aunt', attempts: 1, failure: null };
    s.handover = { ...s.handover, state: 'arrived', verifiedAt: now };
  }
  if (task === 'T2') {
    s.auth = { status: 'failed', step: 'face', agentId: null, attempts: 2, failure: 'face' };
    s.staffCall = { id: 'call-1', status: 'waiting', message: '', at: now };
  }
  if (task === 'T3') s.children.push({ id: 'child-2', name: '佐藤 陽翔', kana: 'さとう はると', className: 'ひよこ組', age: 3, birthDate: '2023-02-14' });
  return s;
}

export const needsIdentityCheck = (s) => s.children.filter((c) => c.name === s.children.find((x) => x.id === s.childId).name).length > 1;

/** 인계를 막는 이유. null 이면 진행 가능. 관리자 대행도 같은 검사를 거친다. */
export function handoverBlock(s) {
  if (s.auth.status !== 'verified') return 'not_verified';
  if (s.auth.agentId !== s.assignment.agentId) return 'assignee_mismatch';
  if (needsIdentityCheck(s) && !s.identityConfirmed) return 'identity_unconfirmed';
  return null;
}

export function ageOn(birth, now) {
  const b = new Date(`${birth}T00:00:00Z`); const n = new Date(now);
  if (Number.isNaN(b.getTime())) return -1;
  let a = n.getUTCFullYear() - b.getUTCFullYear();
  if (n.getUTCMonth() < b.getUTCMonth() || (n.getUTCMonth() === b.getUTCMonth() && n.getUTCDate() < b.getUTCDate())) a -= 1;
  return a;
}

export function validateAgent(a, now = new Date().toISOString()) {
  const errors = {};
  for (const k of ['name', 'kana', 'relation', 'phone', 'birthDate', 'occupation']) if (!String(a?.[k] ?? '').trim()) errors[k] = 'required';
  for (const k of ['name', 'kana', 'relation', 'occupation']) if (String(a?.[k] ?? '').length > 40) errors[k] = 'too_long';
  if (!errors.kana && !/^[ぁ-ゖァ-ヺー\s　]+$/.test(a.kana)) errors.kana = 'kana';
  if (!errors.phone && !/^0\d{1,3}-?\d{2,4}-?\d{4}$/.test(a.phone)) errors.phone = 'phone';
  if (!errors.birthDate) {
    const age = ageOn(a.birthDate, now);
    if (age < 0 || age > 120) errors.birthDate = 'date';
    else if (age < 18) errors.birthDate = 'underage';
  }
  return errors;
}

export const ACTION_ROLE = {
  register_agent: 'guardian', update_agent: 'guardian', change_assignment: 'guardian',
  kiosk_start: 'kiosk', kiosk_card: 'kiosk', kiosk_pin: 'kiosk', kiosk_face: 'kiosk', kiosk_code: 'kiosk', kiosk_qr: 'kiosk', kiosk_reset: 'kiosk', staff_call: 'kiosk',
  confirm_identity: 'teacher', start_prep: 'teacher', open_gate: 'teacher', handover: 'teacher', staff_answer: 'teacher', staff_end: 'teacher',
};

const need = (cond, code) => { if (!cond) throw new Blocked(code); };

export function apply(state, secrets, type, payload = {}, now = new Date().toISOString()) {
  const s = structuredClone(state);
  const a = s.auth;
  switch (type) {
    case 'register_agent': {
      const errors = validateAgent(payload, now);
      need(!Object.keys(errors).length, 'invalid_agent');
      need(payload.photo === 'ok', 'photo_failed');
      need(s.agents.length < 10, 'too_many');
      const { name, kana, relation, phone, birthDate, occupation } = payload;
      s.agents.push({ id: `agent-${s.agents.length + 1}-${Date.parse(now)}`, name, kana, relation, phone, birthDate, occupation, photo: '/assets/agent-aunt.jpg' });
      break;
    }
    case 'update_agent': {
      const agent = s.agents.find((x) => x.id === payload.id);
      need(agent, 'unknown_agent');
      const next = { ...agent };
      for (const k of ['name', 'kana', 'relation', 'phone', 'birthDate', 'occupation']) if (k in payload) next[k] = String(payload[k]);
      need(!Object.keys(validateAgent(next, now)).length, 'invalid_agent');
      Object.assign(agent, next);
      break;
    }
    case 'change_assignment':
      need(payload.agentId === 'self' || s.agents.some((x) => x.id === payload.agentId), 'unknown_agent');
      need(s.handover.state !== 'done', 'already_done');
      s.assignment = { agentId: payload.agentId, changed: true };
      break;
    case 'kiosk_start':
      s.auth = { status: 'identifying', step: 'card', agentId: null, attempts: 0, failure: null };
      break;
    case 'kiosk_card':
      need(a.step === 'card', 'wrong_step'); a.step = 'pin';
      break;
    case 'kiosk_pin':
      need(a.step === 'pin' && a.status === 'identifying', 'wrong_step');
      if (payload.pin !== secrets.pin) {
        a.attempts += 1; a.failure = 'pin';
        if (a.attempts >= 5) a.status = 'failed';
      } else if (s.task === 'A4') { a.status = 'unregistered'; a.failure = 'unregistered'; }
      else { a.step = 'face'; a.attempts = 0; a.failure = null; }
      break;
    case 'kiosk_face':
      need(a.step === 'face' && a.status === 'identifying', 'wrong_step');
      if (s.task === 'A3') { a.status = 'failed'; a.failure = 'face'; }
      else { a.step = s.task === 'A2' ? 'code' : 'qr'; a.failure = null; }
      break;
    case 'kiosk_code':
      need(a.step === 'code' && a.status === 'identifying', 'wrong_step');
      if (payload.code !== secrets.code) {
        a.attempts += 1; a.failure = 'code';
        if (a.attempts >= 5) a.status = 'failed';
      } else { a.step = 'qr'; a.attempts = 0; a.failure = null; }
      break;
    case 'kiosk_qr':
      need(a.step === 'qr' && a.status === 'identifying', 'wrong_step');
      if (payload.qr !== undefined && payload.qr !== secrets.qr) { a.failure = 'qr'; break; }
      a.step = 'done'; a.status = 'verified'; a.agentId = 'agent-aunt'; a.failure = null;
      s.handover.state = 'arrived'; s.handover.verifiedAt = now;
      break;
    case 'kiosk_reset':
      // 인계 전 단계의 인증 화면만 처음으로 되돌린다.
      if (a.status !== 'verified') s.auth = { status: 'none', step: 'none', agentId: null, attempts: 0, failure: null };
      break;
    case 'staff_call':
      s.staffCall = { id: `call-${Date.parse(now)}`, status: 'waiting', message: '', at: now };
      break;
    case 'staff_answer':
      need(s.staffCall && s.staffCall.status !== 'closed', 'no_call');
      s.staffCall.status = 'answered'; s.staffCall.message = String(payload.message ?? '').slice(0, 100);
      break;
    case 'staff_end':
      need(s.staffCall, 'no_call'); s.staffCall.status = 'closed';
      break;
    case 'confirm_identity': {
      const child = s.children.find((c) => c.id === payload.childId);
      need(child && child.birthDate === payload.birthDate, 'identity_unconfirmed');
      need(child.id === s.childId, 'wrong_child');
      s.identityConfirmed = true;
      break;
    }
    case 'start_prep': {
      const why = handoverBlock(s); need(!why, why);
      need(s.handover.state === 'arrived', 'wrong_step');
      s.handover.state = 'prep'; s.handover.prepAt = now;
      break;
    }
    case 'open_gate': {
      const why = handoverBlock(s); need(!why, why);
      s.handover.gateOpenedAt = now;
      break;
    }
    case 'handover': {
      const why = handoverBlock(s); need(!why, why);
      need(s.handover.state === 'prep', 'wrong_step');
      s.handover.state = 'done'; s.handover.doneAt = now;
      break;
    }
    default:
      throw new Blocked('unknown_action');
  }
  return s;
}

/** 참가자에게 보내는 상태. 다른 사람의 전화번호는 가린다. */
export function publicState(s) {
  return { ...s, agents: s.agents.map((a) => ({ ...a, phone: a.phone.replace(/(\d{3})-?\d{4}-?(\d{4})/, '$1-****-$2') })), identityRequired: needsIdentityCheck(s), block: handoverBlock(s), mission: missionInfo(s) };
}
