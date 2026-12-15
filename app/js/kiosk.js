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
  K.doneLeft = 10; K.ackFailure = ''; K.ackBlocked = ''; K.ackCode = '';
  K.dismissedDone = ''; K.token += 1;
}

export function renderKiosk(root, ctx) {
  lastCtx = ctx;
  lastRoot = root;
  const S = stateOf(ctx);
  const t = ctx.t;
  // tk: i18n first; KIOSK_TEXT only fills keys i18n.js does not have yet
  // (t() echoes the key itself for missing entries).
  const tk = (key, vars) => {
    const s = t(key, vars);
    if (s !== key) return s;
    const lang = ctx.getLang && ctx.getLang() === 'ko' ? 'ko' : 'ja';
    let fb = (KIOSK_TEXT[lang] && KIOSK_TEXT[lang][key]) || KIOSK_TEXT.ja[key] || key;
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
      K.step = K.qrDone ? 'unregistered' : 'qr';
    } else if ((hov.state === 'auth_failed' || auth.lastResult === 'auth_failed' || auth.lastResult === 'failed')
        && K.ackFailure !== failureKey) {
      if (reason.includes('pin')) { K.step = 'pin'; K.pin = ''; }
      else if (reason.includes('code')) { K.step = 'codeInput'; K.code = ''; }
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

  const dots = (value, len) => `<div class="k-digit-boxes k-pin-boxes" aria-label="${value.length}/${len}">${Array.from({ length: len }, (_, i) =>
    `<span class="k-digit-box ${i < value.length ? 'k-digit-on' : i === value.length ? 'k-digit-cursor' : ''}">${i < value.length ? '<span class="k-check">✓</span>' : i === value.length ? '<span class="k-caret"></span>' : ''}</span>`).join('')}</div>`;
  // S144 shows entered code digits in large boxes (60px bold).
  const digitBoxes = (value, len) => `<div class="k-digit-boxes" aria-label="${value.length}/${len}">${Array.from({ length: len }, (_, i) =>
    `<span class="k-digit-box ${value[i] ? 'k-digit-on' : i === value.length ? 'k-digit-cursor' : ''}">${value[i] ? esc(value[i]) : i === value.length ? '<span class="k-caret"></span>' : ''}</span>`).join('')}</div>`;
  const keypad = (target, confirmLabel) => `
    <div class="keypad k-keypad k-keypad-${target}">
      ${['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((d) =>
        `<button class="key k-key" data-act="key" data-v="${target}:${d}">${d}</button>`).join('')}
      <button class="key k-key k-key-sub" data-act="key-clear-all" data-v="${target}">${esc(tk('common.kioskClear'))}</button>
      <button class="key k-key" data-act="key" data-v="${target}:0">0</button>
      <button class="key k-key k-key-del" data-act="key-clear" data-v="${target}" aria-label="delete">⌫</button>
    </div>
    <button class="k-key-confirm" data-act="key-confirm" data-v="${target}" ${K.busy ? 'disabled' : ''}>${esc(confirmLabel)}</button>`;
  const errBox = K.error ? `<div class="notice k-error" role="alert">${esc(K.error)}</div>` : '';
  const backBtn = (target = 'main') => `<button class="btn btn-ghost k-back" data-act="go-step" data-v="${target}">‹ ${esc(t('common.back'))}</button>`;

  // ---- S120 main ----
  function mainHTML() {
    const choice = (v, asset, mainKey, subKey, primary) => `
        <button class="k-choice ${primary ? 'k-choice-primary' : ''}" data-act="choose" data-v="${v}" ${K.busy ? 'disabled' : ''}>
          <span class="k-choice-text">
            <span class="k-choice-main">${esc(tk(mainKey))}</span>
            <span class="k-choice-sub">${esc(tk(subKey))}</span>
          </span>
          <span class="k-choice-thumb">${img(asset, 'k-choice-img')}</span>
        </button>`;
    return `<div class="k-center k-main">
      <div class="k-banner">${img('notice.png', 'k-banner-img')}</div>
      <h1 class="k-title k-title-left" data-speak>${esc(tk('common.kioskMainTitle'))}</h1>
      <p class="k-sub k-sub-strong k-sub-left">${esc(tk('common.kioskMainSub'))}</p>
      ${errBox}
      <div class="k-choices">
        ${choice('guardian', 'qr-phone.png', 'common.kioskGuardian', 'common.kioskGuardianSub', true)}
        ${choice('agent', 'id-card.png', 'common.kioskAgent', 'common.kioskAgentSub', false)}
        ${choice('visitor', 'house.png', 'common.kioskVisitor', 'common.kioskVisitorSub', false)}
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
      return `<div class="k-center">
        <div class="k-scan-wrap k-scan-ng">${img('id-card.png', 'k-asset k-asset-lg k-asset-gray')}<span class="k-mark k-mark-ng k-mark-corner">!</span></div>
        <h1 class="k-title" data-speak>${esc(tk('common.kioskCardFailTitle'))}</h1>
        <p class="k-sub">${nl(tk('common.kioskCardFailSub'))}</p>
        ${errBox}
        <button class="btn btn-primary k-cta" data-act="card-retry">${esc(t('common.tryAgain'))}</button>
        <button class="btn btn-ghost k-cta k-cta-ghost" data-act="staff-call" data-v="card_fail">${esc(t('common.staffCall'))}</button>
        ${backBtn()}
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
    return `<div class="k-center k-pad-screen">
      <p class="k-step-label">${esc(tk('common.kioskVerifying'))}</p>
      <h1 class="k-title k-title-48 ${wrong ? 'k-title-ng' : ''}" data-speak>${esc(wrong ? tk('common.kioskPinWrongTitle') : t('common.pinTitle'))}</h1>
      <p class="k-sub k-sub-32">${esc(wrong && pinLeft > 0
        ? tk('common.kioskRetryLeft', { count: pinLeft })
        : tk('common.kioskPinHint'))}</p>
      ${dots(K.pin, 4)}
      ${wrong && K.error !== t('common.pinWrong') ? errBox : ''}
      ${pinLeft <= 0 && pinAttempts > 0 ? `<button class="btn btn-primary k-cta" data-act="staff-call" data-v="pin_exhausted">${esc(t('common.staffCall'))}</button>` : ''}
      ${keypad('pin', t('common.confirm'))}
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
    return `<div class="k-center">
      <div class="k-success-photo">${agentPhoto ? img(agentPhoto, 'k-face-photo k-asset-gray') : img('child.png', 'k-face-photo')}
        <span class="k-mark k-mark-ng k-mark-corner">!</span></div>
      <h1 class="k-title" data-speak>${esc(t('common.faceFail'))}</h1>
      <p class="k-sub k-sub-strong">${esc(tk('common.kioskFaceFailSub'))}</p>
      <p class="k-note-text">${nl(tk('common.kioskFaceFailGuide'))}</p>
      ${errBox}
      <button class="btn btn-primary k-cta" data-act="face-retry">${esc(t('common.retry'))}</button>
      <button class="btn btn-ghost k-cta k-cta-ghost" data-act="staff-call" data-v="face_fail">${esc(t('common.staffCall'))}</button>
      <button class="btn btn-ghost k-cta k-cta-ghost" data-act="go-main">${esc(t('common.goHome'))}</button>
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
    return `<div class="k-center k-pad-screen">
      <h1 class="k-title ${codeExpired ? 'k-title-ng' : ''}" data-speak>${esc(codeExpired ? tk('common.kioskCodeExpiredTitle') : t('common.codeInput'))}</h1>
      <p class="k-sub k-sub-strong">${esc(codeExpired
        ? tk('common.kioskCodeExpiredSub')
        : wrong && codeLeft > 0
          ? tk('common.kioskRetryLeft', { count: codeLeft })
          : t('common.codeSent'))}</p>
      ${codeRemaining !== null ? `<div class="k-timer ${codeExpired ? 'k-timer-ng' : ''}">${esc(t('common.remainingTime'))} ${esc(mmss(codeRemaining))}</div>` : ''}
      ${digitBoxes(K.code, 6)}
      ${wrong && K.error !== t('common.codeWrong') && K.error !== t('common.codeExpired') ? errBox : ''}
      ${keypad('code', t('common.confirm'))}
      <button class="btn btn-ghost k-cta k-cta-ghost k-resend" data-act="code-send" ${K.busy ? 'disabled' : ''}>${esc(t('common.resend'))}</button>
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
    return `<div class="k-center">
      <div class="k-scan-wrap k-scan-ng">${img('frog.png', 'k-asset k-asset-md')}<span class="k-mark k-mark-ng k-mark-corner">!</span></div>
      <h1 class="k-title" data-speak>${esc(t('common.unregisteredTitle'))}</h1>
      <p class="k-sub k-sub-strong">${nl(tk('common.kioskUnregisteredSub'))}</p>
      <p class="k-note-text">${esc(t('common.unregisteredGuide'))}</p>
      ${errBox}
      <button class="btn btn-primary k-cta" data-act="staff-call" data-v="unregistered">${esc(t('common.staffCall'))}</button>
      <button class="btn btn-ghost k-cta k-cta-ghost" data-act="unregistered-retry">${esc(t('common.retry'))}</button>
      <button class="btn btn-ghost k-cta k-cta-ghost" data-act="go-main">${esc(t('common.returnHome'))}</button>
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
    return `<div class="k-center">
      <div class="k-done-check" aria-hidden="true">✓</div>
      <h1 class="k-title" data-speak>${esc(t('common.allConfirmed'))}</h1>
      <p class="k-sub k-sub-strong">${esc(t('common.enterGate'))}</p>
      ${hov.state === 'prep_started' ? `<div class="notice k-note">${esc(t('common.prepStartedNotice'))}</div>` : ''}
      ${hov.state === 'handed_over' ? `<div class="notice k-note">${esc(t('common.handoverDone'))}</div>` : ''}
      <div class="k-stats">
        <div class="k-stat"><div class="k-stat-label">${esc(tk('common.kioskWaitPeopleLabel'))}</div>
          <div class="k-stat-num">${esc(t('common.people', { count: waitPeople }))}</div></div>
        <div class="k-stat"><div class="k-stat-label">${esc(tk('common.kioskWaitTimeLabel'))}</div>
          <div class="k-stat-num">${esc(tk('common.kioskWaitMinutes', { count: waitMinutes }))}</div></div>
      </div>
      <p class="k-note-text k-auto-return">${esc(tk('common.kioskAutoReturn', { count: K.doneLeft }))}</p>
      <button class="btn btn-primary k-cta" data-act="done-home">${esc(t('common.returnHome'))}</button>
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

  const body = {
    main: mainHTML, visitor: visitorHTML, card: cardHTML, pin: pinHTML,
    face: faceHTML, faceFail: faceFailHTML, codeSend: codeSendHTML,
    codeInput: codeInputHTML, qr: qrHTML, qrScan: qrScanHTML, qrCode: qrCodeHTML,
    unregistered: unregisteredHTML, printChoice: printChoiceHTML,
    printing: printingHTML, done: doneHTML, staff: staffHTML,
  }[K.step]();

  const accessBtn = (feature, labelKey, symbol) => `
    <button class="chip k-access-btn ${K.access[feature] ? 'k-access-on' : ''}" data-act="access" data-v="${feature}"
      aria-pressed="${K.access[feature]}"><span class="k-access-symbol" aria-hidden="true">${symbol}</span>${esc(t(labelKey))}${K.access[feature] ? ' ✓' : ''}</button>`;

  root.innerHTML = `
  <style>${KIOSK_CSS}</style>
  <div class="kiosk-stage k-stage ${K.access.larger ? 'k-larger' : ''}">
    <header class="k-topbar">
      <div class="k-brand">${img('house.png', 'k-brand-img')}<span>${esc(tk('common.kioskNurseryName'))}</span></div>
      ${ctx.langToggleHTML()}
    </header>
    <main class="k-scroll">
      <div class="k-content ${K.access.lower ? 'k-lowered' : ''}">${body}</div>
    </main>
    <footer class="k-footer">
      <div class="k-access-bar">
        ${accessBtn('larger', 'common.largerText', 'A+')}
        ${accessBtn('lower', 'common.lowerScreen', '↓')}
        ${accessBtn('voice', 'common.voiceGuide', '♪')}
      </div>
      <div class="k-help-row">
        <span class="k-help-q">${esc(t('common.helpQuestion'))}</span>
        <button class="btn k-staff-btn" data-act="staff-call" data-v="${esc(K.step)}"><span aria-hidden="true">♪</span> ${esc(t('common.staffCall'))}</button>
      </div>
    </footer>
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
          // Scan simulation: recognition completes QR verification.
          K.qrDone = true; K.error = '';
          try { await ctx.action('view', { screen: 'kiosk_qr_scan' }); } catch (e) { /* record only */ }
          const st = (stateOf(ctx).handover || {}).state;
          K.step = st === 'blocked_unregistered' ? 'unregistered' : 'printChoice';
          ctx.rerender(); break;
        }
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
              await run('kiosk_pin', { pin });
              K.pin = ''; K.error = '';
              K.step = 'face'; K.facePhase = 'guide';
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
              await run('kiosk_code', { code });
              K.code = ''; K.error = ''; K.step = 'qr'; // IA: code -> QR verification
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
.k-choice-thumb{position:absolute;right:48px;bottom:48px;width:100px;height:100px;background:transparent;border-radius:0;opacity:.3;filter:brightness(0) invert(1)}
.k-choice-img{max-width:100px;max-height:100px}
.k-stage .k-cta{width:952px;max-width:100%;height:124px;min-height:124px;font-size:40px;font-weight:500;border-radius:24px;box-shadow:0 2px 8px rgba(0,0,0,.15)}
.k-stage .k-cta-ghost{background:#fff;border:0;color:#8B95A1;box-shadow:0 2px 8px rgba(0,0,0,.15)}
.k-footer{padding:0 64px 100px;background:#fff;border-top:0}
.k-access-bar{gap:24px;background:#EFF8F5;border-radius:40px;padding:48px}
.k-stage .k-access-btn{flex:1;height:156px;min-height:156px;flex-direction:column;gap:12px;border:0;border-radius:24px;background:#fff;color:#8B95A1;box-shadow:0 2px 8px rgba(0,0,0,.15)}
.k-access-symbol{color:#4E5968;font-size:48px;line-height:1}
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
`;

// App shell calls module.render(root, ctx).
export const render = renderKiosk;
