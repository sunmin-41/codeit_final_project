'use client';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useLang } from './Lang';
import { CODE_LIMIT_SEC, KIOSK_MSGS, CALL_TALK1_MS as TALK1_MS, CALL_TRANSFER_MS as TRANSFER_MS } from '../lib/domain';

const A = '/assets/';
const M = '/assets/fig/main/';
const C = '/assets/fig/card/';
const R = '/assets/fig/reading/';
const W = '/assets/fig/welcome/';
const CL = '/assets/fig/call/';
const FACE_STEP_MS = 3000; // 얼굴 촬영 정면·오른쪽 화면을 각각 보여주는 시간
const at = (x, y, w, h) => ({ left: x, top: y, width: w, height: h });
const KIOSK_H = 1920;
const LOWER_MAX = 360; // 화면 낮추기 최대 이동 폭
const LOWER_GAP = 24; // 아래 끝에 남길 여백

export default function KioskApp({ state, act }) {
  const { L, lang, setLang } = useLang();
  const [input, setInput] = useState('');
  const [access, setAccess] = useState({ larger: false, lower: false, voice: false });
  const [printed, setPrinted] = useState(null); // 인쇄 선택 뒤: 'printing'(S162, 3초) → 'done'(S164)
  const [reading, setReading] = useState(false);
  const [faceStep, setFaceStep] = useState(null); // 촬영 시작 후: align(3초) → turn(3초) → 판정
  const [qrOpen, setQrOpen] = useState(false); // S150 「QRコードを読み取る」 → S152
  const [qrPopup, setQrPopup] = useState(false); // S156 코드 직접 입력 팝업
  const [qrInput, setQrInput] = useState('');
  const [codeStart, setCodeStart] = useState(null); // 인증 코드를 보낸 시각(이 기기 기준)
  const [tick, setTick] = useState(0);
  const F = '/assets/fig/';
  const inner = useRef(null);
  const [shift, setShift] = useState(0);
  const [intro, setIntro] = useState(true); // 첫 화면(안내): 처음 켰을 때·처음으로 돌아왔을 때·「설명 보기」
  const [faceOk, setFaceOk] = useState(false); // 얼굴 촬영 성공 뒤 「반갑습니다」 2초
  const [ask, setAsk] = useState(false); // 「선생님과 통화를 연결할까요?」 팝업
  const [gone, setGone] = useState(null); // 「연결이 종료되었어요」를 닫은 통화 id
  const callSeen = useRef({}); // 이 기기에서 본 통화: id → { answered, ended } (이 기기 시계)
  const a = state.auth; const call = state.staffCall;
  const atStart = a.status === 'none' || !!a.flowDone;
  const wasStart = useRef(atStart);
  useEffect(() => { if (atStart && !wasStart.current) setIntro(true); wasStart.current = atStart; }, [atStart]);
  const callOpen = !!call && call.status !== 'closed';
  if (call) {
    const seen = callSeen.current[call.id] || (callOpen ? (callSeen.current[call.id] = {}) : null);
    if (seen && call.status === 'answered' && !seen.answered) seen.answered = Date.now();
    if (seen && call.status === 'closed' && !seen.ended) seen.ended = Date.now();
  }
  const seenCall = call && callSeen.current[call.id];
  const sinceAnswer = seenCall?.answered ? Date.now() - seenCall.answered : 0;
  // 6자리 인증 코드·QR 단계에서 부른 통화만 교무실 → 반 선생님으로 넘어간다. 신분증·비밀번호·얼굴 등은 교무실 통화로 끝난다.
  const transfers = !!call && ['code', 'qr'].includes(call.step);
  const callPhase = callOpen ? (call.status === 'waiting' ? 'wait' : !transfers || sinceAnswer < TALK1_MS ? 'talk1' : sinceAnswer < TALK1_MS + TRANSFER_MS ? 'transfer' : 'talk2')
    : seenCall && gone !== call.id ? 'ended' : ask ? 'ask' : null;
  const callStaff = () => setAsk(true);
  const step = atStart && intro ? 'intro' : faceOk && a.status === 'identifying' && a.step !== 'face' ? 'faceok' : a.status === 'none' ? 'main' : a.status === 'unregistered' ? 'unregistered' : a.status === 'failed' ? 'failed'
    : a.status === 'verified' ? (a.flowDone ? 'main' : printed === 'printing' ? 'printing' : printed ? 'done' : 'print') : a.step === 'face' && faceStep ? `face-${faceStep}` : a.step === 'qr' ? (a.qrRead ? 'qrread' : qrOpen ? 'qr' : 'qrguide') : a.step === 'code' && !a.codeSentAt ? 'codeintro' : a.step === 'card' ? (reading ? 'reading' : a.failure === 'card' ? 'unread' : 'card') : a.step;
  // 카드를 대면 '인식 중'을 3초 보여준 뒤 비밀번호로 넘어간다
  useEffect(() => {
    if (!reading) return undefined;
    const t = setTimeout(async () => {
      await act('kiosk_card'); // 실패 스위치가 켜져 있으면 서버가 '읽지 못함'으로 돌려준다
      setReading(false);
    }, 3000);
    return () => clearTimeout(t);
  }, [reading]);
  useEffect(() => {
    if (!faceStep) return undefined;
    const t = setTimeout(async () => {
      if (faceStep === 'align') setFaceStep('turn');
      // 판정이 끝날 때까지 '오른쪽' 화면을 유지한다 (그 사이 촬영 안내 화면이 다시 보이지 않게)
      else { setFaceOk(true); await act('kiosk_face'); setFaceStep(null); }
    }, FACE_STEP_MS);
    return () => clearTimeout(t);
  }, [faceStep]);
  useEffect(() => { if (a.step !== 'face') setFaceStep(null); }, [a.step]);
  useEffect(() => {
    if (step !== 'faceok') return undefined;
    const t = setTimeout(() => setFaceOk(false), 2000);
    return () => clearTimeout(t);
  }, [step === 'faceok']);
  useEffect(() => { if (a.status !== 'identifying') setFaceOk(false); }, [a.status]);
  // 통화: 응답 뒤 단계가 시간으로 넘어가고 통화 시간이 흐른다. 종료 화면은 10초 뒤 처음 화면으로.
  useEffect(() => {
    if (callPhase === 'ended') {
      const t = setTimeout(() => backToStart(), 10000);
      return () => clearTimeout(t);
    }
    if (!callOpen || call.status !== 'answered') return undefined;
    const t = setInterval(() => setTick((n) => n + 1), 500);
    return () => clearInterval(t);
  }, [callPhase, callOpen, call?.status]);
  useEffect(() => { setQrOpen(false); setQrPopup(false); setQrInput(''); }, [a.step, a.status]);
  useEffect(() => { if (a.failure === 'qrcode') setQrInput(''); }, [a.failure, a.attempts, state.auth]);
  // S154: 읽은 코드를 3초 보여 준 뒤 확인 완료
  useEffect(() => {
    if (!a.qrRead) return undefined;
    const t = setTimeout(() => act('kiosk_qr_done'), 3000);
    return () => clearTimeout(t);
  }, [a.qrRead]);
  // S162 인쇄 중 3초 → S164, S164는 10초 뒤(또는 「最初に戻る」) 처음 화면으로
  useEffect(() => {
    if (step !== 'printing' && step !== 'done') return undefined;
    const t = setTimeout(() => (step === 'printing' ? setPrinted('done') : act('kiosk_finish')), step === 'printing' ? 3000 : 10000);
    return () => clearTimeout(t);
  }, [step]);
  // 최초 인증 코드 남은 시간: 보낸 순간부터 실제로 줄어든다
  useEffect(() => { setCodeStart(a.codeSentAt ? Date.now() : null); }, [a.codeSentAt]);
  useEffect(() => {
    if (!codeStart) return undefined;
    const t = setInterval(() => setTick((n) => n + 1), 1000);
    return () => clearInterval(t);
  }, [codeStart]);
  useEffect(() => { setInput(''); if (a.status === 'none') setPrinted(null); }, [a.step, a.status, a.attempts]);
  useEffect(() => {
    if (!access.voice || typeof speechSynthesis === 'undefined') return;
    speechSynthesis.cancel();
    const text = [...document.querySelectorAll('.k [data-speak]')].map((e) => e.textContent).join('。');
    const u = new SpeechSynthesisUtterance(text); u.lang = lang === 'ko' ? 'ko-KR' : 'ja-JP'; speechSynthesis.speak(u);
    return () => speechSynthesis.cancel();
  }, [step, lang, access.voice]);

  const acc = [['larger', L('文字を大きく', '글씨 크게')], ['lower', L('画面を下げる', '화면 낮추기')], ['voice', L('音声案内', '음성 안내')]];
  const backToStart = () => { if (call) setGone(call.id); if (a.status === 'verified') { if (!a.flowDone) act('kiosk_finish'); } else act('kiosk_reset'); setIntro(true); };
  // ── 4538 공통 레이아웃: 위(제목) 64,100 / 아래 끝 y=1820 / 버튼 h124 / 도움 영역(배경 없음)
  const helpBlock = (
    <div className="kn-help">
      <p>{L('お困りですか？', '문제가 있으신가요?')}</p>
      <button className="kn-staff" onClick={callStaff}>{L('職員を呼ぶ', '직원 호출')}</button>
      <div className="kn-acc">{acc.map(([k, t]) => <button key={k} aria-pressed={access[k]} onClick={() => setAccess((v) => ({ ...v, [k]: !v[k] }))}><img src={`${M}${k}.svg`} alt="" /><span>{t}</span></button>)}</div>
    </div>
  );
  const backBtn = (onClick) => <button className="kn-back" aria-label="back" onClick={onClick}><img src={`${F}code/back.svg`} alt="" /></button>;
  const Head = ({ t, s, h, red, onBack }) => <div className="kn-head" style={h ? { '--h': `${h}px` } : undefined}>{onBack && backBtn(onBack)}<h1 data-speak>{t}</h1><p data-speak className={red ? 'red' : ''}>{s}</p></div>;
  const NBtn = ({ kind = 'green', onClick, children }) => <button className={`kn-btn ${kind}`} onClick={onClick}>{children}</button>;
  const page = ({ head, body, btns, help = true }) => (
    <div className="kn">
      <div className="kn-in kn-full">
        {head}
        <div className="kn-main">{body}{(btns || help) && <div className="kn-foot">{btns && <div className="kn-btns">{btns}</div>}{help && helpBlock}</div>}</div>
      </div>
    </div>
  );
  const Crop = ({ src, box, crop }) => <div className="kn-crop" style={{ width: box[0], height: box[1] }}><img src={src} alt="" style={{ left: crop[0], top: crop[1], width: crop[2], height: crop[3] }} /></div>;
  const keys = (max, set) => (
    <div className="kkeys" data-mask-tap>
      {['1', '2', '3', '4', '5', '6', '7', '8', '9', 'clear', '0', 'del'].map((d) => (
        <button key={d} aria-label={d} onClick={() => set((v) => (d === 'clear' ? '' : d === 'del' ? v.slice(0, -1) : (v + d).slice(0, max)))}>
          {d === 'clear' ? <small>{L('クリア', '전체 삭제')}</small> : d === 'del' ? <img src={`${F}kn/key-del.svg`} alt="" /> : d}
        </button>
      ))}
    </div>
  );
  const QR_CROP = ['7.3%', '-17.81%', '85.45%', '122.15%'];

  // Figma 4538:55923(대기) · 55962(읽음) · 55939(코드 직접 입력 팝업) — JA 55868 · 55907 · 55884
  const qrScreen = (code) => (
    <>
      <div className="kn">
        <div className="kn-in">
          <Head h={274} onBack={() => !code && setQrOpen(false)} t={L('QRコードを読み取ります', 'QR코드를 스캔해주세요')} s={L('LINEに届いたQRコードを\n画面下の読み取り口にかざしてください', 'LINE으로 전송드린 QR 코드를\n기기 아래 스캐너에 인식시켜주세요')} />
          <div className="kn-col">
            <button className="kn-crop ktap" style={{ width: 952, height: 666 }} aria-label="qr" onClick={() => !code && !qrPopup && act('kiosk_qr')}><img src={`${F}qr/scan-popup.png`} alt="" style={{ left: QR_CROP[0], top: QR_CROP[1], width: QR_CROP[2], height: QR_CROP[3] }} /></button>
            {!qrPopup && <div className="kn-hint"><b data-speak>{L('うまく読み取れませんか？', '인식이 잘 안되시나요?')}</b><p data-speak>{L('スマホの画面の明るさを最大にして、\nQRコードをもう少し近づけてください', '휴대폰 화면의 밝기를 최대로 올리고,\nQR을 조금 더 가까이 비춰보세요.')}</p></div>}
          </div>
          <div className="kn-col" style={qrPopup ? { marginTop: 100 } : undefined}>
            <div className="kqr-field"><span>{L('コード', '코드')}</span><b>{code || '-'}</b></div>
            <button className="kqr-direct" onClick={() => !code && setQrPopup(true)}>{L('コードを直接入力する', '코드 직접 입력하기')}</button>
          </div>
        </div>
      </div>
      {qrPopup && <>
        <div className="kdim" />
        <div className="kpop" style={{ top: 316, height: 1288 }} role="dialog">
          <button className="kpin-close" aria-label="close" onClick={() => { setQrPopup(false); setQrInput(''); }}><img src={`${F}qr/close.svg`} alt="" /></button>
          <div className="kpop-in">
            <div className="kpop-head"><h1 data-speak>{L('コードを入力してください', '코드를 입력해주세요')}</h1><p data-speak>{L('QRコードの下に表示されている\n番号を入力してください', 'QR코드 아래에 나와있는\n일련번호를 입력해주세요')}</p></div>
            <div className="kseg" data-mask-tap data-mask>
              {[0, 1, 2, 3].flatMap((g) => {
                const part = qrInput.slice(g * 4, g * 4 + 4);
                const on = qrInput.length >= g * 4 && (part || g * 4 === qrInput.length);
                return [...(g ? [<em key={`d${g}`}>-</em>] : []), <b key={g} className={on ? 'on' : ''} data-mask-text>{part}</b>];
              })}
            </div>
            {keys(16, setQrInput)}
            <button className="kpop-ok" onClick={() => qrInput.length === 16 && act('kiosk_qr', { qr: qrInput })}>{L('確認', '확인')}</button>
          </div>
        </div>
      </>}
    </>
  );

  // Figma 4538:55739(태그) · 56174(읽기 실패) — JA 57687 · 57756
  const tagScreen = (title, sub) => page({
    head: <Head h={346} onBack={() => act('kiosk_reset')} t={title} s={sub} />,
    body: <button className={`kc-reader ${lang}`} aria-label="card" onClick={() => setReading(true)}><img src={`${C}reader-${lang}.png`} alt="" /></button>,
  });
  const mmss = (ms) => { const t = Math.max(0, Math.floor(ms / 1000)); return `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`; };
  const callCtl = <div className="klive-ctl"><button type="button" aria-label="volume down"><img src={`${CL}vol-down.svg`} alt="" /></button><button type="button" className="hang" aria-label="hang up" onClick={() => act('staff_hangup')}><img src={`${CL}hangup.svg`} alt="" /></button><button type="button" aria-label="volume up"><img src={`${CL}vol-up.svg`} alt="" /></button></div>;
  const avatar = (kind) => <div className={`kav ${kind}`}>{kind !== 'end' && <img className="r1" src={`${CL}${kind === 'talk' ? 'talk' : 'wait'}-ring1.svg`} alt="" />}<img className="r2" src={`${CL}${kind === 'talk' ? 'talk' : 'wait'}-ring2.svg`} alt="" /><i><img src={`${CL}${kind === 'talk' ? 'talk' : 'wait'}-icon.svg`} alt="" /></i></div>;
  const msgPair = call?.message && KIOSK_MSGS.find((m) => m[0] === call.message);
  // 미션 4(미등록 대리인): 반 선생님이 보내는 말은 정해져 있다
  const A4_MSG = ['先に保護者の方に連絡して、代理人登録を進めてください。', '먼저 보호자 분께 연락해서 대리인 등록을 진행해주세요.'];
  const bubbleMsg = state.task === 'A4' ? L(...A4_MSG) : msgPair ? L(msgPair[0], msgPair[1]) : call?.message;
  const callCard = () => {
    if (callPhase === 'ask') return (
      <div className="kcall ask" role="dialog">
        <div className="kask">
          <div className="kask-top"><span className="kask-icon"><img src={`${CL}help.svg`} alt="" /></span><b data-speak>{L('先生に電話をおつなぎしますか？', '선생님과 통화를 연결할까요?')}</b><p data-speak>{L('お困りのことを先生にお伝えください', '겪고 계신 문제 상황을 선생님께 말씀해주세요')}</p></div>
          <div className="kask-box">
            <div><b>{L('代理の登録がまだの方ですか？', '등록되지 않은 대리인이신가요?')}</b><p>{L('お迎えには保護者の事前承認が必要です\nまず保護者の方にご連絡ください', '출입에는 보호자의 사전 승인이 필요해요\n보호자분께 먼저 연락해 주세요')}</p></div>
            <div className="kask-flow">
              <div><i><img src={`${CL}i-call.svg`} alt="" /></i><span>{L('保護者に連絡', '보호자에게 연락')}</span></div><img src={`${CL}chev.svg`} alt="" />
              <div><i><img src={`${CL}i-confirm.svg`} alt="" /></i><span>{L('代理の登録', '대리인 등록')}</span></div><img src={`${CL}chev.svg`} alt="" />
              <div><i><img src={`${CL}i-qr.svg`} alt="" /></i><span>{L('QRで再認証', 'QR 재인증')}</span></div>
            </div>
          </div>
          <div className="kask-btns"><button type="button" onClick={() => { setAsk(false); act('staff_call'); }}>{L('電話をかける', '통화하기')}</button><button type="button" className="text" onClick={() => setAsk(false)}>{L('キャンセル', '취소')}</button></div>
        </div>
        <img className="kask-frog" src={`${CL}frog-surprise.png`} alt="" />
      </div>
    );
    const ended = callPhase === 'ended';
    const talkMs = seenCall?.answered ? (ended ? seenCall.ended : Date.now()) - seenCall.answered : 0;
    return (
      <div className="kcall live" role="dialog">
        <img className="bg" src={`${CL}bg.png`} alt="" />
        <div className="klive">
          <div className="klive-top">
            {callPhase === 'wait' && <><div className="klive-title"><b data-speak>{L('職員室につないでいます…', '교무실과 통화 연결 중...')}</b><p data-speak>{L('少々お待ちください', '잠시만 기다려주세요')}</p></div>{avatar('wait')}</>}
            {(callPhase === 'talk1' || callPhase === 'talk2') && <><div className="klive-title"><b data-speak>{L('通話中', '통화 중')}</b><p>{mmss(talkMs)}</p></div><div className="klive-who">{avatar('talk')}<b data-speak>{callPhase === 'talk1' ? L('職員室', '교무실') : L('伊藤先生', '이토 선생님')}</b></div></>}
            {callPhase === 'transfer' && <><div className="klive-title"><b data-speak>{L('担任の先生につないでいます', '반 선생님께 연결 중이에요')}</b><p data-speak>{L('業務の都合上、お待たせする場合があります', '업무 상황 상 조금 걸릴 수 있어요')}</p></div><div className="klive-frog"><img src={`${CL}frog-phone.png`} alt="" /><div className="klive-dots"><img src={`${CL}dot.svg`} alt="" /><img className="on" src={`${CL}dot-on.svg`} alt="" /><img src={`${CL}dot.svg`} alt="" /></div></div></>}
            {ended && <><div className="klive-title"><b data-speak>{L('通話が終了しました', '연결이 종료되었어요')}</b><p>{L(`通話時間 ${mmss(talkMs)}`, `통화 시간 ${mmss(talkMs)}`)}</p></div>{avatar('end')}</>}
          </div>
          {ended
            ? <div className="kend-btns"><button type="button" onClick={() => { act('kiosk_call_close'); setGone(call.id); }}>{L('前の画面に戻る', '이전 화면으로')}</button><button type="button" className="text" onClick={async () => { await act('kiosk_call_close'); backToStart(); }}>{L('最初に戻る', '처음으로')}</button><p>{L('10秒後に最初の画面に戻ります', '10초 뒤 처음 화면으로 돌아가요')}</p></div>
            : callCtl}
        </div>
        {callPhase === 'talk2' && bubbleMsg && <div className="kbubble"><img src={`${CL}arrow.svg`} alt="" /><div><small>{L('先生からのメッセージ', '선생님이 보낸 메시지')}</small><p data-speak>{bubbleMsg}</p></div></div>}
      </div>
    );
  };
  const screens = {
    // Figma 4187:6652(JA) · 4187:5987(KO) 메인
    // Figma 4538:55188(KO) · 4538:55439(JA) 첫 화면(안내) — 아무 곳이나 누르면 메인
    intro: () => (
      <button type="button" className="kw" onClick={() => setIntro(false)}>
        <div className="kw-in">
          <div className="kw-head"><h1 data-speak>{L('アスク保育園へ\nようこそ', '아스쿠 보육원에\n오신 것을 환영합니다')}</h1><span className="kw-mascot"><img src={`${W}mascot.png`} alt="" /></span></div>
          <div className="kw-steps">
            {[[L('本人確認', '본인 인증'), L('身分証の写真とお顔を照合し\nご本人か確認します', '신분증 사진과 얼굴을 대조해\n본인임을 확인해요')],
              [L('代理登録の確認', '대리인 등록 인증'), L('はじめてのご利用時のみ\n保護者の方が登録した\n代理の方か確認します', '첫 방문일 경우에만\n보호자가 등록한 대리인인지 확인해요')],
              [L('登降園の確認', '등하원 인증'), L('QRコードで、本日の登降園が\n許可されているか確認します', 'QR 코드를 확인하여\n오늘의 대리 등하원 여부를 확인해요')]].map(([t, d], i) => (
              <div key={t} className="kw-step"><div><b data-speak>{t}</b><p data-speak>{d}</p></div><img src={`${W}dev${i + 1}.png`} alt="" /></div>
            ))}
          </div>
          <p className="kw-touch" data-speak>{L('画面のどこかにタッチしてください', '화면 아무 곳이나 터치해 주세요')}</p>
        </div>
      </button>
    ),
    // Figma 4538:55139(KO) · 4538:55690(JA) 메인
    main: () => (
      <div className="km kmain">
        <div className="km-top">
          <div className="km-header">
            <div className="km-brand"><img src={`${M}logo.png`} width="72" height="72" alt="" /><p>{L('アスク保育園', '아스쿠 보육원')}</p></div>
            <div className="km-actions">
              <button className="km-sec" onClick={callStaff}><span>{L('職員を呼ぶ', '직원 호출')}</span></button>
              <button className="km-sec" onClick={() => setIntro(true)}><span>{L('説明を見る', '설명 보기')}</span></button>
              <button className="km-flag" aria-label="language" onClick={() => setLang(lang === 'ko' ? 'ja' : 'ko')}><img src={`${M}flag-${lang}.svg`} alt="" /></button>
            </div>
          </div>
          <div className="km-intro">
            <div className="km-banner"><img src={`${M}banner.png`} alt="" /></div>
            <div className="km-titles"><h1 data-speak>{L('本日はどのようなご用件ですか？', '어떻게 오셨나요?')}</h1><p data-speak>{L('該当するものをタッチしてください', '방문하신 목적을 골라주세요')}</p></div>
          </div>
        </div>
        <div className="km-cards">
          <button className="km-card"><span><b>{L('保護者の方', '보호자')}</b><small>{L('QRコードですぐに入れます', 'QR 코드로 바로 입장해요')}</small></span><img src={`${M}guardian.svg`} alt="" /></button>
          <div className="km-pair">
            <button className="km-card orange" onClick={() => act('kiosk_start')}><span><b>{L('代理の方', '대리인')}</b><small>{L('本人確認をします', '간단한 인증을 진행해요')}</small></span><img src={`${M}agent.svg`} alt="" /></button>
            <button className="km-card gray" onClick={callStaff}><span><b>{L('ご来園の方', '외부인')}</b><small>{L('受付をご案内します', '방문 접수를 도와드려요')}</small></span><img src={`${M}visitor.svg`} alt="" /></button>
          </div>
          <div className="km-acc">
            {acc.map(([k, t]) => <button key={k} aria-pressed={access[k]} onClick={() => setAccess((v) => ({ ...v, [k]: !v[k] }))}><img src={`${M}${k}.svg`} alt="" /><span>{t}</span></button>)}
          </div>
        </div>
      </div>
    ),
    // Figma 4187:8058(JA) · 4187:6703(KO) 신분증 태그
    card: () => tagScreen(L('身分証をかざしてください', '신분증을 태그해주세요'), L('本人確認のため\nマイナンバーカードか\n運転免許証が必要です', '본인 확인을 위해\n마이넘버카드나 운전면허증이 필요해요')),
    // Figma 4187:8127(JA) · 4187:7210(KO) 카드 읽기 실패 (A3)
    unread: () => tagScreen(L('カードを読み取れません', '카드를 읽지 못했어요'), L('次の画面が表示されるまで\nカードを離さないでください', '다음 화면이 나올 때까지\n카드를 리더기에 계속 태그해주세요')),
    // Figma 4538:57587(KO) · 57637(JA) 카드 인식 중
    reading: () => (
      <div className="kn">
        <div className="kn-in">
          <Head h={346} t={L('カードを確認しています', '카드를 확인하고 있어요')} s={L('しばらくお待ちください', '잠시만 기다려주세요')} />
          <div className="kr-body">
            <img className={`kr-card ${lang}`} src={`${R}card-${lang}.png`} alt="" />
            <div className="kr-wait"><img src={`${R}spinner.svg`} alt="" /><p>{L('本人確認中…', '본인 확인 중...')}</p></div>
          </div>
        </div>
      </div>
    ),
    // Figma 4538:57597(KO) · 57647(JA) 비밀번호 입력 · 57617 · 57667 — 카드 확인 중 화면 위 팝업
    pin: () => {
      const wrong = a.failure === 'pin';
      return (
        <>
          {screens.reading()}
          <div className="kdim" />
          <div className="kpop" style={{ top: 295, height: 1330 }} role="dialog" data-mask-tap>
            <button className="kpin-close" aria-label="close" onClick={() => act('kiosk_pin_close')}><img src={`${F}pin/close.svg`} alt="" /></button>
            <div className="kpop-in">
              <div className="kpop-head">
                <h1 data-speak>{wrong ? L('暗証番号が正しくありません', '비밀번호가 올바르지 않아요') : L('暗証番号を入力してください', '비밀번호를 입력해주세요')}</h1>
                <p data-speak className={wrong ? 'red' : ''}>{wrong ? L(`もう一度入力してください（残り${5 - a.attempts}回）`, `다시 입력해주세요 (남은 횟수 ${5 - a.attempts}회)`) : L('カードを受け取るときに決めた4桁の番号です', '발급 시 설정한 비밀번호를 입력해주세요')}</p>
              </div>
              <div className="kpop-boxes" data-mask>
                {[0, 1, 2, 3].map((i) => (i < input.length ? <img key={i} src={`${F}pin/box-filled.svg`} alt="" />
                  : i === input.length ? <img key={i} src={`${F}pin/${wrong ? 'box-focus-error' : 'box-focus'}.svg`} alt="" /> : <i key={i} />))}
              </div>
              {keys(4, setInput)}
              <button className="kpop-ok" onClick={() => input.length === 4 && act('kiosk_pin', { pin: input })}>{L('確認', '확인')}</button>
            </div>
          </div>
        </>
      );
    },
    // Figma 4538:55767(KO) · 57715(JA) 얼굴 촬영 안내
    face: () => (
      <div className="kn">
        <div className="kn-in kn-full kn-split">
          <div className="kn-col60">
            <Head h={202} onBack={() => act('kiosk_reset')} t={L('お顔を確認します', '얼굴을 확인할게요')} s={L('枠に合わせてお顔を撮影してください', '가이드에 맞춰 얼굴을 촬영해주세요')} />
            <div className="kn-col">
              <img className="kn-face" src={`${A}face-guide.jpg`} alt="" />
              {/* 촬영 화면 사진을 미리 불러 둔다 (늦게 떠서 짧게 보이지 않게) */}
              <link rel="preload" as="image" href={`${F}face/photo-front.png`} /><link rel="preload" as="image" href={`${F}face/photo-turn.png`} />
              <p className="kn-note" data-speak>{L('マスクと帽子は外してください', '마스크와 모자는 벗어주세요')}</p>
              <NBtn onClick={() => setFaceStep('align')}>{L('撮影をはじめる', '촬영 시작하기')}</NBtn>
            </div>
          </div>
          {helpBlock}
        </div>
      </div>
    ),
    // Figma 4538:55808(KO) · 57556(JA) 처음 온 대리인 안내
    codeintro: () => page({
      head: <Head h={274} t={L('はじめてのご来園ですね', '처음 오셨네요')} s={L('安全な登降園のため\n登録済みの代理の方か確認します', '안전한 등하원을 위해\n등록된 대리인인지 확인할게요')} />,
      body: <div className="kn-col">
        {lang === 'ko' ? <Crop src={`${F}code/first-visit-ko.png`} box={[952, 522]} crop={['0.21%', '-38.93%', '94.83%', '173.15%']} />
          : <Crop src={`${F}code/first-visit.png`} box={[952, 522]} crop={['3.49%', '-37.46%', '93.99%', '171.38%']} />}
        <p className="kn-note" data-speak>{L('保護者アプリに登録された番号\n090-****-6789に認証コードを送信します', '보호자 앱에 등록된 번호\n090-****-6789로 인증 코드를 보낼게요')}</p>
      </div>,
      btns: <NBtn onClick={() => act('kiosk_code_send')}>{L('認証コードを送信', '인증 코드 전송')}</NBtn>,
    }),
    // Figma 4538:56286(입력) · 56507(틀림) · 57060(시간 초과) — JA 56202 · 56230 · 56564
    code: () => {
      const left = codeStart ? Math.max(0, CODE_LIMIT_SEC - Math.floor((Date.now() - codeStart) / 1000)) : CODE_LIMIT_SEC;
      const expired = a.failure === 'expired' || left === 0 || !!state.faults?.codeTimeout;
      const shown = expired ? 0 : left;
      const mmss = `${String(Math.floor(shown / 60)).padStart(2, '0')}:${String(shown % 60).padStart(2, '0')}`;
      const full = input.length === 6;
      const wrong = a.failure === 'code';
      return (
        <div className="kn">
          <div className="kn-in kn-full kn-split">
            <div className="kver">
              <div className="kn-head" style={{ '--h': 'auto' }}>
                <h1 data-speak>{expired ? L('入力時間が過ぎました', '입력 시간이 지났어요') : wrong ? L('認証コードを入力', '인증번호가 틀렸어요') : L('認証コードを入力', '인증 번호를 입력해주세요')}</h1>
                <p data-speak className={expired || wrong ? 'red' : ''}>
                  {expired ? L('「再送信」で新しいコードを受け取れます', '재전송 버튼을 눌러 새 번호를 받아주세요')
                    : wrong ? L(`もう一度入力してください（残り${5 - a.attempts}回）`, `다시 입력해주세요 (남은 횟수 ${5 - a.attempts}회)`)
                    : L('LINEに6桁の数字をお送りしました', 'LINE으로 6자리 숫자를 전송했어요')}
                </p>
              </div>
              <div className="kver-in">
                <p className="kver-timer">{L(`残り時間 ${mmss}`, `남은 시간 ${mmss}`)}</p>
                <div className={`kver-pad ${expired ? 'off' : ''}`}>
                  <div className="kcode6" data-mask-tap data-mask>
                    {Array.from({ length: 6 }, (_, i) => i < input.length ? <span key={i} data-mask-text>{input[i]}</span>
                      : i === input.length ? <img key={i} src={`${F}kn/code-focus.svg`} alt="" /> : <i key={i} />)}
                  </div>
                  {keys(6, setInput)}
                </div>
              </div>
            </div>
            <div className="kn-foot">
              <div className="kn-btns">
                <NBtn kind={expired ? 'green' : 'mint'} onClick={() => act('kiosk_code_send')}>{L('再送信', '재전송')}</NBtn>
                <NBtn kind={expired ? 'off' : 'green'} onClick={() => !expired && full && act('kiosk_code', { code: input })}>{L('確認', '확인')}</NBtn>
              </div>
              {helpBlock}
            </div>
          </div>
        </div>
      );
    },
    qr: () => qrScreen(''),
    qrread: () => qrScreen(a.qrRead),
    // Figma 4538:56379(인쇄 선택) · 56411(인쇄 중) · 56039(완료) — JA 56443 · 56475 · 56019
    print: () => page({
      head: <Head h={274} t={L('QRコードを確認しました', 'QR 인증이 완료됐어요')} s={L('提出用の登降園証明書を印刷しますか？', '제출용 등·하원 서류를 출력할까요?')} />,
      body: <img className="kn-pic" src={`${F}print/choice.png`} style={{ width: 591 }} alt="" />,
      btns: <><NBtn kind="mint" onClick={() => setPrinted('done')}>{L('印刷しない', '출력 안함')}</NBtn><NBtn onClick={() => setPrinted('printing')}>{L('印刷する', '출력하기')}</NBtn></>,
    }),
    printing: () => page({
      head: <Head h={274} t={L('印刷中です…', '출력중입니다...')} s={L('しばらくお待ちください\n下の取り出し口から証明書をお取りください', '잠시만 기다려 주세요\n키오스크 아래 출력구에서 서류를 꺼내주세요')} />,
      body: <img className="kn-pic" src={`${F}print/printing.png`} style={{ width: 666 }} alt="" />,
      btns: <div className="kn-btn green kdots"><img src={`${F}print/dots.svg`} alt="" /></div>,
    }),
    done: () => (
      <div className="kn">
        <div className="kn-in kdone">
          <img className="kdone-check" src={`${F}print/check.svg`} alt="" />
          <div className="kn-head" style={{ '--h': 'auto' }}><h1 data-speak>{L('すべての確認が完了しました', '모든 확인이 끝났어요')}</h1><p data-speak>{L('園内へお入りください', '안으로 입장해주세요')}</p></div>
          <div className="kdone-stats"><div><p>{L('お迎え待ちの人数', '하원 대기 인원')}</p><b>3{L('人', '명')}</b></div><i /><div><p>{L('予想待ち時間', '예상 대기 시간')}</p><b>{L('約5分', '약 5분')}</b></div></div>
          <div className="kn-col"><NBtn onClick={() => act('kiosk_finish')}>{L('最初に戻る', '처음으로')}</NBtn><p className="kn-note" data-speak>{L('10秒後に最初の画面に戻ります', '10초 뒤 처음 화면으로 돌아가요')}</p></div>
        </div>
      </div>
    ),
    'face-align': () => (
      <div className="kcam">
        <img className="kcam-photo front" src={`${F}face/photo-front.png`} alt="" />
        <div className="kcam-out"><img className="kcam-photo front" src={`${F}face/photo-front.png`} alt="" /></div>
        <div className="kcam-ring"><img className="v front" src={`${F}face/line-v-front.png`} alt="" /><img className="h" src={`${F}face/line-h.svg`} alt="" /></div>
        <svg className="kcam-dash" viewBox="0 0 844 844" aria-hidden="true"><circle cx="422" cy="422" r="414" /></svg>
        <p className="kcam-text" data-speak>{L('お顔の位置を\n枠に合わせてください', '얼굴 위치를\n프레임에 맞춰주세요')}</p>
      </div>
    ),
    'face-turn': () => (
      <div className="kcam">
        <img className="kcam-photo turn" src={`${F}face/photo-turn.png`} alt="" />
        <div className="kcam-out"><img className="kcam-photo turn" src={`${F}face/photo-turn.png`} alt="" /></div>
        <div className="kcam-ring"><img className="v turn" src={`${F}face/line-v-turn.png`} alt="" /><img className="h" src={`${F}face/line-h.svg`} alt="" /></div>
        <svg className="kcam-dash" viewBox="0 0 844 844" aria-hidden="true"><circle cx="422" cy="422" r="414" /></svg>
        <p className="kcam-text" data-speak>{L('お顔を少し\nだけ右に向けてください', '고개를 오른쪽으로\n살짝 돌려주세요')}</p>
      </div>
    ),
    // Figma 4538:55839(KO) · 55978(JA) QR 본인 확인 안내 (얼굴·인증 코드 다음, 미등록에서 다시 시도)
    qrguide: () => page({
      head: <Head h={274} t={L('お迎えの手続きを進めます', '하원을 진행할게요')} s={L('お送りしたQRコードで\nお迎えの方ご本人か確認します', '보내드린 QR 코드를 통해\n아이를 데리러 오신 분이 맞는지 확인해요')} />,
      body: <Crop src={`${F}qr/scan-popup.png`} box={[952, 666]} crop={QR_CROP} />,
      btns: <NBtn onClick={() => setQrOpen(true)}>{L('QRコードを読み取る', 'QR 스캔하기')}</NBtn>,
    }),
    // Figma 4538:56105(KO) · 56071(JA) 얼굴 인식 실패
    failed: () => (a.failure === 'face' ? page({
      head: <Head h={346} t={L('お顔を確認できませんでした', '얼굴 인식에 실패했어요')} s={L('カードの顔写真と一致しませんでした', '신분증에 등록된 사진과 일치하지 않아요')} />,
      body: <div className="kn-col"><img className="kn-icon" src={`${F}kn/fail.svg`} alt="" /><p className="kn-note" data-speak>{L('正面を向いてください\n帽子・マスク・サングラスを外してください', '화면을 정면으로 바라봐 주세요\n모자, 마스크, 선글라스를 벗어주세요')}</p></div>,
      btns: <NBtn onClick={() => act('kiosk_face_retry')}>{L('もう一度試す', '다시 시도하기')}</NBtn>,
    }) : page({
      head: <Head h={346} t={L('本人確認ができませんでした', '본인 확인에 실패했어요')} s={L('お子さんの引き渡しはできません。職員を呼んでください', '아이를 인계할 수 없어요. 직원을 불러주세요')} />,
      body: <img className="kn-icon" src={`${F}kn/fail.svg`} alt="" />,
      btns: <NBtn onClick={callStaff}>{L('職員を呼ぶ', '직원 호출')}</NBtn>,
      help: false,
    })),
    // Figma 4538:56347(KO) · 56315(JA) 대리인 미등록
    unregistered: () => page({
      head: <Head h={274} t={L('登録が確認できません', '등록이 확인되지 않아요')} s={L('保護者アプリで本日の登降園の\n代理の方として登録されていません', '보호자 앱에 금일 등·하원\n대리인으로 등록되어 있지 않아요')} />,
      body: <img className="kn-pic" src={`${A}unregistered.png`} style={{ width: 569 }} alt="" />,
      btns: <><NBtn kind="mint" onClick={() => act('kiosk_reset')}>{L('最初に戻る', '처음으로')}</NBtn><NBtn onClick={() => act('kiosk_unreg_retry')}>{L('もう一度試す', '다시 시도하기')}</NBtn></>,
    }),
    // Figma 4538:56007(KO) · 4538:56059(JA) 얼굴 인증 성공 — 2초 뒤 다음 단계
    faceok: () => (
      <div className="kn">
        <div className="kn-in">
          <div className="kn-head"><h1 data-speak>{L('志保さん、こんにちは', '시호님, 반갑습니다')}</h1><p data-speak>{L('本人確認が完了しました', '본인 인증이 끝났어요')}</p></div>
          <div className="kn-body" style={{ height: 1092 }}>
            <img className="kn-icon" src={`${F}kn/ok.svg`} alt="" />
            <div className="kn-wait"><img src={`${F}kn/spin.png`} alt="" /><p data-speak>{L('まもなく次の手順に進みます', '잠시 후 다음 단계로 넘어가요')}</p></div>
          </div>
        </div>
      </div>
    ),
  };
  // 화면 낮추기: 지금 화면의 내용이 아래 끝에 닿지 않는 만큼만(최대 360px) 내린다. 버튼이 화면 밖으로 나가지 않게.
  // 화면·글씨 크기·언어가 바뀔 때마다 그 화면의 가장 아래 요소를 재서 다시 정한다.
  useLayoutEffect(() => {
    const el = inner.current;
    // 카메라 촬영 화면은 사진이 화면 전체를 채우고 안내도 맨 아래에 있어 내리지 않는다
    if (!access.lower || !el || step.startsWith('face-')) { if (shift) setShift(0); return; }
    const box = el.getBoundingClientRect();
    const k = box.height / KIOSK_H || 1; // Stage 축소 비율
    let bottom = 0;
    for (const c of el.querySelectorAll('*')) {
      const r = c.getBoundingClientRect();
      // 화면 전체를 덮는 배경 층(.kn 등)은 내용이 아니므로 빼고 잰다
      if (r.top - box.top <= 1 && r.height >= box.height - 1) continue;
      if (r.width && r.height) bottom = Math.max(bottom, (r.bottom - box.top) / k);
    }
    const next = Math.max(0, Math.min(LOWER_MAX, Math.floor(KIOSK_H - LOWER_GAP - bottom)));
    if (next !== shift) setShift(next);
  });
  return (
    <div className={`k ${access.larger ? 'larger' : ''}`} data-screen={callPhase ? `k-call-${callPhase}` : `k-${step}`}>
      <div ref={inner} className={`k-inner ${access.lower ? 'lowered' : ''}`} style={shift ? { transform: `translateY(${shift}px)` } : undefined}>{screens[step]()}</div>
      {callPhase && <><div className="kcall-dim" />{callCard()}</>}
    </div>
  );
}
