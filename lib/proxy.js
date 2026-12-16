// 진행자 대리 작업: 참가자가 아닌 다른 사람(대리인·교사·보호자)의 동작이나
// 시뮬레이션 장치(신분증·QR·카메라)를 진행자가 대신 처리한다. (인터뷰지 4·6장)
// 서버와 진행자 화면이 같은 정의를 쓴다. 규칙 검사는 참가자와 같은 apply() 를 거친다.

const verified = (s) => s.auth.status === 'verified';
const open = (s) => s.handover.state !== 'done';
const callOpen = (s) => !!s.staffCall && s.staffCall.status !== 'closed';
const step = (s, name) => s.auth.status === 'identifying' && s.auth.step === name;
const assign = (agentId) => ({
  can: (s) => open(s) && s.assignment.agentId !== agentId && (agentId === 'self' || s.agents.some((a) => a.id === agentId)),
  steps: () => [['change_assignment', { agentId }]],
});

/** 작업 정의. steps(state, secrets, input) 는 실행할 [동작, 내용] 목록(서버에서만 부른다). */
export const PROXY_ITEMS = {
  // ── 대리인(정문) ──
  arrive: {
    ja: '代理人が正門で本人確認を完了', ko: '대리인 정문 본인 확인 완료',
    dja: 'カード・暗証番号・顔・(初回認証コード)・QRを順に通し、正門到着の状態にする', dko: '카드·마이넘버카드 비밀번호·얼굴·(최초 인증 코드)·QR을 차례로 통과시켜 정문 도착 상태로 만든다',
    can: (s) => !verified(s) && open(s), macro: 'arrive',
  },
  staff_call: {
    ja: '正門から職員を呼ぶ', ko: '정문에서 직원 호출',
    dja: '教師画面に職員呼び出しを届ける', dko: '교사 화면에 직원 호출을 보낸다',
    can: (s) => !callOpen(s), steps: () => [['staff_call', {}]],
  },
  // ── 키오스크 장치(시뮬레이션) ──
  kiosk_card: {
    ja: 'マイナンバーカードを読み取り', ko: '마이넘버카드 읽힘',
    dja: 'カードを置いた状態にする（暗証番号の入力へ）', dko: '카드를 올려 둔 상태로 만든다 (비밀번호 입력으로)',
    can: (s) => step(s, 'card'), steps: () => [['kiosk_card', {}]],
  },
  kiosk_pin: {
    ja: 'マイナンバーカードの暗証番号を正しく入力', ko: '마이넘버카드 비밀번호 대신 입력',
    dja: 'テスト用の暗証番号（4桁）を代わりに入力する（入力に困った時）', dko: '테스트용 마이넘버카드 비밀번호(4자리)를 대신 입력한다 (입력이 어려울 때)',
    can: (s) => step(s, 'pin'), steps: (_s, sec) => [['kiosk_pin', { pin: sec.pin }]],
  },
  kiosk_face: {
    ja: '顔認証を実行', ko: '얼굴 인증 실행',
    dja: 'カメラで顔を確認した状態にする（A3では失敗する）', dko: '카메라로 얼굴을 확인한 상태로 만든다 (A3은 실패)',
    can: (s) => step(s, 'face'), steps: () => [['kiosk_face', {}]],
  },
  kiosk_code: {
    ja: '初回認証コードを正しく入力', ko: '최초 인증 코드 대신 입력',
    dja: 'LINEに届いた初回認証コード（6桁）を代わりに入力する', dko: 'LINE으로 받은 최초 인증 코드(6자리)를 대신 입력한다',
    can: (s) => step(s, 'code'), steps: (s, sec) => [...(s.auth.codeSentAt && !s.faults?.codeTimeout ? [] : [['kiosk_code_send', {}]]), ['kiosk_code', { code: sec.code }]],
  },
  kiosk_qr: {
    ja: 'QRコードを読み取り', ko: 'QR 코드 읽힘',
    dja: '保護者アプリのQRを読み取った状態にする（本人確認完了）', dko: '보호자 앱 QR을 읽은 상태로 만든다 (본인 확인 완료)',
    can: (s) => step(s, 'qr'), steps: (s, sec) => [s.auth.qrRead ? ['kiosk_qr_done', {}] : ['kiosk_qr', { qr: sec.qr }]],
  },
  kiosk_finish: {
    ja: '完了画面から最初に戻る', ko: '완료 화면에서 처음으로',
    dja: '印刷の選択・完了画面を飛ばして「最初に戻る」を押した状態にする', dko: '인쇄 선택·완료 화면을 건너뛰고 「처음으로」를 누른 상태로 만든다',
    can: (s) => verified(s) && !s.auth.flowDone, steps: () => [['kiosk_finish', {}]],
  },
  kiosk_reset: {
    ja: '正門画面を最初に戻す', ko: '정문 화면 처음으로',
    dja: '本人確認の途中・失敗・未登録から最初の画面に戻す', dko: '본인 확인 도중·실패·미등록에서 첫 화면으로 되돌린다',
    can: (s) => s.auth.status !== 'none' && !verified(s), steps: () => [['kiosk_reset', {}]],
  },
  // ── 교사 ──
  start_prep: {
    ja: '降園準備を開始', ko: '하원 준비 시작',
    dja: '先生が子どもの準備を始める（保護者に通知）', dko: '교사가 아이 준비를 시작한다 (보호자에게 알림)',
    can: (s) => !s.block && s.handover.state === 'arrived', steps: () => [['start_prep', {}]],
  },
  open_gate: {
    ja: '正門を開ける', ko: '정문 열기',
    dja: '本人確認済みの代理人のために門を開ける', dko: '본인 확인된 대리인을 위해 정문을 연다',
    can: (s) => !s.block && open(s) && !s.handover.gateOpenedAt, steps: () => [['open_gate', {}]],
  },
  handover: {
    ja: '引き渡しを完了', ko: '인계 완료',
    dja: '子どもを代理人に引き渡し、記録を残す', dko: '아이를 대리인에게 인계하고 기록을 남긴다',
    can: (s) => !s.block && s.handover.state === 'prep', steps: () => [['handover', {}]],
  },
  call_mom: {
    ja: 'お母さんに電話（確認）', ko: '엄마에게 전화 (확인)',
    dja: 'はるとのお母さん（佐藤 美咲）に電話をかけた記録を残す', dko: '하루토 엄마(사토 미사키)에게 전화를 건 기록을 남긴다',
    can: (s) => open(s), steps: () => [['call_guardian', { to: 'mom' }]],
  },
  handover_all: {
    ja: '準備から引き渡し完了まで一度に', ko: '준비부터 인계 완료까지 한 번에',
    dja: '降園準備 → 正門を開ける → 引き渡し完了を続けて行う', dko: '하원 준비 → 정문 열기 → 인계 완료를 이어서 처리한다',
    can: (s) => !s.block && ['arrived', 'prep'].includes(s.handover.state), macro: 'handover_all',
  },
  staff_answer: {
    ja: '職員呼び出しに応答', ko: '직원 호출에 응답',
    dja: '正門画面に先生からの返事を表示する', dko: '정문 화면에 교사의 답변을 보여 준다',
    can: callOpen, input: 'message', steps: (_s, _sec, msg) => [['staff_answer', { message: msg || 'すぐに参ります。少々お待ちください。' }]],
  },
  staff_end: {
    ja: '呼び出しを終了', ko: '호출 종료',
    dja: '職員呼び出しの対応を終える', dko: '직원 호출 응대를 끝낸다',
    can: callOpen, steps: () => [['staff_end', {}]],
  },
  // ── 보호자 ──
  assign_aunt: { ja: '今日の担当を叔母に変更', ko: '오늘 담당을 이모로 변경', dja: '保護者アプリで今日のお迎えを叔母にする', dko: '보호자 앱에서 오늘 하원 담당을 이모로 바꾼다', ...assign('agent-aunt') },
  assign_grandma: { ja: '今日の担当を祖母に変更', ko: '오늘 담당을 할머니로 변경', dja: '担当の不一致を作る（叔母が来ても引き渡せない）', dko: '담당 불일치를 만든다 (이모가 와도 인계 불가)', ...assign('agent-grandma') },
  assign_self: { ja: '今日は保護者本人がお迎え', ko: '오늘은 보호자 본인이 하원', dja: '代理人のお迎えを取り消す', dko: '대리인 하원을 취소한다', ...assign('self') },
};

/** 참가자 역할별로 진행자가 대신할 수 있는 작업 묶음 */
export const PROXY_GROUPS = {
  guardian: [
    { ja: '代理人（正門）', ko: '대리인 (정문)', items: ['arrive'] },
    { ja: '先生', ko: '교사', items: ['start_prep', 'open_gate', 'call_mom', 'handover', 'handover_all'] },
  ],
  kiosk: [
    { ja: '正門の機器（シミュレーション）', ko: '정문 장치 (시뮬레이션)', items: ['kiosk_card', 'kiosk_pin', 'kiosk_face', 'kiosk_code', 'kiosk_qr', 'kiosk_finish', 'kiosk_reset'] },
    { ja: '先生', ko: '교사', items: ['staff_answer', 'staff_end', 'start_prep', 'open_gate', 'handover', 'handover_all'] },
    { ja: '保護者', ko: '보호자', items: ['assign_aunt', 'assign_grandma'] },
  ],
  teacher: [
    { ja: '代理人（正門）', ko: '대리인 (정문)', items: ['arrive', 'staff_call'] },
    { ja: '保護者', ko: '보호자', items: ['assign_aunt', 'assign_grandma', 'assign_self'] },
  ],
};

export const proxyAllowed = (role, id) => !!PROXY_GROUPS[role]?.some((g) => g.items.includes(id));

/** 여러 단계를 이어서 하는 작업의 다음 단계. 없으면 null */
export function macroStep(macro, s, sec) {
  if (macro === 'arrive') {
    if (verified(s)) return null;
    if (s.auth.status !== 'identifying') return ['kiosk_start', {}];
    return { card: ['kiosk_card', {}], pin: ['kiosk_pin', { pin: sec.pin }], face: ['kiosk_face', {}], code: s.auth.codeSentAt && !s.faults?.codeTimeout ? ['kiosk_code', { code: sec.code }] : ['kiosk_code_send', {}], qr: s.auth.qrRead ? ['kiosk_qr_done', {}] : ['kiosk_qr', { qr: sec.qr }] }[s.auth.step] || null;
  }
  if (macro === 'handover_all') {
    if (s.handover.state === 'arrived') return ['start_prep', {}];
    if (s.handover.state === 'prep' && !s.handover.gateOpenedAt) return ['open_gate', {}];
    if (s.handover.state === 'prep') return ['handover', {}];
    return null;
  }
  return null;
}
