// Agent kiosk — 1080x1920 stage, step state machine synced with server state.
// Contract: renderKiosk(root, ctx). UI state lives in module scope so it
// survives snapshot re-renders and language switches. PIN/code/QR input
// values stay local until submitted via action().
// Visuals follow the original 1080x1920 frames (S120/S128/S138/S144/S164
// and neighbours): 60/48/40/32px type, white/light surfaces, Primary green,
// semantic theme tokens only (see KIOSK_CSS at the bottom).
const K = {
  step: 'main', // main|visitor|card|pin|face|faceFail|codeSend|codeInput|qr|qrScan|qrCode|unregistered|printChoice|printing|done|staff
  cardPhase: 'guide', // guide|reading|fail
  facePhase: 'guide', // guide|align|turn|success
  faceSuccessPending: false,
  pin: '', code: '', qr: '',
  pinFails: 0, codeFails: 0,
  error: '',
  busy: false,
  access: { voice: false, lower: false, larger: false },
  codeSentAt: 0,
  codeExpiredShown: false,
  printDone: false,
  qrDone: false, // IA flow: QR verification is the final gate before print/done
  doneLeft: 10,
  prevAuthStep: undefined,
  prevEpoch: undefined,
  ackFailure: '',
  lastFailureKey: '',
  ackBlocked: '',
  ackCode: '',
  dismissedDone: '',
  lastSpoken: '',
  token: 0,
};
let lastCtx = null;
let lastRoot = null;
let tickTimer = null;

// Original-frame wording that has no i18n key yet. tk() below prefers the
// real i18n dictionary, so once these keys land in i18n.js they take over
// and this table becomes a no-op fallback. Keys/wording are reported to
// the parent agent for registration in i18n.js (ja/ko pairs).
const KIOSK_TEXT = {
  ja: {
    'common.kioskNurseryName': 'アスク保育園',
    'common.kioskMainTitle': '本日はどのようなご用件ですか？',
    'common.kioskMainSub': '該当するものをタッチしてください',
    'common.kioskGuardian': '保護者の方',
    'common.kioskGuardianSub': 'QRコードですぐに入れます',
    'common.kioskAgent': '代理の方',
    'common.kioskAgentSub': '本人確認をします',
    'common.kioskVisitor': 'ご来園の方',
    'common.kioskVisitorSub': '受付をご案内します',
    'common.kioskCardGuideSub': '本人確認のため\nマイナンバーカードか運転免許証が必要です',
    'common.kioskCardChecking': 'カードを確認しています',
    'common.kioskPleaseWait': 'しばらくお待ちください',
    'common.kioskVerifying': '本人確認中…',
    'common.kioskCardFailTitle': 'カードを読み取れません',
    'common.kioskCardFailSub': '次の画面が表示されるまで\nカードを離さないでください',
    'common.kioskPinHint': 'カードを受け取るときに決めた4桁の番号です',
    'common.kioskPinWrongTitle': '暗証番号が正しくありません',
    'common.kioskRetryLeft': 'もう一度入力してください（残り{count}回）',
    'common.kioskClear': 'クリア',
    'common.kioskFaceSub': '枠に合わせてお顔を撮影してください',
    'common.kioskFaceMask': 'マスクと帽子は外してください',
    'common.kioskFaceStart': '撮影をはじめる',
    'common.kioskFaceAlignTitle': 'お顔の位置を\n枠に合わせてください',
    'common.kioskFaceTurnTitle': 'お顔を少しだけ\n右に向けてください',
    'common.kioskFaceFailSub': 'カードの顔写真と一致しませんでした',
    'common.kioskFaceFailGuide': '正面を向いてください\n帽子・マスク・サングラスを外してください',
    'common.kioskGreeting': '{name}さん、こんにちは',
    'common.kioskAuthDone': '本人確認が終わりました',
    'common.kioskNextSoon': '間もなく次の画面に進みます',
    'common.kioskFirstVisitTitle': 'はじめてのご来園ですね',
    'common.kioskFirstVisitSub': '安全な登降園のため\n登録済みの代理の方か確認します',
    'common.kioskCodeSendTo': '保護者アプリに登録された番号\n{phone}に認証コードを送信します',
    'common.kioskCodeExpiredTitle': '入力時間が過ぎました',
    'common.kioskCodeExpiredSub': '「再送信」で新しいコードを受け取れます',
    'common.kioskQrIntroTitle': 'お迎えの手続きを進めます',
    'common.kioskQrIntroSub': 'お送りしたQRコードで\nお迎えの方ご本人か確認します',
    'common.kioskQrScanTitle': 'QRコードを読み取ります',
    'common.kioskQrDirect': 'コードを直接入力する',
    'common.kioskQrCodeTitle': 'コードを入力してください',
    'common.kioskQrCodeSub': 'QRコードの下に表示されている\n番号を入力してください',
    'common.kioskUnregisteredSub': '保護者アプリで本日の登降園の\n代理の方として登録されていません',
    'common.kioskPrintTitle': 'QRコードを確認しました',
    'common.kioskPrintQuestion': '提出用の登降園証明書を印刷しますか？',
    'common.kioskPrintingTitle': '印刷中です…',
    'common.kioskPrintingSub': 'しばらくお待ちください\n下の取り出し口から証明書をお取りください',
    'common.kioskWaitPeopleLabel': 'お迎え待ちの人数',
    'common.kioskWaitTimeLabel': '予想待ち時間',
    'common.kioskWaitMinutes': '約{count}分',
    'common.kioskAutoReturn': '{count}秒後に最初の画面に戻ります',
    // Original-frame wording overriding i18n.js where it differs (S144-S164).
    'common.returnHome': '最初に戻る',
    'common.retry': 'もう一度試す',
    'common.codeInput': '認証コードを入力',
    'common.kioskCodeWrongTitle': '認証コードを入力',
    'common.codeSent': 'LINEに6桁の数字をお送りしました',
    'common.allConfirmed': 'すべての確認が完了しました',
    'common.enterGate': '園内へお入りください',
    'common.unregisteredTitle': '登録が確認できません',
    'common.faceFail': 'お顔を確認できませんでした',
    'common.helpQuestion': 'お困りですか？',
  },
  ko: {
    'common.kioskNurseryName': '아스쿠 보육원',
    'common.kioskMainTitle': '어떻게 오셨나요?',
    'common.kioskMainSub': '방문하신 목적을 골라주세요',
    'common.kioskGuardian': '보호자',
    'common.kioskGuardianSub': 'QR 코드로 바로 입장해요',
    'common.kioskAgent': '대리인',
    'common.kioskAgentSub': '간단한 인증을 진행해요',
    'common.kioskVisitor': '외부인',
    'common.kioskVisitorSub': '방문 접수를 도와드려요',
    'common.kioskCardGuideSub': '본인 확인을 위해\n마이넘버카드나 운전면허증이 필요해요',
    'common.kioskCardChecking': '카드를 확인하고 있어요',
    'common.kioskPleaseWait': '잠시만 기다려주세요',
    'common.kioskVerifying': '본인 확인 중...',
    'common.kioskCardFailTitle': '카드를 읽지 못했어요',
    'common.kioskCardFailSub': '다음 화면이 나올 때까지\n카드를 리더기에 계속 태그해주세요',
    'common.kioskPinHint': '발급 시 설정한 비밀번호를 입력해 주세요',
    'common.kioskPinWrongTitle': '비밀번호가 올바르지 않아요',
    'common.kioskRetryLeft': '다시 입력해주세요 (남은 횟수 {count}회)',
    'common.kioskClear': '전체 삭제',
    'common.kioskFaceSub': '가이드에 맞춰 얼굴을 촬영해주세요',
    'common.kioskFaceMask': '마스크와 모자는 벗어주세요',
    'common.kioskFaceStart': '촬영 시작하기',
    'common.kioskFaceAlignTitle': '얼굴 위치를\n프레임에 맞춰주세요',
    'common.kioskFaceTurnTitle': '고개를 오른쪽으로\n살짝 돌려주세요',
    'common.kioskFaceFailSub': '신분증에 등록된 사진과 일치하지 않아요',
    'common.kioskFaceFailGuide': '화면을 정면으로 바라봐 주세요\n모자, 마스크, 선글라스를 벗어주세요',
    'common.kioskGreeting': '{name}님, 반갑습니다',
    'common.kioskAuthDone': '본인 인증이 끝났어요',
    'common.kioskNextSoon': '잠시 후 다음 단계로 넘어가요',
    'common.kioskFirstVisitTitle': '처음 오셨네요',
    'common.kioskFirstVisitSub': '안전한 등하원을 위해\n등록된 대리인인지 확인할게요',
    'common.kioskCodeSendTo': '보호자 앱에 등록된 번호\n{phone}로 인증 코드를 보낼게요',
    'common.kioskCodeExpiredTitle': '입력 시간이 지났어요',
    'common.kioskCodeExpiredSub': '재전송 버튼을 눌러 새 번호를 받아주세요',
    'common.kioskQrIntroTitle': '하원을 진행할게요',
    'common.kioskQrIntroSub': '보내드린 QR 코드를 통해\n아이를 데리러 오신 분이 맞는지 확인해요',
    'common.kioskQrScanTitle': 'QR코드를 스캔해주세요',
    'common.kioskQrDirect': '코드 직접 입력하기',
    'common.kioskQrCodeTitle': '코드를 입력해주세요',
    'common.kioskQrCodeSub': 'QR 코드 아래에 나와있는\n일련번호를 입력해주세요',
    'common.kioskUnregisteredSub': '보호자 앱에 금일 등·하원\n대리인으로 등록되어 있지 않아요',
    'common.kioskPrintTitle': 'QR 인증이 완료됐어요',
    'common.kioskPrintQuestion': '제출용 등·하원 서류를 출력할까요?',
    'common.kioskPrintingTitle': '출력중입니다...',
    'common.kioskPrintingSub': '잠시만 기다려 주세요\n키오스크 아래 출력구에서 서류를 꺼내주세요',
    'common.kioskWaitPeopleLabel': '하원 대기 인원',
    'common.kioskWaitTimeLabel': '예상 대기 시간',
    'common.kioskWaitMinutes': '약 {count}분',
    'common.kioskAutoReturn': '{count}초 뒤 처음 화면으로 돌아가요',
    'common.returnHome': '처음으로',
    'common.retry': '다시 시도하기',
    'common.codeInput': '인증 번호를 입력해주세요',
    'common.kioskCodeWrongTitle': '인증 번호가 틀렸어요',
    'common.codeSent': '라인으로 6자리 숫자를 보내드렸어요',
    'common.allConfirmed': '모든 확인이 끝났어요',
    'common.enterGate': '안으로 입장해주세요',
    'common.unregisteredTitle': '등록이 확인되지 않아요',
    'common.faceFail': '얼굴 인식에 실패했어요',
    'common.helpQuestion': '문제가 있으신가요?',
  },
};

function stateOf(ctx) {
  if (ctx.state) return ctx.state;
  if (ctx.snapshot && ctx.snapshot.state) return ctx.snapshot.state;
  return ctx.snapshot || {};
}
function epochOf(ctx, S) {
  if (S.epoch != null) return S.epoch;
  if (ctx.snapshot && ctx.snapshot.epoch != null) return ctx.snapshot.epoch;
  if (ctx.session && ctx.session.epoch != null) return ctx.session.epoch;
  return null;
}
function resetLocal() {
  K.step = 'main'; K.cardPhase = 'guide'; K.facePhase = 'guide';
  K.faceSuccessPending = false;
  K.pin = ''; K.code = ''; K.qr = '';
  K.pinFails = 0; K.codeFails = 0; K.error = ''; K.busy = false;
  K.codeSentAt = 0; K.codeExpiredShown = false; K.printDone = false; K.qrDone = false;
  K.doneLeft = 10; K.ackFailure = ''; K.lastFailureKey = ''; K.ackBlocked = ''; K.ackCode = '';
  K.dismissedDone = ''; K.token += 1;
}

export function renderKiosk(root, ctx) {
  // Design-inspection hook (read/drive UI state from automated captures; no effect on behaviour).
  window.__ut = { state: K, rerender: () => ctx.rerender(), ctx };
  lastCtx = ctx;
  lastRoot = root;
  const S = stateOf(ctx);
  const t = ctx.t;
  // tk: i18n first; KIOSK_TEXT only fills keys i18n.js does not have yet
  // (t() echoes the key itself for missing entries).
  const tk = (key, vars) => {
    const lang = ctx.getLang && ctx.getLang() === 'ko' ? 'ko' : 'ja';
    // KIOSK_TEXT holds original-frame wording; it wins over i18n.js.
    let fb = (KIOSK_TEXT[lang] && KIOSK_TEXT[lang][key]) || KIOSK_TEXT.ja[key];
    if (!fb) {
      const s = t(key, vars);
      if (s !== key) return s;
      fb = key;
    }
    if (vars) fb = fb.replace(/\{(\w+)\}/g, (m, name) => (vars[name] == null ? m : String(vars[name])));
    return fb;
  };
  const esc = ctx.esc || ((s) => String(s == null ? '' : s));
  const hov = S.handover || {};
  const auth = S.auth || {};
  const agents = S.agents || [];
  const assignment = S.assignment || {};
  const agentById = (id) => agents.find((a) => String(a.id) === String(id));
  const todayAgent = agentById(auth.visitorAgentId) || agentById(assignment.agentId) || agents[0] || null;
  const staffCall = S.staffCall || null;
  const staffActive = !!(staffCall && (staffCall === true || staffCall.state === 'active' || staffCall.state === 'requested' || staffCall.state === 'responded' || staffCall.active || staffCall.message || staffCall.responseMessage));
  const staffMessage = staffCall && typeof staffCall === 'object'
    ? (staffCall.responseMessage || staffCall.message || staffCall.displayMessage || '') : '';

  // ---- sync local step with server state ----
  const epoch = epochOf(ctx, S);
  if (K.prevEpoch !== undefined && epoch !== null && epoch !== K.prevEpoch) resetLocal();
  if (epoch !== null) K.prevEpoch = epoch;

  const failureKey = [hov.state, auth.step, auth.lastResult, auth.failureReason || hov.failureReason, auth.attempts, hov.attempts].join('|');
  const blockedKey = [hov.state, auth.step, auth.visitorAgentId].join('|');
  const codeKey = [hov.state, auth.step, auth.codeExpiresAt || hov.codeExpiresAt].join('|');
  const doneKey = [hov.state, hov.verifiedAt, hov.handedOverAt].join('|');
  const reason = String(auth.failureReason || hov.failureReason || '').toLowerCase();
  const authStepMap = {
    main: 'main', choice: 'main', card: 'card', id_card: 'card', 'id-card': 'card',
    pin: 'pin', face: 'face', face_guide: 'face', code: 'codeInput', code_send: 'codeSend',
    code_input: 'codeInput', qr: 'qr', qr_guide: 'qr', qr_scan: 'qrScan', qr_code: 'qrCode',
    unregistered: 'unregistered', print: 'printChoice', print_choice: 'printChoice',
    printing: 'printing', done: 'done', complete: 'done', visitor: 'visitor',
  };
  const mappedAuthStep = authStepMap[String(auth.step || '').toLowerCase()];

  // While the S138 face-success greeting is on screen, hold the server
  // transition (to code/done) until the greeting timer releases it.
  const holdingFaceSuccess = K.step === 'face' && (K.facePhase === 'success' || K.faceSuccessPending);
  if (K.step !== 'staff' && !holdingFaceSuccess) {
    if ((hov.state === 'blocked_unregistered' || auth.step === 'unregistered' || auth.lastResult === 'blocked_unregistered')
        && K.ackBlocked !== blockedKey) {
      // IA/flow: unregistered judgment happens at QR verification, after
      // identity check. Show QR intro first; QR attempt reveals the block.
      // Do not yank the user out of QR sub-screens on every re-render.
      if (K.qrDone) K.step = 'unregistered';
      else if (!['qr', 'qrScan', 'qrCode'].includes(K.step)) K.step = 'qr';
    } else if ((hov.state === 'auth_failed' || auth.lastResult === 'auth_failed' || auth.lastResult === 'failed')
        && K.ackFailure !== failureKey) {
      // Clear the failed input only once per failure, otherwise every
      // re-render would wipe digits the user is re-typing.
      const freshFailure = K.lastFailureKey !== failureKey;
      K.lastFailureKey = failureKey;
      if (reason.includes('pin')) { K.step = 'pin'; if (freshFailure) K.pin = ''; }
      else if (reason.includes('code')) { K.step = 'codeInput'; if (freshFailure) K.code = ''; }
      else if (reason.includes('qr')) { K.step = 'qrCode'; }
      else if (reason.includes('card')) { K.step = 'card'; K.cardPhase = 'fail'; }
      else { K.step = 'faceFail'; }
    } else if ((hov.state === 'awaiting_first_visit_code' || auth.step === 'code' || auth.step === 'code_send' || auth.step === 'code_input')
        && K.ackCode !== codeKey && K.step !== 'codeSend' && K.step !== 'codeInput') {
      const sent = !!(auth.codeExpiresAt || hov.codeExpiresAt || K.codeSentAt || (auth.codeAttempts || hov.codeAttempts));
      K.step = sent ? 'codeInput' : 'codeSend';
    } else if (['verified', 'prep_started', 'gate_opened', 'handed_over'].includes(hov.state)
        && K.dismissedDone !== doneKey) {
      if (!K.qrDone && !['qr', 'qrScan', 'qrCode'].includes(K.step)) {
        K.step = 'qr'; // identity/code done -> QR verification (IA final gate)
      } else if (K.qrDone && !K.printDone && ['qr', 'qrScan', 'qrCode', 'printChoice'].includes(K.step)) {
        K.step = 'printChoice';
      } else if (K.qrDone && !['done', 'printing', 'printChoice'].includes(K.step)) {
        K.step = 'done'; K.doneLeft = 10;
      }
    } else if ((hov.state === 'awaiting_arrival' || !hov.state)
        && (!auth.step || auth.step === 'main')
        && ['done', 'unregistered', 'faceFail'].includes(K.step)) {
      resetLocal();
    } else if (mappedAuthStep && auth.step !== K.prevAuthStep
        && !['visitor', 'printing', 'qrScan'].includes(K.step)
        && K.step !== mappedAuthStep
        && !(mappedAuthStep === 'main' && K.step !== 'main' && hov.state && hov.state !== 'awaiting_arrival')) {
      // Server moved the flow (e.g. admin proxy / other device): adopt it,
      // unless it would yank the user out of a local sub-phase.
      if (!(K.step === 'card' && K.cardPhase === 'reading')
          && !(K.step === 'face' && K.facePhase !== 'guide')
          && !(K.step === 'codeInput' && mappedAuthStep === 'codeSend')) {
        K.step = mappedAuthStep;
        if (mappedAuthStep === 'card') K.cardPhase = 'guide';
        if (mappedAuthStep === 'face') K.facePhase = 'guide';
      }
    }
  }
  K.prevAuthStep = auth.step;

  // ---- derived values ----
  const pinAttempts = Math.max(K.pinFails, Number(auth.attempts || hov.attempts || 0));
  const pinLeft = Math.max(0, 5 - pinAttempts); // IA: n/5
  const codeAttempts = Math.max(K.codeFails, Number(auth.codeAttempts || hov.codeAttempts || 0));
  const codeLeft = Math.max(0, 5 - codeAttempts);
  const codeExpiresAt = auth.codeExpiresAt || hov.codeExpiresAt;
  let codeRemaining = null;
  if (codeExpiresAt) codeRemaining = Math.max(0, Math.round((new Date(codeExpiresAt) - Date.now()) / 1000));
  else if (K.codeSentAt) codeRemaining = Math.max(0, 300 - Math.round((Date.now() - K.codeSentAt) / 1000));
  const codeExpired = K.step === 'codeInput' && codeRemaining !== null && codeRemaining <= 0;
  const mmss = (s) => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
  const maskedPhone = (() => {
    const p = String((todayAgent && todayAgent.phone) || '');
    const d = p.replace(/[^\d]/g, '');
    return d.length >= 4 ? `${d.slice(0, 3)}-****-${d.slice(-4)}` : p;
  })();
  const waitPeople = hov.waitPeople != null ? hov.waitPeople
    : (S.gateEvents || []).filter((g) => g && (g.state === 'waiting' || g.status === 'waiting')).length || 3;
  const waitMinutes = hov.waitMinutes != null ? hov.waitMinutes : 5;
  // S138 greeting uses the given name (矢野 志保 -> 志保さん).
  const givenName = (() => {
    const n = String((todayAgent && todayAgent.name) || '').trim();
    const parts = n.split(/[\s　]+/).filter(Boolean);
    return parts.length > 1 ? parts[parts.length - 1] : n;
  })();
  const agentPhoto = (() => {
    const id = String((todayAgent && todayAgent.id) || '');
    if (id.includes('grand')) return 'agent-grandma.jpg';
    if (id.includes('aunt') || id.includes('candidate')) return 'agent-aunt.jpg';
    return null;
  })();
  const img = (src, cls) => `<img class="${cls}" src="/assets/${src}" alt="" aria-hidden="true" draggable="false">`;
  const nl = (s) => esc(s).replace(/\n/g, '<br>');

  const checkSvg = '<svg width="44" height="42" viewBox="0 0 44 42" fill="none" stroke="#12B886" stroke-width="7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 22l12 12L38 8"/></svg>';
  const dots = (value, len) => `<div class="k-digit-boxes k-pin-boxes" aria-label="${value.length}/${len}">${Array.from({ length: len }, (_, i) =>
    `<span class="k-digit-box ${i < value.length ? 'k-digit-on' : i === value.length ? 'k-digit-cursor' : ''}">${i < value.length ? checkSvg : i === value.length ? '<span class="k-caret"></span>' : ''}</span>`).join('')}</div>`;
  // S144 shows entered code digits in large boxes (60px bold).
  const digitBoxes = (value, len) => `<div class="k-digit-boxes" aria-label="${value.length}/${len}">${Array.from({ length: len }, (_, i) =>
    `<span class="k-digit-box ${value[i] ? 'k-digit-on' : i === value.length ? 'k-digit-cursor' : ''}">${value[i] ? esc(value[i]) : i === value.length ? '<span class="k-caret"></span>' : ''}</span>`).join('')}</div>`;
  const keypad = (target, confirmLabel, withConfirm = true) => `
    <div class="keypad k-keypad k-keypad-${target}">
      ${['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((d) =>
        `<button class="key k-key" data-act="key" data-v="${target}:${d}">${d}</button>`).join('')}
      <button class="key k-key k-key-sub" data-act="key-clear-all" data-v="${target}">${esc(tk('common.kioskClear'))}</button>
      <button class="key k-key" data-act="key" data-v="${target}:0">0</button>
      <button class="key k-key k-key-del" data-act="key-clear" data-v="${target}" aria-label="delete"><svg width="48" height="35" viewBox="0 0 48 35" fill="none" stroke="#191F28" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M17 3h26a3 3 0 0 1 3 3v23a3 3 0 0 1-3 3H17L4 17.5z"/><path d="M25 11l12 13M37 11L25 24"/></svg></button>
    </div>
    ${withConfirm ? `<button class="k-key-confirm" data-act="key-confirm" data-v="${target}" ${K.busy ? 'disabled' : ''}>${esc(confirmLabel)}</button>` : ''}`;
  const errBox = K.error ? `<div class="notice k-error" role="alert">${esc(K.error)}</div>` : '';
  const backBtn = (target = 'main') => `<button class="btn btn-ghost k-back" data-act="go-step" data-v="${target}">‹ ${esc(t('common.back'))}</button>`;

  // ---- S120 main ----
  function mainHTML() {
    // Original cards carry a white 30% vector icon at bottom-right; glyph
    // shapes are not in the geometry doc, these are close approximations.
    const icons = {
      guardian: '<rect x="8" y="8" width="36" height="36" rx="6"/><rect x="56" y="8" width="36" height="36" rx="6"/><rect x="8" y="56" width="36" height="36" rx="6"/><path d="M56 56h16v16H56zM80 80h12v12H80zM80 56h12M56 80h12"/>',
      agent: '<rect x="6" y="18" width="88" height="64" rx="10"/><circle cx="34" cy="44" r="10"/><path d="M18 72c4-10 28-10 32 0M58 38h26M58 56h26"/>',
      visitor: '<path d="M10 46L44 12l34 34M20 40v42h48V40M36 82V60h16v22"/>',
    };
    const choice = (v, mainKey, subKey, primary) => `
        <button class="k-choice ${primary ? 'k-choice-primary' : ''}" data-act="choose" data-v="${v}" ${K.busy ? 'disabled' : ''}>
          <span class="k-choice-text">
            <span class="k-choice-main">${esc(tk(mainKey))}</span>
            <span class="k-choice-sub">${esc(tk(subKey))}</span>
          </span>
          <span class="k-choice-thumb"><img src="/assets/fig/k/card-${v}.svg" alt="" width="${v === 'visitor' ? 88 : 100}" height="100"></span>
        </button>`;
    return `<div class="k-center k-main">
      <div class="k-banner"><img class="k-banner-img" src="/assets/fig/k/hero.png" alt=""></div>
      <h1 class="k-title k-title-left" data-speak>${esc(tk('common.kioskMainTitle'))}</h1>
      <p class="k-sub k-sub-strong k-sub-left">${esc(tk('common.kioskMainSub'))}</p>
      ${errBox}
      <div class="k-choices">
        ${choice('guardian', 'common.kioskGuardian', 'common.kioskGuardianSub', true)}
        ${choice('agent', 'common.kioskAgent', 'common.kioskAgentSub', false)}
        ${choice('visitor', 'common.kioskVisitor', 'common.kioskVisitorSub', false)}
      </div>
    </div>`;
  }
  function visitorHTML() {
    return `<div class="k-center">${backBtn()}
      ${img('house.png', 'k-asset k-asset-md')}
      <h1 class="k-title" data-speak>${esc(tk('common.kioskVisitor'))}</h1>
      <p class="k-sub k-sub-strong">${esc(t('common.visitorGuide'))}</p>
      ${errBox}
      <button class="btn btn-primary k-cta" data-act="staff-call" data-v="visitor">${esc(t('common.staffCall'))}</button>
      <button class="btn btn-ghost k-cta k-cta-ghost" data-act="go-main">${esc(t('common.goHome'))}</button>
    </div>`;
  }
  // ---- S122/S124/S126 card ----
  function cardHTML() {
    if (K.cardPhase === 'reading') {
      return `<div class="k-center k-wait">
        <div class="k-scan-wrap">${img('id-card.png', 'k-asset k-asset-lg')}<span class="k-scan-beam"></span></div>
        <h1 class="k-title" data-speak>${esc(tk('common.kioskCardChecking'))}</h1>
        <p class="k-sub k-sub-strong">${esc(tk('common.kioskPleaseWait'))}</p>
        <div class="k-progress" role="status" aria-label="${esc(tk('common.kioskVerifying'))}"><span></span></div>
        <p class="k-note-text">${esc(tk('common.kioskVerifying'))}</p>
      </div>`;
    }
    if (K.cardPhase === 'fail') {
      // S126: title + sub + help container only; retry button is a UT
      // addition so the participant is not stuck.
      return `<div class="k-center k-fail">
        <div class="k-fail-mark" aria-hidden="true">!</div>
        <h1 class="k-title" data-speak>${esc(tk('common.kioskCardFailTitle'))}</h1>
        <p class="k-sub k-sub-strong">${nl(tk('common.kioskCardFailSub'))}</p>
        ${errBox}
        <button class="btn btn-primary k-cta" data-act="card-retry">${esc(t('common.tryAgain'))}</button>
      </div>`;
    }
    return `<div class="k-center">${backBtn()}
      <h1 class="k-title" data-speak>${esc(t('common.cardGuide'))}</h1>
      <p class="k-sub">${nl(tk('common.kioskCardGuideSub'))}</p>
      <div class="k-card-stage">${img('card-reader.png', 'k-asset k-asset-xl')}${img('id-card.png', 'k-asset k-card-float')}</div>
      ${errBox}
      <button class="btn btn-primary k-cta" data-act="card-start" ${K.busy ? 'disabled' : ''}>${esc(t('common.next'))}</button>
    </div>`;
  }
  // ---- S128/S130 PIN ----
  function pinHTML() {
    const wrong = !!K.error && pinAttempts > 0;
    // S128: card-checking background + dim + PIN modal (906x1356 @87,282).
    return `<div class="k-pin-wrap">
      <div class="k-pin-bg" aria-hidden="true">
        <h1 class="k-title">${esc(tk('common.kioskCardChecking'))}</h1>
        <p class="k-sub k-sub-strong">${esc(tk('common.kioskPleaseWait'))}</p>
        ${img('id-card.png', 'k-pin-card-img')}
        <div class="k-spinner"></div>
        <p class="k-pin-verifying">${esc(tk('common.kioskVerifying'))}</p>
      </div>
      <div class="k-dim"></div>
      <div class="k-pin-modal" role="dialog" aria-label="${esc(t('common.pinTitle'))}">
        <button class="k-pin-close" data-act="go-main" aria-label="${esc(t('common.close'))}">
          <svg width="48" height="48" viewBox="0 0 48 48" fill="none" stroke="#4E5968" stroke-width="5" stroke-linecap="round" aria-hidden="true"><path d="M10 10l28 28M38 10L10 38"/></svg>
        </button>
        <h2 class="k-title k-title-48" data-speak>${esc(wrong ? tk('common.kioskPinWrongTitle') : t('common.pinTitle'))}</h2>
        <p class="k-sub k-sub-32">${esc(wrong && pinLeft > 0
          ? tk('common.kioskRetryLeft', { count: pinLeft })
          : tk('common.kioskPinHint'))}</p>
        ${dots(K.pin, 4)}
        ${wrong && K.error !== t('common.pinWrong') ? errBox : ''}
        ${keypad('pin', t('common.confirm'))}
        ${pinLeft <= 0 && pinAttempts > 0 ? `<button class="btn btn-primary k-cta" data-act="staff-call" data-v="pin_exhausted">${esc(t('common.staffCall'))}</button>` : ''}
      </div>
    </div>`;
  }
  // ---- S132-S140 face ----
  function faceHTML() {
    const phase = K.facePhase;
    if (phase === 'success') {
      return `<div class="k-center k-wait">
        <div class="k-success-photo">${agentPhoto ? img(agentPhoto, 'k-face-photo') : img('frog.png', 'k-face-photo k-face-photo-frog')}
          <span class="k-mark k-mark-ok k-mark-corner">✓</span></div>
        <h1 class="k-title" data-speak>${esc(givenName ? tk('common.kioskGreeting', { name: givenName }) : tk('common.kioskAuthDone'))}</h1>
        <p class="k-sub k-sub-strong">${esc(tk('common.kioskAuthDone'))}</p>
        <p class="k-note-text">${esc(tk('common.kioskNextSoon'))}</p>
      </div>`;
    }
    const title = phase === 'guide' ? t('common.faceGuide')
      : phase === 'align' ? tk('common.kioskFaceAlignTitle') : tk('common.kioskFaceTurnTitle');
    const sub = phase === 'guide' ? tk('common.kioskFaceSub')
      : phase === 'align' ? t('common.alignFace') : t('common.turnRight');
    return `<div class="k-center">
      <h1 class="k-title" data-speak>${nl(title)}</h1>
      <p class="k-sub k-sub-strong">${esc(sub)}</p>
      <div class="k-face-frame ${phase === 'turn' ? 'k-face-turn' : ''} ${phase === 'align' ? 'k-face-align' : ''}">
        <span class="k-face-corner k-fc-tl"></span><span class="k-face-corner k-fc-tr"></span>
        <span class="k-face-corner k-fc-bl"></span><span class="k-face-corner k-fc-br"></span>
        <span class="k-face-oval"><span class="k-eye k-eye-l"></span><span class="k-eye k-eye-r"></span><span class="k-mouth"></span></span>
        ${phase === 'turn' ? '<span class="k-turn-arrow" aria-hidden="true">→</span>' : ''}
      </div>
      ${phase === 'guide' ? `<p class="k-note-text">${esc(tk('common.kioskFaceMask'))}</p>` : ''}
      ${errBox}
      ${phase === 'guide'
        ? `<button class="btn btn-primary k-cta" data-act="face-start" ${K.busy ? 'disabled' : ''}>${esc(tk('common.kioskFaceStart'))}</button>`
        : `<div class="k-progress" role="status" aria-label="${esc(t('common.verifying'))}"><span></span></div>
           <p class="k-note-text">${esc(t('common.verifying'))}</p>`}
    </div>`;
  }
  function faceFailHTML() {
    // S140: title + sub + guide + もう一度試す + help container.
    return `<div class="k-center k-fail">
      <div class="k-fail-mark" aria-hidden="true">!</div>
      <h1 class="k-title" data-speak>${esc(tk('common.faceFail'))}</h1>
      <p class="k-sub k-sub-strong">${esc(tk('common.kioskFaceFailSub'))}</p>
      <p class="k-fail-guide">${nl(tk('common.kioskFaceFailGuide'))}</p>
      ${errBox}
      <button class="btn btn-primary k-cta" data-act="face-retry">${esc(tk('common.retry'))}</button>
    </div>`;
  }
  // ---- S142/S144/S146/S148 first-visit code ----
  function codeSendHTML() {
    return `<div class="k-center">
      ${givenName ? `<p class="k-greeting">${esc(tk('common.kioskGreeting', { name: givenName }))}</p>` : ''}
      ${img('phone-beep.png', 'k-asset k-asset-lg')}
      <h1 class="k-title" data-speak>${esc(tk('common.kioskFirstVisitTitle'))}</h1>
      <p class="k-sub k-sub-strong">${nl(tk('common.kioskFirstVisitSub'))}</p>
      ${maskedPhone ? `<p class="k-note-text k-note-40">${nl(tk('common.kioskCodeSendTo', { phone: maskedPhone }))}</p>` : ''}
      ${errBox}
      <button class="btn btn-primary k-cta" data-act="code-send" ${K.busy ? 'disabled' : ''}>${esc(t('common.codeSendButton'))}</button>
      ${backBtn('face')}
    </div>`;
  }
  function codeInputHTML() {
    const wrong = !!K.error && !codeExpired;
    // S144: back chevron, title/sub/timer/boxes/keypad, 再送信|確認 row.
    return `<div class="k-center k-pad-screen k-code-screen">
      <button class="k-back-chevron" data-act="go-step" data-v="codeSend" aria-label="${esc(t('common.back'))}">
        <svg width="22" height="45" viewBox="0 0 22 45" fill="none" stroke="#4E5968" stroke-width="7.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 4L5 22.5 18 41"/></svg>
      </button>
      <h1 class="k-title" data-speak>${esc(codeExpired ? tk('common.kioskCodeExpiredTitle')
        : wrong ? tk('common.kioskCodeWrongTitle') : tk('common.codeInput'))}</h1>
      <p class="k-sub k-sub-strong">${esc(codeExpired
        ? tk('common.kioskCodeExpiredSub')
        : wrong && codeLeft > 0
          ? tk('common.kioskRetryLeft', { count: codeLeft })
          : tk('common.codeSent'))}</p>
      ${codeRemaining !== null ? `<div class="k-timer">${esc(t('common.remainingTime'))} ${esc(mmss(codeRemaining))}</div>` : ''}
      ${digitBoxes(K.code, 6)}
      ${wrong && K.error !== t('common.codeWrong') && K.error !== t('common.codeExpired') ? errBox : ''}
      ${keypad('code', t('common.confirm'), false)}
      <div class="k-btn-row">
        <button class="btn k-resend" data-act="code-send" ${K.busy ? 'disabled' : ''}>${esc(t('common.resend'))}</button>
        <button class="k-key-confirm k-confirm-half" data-act="key-confirm" data-v="code" ${K.busy ? 'disabled' : ''}>${esc(t('common.confirm'))}</button>
      </div>
      ${codeLeft <= 0 && codeAttempts > 0 ? `<button class="btn btn-primary k-cta" data-act="staff-call" data-v="code_exhausted">${esc(t('common.staffCall'))}</button>` : ''}
    </div>`;
  }
  // ---- S150-S156 QR ----
  function qrHTML() {
    return `<div class="k-center">${backBtn()}
      ${img('qr-phone.png', 'k-asset k-asset-xl')}
      <h1 class="k-title" data-speak>${esc(tk('common.kioskQrIntroTitle'))}</h1>
      <p class="k-sub k-sub-strong">${nl(tk('common.kioskQrIntroSub'))}</p>
      ${errBox}
      <button class="btn btn-primary k-cta" data-act="qr-scan">${esc(t('common.scanQr'))}</button>
      <button class="btn btn-ghost k-cta k-cta-ghost" data-act="qr-direct">${esc(tk('common.kioskQrDirect'))}</button>
    </div>`;
  }
  function qrScanHTML() {
    return `<div class="k-center">
      <h1 class="k-title" data-speak>${esc(tk('common.kioskQrScanTitle'))}</h1>
      <p class="k-sub k-sub-strong">${esc(t('common.qrGuide'))}</p>
      <div class="k-qr-frame">${img('qr-phone.png', 'k-qr-img')}<span class="k-scan-line"></span></div>
      <div class="k-progress" role="status" aria-label="${esc(t('common.loading'))}"><span></span></div>
      ${errBox}
      <button class="btn btn-primary k-cta" data-act="qr-scan-done">${esc(t('common.qrRecognized'))}</button>
      <button class="btn btn-ghost k-cta k-cta-ghost" data-act="qr-direct">${esc(tk('common.kioskQrDirect'))}</button>
      ${backBtn('qr')}
    </div>`;
  }
  function qrCodeHTML() {
    const grouped = K.qr.replace(/(\d{4})(?=\d)/g, '$1-');
    return `<div class="k-center k-pad-screen">
      <h1 class="k-title k-title-48" data-speak>${esc(tk('common.kioskQrCodeTitle'))}</h1>
      <p class="k-sub k-sub-32">${nl(tk('common.kioskQrCodeSub'))}</p>
      <div class="k-code-display">${esc(grouped || '----')}</div>
      ${errBox}
      ${keypad('qr', t('common.confirm'))}
      <button class="btn btn-ghost k-cta k-cta-ghost" data-act="qr-back">${esc(t('common.back'))}</button>
    </div>`;
  }
  // ---- S158 unregistered ----
  function unregisteredHTML() {
    // S158: title + sub + 最初に戻る/もう一度試す + help container.
    // Staff call lives in the help container, as in the original.
    return `<div class="k-center k-fail">
      <div class="k-fail-mark" aria-hidden="true">!</div>
      <h1 class="k-title" data-speak>${esc(tk('common.unregisteredTitle'))}</h1>
      <p class="k-sub k-sub-strong">${nl(tk('common.kioskUnregisteredSub'))}</p>
      ${errBox}
      <div class="k-btn-row">
        <button class="btn k-resend" data-act="go-main">${esc(tk('common.returnHome'))}</button>
        <button class="btn btn-primary k-btn-primary-half" data-act="unregistered-retry">${esc(tk('common.retry'))}</button>
      </div>
    </div>`;
  }
  // ---- S160/S162 print ----
  function printChoiceHTML() {
    return `<div class="k-center">
      <div class="k-scan-wrap">${img('kiosk.png', 'k-asset k-asset-kiosk')}<span class="k-mark k-mark-ok k-mark-corner">✓</span></div>
      <h1 class="k-title" data-speak>${esc(tk('common.kioskPrintTitle'))}</h1>
      <p class="k-sub k-sub-strong">${esc(tk('common.kioskPrintQuestion'))}</p>
      ${errBox}
      <button class="btn btn-primary k-cta" data-act="print" data-v="print" ${K.busy ? 'disabled' : ''}>${esc(t('common.print'))}</button>
      <button class="btn btn-ghost k-cta k-cta-ghost" data-act="print" data-v="skip" ${K.busy ? 'disabled' : ''}>${esc(t('common.notPrint'))}</button>
    </div>`;
  }
  function printingHTML() {
    return `<div class="k-center k-wait">
      <div class="k-print-wrap">${img('kiosk.png', 'k-asset k-asset-kiosk')}<span class="k-print-paper"></span></div>
      <h1 class="k-title" data-speak>${esc(tk('common.kioskPrintingTitle'))}</h1>
      <p class="k-sub k-sub-strong">${nl(tk('common.kioskPrintingSub'))}</p>
      <div class="k-progress" role="status" aria-label="${esc(tk('common.kioskPrintingTitle'))}"><span></span></div>
    </div>`;
  }
  // ---- S164 done ----
  function doneHTML() {
    return `<div class="k-center k-done">
      <div class="k-done-check" aria-hidden="true"><svg width="98" height="61" viewBox="0 0 98 61" fill="none" stroke="#fff" stroke-width="20" stroke-linecap="round" stroke-linejoin="round"><path d="M12 32l24 20L86 10"/></svg></div>
      <h1 class="k-title" data-speak>${esc(tk('common.allConfirmed'))}</h1>
      <p class="k-sub k-sub-strong">${esc(tk('common.enterGate'))}</p>
      ${hov.state === 'prep_started' ? `<div class="notice k-note">${esc(t('common.prepStartedNotice'))}</div>` : ''}
      ${hov.state === 'handed_over' ? `<div class="notice k-note">${esc(t('common.handoverDone'))}</div>` : ''}
      <div class="k-stats">
        <div class="k-stat"><div class="k-stat-label">${esc(tk('common.kioskWaitPeopleLabel'))}</div>
          <div class="k-stat-num">${esc(t('common.people', { count: waitPeople }))}</div></div>
        <div class="k-stat"><div class="k-stat-label">${esc(tk('common.kioskWaitTimeLabel'))}</div>
          <div class="k-stat-num">${esc(tk('common.kioskWaitMinutes', { count: waitMinutes }))}</div></div>
      </div>
      <p class="k-note-text k-auto-return">${esc(tk('common.kioskAutoReturn', { count: K.doneLeft }))}</p>
      <button class="btn btn-primary k-cta" data-act="done-home">${esc(tk('common.returnHome'))}</button>
    </div>`;
  }
  function staffHTML() {
    return `<div class="k-center k-wait">
      ${img('phone-beep.png', 'k-asset k-asset-lg')}
      <h1 class="k-title" data-speak>${esc(t('common.staffCalled'))}</h1>
      <p class="k-sub k-sub-strong">${esc(t('common.staffResponseWait'))}</p>
      ${staffMessage ? `<div class="notice k-staff-msg"><div class="k-staff-msg-label">${esc(t('common.displayMessage'))}</div><strong>${esc(staffMessage)}</strong></div>` : ''}
      ${staffActive && !staffMessage ? `<div class="k-progress" role="status" aria-label="${esc(t('common.staffResponseWait'))}"><span></span></div>` : ''}
      ${errBox}
      <button class="btn btn-ghost k-cta k-cta-ghost" data-act="staff-back">${esc(t('common.back'))}</button>
      <button class="btn btn-ghost k-cta k-cta-ghost" data-act="go-main">${esc(t('common.goHome'))}</button>
    </div>`;
  }

  // ===== Kiosk frames rebuilt to Untitled.fig coordinates (1080x1920) =====
  // Every element below is placed at the box measured in the original frame
  // (S122–S164). Copy is taken verbatim from the originals.
  const FA = '/assets/fig/k/';
  // Korean frames share the Japanese layout; only the copy differs (from the KO frames in Figma).
  const L = (ja, ko) => (ctx.getLang() === 'ko' ? ko : ja);
  const px = (b) => `left:${b[0]}px;top:${b[1]}px;width:${b[2]}px;height:${b[3]}px`;
  const tx = (text, b, cls = '', extra = '') => `<div class="kf-t ${cls}" style="${px(b)};${extra}">${nl(text)}</div>`;
  const im = (src, b, cls = '', attrs = '') => `<img class="kf-img ${cls}" src="${FA}${src}" style="${px(b)}" alt="" draggable="false" ${attrs}>`;
  const bt = (label, b, cls, act, v = '', dis = false) =>
    `<button class="kf-btn ${cls}" style="${px(b)}" data-act="${act}" ${v !== '' ? `data-v="${esc(v)}"` : ''} ${dis ? 'disabled' : ''}>${esc(label)}</button>`;
  const back = (target) => `<button class="kf-back" data-act="go-step" data-v="${target}" aria-label="${esc(t('common.back'))}"><img src="${FA}back.svg" alt=""></button>`;
  const title = (s) => tx(s, [64, 100, 952, 90], 'kf-title');
  const sub = (s, lines = 1, red = false, b = null) => tx(s, b || [64, 230, 952, 72 * lines], `kf-sub ${red ? 'kf-red' : ''}`);
  const help = (y = 1348) => `
    <div class="kf-help" style="top:${y}px">
      ${tx(L('お困りですか？', '문제가 있으신가요?'), [242, 48, 468, 48], 'kf-help-q')}
      <button class="kf-help-staff" style="left:48px;top:120px" data-act="staff-call" data-v="${esc(K.step)}">${esc(L('職員を呼ぶ', '직원 호출'))}</button>
      ${[['larger', L('文字を大きく', '글씨 크게'), 48], ['lower', L('画面を下げる', '화면 낮추기'), 341.3], ['voice', L('音声案内', '음성 안내'), 634.7]].map(([f, l, x]) =>
        `<button class="kf-acc ${K.access[f] ? 'kf-acc-on' : ''}" style="left:${x}px;top:268px" data-act="access" data-v="${f}" aria-pressed="${K.access[f]}">
          <img src="${FA}acc-${f}.svg" alt=""><span>${esc(l)}</span></button>`).join('')}
    </div>`;
  const keypadF = (target, x0, y0, w) => {
    const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9'];
    let h = keys.map((d, i) => `<button class="kf-key" style="${px([x0 + (i % 3) * w, y0 + Math.floor(i / 3) * 134, w, 100])}" data-act="key" data-v="${target}:${d}">${d}</button>`).join('');
    h += `<button class="kf-key kf-key-sub" style="${px([x0, y0 + 402, w, 100])}" data-act="key-clear-all" data-v="${target}">${L('クリア', '전체 삭제')}</button>`;
    h += `<button class="kf-key" style="${px([x0 + w, y0 + 402, w, 100])}" data-act="key" data-v="${target}:0">0</button>`;
    h += `<button class="kf-key" style="${px([x0 + 2 * w, y0 + 402, w, 100])}" data-act="key-clear" data-v="${target}" aria-label="delete"><img src="${FA}key-del.svg" alt="" style="width:48px;height:35px"></button>`;
    return h;
  };
  const boxes = (value, n, x0, y0, step, mode) => Array.from({ length: n }, (_, i) => {
    const b = [x0 + i * step, y0, 132, 166];
    if (i < value.length) {
      return `<div class="kf-box kf-box-done" style="${px(b)}">${mode.startsWith('pin')
        ? `<img src="${FA}pin-check.svg" alt="" style="position:absolute;left:44px;top:62px;width:44px;height:42px">`
        : `<span class="kf-box-digit">${esc(value[i])}</span>`}</div>`;
    }
    if (i === value.length) return `<div class="kf-box kf-box-cur ${mode !== 'pin' ? 'kf-box-cur-dark' : ''}" style="${px(b)}"><span class="kf-caret"></span></div>`;
    return `<div class="kf-box" style="${px(b)}"></div>`;
  }).join('');
  const spinner = (blue = false) => `<div class="kf-spin ${blue ? 'kf-spin-blue' : ''}" style="${px([460, 1347, 160, 160])}"></div>${tx(L('本人確認中…', '본인 확인 중...'), [300, 1531, 480, 60], 'kf-40m')}`;

  const FRAMES = {
    card() {
      if (K.cardPhase === 'reading') {
        return `${title(L('カードを確認しています', '카드를 확인하고 있어요'))}${sub(L('しばらくお待ちください', '잠시만 기다려주세요'))}
          ${im('card-check.png', [64, 499, 952, 748])}${spinner(true)}`;
      }
      if (K.cardPhase === 'fail') {
        // S126: no button in the original; tapping the reader illustration retries.
        return `${back('main')}${title(L('カードを読み取れません', '카드를 읽지 못했어요'))}${sub(L('次の画面が表示されるまで\nカードを離さないでください', '다음 화면이 나올 때까지\n카드를 리더기에 계속 태그해주세요'), 3)}
          <button class="kf-tap" style="${px([64, 499, 952, 749])}" data-act="card-retry" aria-label="${esc(t('common.tryAgain'))}">${im('card-reader.png', [0, 0, 952, 749], 'kf-r20')}</button>
          ${help()}`;
      }
      // S122: the participant taps the reader illustration to present the card.
      return `${back('main')}${title(L('身分証をかざしてください', '신분증을 태그해주세요'))}${sub(L('本人確認のため\nマイナンバーカードか\n運転免許証が必要です', '본인 확인을 위해\n마이넘버카드나 운전면허증이 필요해요'), 3)}
        <button class="kf-tap" style="${px([64, 499, 952, 749])}" data-act="card-start" ${K.busy ? 'disabled' : ''} aria-label="${esc(t('common.next'))}">${im('card-reader.png', [0, 0, 952, 749], 'kf-r20')}</button>
        ${help()}`;
    },
    pin() {
      const wrong = !!K.error && pinAttempts > 0;
      return `${title(L('カードを確認しています', '카드를 확인하고 있어요'))}${sub(L('しばらくお待ちください', '잠시만 기다려주세요'))}
        ${im('card-check.png', [64, 499, 952, 748])}${spinner()}
        <div class="kf-dim"></div>
        <div class="kf-modal" style="${px([87, 282, 906, 1356])}" role="dialog">
          <button class="kf-close" style="left:827px;top:50px" data-act="go-main" aria-label="${esc(t('common.close'))}"><img src="${FA}close.svg" alt=""></button>
          ${tx(wrong ? L('暗証番号が正しくありません', '비밀번호가 올바르지 않아요') : L('暗証番号を入力してください', '비밀번호를 입력해주세요'), [120, 100, 666, 72], 'kf-48b')}
          ${tx(wrong ? L(`もう一度入力してください（残り${Math.max(pinLeft, 0)}回）`, `다시 입력해주세요 (남은 횟수 ${Math.max(pinLeft, 0)}회)`) : L('カードを受け取るときに決めた4桁の番号です', '발급 시 설정한 비밀번호를 입력해 주세요'), [120, 184, 666, 48], `kf-32r ${wrong ? 'kf-red' : ''}`)}
          ${boxes(K.pin, 4, 120, 332, 178, wrong ? 'pinWrong' : 'pin')}
          ${keypadF('pin', 120, 558, 222)}
          ${bt(L('確認', '확인'), [120, 1144, 666, 112], 'kf-green kf-32', 'key-confirm', 'pin', !!K.busy)}
          ${pinLeft <= 0 && pinAttempts > 0 ? bt(L('職員を呼ぶ', '직원 호출'), [120, 1144, 666, 112], 'kf-green kf-32', 'staff-call', 'pin_exhausted') : ''}
        </div>`;
    },
    face() {
      const phase = K.facePhase;
      if (phase === 'align' || phase === 'turn') {
        return `${im(phase === 'align' ? 'cam-align.jpg' : 'cam-turn.jpg', [0, 0, 1080, 1920])}
          ${tx(phase === 'align' ? L('お顔の位置を\n枠に合わせてください', '얼굴 위치를 프레임에 맞춰주세요') : L('お顔を少し\nだけ右に向けてください', '고개를 오른쪽으로 살짝 돌려주세요'), [64, 1312, 952, 180], 'kf-title kf-white')}`;
      }
      if (phase === 'success') return '';
      return `${back('card')}${title(L('お顔を確認します', '얼굴을 확인할게요'))}${sub(L('枠に合わせてお顔を撮影してください', '가이드에 맞춰 얼굴을 촬영해주세요'))}
        ${im('face-guide.jpg', [64, 362, 952, 672])}
        ${tx(L('マスクと帽子は外してください', '마스크와 모자는 벗어주세요'), [64, 1058, 952, 60], 'kf-40r')}
        ${bt(L('撮影をはじめる', '촬영 시작하기'), [64, 1142, 952, 124], 'kf-green', 'face-start', '', !!K.busy)}
        ${help(1360)}`;
    },
    faceFail() {
      return `${title(L('お顔を確認できませんでした', '얼굴 인식에 실패했어요'))}${sub(L('カードの顔写真と一致しませんでした', '신분증에 등록된 사진과 일치하지 않아요'))}
        ${im('face-fail.png', [340, 506, 400, 400])}
        ${tx(L('正面を向いてください\n帽子・マスク・サングラスを外してください', '화면을 정면으로 바라봐 주세요\n모자, 마스크, 선글라스를 벗어주세요'), [64, 1056, 952, 120], 'kf-40r')}
        ${bt(L('もう一度試す', '다시 시도하기'), [64, 1200, 952, 124], 'kf-green', 'face-retry')}
        ${help()}`;
    },
    codeSend() {
      return `${title(L('はじめてのご来園ですね', '처음 오셨네요'))}${sub(L('安全な登降園のため\n登録済みの代理の方か確認します', '안전한 등하원을 위해\n등록된 대리인인지 확인할게요'), 2)}
        ${im('first-visit.png', [64, 434, 952, 522])}
        ${tx(L(`保護者アプリに登録された番号\n${maskedPhone || '090-****-6789'}に認証コードを送信します`, `보호자 앱에 등록된 번호\n${maskedPhone || '090-****-6789'}로 인증 코드를 보낼게요`), [64, 1056, 952, 120], 'kf-40r')}
        ${bt(L('認証コードを送信', '인증 코드 전송'), [64, 1200, 952, 124], 'kf-green', 'code-send', '', !!K.busy)}
        ${help()}`;
    },
    codeInput() {
      const wrong = !!K.error && !codeExpired;
      const head = codeExpired ? L('入力時間が過ぎました', '입력 시간이 지났어요') : wrong ? L('認証コードを入力', '인증 번호가 틀렸어요') : L('認証コードを入力', '인증 번호를 입력해주세요');
      const subText = codeExpired ? L('「再送信」で新しいコードを受け取れます', '재전송 버튼을 눌러 새 번호를 받아주세요')
        : wrong ? L(`もう一度入力してください（残り${Math.max(codeLeft, 0)}回）`, `다시 입력해주세요 (남은 횟수 ${Math.max(codeLeft, 0)}회)`) : L('LINEに6桁の数字をお送りしました', '라인으로 6자리 숫자를 보내드렸어요');
      return `${back('codeSend')}${title(head)}${sub(subText, 1, codeExpired || wrong)}
        ${tx(`${L('残り時間', '남은 시간')} ${mmss(Math.max(codeRemaining ?? 0, 0))}`, [64, 342, 952, 60], 'kf-40r')}
        ${boxes(K.code, 6, 64, 442, 164, 'code')}
        ${keypadF('code', 128, 648, 274.667)}
        ${bt(L('再送信', '재전송'), [64, 1200, 464, 124], codeExpired ? 'kf-green' : 'kf-mint', 'code-send', '', !!K.busy)}
        ${bt(L('確認', '확인'), [552, 1200, 464, 124], codeExpired ? 'kf-off' : 'kf-green', 'key-confirm', 'code', !!K.busy || codeExpired)}
        ${codeLeft <= 0 && codeAttempts > 0 ? bt(L('職員を呼ぶ', '직원 호출'), [552, 1200, 464, 124], 'kf-green', 'staff-call', 'code_exhausted') : ''}
        ${help()}`;
    },
    qr() {
      return `${title(L('お迎えの手続きを進めます', '하원을 진행할게요'))}${sub(L('お送りしたQRコードで\nお迎えの方ご本人か確認します', '보내드린 QR 코드를 통해\n아이를 데리러 오신 분이 맞는지 확인해요'), 2)}
        ${im('qr-intro.png', [64, 434, 952, 666])}
        ${bt(L('QRコードを読み取る', 'QR 스캔하기'), [64, 1200, 952, 124], 'kf-green', 'qr-scan')}
        ${help()}`;
    },
    qrScan() {
      // S152 -> S154: tapping the reader illustration simulates presenting the QR.
      const scanned = !!K.qrScanned;
      return `${back('qr')}${title(L('QRコードを読み取ります', 'QR코드를 스캔해주세요'))}${sub(L('LINEに届いたQRコードを\n画面下の読み取り口にかざしてください', 'LINE으로 전송드린 QR 코드를\n기기 아래 스캐너에 인식시켜주세요'), 2, false, [109, 230, 862, 144])}
        <button class="kf-tap" style="${px([64, 434, 952, 666])}" data-act="qr-scan-sim" aria-label="${esc(t('common.scanQr'))}">${im('qr-scan.png', [0, 0, 952, 666])}</button>
        <div class="kf-field" style="${px([64, 1200, 952, 124])}">
          ${tx(L('コード', '코드'), [32, 28, 120, 60], 'kf-40m kf-dark', 'text-align:left')}
          ${tx(scanned ? '5432 - 1524 - 2342 - 3432' : '-', scanned ? [450, 28, 462, 60] : [897, 28, 15, 60], 'kf-40m kf-slate')}
        </div>
        <button class="kf-link" style="${px([340, 1380, 400, 60])}" data-act="qr-direct">${L('コードを直接入力する', '코드 직접 입력하기')}</button>`;
    },
    qrCode() {
      const q = K.qr;
      const grp = (i) => q.slice(i * 4, i * 4 + 4);
      return `${back('qr')}${title(L('QRコードを読み取ります', 'QR코드를 스캔해주세요'))}${sub(L('LINEに届いたQRコードを\n画面下の読み取り口にかざしてください', 'LINE으로 전송드린 QR 코드를\n기기 아래 스캐너에 인식시켜주세요'), 2, false, [109, 230, 862, 144])}
        ${im('qr-intro.png', [64, 434, 952, 666])}
        <div class="kf-field" style="${px([64, 1200, 952, 124])}">
          ${tx(L('コード', '코드'), [32, 28, 120, 60], 'kf-40m kf-dark', 'text-align:left')}${tx('-', [897, 28, 15, 60], 'kf-40m kf-slate')}
        </div>
        ${tx(L('コードを直接入力する', '코드 직접 입력하기'), [340, 1380, 400, 60], 'kf-40m kf-link-shadow')}
        <div class="kf-dim"></div>
        <div class="kf-modal" style="${px([87, 303, 906, 1314])}" role="dialog">
          <button class="kf-close" style="left:827px;top:50px" data-act="qr-back" aria-label="${esc(t('common.close'))}"><img src="${FA}close.svg" alt=""></button>
          ${tx(L('コードを入力してください', '코드를 입력해주세요'), [120, 100, 666, 72], 'kf-48b')}
          ${tx(L('QRコードの下に表示されている\n番号を入力してください', 'QR 코드 아래에 나와있는\n일련번호를 입력해주세요'), [120, 184, 666, 96], 'kf-32m')}
          ${[0, 1, 2, 3].map((i) => `${tx(grp(i), [120 + i * 184, 380, 114, 72], 'kf-48b kf-left')}<div class="kf-uline" style="${px([120 + i * 184, 452, 114, 4])}"></div>${i < 3 ? tx('-', [260 + i * 184, 382, 18, 72], 'kf-48b kf-left kf-slate') : ''}`).join('')}
          ${keypadF('qr', 120, 516, 222)}
          ${bt(L('確認', '확인'), [120, 1102, 666, 112], 'kf-green kf-32', 'key-confirm', 'qr', !!K.busy)}
        </div>`;
    },
    unregistered() {
      return `${title(L('登録が確認できません', '등록이 확인되지 않아요'))}${sub(L('保護者アプリで本日の登降園の\n代理の方として登録されていません', '보호자 앱에 금일 등·하원\n대리인으로 등록되어 있지 않아요'), 2)}
        ${im('unregistered.png', [255.5, 434, 569, 666])}
        ${bt(L('最初に戻る', '처음으로'), [64, 1200, 464, 124], 'kf-mint', 'go-main')}
        ${bt(L('もう一度試す', '다시 시도하기'), [552, 1200, 464, 124], 'kf-green', 'unregistered-retry')}
        ${help()}`;
    },
    printChoice() {
      return `${title(L('QRコードを確認しました', 'QR 인증이 완료됐어요'))}${sub(L('提出用の登降園証明書を印刷しますか？', '제출용 등·하원 서류를 출력할까요?'), 2)}
        ${im('print-choice.png', [244.5, 434, 591, 666])}
        ${bt(L('印刷しない', '출력 안함'), [64, 1200, 464, 124], 'kf-mint', 'print', 'skip', !!K.busy)}
        ${bt(L('印刷する', '출력하기'), [552, 1200, 464, 124], 'kf-green', 'print', 'print', !!K.busy)}
        ${help()}`;
    },
    printing() {
      return `${title(L('印刷中です…', '출력중입니다...'))}${sub(L('しばらくお待ちください\n下の取り出し口から証明書をお取りください', '잠시만 기다려 주세요\n키오스크 아래 출력구에서 서류를 꺼내주세요'), 2, false, [60, 230, 960, 144])}
        ${im('printing.png', [207, 434, 666, 666])}
        <div class="kf-green kf-btn" style="${px([64, 1200, 952, 124])}" aria-hidden="true">
          <span class="kf-dot" style="left:425.5px;background:#D1D6DB"></span><span class="kf-dot" style="left:464.5px;background:#F2F4F6"></span><span class="kf-dot" style="left:503.5px;background:#D1D6DB"></span>
        </div>
        ${help()}`;
    },
    done() {
      return `${im('done-check.png', [420, 100, 240, 240])}
        ${tx(L('すべての確認が完了しました', '모든 확인이 끝났어요'), [64, 440, 952, 90], 'kf-title')}
        ${tx(L('園内へお入りください', '안으로 입장해주세요'), [64, 570, 952, 72], 'kf-sub')}
        <div class="kf-stats" style="${px([64, 742, 952, 265])}">
          ${tx(L('お迎え待ちの人数', '하원 대기 인원'), [0, 50.5, 476, 56], 'kf-40r kf-slate', 'line-height:56px')}${tx(t('common.people', { count: waitPeople }), [0, 130.5, 476, 84], 'kf-60b')}
          <span class="kf-vline"></span>
          ${tx(L('予想待ち時間', '예상 대기 시간'), [476, 50.5, 476, 56], 'kf-40r kf-slate', 'line-height:56px')}${tx(L(`約${waitMinutes}分`, `약 ${waitMinutes}분`), [476, 130.5, 476, 84], 'kf-60b')}
        </div>
        ${tx(L(`${K.doneLeft}秒後に最初の画面に戻ります`, `${K.doneLeft}초 뒤 처음 화면으로 돌아가요`), [64, 1107, 952, 60], 'kf-40r')}
        ${bt(L('最初に戻る', '처음으로'), [64, 1200, 952, 124], 'kf-green', 'done-home')}`;
    },
  };
  const FRAME_CSS = `
.kf{position:relative;width:1080px;height:1920px;background:#fff;overflow:hidden;font-family:"Noto Sans JP",sans-serif;color:#191F28}
.kf-t{position:absolute;text-align:center;white-space:pre-line;margin:0}
.kf-left{text-align:left}
.kf-img{position:absolute;display:block;object-fit:fill}
.kf-r20{border-radius:20px}
.kf-title{font-size:60px;font-weight:700;line-height:90px;color:#191F28}
.kf-white{color:#fff}
.kf-sub{font-size:48px;font-weight:500;line-height:72px;color:#8B95A1}
.kf-red{color:#E35C57!important}
.kf-40r{font-size:40px;font-weight:400;line-height:60px;color:#8B95A1}
.kf-40m{font-size:40px;font-weight:500;line-height:60px;color:#8B95A1}
.kf-48b{font-size:48px;font-weight:700;line-height:72px;color:#191F28}
.kf-32r{font-size:32px;font-weight:400;line-height:48px;color:#8B95A1}
.kf-32m{font-size:32px;font-weight:500;line-height:48px;color:#8B95A1}
.kf-60b{font-size:60px;font-weight:700;line-height:84px;color:#191F28}
.kf-dark{color:#191F28}.kf-slate{color:#4E5968}
.kf-back{position:absolute;left:94px;top:122.5px;width:22.5px;height:45px;padding:0;border:0;background:none}
.kf-back img{display:block;width:22.5px;height:45px}
.kf-tap{position:absolute;padding:0;border:0;background:none;cursor:pointer}
.kf-btn{position:absolute;display:flex;align-items:center;justify-content:center;border:0;border-radius:24px;font-family:inherit;font-size:40px;font-weight:500;line-height:60px;box-shadow:0 2px 8px rgba(0,0,0,.15);cursor:pointer;padding:0}
.kf-32{font-size:32px;line-height:48px}
.kf-green{background:#12B886;color:#fff}
.kf-mint{background:#EFF8F5;color:#077E5A}
.kf-off{background:#E5E8EB;color:#fff}
.kf-help{position:absolute;left:64px;width:952px;height:472px;border-radius:40px;background:#F8FDFB}
.kf-help-q{font-size:32px;font-weight:400;line-height:48px;color:#8B95A1}
.kf-help-staff{position:absolute;width:856px;height:124px;border:0;border-radius:24px;background:#fff;box-shadow:0 2px 8px rgba(0,0,0,.15);font-family:inherit;font-size:40px;font-weight:500;line-height:60px;color:#8B95A1;padding:0}
.kf-acc{position:absolute;width:269.333px;height:156px;border:0;border-radius:24px;background:#fff;box-shadow:0 2px 8px rgba(0,0,0,.15);font-family:inherit;padding:0}
.kf-acc img{position:absolute;left:110.67px;top:24px;width:48px;height:48px}
.kf-acc span{position:absolute;left:0;right:0;top:84px;font-size:32px;font-weight:500;line-height:48px;color:#8B95A1;text-align:center}
.kf-acc-on{background:#12B886}.kf-acc-on span{color:#fff}.kf-acc-on img{filter:brightness(0) invert(1)}
.kf-dim{position:absolute;inset:0;background:rgba(0,0,0,.5)}
.kf-modal{position:absolute;background:#fff;border-radius:40px}
.kf-close{position:absolute;width:30px;height:30px;padding:0;border:0;background:none}.kf-close img{display:block;width:30px;height:30px}
.kf-box{position:absolute;box-sizing:border-box;border-radius:32px;background:#F2F4F6}
.kf-box-done{background:transparent;border:3px solid #E5E8EB}
.kf-box-cur{background:#F2F4F6}.kf-box-cur-dark{background:#E5E8EB}
.kf-codebox .kf-box-cur{background:#E5E8EB}
.kf-caret{position:absolute;left:64.5px;top:51px;width:3px;height:64px;background:#12B886}
.kf-box-digit{position:absolute;left:0;right:0;top:35px;font-size:60px;font-weight:700;line-height:90px;color:#12B886;text-align:center}
.kf-key{position:absolute;display:flex;align-items:center;justify-content:center;border:0;background:#fff;font-family:inherit;font-size:68px;font-weight:500;line-height:102px;color:#191F28;padding:0}
.kf-key-sub{font-size:32px;line-height:38.4px;align-items:flex-start}
.kf-spin-blue{background:conic-gradient(from 90deg,#CFE0EB 0deg 52.7deg,#5788E3 52.7deg 360deg)!important}
.kf-spin{position:absolute;border-radius:50%;background:conic-gradient(from 90deg,#EFF8F5 0deg 52.7deg,#12B886 52.7deg 360deg);-webkit-mask:radial-gradient(circle,transparent 66.9px,#000 67.4px);mask:radial-gradient(circle,transparent 66.9px,#000 67.4px)}
.kf-field{position:absolute;box-sizing:border-box;border:4px solid #8B95A1;border-radius:24px;background:#F2F4F6}
.kf-field .kf-t{top:28px!important}
.kf-link{position:absolute;padding:0;border:0;background:none;font-family:inherit;font-size:40px;font-weight:500;line-height:60px;color:#8B95A1}
.kf-link-shadow{text-shadow:0 2px 8px rgba(0,0,0,.15)}
.kf-uline{position:absolute;background:#12B886}
.kf-dot{position:absolute;top:50.5px;width:23px;height:23px;border-radius:50%}
.kf-stats{position:absolute;background:#F2F4F6;border-radius:20px}
.kf-vline{position:absolute;left:474px;top:48px;width:4px;height:169px;background:#E5E8EB}
`;

  const body = {
    main: mainHTML, visitor: visitorHTML, card: cardHTML, pin: pinHTML,
    face: faceHTML, faceFail: faceFailHTML, codeSend: codeSendHTML,
    codeInput: codeInputHTML, qr: qrHTML, qrScan: qrScanHTML, qrCode: qrCodeHTML,
    unregistered: unregisteredHTML, printChoice: printChoiceHTML,
    printing: printingHTML, done: doneHTML, staff: staffHTML,
  }[K.step]();
  const useFrame = K.step !== 'main' && FRAMES[K.step] && !(K.step === 'face' && K.facePhase === 'success');

  const accessBtn = (feature, labelKey, symbol) => `
    <button class="chip k-access-btn ${K.access[feature] ? 'k-access-on' : ''}" data-act="access" data-v="${feature}"
      aria-pressed="${K.access[feature]}"><img class="k-access-symbol" src="/assets/fig/k/acc-${feature}.svg" alt=""><span class="k-access-label">${esc(t(labelKey))}</span></button>`;
  const accessRow = `<div class="k-access-row">
        ${accessBtn('larger', 'common.largerText', 'A+')}
        ${accessBtn('lower', 'common.lowerScreen', '↓')}
        ${accessBtn('voice', 'common.voiceGuide', '♪')}
      </div>`;
  // Footer variant per original frame: S120 access container only,
  // S128/S164 none, other screens help container (staff + access, S144).
  const footerKind = K.step === 'main' ? 'access'
    : (K.step === 'pin' || K.step === 'done') ? 'none' : 'help';
  const footer = footerKind === 'none' ? ''
    : footerKind === 'access'
      ? `<footer class="k-footer"><div class="k-access-bar">${accessRow}</div></footer>`
      : `<footer class="k-footer"><div class="k-help-box">
          <span class="k-help-q">${esc(tk('common.helpQuestion'))}</span>
          <button class="btn k-staff-btn" data-act="staff-call" data-v="${esc(K.step)}">${esc(t('common.staffCall'))}</button>
          ${accessRow}
        </div></footer>`;
  // Header only on S120 (logo/name + circle button + staff pill).
  const header = K.step !== 'main' ? '' : `
    <header class="k-topbar">
      <div class="k-brand"><img class="k-brand-img" src="/assets/fig/k/logo.png" alt=""><span>${esc(tk('common.kioskNurseryName'))}</span></div>
      <div class="k-head-actions">
        <button class="k-circle-btn" data-act="lang-flip" aria-label="${esc(t('common.language'))}">
          <img src="/assets/fig/k/${ctx.getLang() === 'ko' ? 'circle-ko' : 'circle'}.svg" alt="" width="100" height="100">
        </button>
        <button class="k-staff-pill" data-act="staff-call" data-v="main">${esc(t('common.staffCall'))}</button>
      </div>
    </header>`;

  if (useFrame) {
    root.innerHTML = `
  <style>${KIOSK_CSS}${FRAME_CSS}</style>
  <div class="kiosk-stage k-stage ${K.access.larger ? 'k-larger' : ''}">
    <div class="kf ${K.access.lower ? 'k-lowered' : ''}">${FRAMES[K.step]()}</div>
  </div>`;
  } else root.innerHTML = `
  <style>${KIOSK_CSS}</style>
  <div class="kiosk-stage k-stage ${K.access.larger ? 'k-larger' : ''}">
    <div class="k-lang">${ctx.langToggleHTML()}</div>
    ${header}
    <main class="k-scroll">
      <div class="k-content ${K.access.lower ? 'k-lowered' : ''}">${body}</div>
    </main>
    ${footer}
  </div>`;
  ctx.bindLangToggle(root);
  // ---- voice guide: read title + guidance on step/language change ----
  if (K.access.voice && typeof speechSynthesis !== 'undefined') {
    const speakKey = K.step + '|' + K.facePhase + '|' + K.cardPhase + '|' + ctx.getLang();
    if (K.lastSpoken !== speakKey) {
      K.lastSpoken = speakKey;
      const title = root.querySelector('[data-speak]');
      const sub = root.querySelector('.k-sub');
      const text = [title && title.textContent, sub && sub.textContent].filter(Boolean).join('。');
      if (text) {
        try {
          speechSynthesis.cancel();
          const u = new SpeechSynthesisUtterance(text);
          u.lang = ctx.getLang() === 'ko' ? 'ko-KR' : 'ja-JP';
          u.rate = 0.95;
          speechSynthesis.speak(u);
        } catch (e) { /* TTS unavailable */ }
      }
    }
  }

  // ---- 1s tick for code countdown / done auto-return ----
  const needsTick = (K.step === 'codeInput' && !codeExpired) || K.step === 'done';
  if (needsTick && !tickTimer) {
    tickTimer = setInterval(() => {
      if (!lastRoot || !lastRoot.isConnected || !lastCtx) return;
      if (K.step === 'done') {
        K.doneLeft -= 1;
        if (K.doneLeft <= 0) {
          const S2 = stateOf(lastCtx);
          const h2 = S2.handover || {};
          K.dismissedDone = [h2.state, h2.verifiedAt, h2.handedOverAt].join('|');
          K.step = 'main'; K.doneLeft = 10; K.error = '';
        }
        lastCtx.rerender();
      } else if (K.step === 'codeInput') {
        lastCtx.rerender();
      }
    }, 1000);
  } else if (!needsTick && tickTimer) {
    clearInterval(tickTimer);
    tickTimer = null;
  }

  // ---- events ----
  const errText = (e) => (e && (e.message || e.code)) || t('common.errorGeneric');
  async function run(type, payload) {
    K.busy = true;
    try { return await ctx.action(type, payload); }
    finally { K.busy = false; }
  }
  function later(ms, fn) {
    const token = K.token;
    setTimeout(() => { if (token === K.token && root.isConnected) fn(); }, ms);
  }
  async function finishQrScan() {
    // Scan simulation: recognition completes QR verification.
    K.qrDone = true; K.error = '';
    try { await ctx.action('view', { screen: 'kiosk_qr_scan' }); } catch (e) { /* record only */ }
    const st = (stateOf(ctx).handover || {}).state;
    K.step = st === 'blocked_unregistered' ? 'unregistered' : 'printChoice';
    ctx.rerender();
  }
  async function callStaff(reason) {
    K.error = '';
    try { await run('staff_call', { reason: reason || K.step }); }
    catch (e) { K.error = errText(e); }
    K.step = 'staff';
    ctx.rerender();
  }
  function goMain() {
    K.token += 1;
    K.ackBlocked = blockedKey;
    K.ackFailure = failureKey;
    K.ackCode = codeKey;
    K.step = 'main'; K.error = ''; K.pin = ''; K.code = ''; K.qr = '';
    K.cardPhase = 'guide'; K.facePhase = 'guide'; K.faceSuccessPending = false;
    ctx.rerender();
  }

  root.querySelectorAll('[data-act]').forEach((el) => {
    el.addEventListener('click', async () => {
      const act = el.dataset.act;
      const v = el.dataset.v;
      switch (act) {
        case 'access': {
          K.access[v] = !K.access[v];
          if (v === 'voice' && !K.access.voice && typeof speechSynthesis !== 'undefined') {
            try { speechSynthesis.cancel(); } catch (e) { /* ignore */ }
            K.lastSpoken = '';
          }
          if (v === 'voice' && K.access.voice) K.lastSpoken = '';
          try { await ctx.action('accessibility', { feature: v, enabled: K.access[v] }); } catch (e) { /* local effect still applies */ }
          ctx.rerender(); break;
        }
        case 'choose': {
          K.error = '';
          try {
            await run('kiosk_select', { choice: v });
            K.ackBlocked = ''; K.ackFailure = ''; K.ackCode = ''; K.dismissedDone = '';
            K.step = v === 'guardian' ? 'qr' : v === 'agent' ? 'card' : 'visitor';
            K.cardPhase = 'guide';
          } catch (e) { K.error = errText(e); }
          ctx.rerender(); break;
        }
        case 'go-main': goMain(); break;
        case 'go-step': K.step = v; K.error = ''; if (v === 'face') K.facePhase = 'guide'; ctx.rerender(); break;
        case 'qr-scan-done': {
          await finishQrScan(); break;
        }
        case 'qr-scan-sim': {
          // S152 -> S154: show the read code, then complete verification as qr-scan-done does.
          if (K.qrScanned) break;
          K.qrScanned = true; ctx.rerender();
          later(1200, () => { K.qrScanned = false; finishQrScan(); });
          break;
        }
        case 'lang-flip': ctx.setLang(ctx.getLang() === 'ko' ? 'ja' : 'ko'); break;
        case 'staff-call': await callStaff(v); break;
        case 'staff-back':
          K.step = 'main'; K.error = ''; ctx.rerender(); break;
        case 'card-start': case 'card-retry': {
          K.ackFailure = failureKey;
          K.cardPhase = 'reading'; K.error = ''; ctx.rerender();
          later(1600, async () => {
            try {
              await run('kiosk_card', {});
              K.step = 'pin'; K.pin = ''; K.cardPhase = 'guide';
            } catch (e) {
              K.cardPhase = 'fail'; K.error = errText(e);
            }
            ctx.rerender();
          });
          break;
        }
        case 'face-start': {
          K.ackFailure = failureKey;
          K.facePhase = 'align'; K.error = ''; ctx.rerender();
          later(1500, () => {
            if (K.step !== 'face') return;
            K.facePhase = 'turn'; ctx.rerender();
            later(1500, async () => {
              if (K.step !== 'face') return;
              // Hold the server transition so the S138 greeting can show;
              // ctx.action re-renders mid-flight and sync would jump away.
              K.faceSuccessPending = true;
              try {
                await run('kiosk_face', {});
                K.facePhase = 'success'; K.error = '';
                ctx.rerender();
                later(2000, () => {
                  K.faceSuccessPending = false;
                  K.facePhase = 'guide';
                  // Server sync on re-render now moves to code/done; if it
                  // does not (stale snapshot), stay on guide, do not guess.
                  ctx.rerender();
                });
              } catch (e) {
                K.faceSuccessPending = false;
                K.step = 'faceFail'; K.facePhase = 'guide'; K.error = errText(e);
                ctx.rerender();
              }
            });
          });
          break;
        }
        case 'face-retry':
          K.ackFailure = failureKey;
          K.step = 'face'; K.facePhase = 'guide'; K.faceSuccessPending = false; K.error = ''; ctx.rerender(); break;
        case 'code-send': {
          K.error = '';
          try {
            await run('kiosk_code_send', {});
            K.codeSentAt = Date.now(); K.code = ''; K.codeFails = 0;
            K.step = 'codeInput';
          } catch (e) { K.error = errText(e); }
          ctx.rerender(); break;
        }
        case 'qr-scan': K.step = 'qrScan'; K.error = ''; ctx.rerender(); break;
        case 'qr-direct': K.step = 'qrCode'; K.error = ''; ctx.rerender(); break;
        case 'qr-back': K.step = 'qr'; K.error = ''; ctx.rerender(); break;
        case 'unregistered-retry': K.qrDone = false; K.step = 'qr'; K.error = ''; ctx.rerender(); break; // S158: retry QR
        case 'print': {
          K.error = '';
          try {
            await run('kiosk_print', { choice: v, print: v === 'print' });
            K.printDone = true;
            if (v === 'print') {
              K.step = 'printing'; ctx.rerender();
              later(2200, () => { K.step = 'done'; K.doneLeft = 10; ctx.rerender(); });
            } else {
              K.step = 'done'; K.doneLeft = 10; ctx.rerender();
            }
          } catch (e) { K.error = errText(e); ctx.rerender(); }
          break;
        }
        case 'done-home':
          K.dismissedDone = doneKey;
          K.step = 'main'; K.doneLeft = 10; K.error = '';
          K.pin = ''; K.code = ''; K.qr = ''; K.printDone = false; K.qrDone = false;
          ctx.rerender(); break;
        case 'key': {
          const [target, digit] = v.split(':');
          const max = target === 'pin' ? 4 : target === 'code' ? 6 : 16;
          if (K[target].length < max) K[target] += digit;
          ctx.rerender(); break;
        }
        case 'key-clear': K[v] = K[v].slice(0, -1); ctx.rerender(); break;
        case 'key-clear-all': K[v] = ''; ctx.rerender(); break;
        case 'key-confirm': {
          if (v === 'pin') {
            if (K.pin.length !== 4) { K.error = t('common.pinHint'); ctx.rerender(); break; }
            const pin = K.pin;
            try {
              const r0 = await run('kiosk_pin', { pin });
              const r = (r0 && r0.result && typeof r0.result === 'object') ? r0.result : (r0 || {});
              if ((r.result || r.status) === 'pin_mismatch') {
                K.pinFails = Math.max(K.pinFails + 1, Number(r.attempts || 0)); K.pin = '';
                K.error = t('common.pinWrong');
              } else {
                K.pin = ''; K.error = '';
                K.step = 'face'; K.facePhase = 'guide';
              }
            } catch (e) {
              K.pinFails += 1; K.pin = '';
              K.error = t('common.pinWrong');
              if (e && e.message && !String(e.code || '').includes('pin')) K.error = errText(e);
            }
            ctx.rerender();
          } else if (v === 'code') {
            if (K.code.length !== 6) { K.error = t('common.enterCode'); ctx.rerender(); break; }
            const code = K.code;
            try {
              const r0 = await run('kiosk_code', { code });
              const r = (r0 && r0.result && typeof r0.result === 'object') ? r0.result : (r0 || {});
              const res = r.result || r.status || 'verified';
              if (res === 'code_mismatch' || res === 'code_expired') {
                // Server answers 200 with a mismatch result (S146/S148 must show it).
                K.code = ''; K.codeFails = Math.max(K.codeFails + 1, Number(r.codeAttempts || 0));
                K.error = res === 'code_expired' ? t('common.codeExpired') : t('common.codeWrong');
              } else {
                K.code = ''; K.error = ''; K.step = 'qr'; // IA: code -> QR verification
              }
            } catch (e) {
              K.codeFails += 1; K.code = '';
              K.error = String((e && e.code) || '').includes('expir') ? t('common.codeExpired') : t('common.codeWrong');
            }
            ctx.rerender();
          } else if (v === 'qr') {
            if (K.qr.length < 4) { K.error = t('common.codeInput'); ctx.rerender(); break; }
            const code = K.qr.length >= 8 ? K.qr.replace(/(\d{4})(?=\d)/g, '$1-') : K.qr;
            const hovState = (stateOf(ctx).handover || {}).state;
            if (['verified', 'prep_started', 'gate_opened', 'handed_over'].includes(hovState)) {
              K.qr = ''; K.error = ''; K.qrDone = true; K.step = 'printChoice'; ctx.rerender(); break;
            }
            if (hovState === 'blocked_unregistered') {
              K.qr = ''; K.error = ''; K.qrDone = true; K.step = 'unregistered'; ctx.rerender(); break;
            }
            try {
              await run('kiosk_qr', { code });
              K.qr = ''; K.error = ''; K.qrDone = true;
              K.step = 'printChoice';
            } catch (e) {
              K.error = t('common.qrInvalid');
              if (e && e.message && e.code && !String(e.code).includes('qr')) K.error = errText(e);
            }
            ctx.rerender();
          }
          break;
        }
        default: break;
      }
    });
  });
}

const KIOSK_CSS = `
.k-stage{position:relative;display:flex;flex-direction:column;width:1080px;height:1920px;margin:0 auto;overflow:hidden;background:linear-gradient(180deg,var(--bujikaeru-color-bg-banner) 0,var(--bujikaeru-color-bg-surface) 420px,var(--bujikaeru-color-bg-surface) 100%);color:var(--bujikaeru-color-text-primary);font-family:var(--bujikaeru-font-family,"Noto Sans JP",sans-serif);line-height:var(--bujikaeru-line-height,1.5)}
.k-stage *{box-sizing:border-box}
.k-stage button:focus-visible{outline:4px solid var(--bujikaeru-color-brand-primary);outline-offset:4px}
.k-larger .k-content{zoom:1.18}
.k-topbar{display:flex;align-items:center;justify-content:space-between;gap:32px;padding:36px 56px 8px;flex:none}
.k-brand{display:flex;align-items:center;gap:20px;font-size:48px;font-weight:700;color:var(--bujikaeru-color-text-primary)}
.k-brand-img{width:88px;height:88px;object-fit:contain}
.k-stage .lang-toggle{padding:6px;gap:6px}
.k-stage .lang-toggle-btn{font-size:28px;font-weight:500;padding:14px 28px}
.k-scroll{flex:1;min-height:0;overflow-y:auto;overflow-x:hidden}
.k-content{min-height:100%;display:flex;transition:transform .45s ease}
.k-lowered{transform:translateY(260px)}
.k-center{flex:1;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;gap:32px;padding:40px 72px 56px;width:100%}
.k-main{justify-content:center;padding-top:24px;gap:28px}
.k-pad-screen{justify-content:center;padding-top:40px;gap:26px}
.k-wait{gap:36px}
.k-title{font-size:60px;line-height:1.5;margin:0;font-weight:700;word-break:keep-all}
.k-title-48{font-size:48px}
.k-title-ng{color:var(--bujikaeru-color-status-required)}
.k-sub{font-size:40px;line-height:1.5;font-weight:500;color:var(--bujikaeru-color-text-value);margin:0;word-break:keep-all}
.k-sub-strong{font-size:48px}
.k-sub-32{font-size:32px;font-weight:400;color:var(--bujikaeru-color-text-secondary)}
.k-note-text{font-size:32px;line-height:1.5;color:var(--bujikaeru-color-text-secondary);margin:0;word-break:keep-all}
.k-step-label{font-size:40px;font-weight:500;color:var(--bujikaeru-color-text-brand);margin:0}
.k-greeting{font-size:40px;font-weight:700;color:var(--bujikaeru-color-text-brand);margin:0}
.k-hero{display:flex;align-items:flex-end;justify-content:center;gap:8px}
.k-hero-house{width:250px;height:250px;object-fit:contain}
.k-hero-frog{width:290px;height:290px;object-fit:contain;animation:k-bob 2.6s ease-in-out infinite}
.k-hero-kiosk{height:280px;object-fit:contain}
.k-hero-child{width:210px;height:280px;object-fit:contain;border-radius:calc(var(--bujikaeru-radius-large)*2)}
.k-hero-done .k-hero-house{width:210px;height:210px}
.k-hero-done .k-hero-frog{width:250px;height:250px}
@keyframes k-bob{0%,100%{transform:translateY(0)}50%{transform:translateY(-14px)}}
.k-choices{display:flex;flex-direction:column;gap:28px;width:100%;margin-top:20px}
.k-choice{display:flex;align-items:center;gap:36px;width:100%;min-height:224px;padding:32px 44px;background:var(--bujikaeru-color-bg-surface);border:3px solid var(--bujikaeru-color-line-timeline);border-radius:calc(var(--bujikaeru-radius-large)*2);font:inherit;cursor:pointer;color:inherit;text-align:left;box-shadow:0 10px 28px color-mix(in srgb,var(--bujikaeru-color-text-primary) 7%,transparent);transition:border-color .15s ease,background .15s ease,transform .1s ease}
.k-choice:active{border-color:var(--bujikaeru-color-brand-primary);background:var(--bujikaeru-color-bg-banner);transform:scale(.99)}
.k-choice-primary{border-color:var(--bujikaeru-color-line-avatar)}
.k-choice-thumb{flex:none;width:164px;height:164px;border-radius:calc(var(--bujikaeru-radius-large)*1.75);background:var(--bujikaeru-color-bg-banner);display:flex;align-items:center;justify-content:center;overflow:hidden}
.k-choice-img{max-width:142px;max-height:142px;object-fit:contain}
.k-choice-text{flex:1;display:flex;flex-direction:column;gap:8px}
.k-choice-main{font-size:48px;font-weight:700;line-height:1.5}
.k-choice-sub{font-size:36px;font-weight:400;line-height:1.5;color:var(--bujikaeru-color-text-secondary)}
.k-choice-chevron{flex:none;font-size:64px;line-height:1;color:var(--bujikaeru-color-icon-chevron)}
.k-stage .k-cta{width:min(720px,100%);min-height:128px;font-size:40px;font-weight:700;padding:24px 48px;border-radius:calc(var(--bujikaeru-radius-large)*1.5);cursor:pointer}
.k-stage .k-cta-ghost{background:var(--bujikaeru-color-bg-surface);border:3px solid var(--bujikaeru-color-line-timeline);color:var(--bujikaeru-color-text-button);font-weight:500}
.k-stage .k-back{align-self:flex-start;min-height:72px;font-size:32px;font-weight:500;padding:12px 24px;cursor:pointer}
.k-footer{flex:none;padding:28px 56px 44px;background:var(--bujikaeru-color-bg-surface);border-top:2px solid var(--bujikaeru-color-line-default)}
.k-access-bar{display:flex;gap:24px}
.k-stage .k-access-btn{flex:1;justify-content:center;gap:14px;min-height:96px;font-size:32px;font-weight:500;padding:20px 16px;border:3px solid var(--bujikaeru-color-line-timeline);border-radius:999px;background:var(--bujikaeru-color-bg-surface);color:var(--bujikaeru-color-text-value);cursor:pointer}
.k-access-symbol{color:var(--bujikaeru-color-text-brand);font-weight:700}
.k-stage .k-access-on{background:var(--bujikaeru-color-brand-primary);border-color:var(--bujikaeru-color-brand-primary);color:var(--bujikaeru-white)}
.k-access-on .k-access-symbol{color:var(--bujikaeru-white)}
.k-help-row{display:flex;align-items:center;justify-content:space-between;gap:32px;margin-top:28px}
.k-help-q{font-size:32px;color:var(--bujikaeru-color-text-secondary)}
.k-stage .k-staff-btn{min-height:112px;font-size:40px;font-weight:500;padding:24px 64px;border:3px solid var(--bujikaeru-color-brand-primary);border-radius:999px;background:var(--bujikaeru-color-bg-banner);color:var(--bujikaeru-color-text-brand);cursor:pointer}
.k-stage .k-staff-btn:active{background:var(--bujikaeru-color-brand-primary);color:var(--bujikaeru-white)}
.k-error{background:color-mix(in srgb,var(--bujikaeru-color-status-required) 9%,var(--bujikaeru-color-bg-surface));color:var(--bujikaeru-color-status-required);border-radius:calc(var(--bujikaeru-radius-large)*1.5);padding:28px 40px;font-size:32px;font-weight:700;line-height:1.5;max-width:840px}
.k-note{font-size:32px;line-height:1.5;border-radius:calc(var(--bujikaeru-radius-large)*1.5);padding:28px 40px;max-width:840px}
.k-asset{object-fit:contain}
.k-asset-md{width:330px;height:330px}
.k-asset-lg{width:540px;height:540px}
.k-asset-xl{width:620px;height:620px}
.k-asset-kiosk{height:480px}
.k-asset-gray{filter:grayscale(.85);opacity:.75}
.k-card-stage{position:relative;display:flex;justify-content:center;width:100%}
.k-card-float{position:absolute;right:0;bottom:-24px;width:400px;height:400px;transform:rotate(-6deg);filter:drop-shadow(0 18px 28px color-mix(in srgb,var(--bujikaeru-color-text-primary) 18%,transparent));animation:k-float 2.4s ease-in-out infinite}
@keyframes k-float{0%,100%{transform:rotate(-6deg) translateY(0)}50%{transform:rotate(-6deg) translateY(-16px)}}
.k-scan-wrap{position:relative;display:inline-flex}
.k-scan-beam{position:absolute;left:3%;right:3%;height:9px;border-radius:999px;background:var(--bujikaeru-color-brand-primary);box-shadow:0 0 26px var(--bujikaeru-color-brand-primary);animation:k-beam 1.7s ease-in-out infinite}
@keyframes k-beam{0%,100%{top:14%}50%{top:82%}}
.k-mark{width:124px;height:124px;border-radius:var(--bujikaeru-radius-full);display:flex;align-items:center;justify-content:center;font-size:66px;font-weight:700;color:var(--bujikaeru-white);flex:none;animation:k-pop .35s ease}
@keyframes k-pop{from{transform:scale(.6)}to{transform:scale(1)}}
.k-mark-ok{background:var(--bujikaeru-color-brand-primary)}
.k-mark-ng{background:var(--bujikaeru-color-status-required)}
.k-mark-corner{position:absolute;right:-28px;bottom:-8px;border:9px solid var(--bujikaeru-color-bg-surface)}
.k-progress{width:440px;max-width:80%;height:16px;border-radius:999px;background:var(--bujikaeru-color-bg-disabled);overflow:hidden}
.k-progress span{display:block;width:42%;height:100%;border-radius:999px;background:var(--bujikaeru-color-brand-primary);animation:k-progress 1.2s ease-in-out infinite}
@keyframes k-progress{0%{transform:translateX(-110%)}100%{transform:translateX(270%)}}
.k-dots{display:flex;gap:34px;padding:22px 0 10px}
.k-dot{width:38px;height:38px;border-radius:var(--bujikaeru-radius-full);border:4px solid var(--bujikaeru-color-text-placeholder);background:var(--bujikaeru-color-bg-surface)}
.k-dot-on{background:var(--bujikaeru-color-brand-primary);border-color:var(--bujikaeru-color-brand-primary)}
.k-digit-boxes{display:flex;gap:20px;padding:10px 0}
.k-digit-box{width:108px;height:132px;display:flex;align-items:center;justify-content:center;font-size:60px;font-weight:700;background:var(--bujikaeru-color-bg-surface);border:3px solid var(--bujikaeru-color-line-timeline);border-radius:calc(var(--bujikaeru-radius-large)*1.25);color:var(--bujikaeru-color-text-primary)}
.k-digit-on{border-color:var(--bujikaeru-color-brand-primary);background:var(--bujikaeru-color-bg-banner);color:var(--bujikaeru-color-text-brand)}
.k-keypad{display:grid;grid-template-columns:repeat(3,248px);gap:24px;justify-content:center;margin-top:16px;max-width:none}
.k-stage .k-key{min-height:150px;font-size:68px;font-weight:500;padding:16px 0;border-radius:calc(var(--bujikaeru-radius-large)*1.5);border:2px solid var(--bujikaeru-color-line-timeline);background:var(--bujikaeru-color-bg-surface);cursor:pointer;font-family:inherit;color:inherit;line-height:1.5}
.k-stage .k-key:active{background:var(--bujikaeru-color-bg-banner);border-color:var(--bujikaeru-color-brand-primary)}
.k-stage .k-key-sub{font-size:32px;color:var(--bujikaeru-color-text-secondary)}
.k-stage .k-key-confirm{font-size:40px;font-weight:500;background:var(--bujikaeru-color-brand-primary);color:var(--bujikaeru-white);border-color:var(--bujikaeru-color-brand-primary)}
.k-stage .k-key-confirm:disabled{opacity:.45}
.k-stage .k-resend{margin-top:4px}
.k-stage .k-keypad-pin .k-key-confirm{font-size:32px}
.k-note-40{font-size:40px}
.k-timer{font-size:40px;font-weight:400;color:var(--bujikaeru-color-text-secondary);font-variant-numeric:tabular-nums}
.k-timer-ng{color:var(--bujikaeru-color-status-required);font-weight:700}
.k-face-frame{position:relative;width:560px;height:680px;border:5px dashed var(--bujikaeru-color-line-avatar);border-radius:var(--bujikaeru-radius-full);display:flex;align-items:center;justify-content:center;background:color-mix(in srgb,var(--bujikaeru-color-bg-banner) 55%,var(--bujikaeru-color-bg-surface))}
.k-face-corner{position:absolute;width:72px;height:72px;border:8px solid var(--bujikaeru-color-brand-primary)}
.k-fc-tl{left:-26px;top:-26px;border-right:0;border-bottom:0;border-top-left-radius:36px}
.k-fc-tr{right:-26px;top:-26px;border-left:0;border-bottom:0;border-top-right-radius:36px}
.k-fc-bl{left:-26px;bottom:-26px;border-right:0;border-top:0;border-bottom-left-radius:36px}
.k-fc-br{right:-26px;bottom:-26px;border-left:0;border-top:0;border-bottom-right-radius:36px}
.k-face-oval{position:relative;width:58%;height:70%;border-radius:var(--bujikaeru-radius-full);background:color-mix(in srgb,var(--bujikaeru-color-calendar-guardian3) 34%,var(--bujikaeru-color-bg-surface));transition:transform .6s ease}
.k-face-align .k-face-oval{animation:k-align 1.4s ease-in-out infinite}
@keyframes k-align{0%,100%{transform:scale(.93)}50%{transform:scale(1.02)}}
.k-face-turn .k-face-oval{transform:rotateY(40deg) translateX(30px)}
.k-eye{position:absolute;top:38%;width:9%;height:11%;border-radius:var(--bujikaeru-radius-full);background:var(--bujikaeru-color-text-value)}
.k-eye-l{left:30%}.k-eye-r{right:30%}
.k-mouth{position:absolute;left:38%;bottom:24%;width:24%;height:11%;border-bottom:7px solid color-mix(in srgb,var(--bujikaeru-color-calendar-guardian3) 75%,var(--bujikaeru-color-text-primary));border-radius:var(--bujikaeru-radius-full)}
.k-turn-arrow{position:absolute;right:4%;top:44%;font-size:76px;color:var(--bujikaeru-color-text-brand);font-weight:700}
.k-success-photo{position:relative;display:inline-flex}
.k-face-photo{width:430px;height:430px;object-fit:cover;border-radius:var(--bujikaeru-radius-full);border:7px solid var(--bujikaeru-color-line-avatar);background:var(--bujikaeru-color-bg-banner)}
.k-face-photo-frog{object-fit:contain;padding:36px}
.k-qr-frame{position:relative;width:580px;height:580px;border:6px solid var(--bujikaeru-color-brand-primary);border-radius:calc(var(--bujikaeru-radius-large)*2.25);background:var(--bujikaeru-color-bg-banner);overflow:hidden;display:flex;align-items:center;justify-content:center}
.k-qr-img{width:88%;height:88%;object-fit:contain}
.k-scan-line{position:absolute;left:7%;right:7%;height:8px;border-radius:999px;background:var(--bujikaeru-color-brand-primary);box-shadow:0 0 24px var(--bujikaeru-color-brand-primary);animation:k-scan 1.8s ease-in-out infinite}
@keyframes k-scan{0%,100%{top:11%}50%{top:86%}}
.k-code-display{font-size:56px;font-weight:700;letter-spacing:.05em;background:var(--bujikaeru-color-bg-surface);border:3px solid var(--bujikaeru-color-line-timeline);border-radius:calc(var(--bujikaeru-radius-large)*1.5);padding:30px 52px;min-width:660px}
.k-print-wrap{position:relative;display:inline-flex}
.k-print-paper{position:absolute;left:50%;bottom:26px;width:190px;height:130px;transform:translateX(-50%);background:var(--bujikaeru-color-bg-surface);border:3px solid var(--bujikaeru-color-line-timeline);border-radius:8px;box-shadow:0 12px 24px color-mix(in srgb,var(--bujikaeru-color-text-primary) 14%,transparent);animation:k-paper 1.6s ease-in-out infinite}
@keyframes k-paper{0%,100%{transform:translateX(-50%) translateY(16px)}50%{transform:translateX(-50%) translateY(-8px)}}
.k-stats{display:grid;grid-template-columns:1fr 1fr;gap:28px;width:100%;max-width:860px}
.k-stat{background:var(--bujikaeru-color-bg-surface);border:3px solid var(--bujikaeru-color-line-default);border-radius:calc(var(--bujikaeru-radius-large)*2);padding:40px 28px;box-shadow:0 10px 28px color-mix(in srgb,var(--bujikaeru-color-text-primary) 6%,transparent)}
.k-stat-label{font-size:40px;color:var(--bujikaeru-color-text-secondary);line-height:1.5}
.k-stat-num{font-size:60px;font-weight:700;line-height:1.5;color:var(--bujikaeru-color-text-brand)}
.k-staff-msg{font-size:40px;line-height:1.5;border-radius:calc(var(--bujikaeru-radius-large)*2);padding:40px 48px;max-width:840px;background:var(--bujikaeru-color-bg-banner);color:var(--bujikaeru-color-text-value)}
.k-staff-msg-label{font-size:32px;color:var(--bujikaeru-color-text-secondary);margin-bottom:12px}
@media (prefers-reduced-motion:reduce){.k-stage *{animation:none!important;transition:none!important}}

/* --- Figma-measured overrides (S120/S128/S144/S164, docs/figma-geometry.md) --- */
.k-stage{background:#fff;color:#191F28}
.k-topbar{padding:100px 64px 0}
.k-brand{font-size:48px}
.k-brand-img{width:72px;height:72px}
.k-scroll{overscroll-behavior:contain;scrollbar-width:none}
.k-scroll::-webkit-scrollbar{display:none}
.k-center{justify-content:flex-start;padding:40px 64px 64px;gap:24px}
.k-main{padding-top:23px;gap:24px}
.k-banner{width:1080px;margin:0 -64px;height:228px;overflow:hidden;flex:none}
.k-banner-img{width:100%;height:228px;object-fit:cover;object-position:top center;display:block}
.k-title-left,.k-sub-left{align-self:flex-start;text-align:left}
.k-sub{color:#8B95A1}
.k-sub-32{color:#8B95A1}
.k-choices{display:grid;grid-template-columns:1fr 1fr;gap:24px;margin-top:71px}
.k-choice{position:relative;height:360px;min-height:360px;padding:48px;border:0;border-radius:40px;background:#077E5A;color:#fff;align-items:flex-start;box-shadow:0 2px 8px rgba(0,0,0,.15)}
.k-choice-primary{grid-column:1/-1;background:#12B886;border-color:transparent}
.k-choice:active{background:#077E5A;transform:scale(.99)}
.k-choice-primary:active{background:#12B886}
.k-choice-text{gap:12px}
.k-choice-main{color:#fff}
.k-choice-sub{color:#fff}
.k-choice-thumb{position:absolute;right:48px;bottom:48px;width:100px;height:100px;background:transparent;border-radius:0}
.k-choice-thumb img{display:block}
.k-choice-img{max-width:100px;max-height:100px}
.k-stage .k-cta{width:952px;max-width:100%;height:124px;min-height:124px;font-size:40px;font-weight:500;border-radius:24px;box-shadow:0 2px 8px rgba(0,0,0,.15)}
.k-stage .k-cta-ghost{background:#fff;border:0;color:#8B95A1;box-shadow:0 2px 8px rgba(0,0,0,.15)}
.k-footer{padding:0 64px 100px;background:#fff;border-top:0}
.k-access-bar{gap:24px;background:#EFF8F5;border-radius:40px;padding:48px}
.k-stage .k-access-btn{flex:1;height:156px;min-height:156px;flex-direction:column;gap:12px;border:0;border-radius:24px;background:#fff;color:#8B95A1;box-shadow:0 2px 8px rgba(0,0,0,.15)}
.k-access-symbol{display:block;width:48px;height:48px}
.k-stage .k-access-on{background:#12B886;color:#fff}
.k-help-row{margin-top:24px;background:#F8FDFB;border-radius:40px;padding:48px;flex-direction:column;gap:24px}
.k-help-q{font-size:32px;color:#8B95A1}
.k-stage .k-staff-btn{width:856px;max-width:100%;height:124px;min-height:124px;border:0;border-radius:24px;background:#fff;color:#8B95A1;box-shadow:0 2px 8px rgba(0,0,0,.15)}
.k-digit-boxes{gap:32px;padding:0}
.k-digit-box{width:132px;height:166px;border:0;border-radius:32px;background:#F2F4F6;color:#12B886}
.k-digit-on{background:#fff;border:3px solid #E5E8EB;color:#12B886}
.k-digit-cursor{background:#E5E8EB}
.k-pin-boxes .k-digit-cursor{background:#F2F4F6}
.k-check{font-size:56px;font-weight:700;color:#12B886}
.k-caret{width:3px;height:64px;background:#12B886;display:block}
.k-keypad{grid-template-columns:repeat(3,275px);gap:34px 0;margin-top:40px}
.k-keypad-pin{grid-template-columns:repeat(3,222px)}
.k-stage .k-key{min-height:100px;height:100px;padding:0;border:0;border-radius:24px;background:transparent;color:#191F28}
.k-stage .k-key:active{background:#EFF8F5;border-color:transparent}
.k-stage .k-key-sub{font-size:32px;color:#191F28}
.k-stage .k-key-del{font-size:48px}
.k-key-confirm{width:952px;max-width:100%;height:124px;margin-top:50px;border:0;border-radius:24px;background:#12B886;color:#fff;font-size:40px;font-weight:500;font-family:inherit;cursor:pointer;box-shadow:0 2px 8px rgba(0,0,0,.15)}
.k-keypad-pin+.k-key-confirm{width:666px;height:112px;font-size:32px;margin-top:84px}
.k-key-confirm:disabled{opacity:.45}
.k-stage .k-resend{width:464px;height:124px;background:#EFF8F5;color:#077E5A;box-shadow:0 2px 8px rgba(0,0,0,.15)}
.k-timer{color:#8B95A1}
.k-done-check{width:240px;height:240px;border-radius:50%;background:#12B886;color:#fff;font-size:120px;font-weight:700;display:flex;align-items:center;justify-content:center;flex:none;margin-top:0}
.k-stats{gap:0;width:952px;max-width:100%;background:#F2F4F6;border-radius:20px;padding:50px 0}
.k-stat{background:transparent;border:0;border-radius:0;padding:0;box-shadow:none}
.k-stat+.k-stat{border-left:4px solid #E5E8EB}
.k-stat-label{color:#4E5968;line-height:1.4}
.k-stat-num{color:#191F28;line-height:1.4}
.k-auto-return{font-size:40px;color:#8B95A1}

/* --- Inspection pass 2026-12-14: per-frame structure (S120/S128/S144/S164/S158) --- */
/* Language toggle is a UT addition: overlay in the 100px top margin so
   original geometry below stays exact. */
.k-lang{position:absolute;top:20px;right:64px;z-index:70}
.k-stage .lang-toggle{padding:4px;gap:4px}
.k-stage .lang-toggle-btn{font-size:24px;font-weight:500;padding:10px 22px}
/* S120 header: y100-228, logo/name y128, circle 634,114,100, staff pill 758,110,248x108 */
.k-topbar{height:228px;padding:100px 64px 0;align-items:flex-start;flex:none}
.k-brand{margin:28px 0 0 10px;gap:8px}
.k-head-actions{display:flex;gap:24px;align-items:flex-start;margin-right:10px}
.k-circle-btn{width:100px;height:100px;margin-top:14px;border:0;border-radius:50%;background:transparent;display:flex;align-items:center;justify-content:center;cursor:pointer;padding:0}
.k-staff-pill{width:248px;height:108px;margin-top:10px;border:0;border-radius:24px;background:#DAEFE6;color:#118D68;font-size:40px;font-weight:500;font-family:inherit;cursor:pointer}
/* Content starts at y=100 on screens without a header */
.k-center{padding-top:100px}
.k-main{padding-top:23px;padding-bottom:24px}
.k-main .k-title{margin-top:16px}
/* Footer containers: access #EFF8F5 (S120) / help #F8FDFB (S144 etc.) */
.k-footer{padding:0 64px 100px}
.k-access-bar{display:block;padding:48px}
.k-access-row{display:flex;gap:24px;width:100%}
.k-access-bar .k-access-row{width:auto}
.k-help-box{background:#F8FDFB;border-radius:40px;padding:48px;display:flex;flex-direction:column;align-items:center;gap:24px}
.k-help-q{line-height:1.5}
.k-stage .k-access-btn{padding:0}
.k-access-symbol{height:48px;line-height:48px;font-weight:500}
.k-access-label{font-size:32px;font-weight:500;line-height:1.5;color:#8B95A1}
.k-access-on .k-access-label,.k-access-on .k-access-symbol{color:#fff}
.k-choice-thumb{width:auto;filter:none}
/* S128 PIN modal over card-checking background */
.k-pin-wrap{position:absolute;inset:0}
.k-pin-bg{position:absolute;inset:0;background:#fff;padding:100px 64px 0;display:flex;flex-direction:column;align-items:center;text-align:center}
.k-pin-bg .k-sub{margin-top:40px}
.k-pin-card-img{width:952px;height:748px;object-fit:contain;margin-top:197px}
.k-spinner{width:160px;height:160px;margin-top:100px;border-radius:50%;border:8px solid #EFF8F5;border-top-color:#12B886;animation:k-spin 1.1s linear infinite;flex:none}
@keyframes k-spin{to{transform:rotate(360deg)}}
.k-pin-verifying{font-size:40px;font-weight:500;color:#8B95A1;margin:24px 0 0;line-height:1.5}
.k-dim{position:absolute;inset:0;background:rgba(0,0,0,.5)}
.k-pin-modal{position:absolute;left:87px;top:282px;width:906px;height:1356px;background:#fff;border-radius:40px;padding:100px 120px;display:flex;flex-direction:column;align-items:center;text-align:center}
.k-pin-close{position:absolute;top:41px;right:40px;width:48px;height:48px;border:0;background:none;padding:0;cursor:pointer}
.k-pin-modal .k-sub{margin-top:12px}
.k-pin-boxes{gap:46px;margin-top:100px}
.k-pin-modal .k-keypad{margin-top:60px}
.k-pin-modal .k-error{margin-top:24px}
.k-pin-modal .k-cta{width:666px;height:88px;min-height:88px;margin-top:24px;font-size:32px}
.k-key-del{display:flex;align-items:center;justify-content:center}
/* S144 code input: gaps 40/40/40/40, button row gap 50 */
.k-code-screen{position:relative;gap:0;padding-top:100px}
.k-back-chevron{position:absolute;left:64px;top:100px;width:90px;height:90px;border:0;background:none;padding:0;display:flex;align-items:center;justify-content:center;cursor:pointer}
.k-code-screen .k-sub{margin-top:40px}
.k-code-screen .k-timer{margin-top:40px;line-height:1.5}
.k-code-screen .k-digit-boxes{margin-top:40px}
.k-code-screen .k-error{margin-top:24px}
.k-btn-row{display:flex;gap:24px;width:952px;margin-top:50px}
.k-btn-row .k-resend{flex:0 0 464px;height:124px;min-height:124px;margin:0;padding:0;border:0;border-radius:24px;background:#EFF8F5;color:#077E5A;font-size:40px;font-weight:500;font-family:inherit;cursor:pointer;box-shadow:0 2px 8px rgba(0,0,0,.15)}
.k-btn-row .k-confirm-half{flex:0 0 464px;width:464px;height:124px;margin-top:0;padding:0}
.k-code-screen .k-cta{margin-top:24px}
/* Error notice overlays instead of shifting original geometry */
.k-pin-modal .k-error,.k-code-screen .k-error{position:absolute;left:50%;transform:translateX(-50%);z-index:5;margin:0;white-space:nowrap}
.k-pin-modal .k-error{top:548px}
.k-code-screen .k-error{top:620px}
/* S164 done: check y100, title 440, sub 570, stats 742x265, note 1107, button 1200 */
.k-done{gap:0;padding-top:100px}
.k-done .k-title{margin-top:100px}
.k-done .k-sub{margin-top:40px}
.k-done .k-stats{position:relative;height:265px;margin-top:100px;padding:50px 0}
.k-done .k-stats::before{content:'';position:absolute;left:50%;top:48px;width:4px;height:169px;margin-left:-2px;background:#E5E8EB}
.k-done .k-stat+.k-stat{border-left:0}
.k-done .k-stat-num{margin-top:24px}
.k-done .k-auto-return{margin-top:100px}
.k-done .k-cta{margin-top:33px}
.k-done .k-note{margin-top:24px}
/* S158/S140/S126 failure screens (geometry not in figma-geometry.md;
   text sizes from spec, layout follows the S144/S164 pattern) */
.k-fail{gap:0;padding-top:100px}
.k-fail-mark{width:240px;height:240px;border-radius:50%;background:#E35C57;color:#fff;font-size:120px;font-weight:700;line-height:240px;text-align:center;flex:none}
.k-fail .k-title{margin-top:60px}
.k-fail .k-sub{margin-top:40px}
.k-fail-guide{font-size:40px;font-weight:400;line-height:1.5;color:#8B95A1;margin:40px 0 0}
.k-fail .k-cta{margin-top:60px}
.k-fail .k-btn-row{margin-top:60px}
.k-fail .k-error{margin-top:24px}
.k-btn-row .k-btn-primary-half{flex:0 0 464px;height:124px;min-height:124px;margin:0;padding:0;border:0;border-radius:24px;background:#12B886;color:#fff;font-size:40px;font-weight:500;font-family:inherit;cursor:pointer;box-shadow:0 2px 8px rgba(0,0,0,.15)}
`;

// App shell calls module.render(root, ctx).
export const render = renderKiosk;
