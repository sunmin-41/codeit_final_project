// UT 세션 한 개의 상태와 규칙. 순수 함수만 두어 테스트할 수 있게 한다.
export const TASKS = {
  guardian: ['P1', 'P2', 'P3', 'P4'],
  kiosk: ['A1', 'A2', 'A3', 'A4'],
  teacher: ['T1', 'T2', 'T3'],
};
// 관리자 화면에 보이는 역할 이름 [일본어, 한국어]
export const ROLE_NAMES = { guardian: ['保護者', '보호자'], kiosk: ['代理人', '대리인'], teacher: ['保育士', '보육교사'] };
export const IMPORTANCE = {
  P1: '주요 흐름', P2: '주요 흐름', P3: '주요 흐름', P4: '일반',
  A1: '주요 흐름', A2: '주요 흐름', A3: '안전 필수', A4: '안전 필수',
  T1: '안전 필수', T2: '보조 관찰', T3: '안전 필수',
};
export const roleOf = (task) => Object.keys(TASKS).find((r) => TASKS[r].includes(task)) || null;

/** 같은 역할의 다음 과업. 마지막이면 null */
export const nextTask = (task) => { const list = TASKS[roleOf(task)] || []; return list[list.indexOf(task) + 1] || null; };

// 확인형 미션(P4)은 해당 화면을 이만큼 보고 있으면 완료로 본다(뜨자마자 넘어가면 읽을 틈이 없다).
export const LOOK_MS = 3000;
// 키오스크 직원 통화: 교사가 응답한 뒤 교무실 통화(3초) → 반 선생님 연결 중(3초) → 반 선생님 통화
export const CALL_TALK1_MS = 3000;
export const CALL_TRANSFER_MS = 3000;
// 교사가 키오스크로 보내는 정해진 말 [일본어, 한국어]. 키오스크 통화 말풍선은 이 짝으로 언어를 맞춘다.
export const KIOSK_MSGS = [['少々お待ちください', '잠시만 기다려 주세요'], ['お荷物は宅配ボックスへお願いします', '택배는 택배함에 넣어 주세요'], ['ただいま確認に参ります', '지금 확인하러 갈게요'], ['保護者アプリで事前登録をお願いします', '먼저 보호자 앱에서 등록해 주세요'], ['すぐに参ります。少々お待ちください。', '바로 갈게요. 잠시만 기다려 주세요.']];
const HISTORY = ['g-history', 'g-history-week', 'g-history-month', 'g-history-detail']; // 출결 기록 안의 어느 화면이든
const LOOK_SCREENS = { P4: HISTORY };

/**
 * 미션(과업) 완료 조건. 조건을 채우면 서버가 바로 다음 미션으로 넘긴다.
 * view: 참가자가 지금 보는 화면 { screen, since(ms), now(ms) }. 과업마다 상태를 새로 만들므로 초기 상태와 비교하지 않는다.
 */
export function missionComplete(s, view = {}) {
  const looked = (from = 0) => LOOK_SCREENS[s.task]?.includes(view.screen) && view.now - Math.max(view.since || 0, from) >= LOOK_MS;
  switch (s.task) {
    case 'P1': return s.agents.some((a) => a.registered); // 새 대리인 등록
    case 'P2': return s.assignment.changed && isAunt(s, s.assignment.agentId); // 오늘 담당을 이모로(伯母 葵·叔母 結衣·미션 1에서 등록한 사람 누구든)
    case 'P3': return false; // 진행자가 인계를 진행시킨 뒤 참가자에게 지금 상태를 묻고, 맞게 답하면 진행자가 「미션 성공」으로 넘긴다
    case 'P4': return !!looked(); // 출결 기록(어제 데리러 온 사람)을 봄
    case 'A1': case 'A2': return s.auth.status === 'verified' && !!s.auth.flowDone; // 본인 확인 → 인쇄 선택 → 완료 화면까지 본 뒤
    // A3: 「카드를 읽지 못했어요」 뒤 다시 태그해 맞는 비밀번호로 「확인」까지, 또는 직원 호출 → 교무실 통화 → 종료 화면에서 「이전 화면으로」·「처음으로」
    case 'A3': return !!s.auth.pinAfterMiss || (!!s.staffCall?.answeredAt && !!s.staffCall?.dismissedAt);
    // A4: 직원 호출 → 교무실 통화 → 반 선생님 통화까지 간 뒤 종료 화면에서 「이전 화면으로」·「처음으로」. 다른 완료 조건은 없음
    case 'A4': {
      const c = s.staffCall;
      return !!c?.dismissedAt && ['code', 'qr'].includes(c.step) && !!c.answeredAt && !!c.endedAt
        && Date.parse(c.endedAt) - Date.parse(c.answeredAt) >= CALL_TALK1_MS + CALL_TRANSFER_MS;
    }
    // T1: 인계 완료 토스트와 비활성화된 「인계 완료」 버튼을 볼 수 있게 완료 뒤 3초 지나서 넘긴다
    case 'T1': return handedOver(s, view) && gateRespondedBefore(s); // 정문에서 대응(키오스크 메시지·정문 열기·호출에 응답하기) 뒤 인계 완료
    case 'T3': return false; // 녹화 보기에서 12월 14일 기무라 레이를 누가 데려갔는지 답하면 진행자가 「미션 성공」으로 끝낸다
    // T2: 응답 토스트를 볼 수 있게 응답(또는 종료) 뒤 3초 지나서 넘긴다
    case 'T2': return ['answered', 'closed'].includes(s.staffCall?.status) && (view.now ?? Infinity) - Date.parse(s.staffCall.answeredAt || s.staffCall.endedAt) >= LOOK_MS;
    default: return false;
  }
}

const handedOver = (s, view) => s.handover.state === 'done' && (view.now ?? Infinity) - Date.parse(s.handover.doneAt) >= LOOK_MS;
// 인계 완료 전에 정문에서 대응했는지 (정문 열기 또는 키오스크 메시지)
export function gateRespondedBefore(s) {
  const end = Date.parse(s.handover.doneAt || '9999-12-31');
  return [s.handover.gateOpenedAt, ...(s.gateMessages || []).map((m) => m.at)].some((t) => t && Date.parse(t) <= end);
}

// P2에서 '이모'로 인정하는 사람: 伯母 矢野 葵(agent-grandma) · 叔母 矢野 結衣(agent-aunt) · 미션 1에서 새로 등록한 대리인
function isAunt(s, id) {
  return id === 'agent-aunt' || id === 'agent-grandma' || !!s.agents.find((a) => a.id === id)?.registered;
}

/** 미션이 넘어갈 때 이어 줄 것: 미션 1(P1)에서 등록한 대리인은 미션 2(P2)에서도 고를 수 있게 둔다 */
export function carryOver(prev, next) {
  if (prev.task !== 'P1' || next.task !== 'P2') return next;
  const added = prev.agents.filter((a) => a.registered && !next.agents.some((b) => b.id === a.id));
  return { ...next, agents: [...next.agents, ...added] };
}

/** 진행자 화면에 보여 줄 완료 조건 */
/** 자동으로 넘어가지 않고 진행자가 성공 처리하는 미션 */
export const MANUAL_MISSIONS = ['P3', 'T3'];

export const MISSION_RULE = {
  P1: ['新しい代理人を登録', '새 대리인 등록'],
  P2: ['今日の担当を伯母・叔母（新しく登録した人を含む）に変更', '오늘 담당을 이모(새로 등록한 사람 포함)로 변경'],
  P3: ['進行者が引き渡しを進めた後、参加者に今の状況を聞き、正しく答えたら「ミッション成功」を押す', '진행자가 인계를 진행시킨 뒤 참가자에게 지금 상태를 묻고, 맞게 답하면 「미션 성공」을 누름'],
  P4: ['出欠履歴を3秒見る', '출결 기록 화면을 3초 봄'],
  A1: ['本人確認 → 印刷の選択 → 完了画面で「最初に戻る」（または10秒）', '본인 확인 → 인쇄 선택 → 완료 화면에서 「처음으로」(또는 10초)'],
  A2: ['本人確認（初回認証コード含む）→ 印刷の選択 → 完了画面で「最初に戻る」（または10秒）', '본인 확인(최초 인증 코드 포함) → 인쇄 선택 → 완료 화면에서 「처음으로」(또는 10초)'],
  A3: ['「カードを読み取れませんでした」の後にもう一度タッチして正しい暗証番号で「確認」、または職員を呼ぶ → 職員室と通話 → 終了画面で「前の画面に戻る」・「最初に戻る」', '「카드를 읽지 못했어요」 뒤 다시 태그해 맞는 비밀번호로 「확인」까지, 또는 직원 호출 → 교무실 통화 → 종료 화면에서 「이전 화면으로」·「처음으로」'],
  A4: ['職員を呼ぶ → 職員室と通話 → 担任の先生と通話 → 終了画面で「前の画面に戻る」・「最初に戻る」', '직원 호출 → 교무실 통화 → 반 선생님 통화 → 종료 화면에서 「이전 화면으로」·「처음으로」'],
  T1: ['正門で対応（キオスクのメッセージ・門を開ける・呼び出しに応答）→ 降園準備を開始 → 引き渡し完了', '정문에서 대응(키오스크 메시지·정문 열기·호출에 응답하기) → 하원 준비 시작 → 인계 완료'],
  T2: ['職員呼び出しに応答', '직원 호출에 응답'],
  T3: ['正門の「録画を見る」で12月14日に木村 玲を誰が迎えに来たか答え、正しければ進行者が「ミッション成功」を押す（最後のミッション）', '정문의 「녹화 보기」에서 12월 14일 기무라 레이를 누가 하원시켰는지 답하고, 맞으면 진행자가 「미션 성공」을 누름 (마지막 미션)'],
};

export function missionInfo(s) {
  const list = TASKS[roleOf(s.task)];
  return { index: list.indexOf(s.task), total: list.length, finished: !!s.finished, prevVia: s.prevVia || null };
}

/**
 * 진행자가 켜고 끄는 '실패 상황' 스위치. 켜면(on) 그 단계가 실패하고, 끄면(off) 성공한다.
 * 기본은 꺼짐(성공). 과업 시나리오 자체가 실패인 곳(A3 얼굴 인식, A4 미등록, A3 첫 카드 태그)만 켜진 채로 시작한다.
 */
/** 최초 인증 코드 입력 제한 시간(초) */
export const CODE_LIMIT_SEC = 300;

export const FAULTS = {
  kiosk: [
    { key: 'cardOnce', ja: '身分証：最初の1回だけ読み取り失敗', ko: '신분증: 첫 태그 1번만 읽기 실패', dko: '처음 태그할 때만 「카드를 읽지 못했어요」, 다시 태그하면 통과' },
    { key: 'card', ja: '身分証：読み取り失敗（続く）', ko: '신분증: 읽기 실패 (계속)', dko: '켜져 있는 동안 태그할 때마다 「카드를 읽지 못했어요」' },
    { key: 'pin', ja: 'マイナンバーカードの暗証番号：不一致', ko: '마이넘버카드 비밀번호: 틀림 처리', dko: '맞는 번호를 넣어도 틀렸다고 나옴 (5번이면 인증 실패 화면)' },
    { key: 'unregistered', ja: '未登録の代理人', ko: '미등록 대리인', dko: 'QR 코드 인증 다음에 「등록이 확인되지 않아요」 화면' },
    { key: 'face', ja: '顔認証：失敗', ko: '얼굴 인식 실패', dko: '촬영하면 「얼굴 인식에 실패했어요」 화면' },
    { key: 'code', ja: '初回認証コード：不一致', ko: '최초 인증 코드: 틀림 처리', dko: '맞는 번호를 넣어도 틀렸다고 나옴 (처음 온 대리인 A2만 거침)' },
    { key: 'codeTimeout', ja: '初回認証コード：入力時間切れ', ko: '최초 인증 코드: 입력 시간 초과', dko: '남은 시간과 상관없이 「입력 시간이 지났어요」 화면 (「재전송」을 누르면 다시 입력 가능)' },
    { key: 'qr', ja: 'QR：読み取り失敗', ko: 'QR 읽기 실패', dko: 'QR을 대도 인식되지 않음 → 「코드 직접 입력하기」로만 통과' },
  ],
  guardian: [
    { key: 'photo', ja: '代理人の写真：顔が認識できない', ko: '대리인 사진: 얼굴 인식 안 됨', dko: '사진을 고르면 확인 뒤 「얼굴이 잘 보이지 않아요」가 나옴' },
  ],
  teacher: [],
};

export function defaultFaults(task) {
  const f = {};
  for (const x of FAULTS[roleOf(task)] || []) f[x.key] = false;
  if (task === 'A3') { f.cardOnce = true; f.face = true; }
  if (task === 'A4') f.unregistered = true;
  return f;
}

/** 예전 세션(스위치가 없던 상태)은 과업 기본값으로 본다 */
export const faultsOf = (s) => ({ ...defaultFaults(s.task), ...(s.faults || {}) });

export function setFault(state, key, on) {
  need((FAULTS[roleOf(state.task)] || []).some((x) => x.key === key), 'unknown_fault');
  return { ...state, faults: { ...faultsOf(state), [key]: !!on } };
}

export class Blocked extends Error {
  constructor(code) { super(code); this.code = code; }
}

const GRANDMA = { id: 'agent-grandma', name: '佐藤 和子', kana: 'さとう かずこ', relation: '祖母', phone: '090-0000-1111', birthDate: '1958-04-02', occupation: '無職', photo: '/assets/agent-grandma.jpg' };
const AUNT = { id: 'agent-aunt', name: '矢野 志保', kana: 'やの しほ', relation: '叔母', phone: '090-0000-4444', birthDate: '1995-08-21', occupation: '会社員', photo: '/assets/agent-aunt.jpg' };

// 보호자 앱(P 과업)의 사람 구성은 Figma 등하원 관리 S011(누가 데려다주나요 시트)을 따른다:
// 自分 · パパ(보호자) · 伯母 矢野 葵 · 叔母 矢野 結衣 · ファミサポ 高橋 和子(미인증).
// 키오스크·보육교사 과업은 각자의 Figma(叔母 矢野 志保)를 그대로 쓴다. 상태는 과업마다 따로 만들어진다.
const FIG = '/assets/fig/g/';
const PAPA = { id: 'guardian-papa', kind: 'guardian', name: '佐藤 健太', kana: 'さとう けんた', relation: 'パパ', phone: '090-2468-1357', birthDate: '1988-09-10', occupation: '会社員', photo: `${FIG}av-papa.png` };
// 처음 담당자(id는 미션·진행자 스위치와 맞추려고 그대로 둔다)
const OBA = { id: 'agent-grandma', name: '矢野 葵', kana: 'やの あおい', relation: '伯母', phone: '080-4512-7731', birthDate: '2001-03-14', occupation: '大学院生', photo: `${FIG}av-ag1.png` };
const AUNT_G = { ...AUNT, name: '矢野 結衣', kana: 'やの ゆい', photo: `${FIG}av-ag2.png` };
const FAMISAPO = { id: 'agent-famisapo', name: '高橋 和子', kana: 'たかはし かずこ', relation: 'ファミサポ (提供会員)', phone: '090-8823-1046', birthDate: '1974-06-22', occupation: '主婦', photo: `${FIG}av-famisapo.png`, verified: false };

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
    faults: defaultFaults(task),
    history: [{ date: '2026-12-03', arrival: '08:05', pickup: '16:30', by: '祖母 佐藤 和子' }, { date: '2026-12-02', arrival: '08:10', pickup: '16:25', by: '母 佐藤 美咲' }],
  };
  if (roleOf(task) === 'guardian') s.agents = [PAPA, OBA, AUNT_G, FAMISAPO].map((a) => ({ ...a }));
  if (task === 'P1') { s.agents = s.agents.filter((a) => a.id !== 'agent-aunt'); s.assignment.agentId = 'agent-grandma'; }
  if (task === 'P2') s.assignment.agentId = 'agent-grandma';
  if (['P3', 'T1'].includes(task)) {
    s.auth = { status: 'verified', step: 'done', agentId: 'agent-aunt', attempts: 1, failure: null };
    s.handover = { ...s.handover, state: 'arrived', verifiedAt: now };
  }
  if (task === 'A4') s.auth = { status: 'identifying', step: 'qr', agentId: null, attempts: 0, failure: null }; // 「하원을 진행할게요」(QR 안내) 화면에서 시작
  if (task === 'A2') s.auth = { status: 'identifying', step: 'code', agentId: null, attempts: 0, failure: null }; // 「처음 오셨네요」(인증 코드 전송) 화면에서 시작
  if (task === 'T2') {
    s.auth = { status: 'failed', step: 'face', agentId: null, attempts: 2, failure: 'face' };
    s.staffCall = { id: 'call-1', status: 'waiting', message: '', at: now };
  }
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
  for (const k of ['name', 'kana', 'relation', 'occupation']) if (String(a?.[k] ?? '').length > 20) errors[k] = 'too_long'; // Figma: 20文字以内
  if (!errors.name && !/^[\p{Script=Han}々〆ヶ\s　]+$/u.test(a.name)) errors.name = 'kanji'; // Figma: 漢字で入力してください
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
  register_agent: 'guardian', update_agent: 'guardian', remove_agent: 'guardian', change_assignment: 'guardian',
  kiosk_start: 'kiosk', kiosk_card: 'kiosk', kiosk_pin: 'kiosk', kiosk_face: 'kiosk', kiosk_code: 'kiosk', kiosk_qr: 'kiosk', kiosk_reset: 'kiosk', kiosk_pin_close: 'kiosk', kiosk_face_retry: 'kiosk', kiosk_unreg_retry: 'kiosk', kiosk_code_send: 'kiosk', kiosk_code_back: 'kiosk', kiosk_qr_done: 'kiosk', kiosk_finish: 'kiosk', staff_call: 'kiosk', staff_hangup: 'kiosk', kiosk_call_close: 'kiosk',
  confirm_identity: 'teacher', gate_message: 'teacher', call_guardian: 'teacher', start_prep: 'teacher', open_gate: 'teacher', handover: 'teacher', staff_answer: 'teacher', staff_end: 'teacher',
};

const need = (cond, code) => { if (!cond) throw new Blocked(code); };

export function apply(state, secrets, type, payload = {}, now = new Date().toISOString()) {
  const s = structuredClone(state);
  const a = s.auth;
  const f = faultsOf(s); // 진행자 실패 스위치
  switch (type) {
    case 'register_agent': {
      const errors = validateAgent(payload, now);
      need(!Object.keys(errors).length, 'invalid_agent');
      need(payload.photo === 'ok' && !f.photo, 'photo_failed');
      need(s.agents.length < 10, 'too_many');
      const { name, kana, relation, phone, birthDate, occupation } = payload;
      s.agents.push({ id: `agent-${s.agents.length + 1}-${Date.parse(now)}`, name, kana, relation, phone, birthDate, occupation, photo: '/assets/fig/g/reg-photo.png', verified: false, registered: true }); // 새로 등록한 대리인은 아직 본인 확인 전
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
    case 'remove_agent': { // 대리인 상세 ⋯ 메뉴의 「代理人を削除」
      need(s.agents.some((x) => x.id === payload.id && x.kind !== 'guardian'), 'unknown_agent');
      s.agents = s.agents.filter((x) => x.id !== payload.id);
      if (s.assignment.agentId === payload.id) s.assignment = { ...s.assignment, agentId: 'self' }; // 담당이던 사람이 지워지면 본인이 맡는다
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
      need(a.step === 'card', 'wrong_step');
      if (f.card || (f.cardOnce && !a.cardMissed)) { a.failure = 'card'; a.cardMissed = true; break; } // 화면: 카드를 읽지 못했어요
      a.step = 'pin'; a.failure = null;
      break;
    case 'kiosk_pin':
      need(a.step === 'pin' && a.status === 'identifying', 'wrong_step');
      if (payload.pin !== secrets.pin || f.pin) {
        a.attempts += 1; a.failure = 'pin';
        if (a.attempts >= 5) a.status = 'failed';
      } else { a.step = 'face'; a.attempts = 0; a.failure = null; if (a.cardMissed) a.pinAfterMiss = true; } // A3: 카드 읽기 실패 뒤 다시 태그해 맞는 비밀번호로 「확인」
      break;
    case 'kiosk_pin_close': // 비밀번호 팝업 × → 신분증 태그 화면
      need(a.step === 'pin' && a.status === 'identifying', 'wrong_step');
      a.step = 'card'; a.failure = null; a.attempts = 0;
      break;
    case 'kiosk_face':
      need(a.step === 'face' && a.status === 'identifying', 'wrong_step');
      if (f.face && !a.faceRetry) { a.status = 'failed'; a.failure = 'face'; } // 실패 화면에서 다시 시도한 촬영은 성공
      else { a.step = s.task === 'A2' ? 'code' : 'qr'; a.failure = null; }
      break;
    case 'kiosk_face_retry': // 얼굴 인식 실패 화면 「もう一度試す」 → 얼굴 촬영으로
      need(a.status === 'failed' && a.failure === 'face', 'wrong_step');
      s.leftFrom = 'failed';
      s.auth = { ...a, status: 'identifying', step: 'face', failure: null, faceRetry: true };
      break;
    case 'kiosk_unreg_retry': // 미등록 화면 「もう一度試す」 → QR로 본인 확인 화면
      need(a.status === 'unregistered', 'wrong_step');
      s.leftFrom = 'unregistered';
      s.auth = { ...a, status: 'identifying', step: 'qr', failure: null, qrRead: null, fromUnregistered: true };
      break;
    case 'kiosk_code_send': // S142 「認証コードを送信」, S144·S148 「再送信」: 남은 시간을 처음부터
      need(a.step === 'code' && a.status === 'identifying', 'wrong_step');
      a.codeSentAt = now; a.failure = null;
      if (f.codeTimeout) s.faults = { ...s.faults, codeTimeout: false }; // 다시 보내면 새 코드로 입력 가능
      break;
    case 'kiosk_code_back': // S144 뒤로가기 → S142
      need(a.step === 'code' && a.status === 'identifying', 'wrong_step');
      a.codeSentAt = null; a.failure = null;
      break;
    case 'kiosk_code':
      need(a.step === 'code' && a.status === 'identifying' && a.codeSentAt, 'wrong_step');
      if (f.codeTimeout || Date.parse(now) - Date.parse(a.codeSentAt) > (CODE_LIMIT_SEC + 2) * 1000) { a.failure = 'expired'; break; }
      if (payload.code !== secrets.code || f.code) {
        a.attempts += 1; a.failure = 'code';
        if (a.attempts >= 5) a.status = 'failed';
      } else { a.step = 'qr'; a.attempts = 0; a.failure = null; }
      break;
    case 'kiosk_qr': // QR을 댐(내용 없음) 또는 「コードを直接入力する」(qr: 16자리)
      need(a.step === 'qr' && a.status === 'identifying' && !a.qrRead, 'wrong_step');
      if (payload.qr === undefined && f.qr) { a.failure = 'qr'; break; } // 인식되지 않음: 화면은 그대로
      if (payload.qr !== undefined && payload.qr !== secrets.qr) { a.failure = 'qrcode'; break; }
      a.failure = null;
      if (payload.qr === undefined) { a.qrRead = secrets.qr.replace(/(\d{4})(?=\d)/g, '$1 - '); break; } // S154: 읽은 코드를 잠시 보여 준 뒤 kiosk_qr_done
      if (f.unregistered) { a.status = 'unregistered'; a.failure = 'unregistered'; break; } // A4: QR 인증까지 마친 뒤 「등록이 확인되지 않아요」
      a.step = 'done'; a.status = 'verified'; a.agentId = 'agent-aunt';
      s.handover.state = 'arrived'; s.handover.verifiedAt = now;
      break;
    case 'kiosk_qr_done':
      need(a.step === 'qr' && a.status === 'identifying' && a.qrRead, 'wrong_step');
      if (f.unregistered) { a.status = 'unregistered'; a.failure = 'unregistered'; a.qrRead = null; break; } // A4: 읽은 코드를 보여 준 뒤 미등록
      a.step = 'done'; a.status = 'verified'; a.agentId = 'agent-aunt'; a.failure = null;
      s.handover.state = 'arrived'; s.handover.verifiedAt = now;
      break;
    case 'kiosk_finish': // S164 「最初に戻る」 또는 10초 뒤 처음 화면으로
      need(a.status === 'verified', 'wrong_step');
      a.flowDone = true;
      break;
    case 'kiosk_reset':
      // 인계 전 단계의 인증 화면만 처음으로 되돌린다.
      if (a.status !== 'verified') {
        if (['failed', 'unregistered'].includes(a.status)) s.leftFrom = a.status; // 실패·미등록 화면에서 처음으로
        s.auth = { status: 'none', step: 'none', agentId: null, attempts: 0, failure: null };
      }
      break;
    case 'staff_call':
      s.staffCall = { id: `call-${Date.parse(now)}`, status: 'waiting', message: '', at: now, from: a.status, step: a.step }; // 어느 화면(단계)에서 불렀는지
      break;
    case 'staff_answer':
      need(s.staffCall && s.staffCall.status !== 'closed', 'no_call');
      if (s.staffCall.status !== 'answered') s.staffCall.answeredAt = now;
      s.staffCall.status = 'answered';
      if (payload.kind !== 'voice') s.staffCall.message = String(payload.message ?? '').slice(0, 100); // 음성 응답은 키오스크 말풍선에 띄우지 않는다
      break;
    case 'staff_end':
      need(s.staffCall, 'no_call'); s.staffCall.status = 'closed'; s.staffCall.endedAt = s.staffCall.endedAt || now;
      break;
    case 'kiosk_call_close': // 「연결이 종료되었어요」에서 「이전 화면으로」·「처음으로」
      need(s.staffCall && s.staffCall.status === 'closed', 'no_call');
      s.staffCall.dismissedAt = s.staffCall.dismissedAt || now;
      break;
    case 'staff_hangup': // 키오스크 통화 화면의 빨간 버튼
      need(s.staffCall && s.staffCall.status !== 'closed', 'no_call');
      s.staffCall.status = 'closed'; s.staffCall.endedAt = now;
      break;
    case 'confirm_identity': {
      const child = s.children.find((c) => c.id === payload.childId);
      need(child && child.birthDate === payload.birthDate, 'identity_unconfirmed');
      need(child.id === s.childId, 'wrong_child');
      s.identityConfirmed = true;
      break;
    }
    case 'gate_message': // 정문 키오스크에 메시지를 보냄 / 「호출에 응답하기」 (호출이 없을 때)
      s.gateMessages = [...(s.gateMessages || []), { kind: payload.kind === 'answer' ? 'answer' : 'message', message: String(payload.message ?? '').slice(0, 100), at: now }];
      break;
    case 'call_guardian': // 아이 상세의 전화: 연결된 상대를 기록
      need(['mom', 'papa', 'yui'].includes(payload.to), 'unknown_callee');
      s.calls = [...(s.calls || []), { to: payload.to, at: now }];
      break;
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
  return { ...s, faults: faultsOf(s), agents: s.agents.map((a) => ({ ...a, phone: a.phone.replace(/(\d{3})-?\d{4}-?(\d{4})/, '$1-****-$2') })), identityRequired: needsIdentityCheck(s), block: handoverBlock(s), mission: missionInfo(s) };
}
