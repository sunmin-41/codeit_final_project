'use client';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useLang } from './Lang';

const A = '/assets/';
const M = '/assets/fig/main/';
const C = '/assets/fig/card/';
const R = '/assets/fig/reading/';
const at = (x, y, w, h) => ({ left: x, top: y, width: w, height: h });
const KIOSK_H = 1920;
const LOWER_MAX = 360; // 화면 낮추기 최대 이동 폭
const LOWER_GAP = 24; // 아래 끝에 남길 여백

export default function KioskApp({ state, act }) {
  const { L, lang, setLang } = useLang();
  const [input, setInput] = useState('');
  const [access, setAccess] = useState({ larger: false, lower: false, voice: false });
  const [printed, setPrinted] = useState(false);
  const [reading, setReading] = useState(false);
  const [faceStep, setFaceStep] = useState(null); // 촬영 시작 후: align(2초) → turn(2초) → 판정
  const F = '/assets/fig/';
  const inner = useRef(null);
  const [shift, setShift] = useState(0);
  const a = state.auth; const call = state.staffCall;
  const step = call && call.status !== 'closed' ? 'staff' : a.status === 'none' ? 'main' : a.status === 'unregistered' ? 'unregistered' : a.status === 'failed' ? 'failed'
    : a.status === 'verified' ? (printed ? 'done' : 'print') : a.step === 'face' && faceStep ? `face-${faceStep}` : a.step === 'qr' && a.fromUnregistered ? 'qrguide' : a.step === 'card' ? (reading ? 'reading' : a.failure === 'card' ? 'unread' : 'card') : a.step;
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
      else { setFaceStep(null); await act('kiosk_face'); }
    }, 2000);
    return () => clearTimeout(t);
  }, [faceStep]);
  useEffect(() => { if (a.step !== 'face') setFaceStep(null); }, [a.step]);
  useEffect(() => { setInput(''); if (a.status === 'none') setPrinted(false); }, [a.step, a.status, a.attempts]);
  useEffect(() => {
    if (!access.voice || typeof speechSynthesis === 'undefined') return;
    speechSynthesis.cancel();
    const text = [...document.querySelectorAll('.k [data-speak]')].map((e) => e.textContent).join('。');
    const u = new SpeechSynthesisUtterance(text); u.lang = lang === 'ko' ? 'ko-KR' : 'ja-JP'; speechSynthesis.speak(u);
    return () => speechSynthesis.cancel();
  }, [step, lang, access.voice]);

  const Title = ({ children }) => <h1 className="kt k-title" style={at(64, 100, 952, 90)} data-speak>{children}</h1>;
  const Sub = ({ children, red }) => <p className={`kt k-sub ${red ? 'red' : ''}`} style={at(64, 230, 952, 144)} data-speak>{children}</p>;
  const Btn = ({ box, kind = 'green', onClick, children }) => <button className={`kbtn ${kind}`} style={at(...box)} onClick={onClick}>{children}</button>;
  const Img = ({ src, box }) => <img className="kimg" src={A + src} style={at(...box)} alt="" />;
  const acc = [['larger', L('文字を大きく', '글씨 크게')], ['lower', L('画面を下げる', '화면 낮추기')], ['voice', L('音声案内', '음성 안내')]];
  const accRow = <div className="kacc">{acc.map(([k, t]) => <button key={k} className={access[k] ? 'on' : ''} aria-pressed={access[k]} onClick={() => setAccess((v) => ({ ...v, [k]: !v[k] }))}><img src={`${A}acc-${k}.svg`} alt="" /><span>{t}</span></button>)}</div>;
  const helpAt = (top) => <div className="khelp" style={{ top }}><p>{L('お困りですか？', '문제가 있으신가요?')}</p><button onClick={() => act('staff_call')}>{L('職員を呼ぶ', '직원 호출')}</button>{accRow}</div>;
  const back = (onClick) => <button className="kback" aria-label="back" onClick={onClick}><img src={`${C}back.svg`} alt="" /></button>;
  const help = <div className="khelp"><p>{L('お困りですか？', '문제가 있으신가요?')}</p><button onClick={() => act('staff_call')}>{L('職員を呼ぶ', '직원 호출')}</button>{accRow}</div>;

  const Pad = ({ length, x, y, box, submit }) => (
    <>
      <div data-mask-tap data-mask>
        {Array.from({ length }, (_, i) => <div key={i} className={`kbox ${i < input.length ? 'done' : ''}`} style={at(x + i * box, y, 132, 166)}><span data-mask-text>{input[i] || ''}</span></div>)}
      </div>
      <div className="kpad" style={at(128, y + 206, 824, 510)} data-mask-tap>
        {['1', '2', '3', '4', '5', '6', '7', '8', '9', 'clear', '0', 'del'].map((d) => (
          <button key={d} aria-label={d} onClick={() => setInput((v) => (d === 'clear' ? '' : d === 'del' ? v.slice(0, -1) : (v + d).slice(0, length)))}>
            {d === 'clear' ? <small>{L('クリア', '전체 삭제')}</small> : d === 'del' ? <img src={`${A}key-del.svg`} alt="" /> : d}
          </button>
        ))}
      </div>
      <Btn box={[64, 1200, 952, 124]} kind={input.length === length ? 'green' : 'off'} onClick={() => input.length === length && submit(input)}>{L('確認', '확인')}</Btn>
    </>
  );

  const tagScreen = (title, sub) => (
      <div className="km kc">
        <div className="kc-head">
          <button className="kc-back" aria-label="back" onClick={() => act('kiosk_reset')}><img src={`${C}back.svg`} alt="" /></button>
          <h1 data-speak>{title}</h1>
          <p data-speak>{sub}</p>
        </div>
        <div className="kc-body">
          <button className={`kc-reader ${lang}`} aria-label="card" onClick={() => setReading(true)}><img src={`${C}reader-${lang}.png`} alt="" /></button>
          <div className="kc-help">
            <p>{L('お困りですか？', '문제가 있으신가요?')}</p>
            <button className="kc-staff" onClick={() => act('staff_call')}><span>{L('職員を呼ぶ', '직원 호출')}</span></button>
            <div className="km-acc">
              {acc.map(([k, t]) => <button key={k} aria-pressed={access[k]} onClick={() => setAccess((v) => ({ ...v, [k]: !v[k] }))}><img src={`${M}${k}.svg`} alt="" /><span>{t}</span></button>)}
            </div>
          </div>
        </div>
      </div>
  );
  const screens = {
    // Figma 4187:6652(JA) · 4187:5987(KO) 메인
    main: () => (
      <div className="km">
        <div className="km-top">
          <div className="km-header">
            <div className="km-brand"><img src={`${M}logo.png`} width="72" height="72" alt="" /><p>{L('アスク保育園', '아스쿠 보육원')}</p></div>
            <div className="km-actions">
              <button className="km-flag" aria-label="language" onClick={() => setLang(lang === 'ko' ? 'ja' : 'ko')}><img src={`${M}flag-${lang}.svg`} alt="" /></button>
              <button className="km-staff" onClick={() => act('staff_call')}><span>{L('職員を呼ぶ', '직원 호출')}</span></button>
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
            <button className="km-card dark" onClick={() => act('kiosk_start')}><span><b>{L('代理の方', '대리인')}</b><small>{L('本人確認をします', '간단한 인증을 진행해요')}</small></span><img src={`${M}agent.svg`} alt="" /></button>
            <button className="km-card dark" onClick={() => act('staff_call')}><span><b>{L('ご来園の方', '외부인')}</b><small>{L('受付をご案内します', '방문 접수를 도와드려요')}</small></span><img src={`${M}visitor.svg`} alt="" /></button>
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
    // Figma 4187:7948(JA) · 4187:7838(KO) 카드 인식 중
    reading: () => (
      <div className="km kc">
        <div className="kc-head">
          <h1 data-speak>{L('カードを確認しています', '카드를 확인하고 있어요')}</h1>
          <p data-speak>{L('しばらくお待ちください', '잠시만 기다려주세요')}</p>
        </div>
        <div className="kr-body">
          <img className={`kr-card ${lang}`} src={`${R}card-${lang}.png`} alt="" />
          <div className="kr-wait"><img src={`${R}spinner.svg`} alt="" /><p>{L('本人確認中…', '본인 확인 중...')}</p></div>
        </div>
      </div>
    ),
    // Figma 4187:7960(S128) 입력 · 4187:8009(S130) 틀림 — 카드 확인 중 화면 위 팝업
    pin: () => {
      const wrong = a.failure === 'pin';
      return (
        <>
          {screens.reading()}
          <div className="kdim" />
          <div className="kpin" role="dialog" data-mask-tap>
            <button className="kpin-close" aria-label="close" onClick={() => act('kiosk_pin_close')}><img src={`${F}pin/close.svg`} alt="" /></button>
            <div className="kpin-head">
              <h1 data-speak>{wrong ? L('暗証番号が正しくありません', '비밀번호가 올바르지 않아요') : L('暗証番号を入力してください', '비밀번호를 입력해주세요')}</h1>
              <p data-speak className={wrong ? 'red' : ''}>{wrong ? L(`もう一度入力してください（残り${5 - a.attempts}回）`, `다시 입력해주세요 (남은 횟수 ${5 - a.attempts}회)`) : L('カードを受け取るときに決めた4桁の番号です', '발급 시 설정한 비밀번호를 입력해 주세요')}</p>
            </div>
            <div className="kpin-boxes" data-mask>
              {[0, 1, 2, 3].map((i) => (i < input.length ? <img key={i} src={`${F}pin/box-filled.svg`} alt="" />
                : i === input.length ? <img key={i} src={`${F}pin/${wrong ? 'box-focus-error' : 'box-focus'}.svg`} alt="" /> : <i key={i} />))}
            </div>
            <div className="kpin-pad">
              {['1', '2', '3', '4', '5', '6', '7', '8', '9', 'clear', '0', 'del'].map((d) => (
                <button key={d} aria-label={d} onClick={() => setInput((v) => (d === 'clear' ? '' : d === 'del' ? v.slice(0, -1) : (v + d).slice(0, 4)))}>
                  {d === 'clear' ? <small>{L('クリア', '전체 삭제')}</small> : d === 'del' ? <img src={`${F}pin/del.svg`} alt="" /> : d}
                </button>
              ))}
            </div>
            <button className="kpin-ok" onClick={() => input.length === 4 && act('kiosk_pin', { pin: input })}>{L('確認', '확인')}</button>
          </div>
        </>
      );
    },
    face: () => (
      <>
        {back(() => act('kiosk_reset'))}
        <Title>{L('お顔を確認します', '얼굴을 확인할게요')}</Title>
        <Sub>{L('枠に合わせてお顔を撮影してください', '가이드에 맞춰 얼굴을 촬영해주세요')}</Sub>
        <Img src="face-guide.jpg" box={[64, 362, 952, 672]} />
        <p className="kt k-note" style={at(64, 1058, 952, 60)}>{L('マスクと帽子は外してください', '마스크와 모자는 벗어주세요')}</p>
        <Btn box={[64, 1142, 952, 124]} onClick={() => setFaceStep('align')}>{L('撮影をはじめる', '촬영 시작하기')}</Btn>
        {help}
      </>
    ),
    code: () => (
      <>
        <Title>{a.failure === 'code' ? L('認証コードを入力', '인증 번호가 틀렸어요') : L('認証コードを入力', '인증 번호를 입력해주세요')}</Title>
        <Sub red={a.failure === 'code'}>{a.failure === 'code' ? L(`もう一度入力してください（残り${5 - a.attempts}回）`, `다시 입력해주세요 (남은 횟수 ${5 - a.attempts}회)`) : L('初めてのご来園です。LINEに6桁の数字をお送りしました', '처음 오셨네요. 라인으로 6자리 숫자를 보내드렸어요')}</Sub>
        {Pad({ length: 6, x: 64, y: 420, box: 164, submit: (code) => act('kiosk_code', { code }) })}
        {help}
      </>
    ),
    qr: () => (
      <>
        <Title>{a.failure === 'qr' ? L('QRコードを読み取れませんでした', 'QR코드를 읽지 못했어요') : L('QRコードを読み取ります', 'QR코드를 스캔해주세요')}</Title>
        <Sub red={a.failure === 'qr'}>{a.failure === 'qr' ? L('もう一度かざしてください', '다시 한번 인식시켜주세요') : L('LINEに届いたQRコードを\n画面下の読み取り口にかざしてください', 'LINE으로 전송드린 QR 코드를\n기기 아래 스캐너에 인식시켜주세요')}</Sub>
        <button className="ktap" style={at(64, 434, 952, 666)} aria-label="qr" onClick={() => act('kiosk_qr')}><img src={`${A}qr-scan.png`} alt="" /></button>
        {help}
      </>
    ),
    print: () => (
      <>
        <Title>{L('QRコードを確認しました', 'QR 인증이 완료됐어요')}</Title>
        <Sub>{L('提出用の登降園証明書を印刷しますか？', '제출용 등·하원 서류를 출력할까요?')}</Sub>
        <Img src="print-choice.png" box={[244, 434, 591, 666]} />
        <Btn box={[64, 1200, 464, 124]} kind="mint" onClick={() => setPrinted(true)}>{L('印刷しない', '출력 안함')}</Btn>
        <Btn box={[552, 1200, 464, 124]} onClick={() => setPrinted(true)}>{L('印刷する', '출력하기')}</Btn>
        {help}
      </>
    ),
    done: () => (
      <>
        <Img src="done-check.png" box={[420, 100, 240, 240]} />
        <h1 className="kt k-title" style={at(64, 440, 952, 90)} data-speak>{L('すべての確認が完了しました', '모든 확인이 끝났어요')}</h1>
        <p className="kt k-sub" style={at(64, 570, 952, 72)} data-speak>{L('園内へお入りください', '안으로 입장해주세요')}</p>
        <div className="kstats" style={at(64, 742, 952, 265)}><div>{L('お迎え待ちの人数', '하원 대기 인원')}<b>3{L('人', '명')}</b></div><div>{L('予想待ち時間', '예상 대기 시간')}<b>{L('約5分', '약 5분')}</b></div></div>
        {state.handover.state !== 'arrived' && <p className="kt k-note" style={at(64, 1060, 952, 60)}>{state.handover.state === 'prep' ? L('先生がお子さんを連れて行きます', '선생님이 아이를 데리고 가요') : L('引き渡しが完了しました', '인계가 완료됐어요')}</p>}
      </>
    ),
    // Figma 4187:7192(S134) · 4187:7201(S136) 얼굴 촬영 중 — 2초씩 자동 진행
    'face-align': () => (
      <div className="kcam">
        <img className="kcam-photo front" src={`${F}face/photo-front.png`} alt="" />
        <div className="kcam-out"><img className="kcam-photo front" src={`${F}face/photo-front.png`} alt="" /></div>
        <div className="kcam-ring"><img className="v front" src={`${F}face/line-v-front.png`} alt="" /><img className="h" src={`${F}face/line-h.svg`} alt="" /></div>
        <svg className="kcam-dash" viewBox="0 0 844 844" aria-hidden="true"><circle cx="422" cy="422" r="414" /></svg>
        <p className="kcam-text" data-speak>{L('お顔の位置を\n枠に合わせてください', '얼굴 위치를\n가이드에 맞춰주세요')}</p>
      </div>
    ),
    'face-turn': () => (
      <div className="kcam">
        <img className="kcam-photo turn" src={`${F}face/photo-turn.png`} alt="" />
        <div className="kcam-out"><img className="kcam-photo turn" src={`${F}face/photo-turn.png`} alt="" /></div>
        <div className="kcam-ring"><img className="v turn" src={`${F}face/line-v-turn.png`} alt="" /><img className="h" src={`${F}face/line-h.svg`} alt="" /></div>
        <svg className="kcam-dash" viewBox="0 0 844 844" aria-hidden="true"><circle cx="422" cy="422" r="414" /></svg>
        <p className="kcam-text" data-speak>{L('お顔を少し\nだけ右に向けてください', '얼굴을 살짝\n오른쪽으로 돌려주세요')}</p>
      </div>
    ),
    // Figma 4187:7013(S150) 미등록에서 다시 시도 → QR로 본인 확인
    qrguide: () => (
      <>
        <Title>{L('お迎えの手続きを進めます', '하원을 진행할게요')}</Title>
        <Sub>{L('お送りしたQRコードで\nお迎えの方ご本人か確認します', '보내드린 QR 코드를 통해\n아이를 데리러 오신 분이 맞는지 확인해요')}</Sub>
        <Img src="qr-intro.png" box={[64, 434, 952, 666]} />
        <Btn box={[64, 1200, 952, 124]} onClick={() => act('kiosk_qr')}>{L('QRコードを読み取る', 'QR 코드 인식하기')}</Btn>
        {helpAt(1348)}
      </>
    ),
    failed: () => (
      <>
        <Title>{a.failure === 'face' ? L('お顔を確認できませんでした', '얼굴 인식에 실패했어요') : L('本人確認ができませんでした', '본인 확인에 실패했어요')}</Title>
        <Sub>{a.failure === 'face' ? L('カードの顔写真と一致しませんでした', '신분증 사진과 일치하지 않아요') : L('お子さんの引き渡しはできません。職員を呼んでください', '아이를 인계할 수 없어요. 직원을 불러주세요')}</Sub>
        <Img src="face-fail.png" box={[340, 506, 400, 400]} />
        {a.failure === 'face' ? <>
          <p className="kt k-note" style={at(64, 1056, 952, 120)} data-speak>{L('正面を向いてください\n帽子・マスク・サングラスを外してください', '정면을 바라봐주세요\n모자·마스크·선글라스를 벗어주세요')}</p>
          <Btn box={[64, 1200, 952, 124]} onClick={() => act('kiosk_face_retry')}>{L('もう一度試す', '다시 시도하기')}</Btn>
          {helpAt(1348)}
        </> : <Btn box={[64, 1200, 952, 124]} onClick={() => act('staff_call')}>{L('職員を呼ぶ', '직원 호출')}</Btn>}
      </>
    ),
    unregistered: () => (
      <>
        <Title>{L('登録が確認できません', '등록이 확인되지 않아요')}</Title>
        <Sub>{L('保護者アプリで本日の登降園の\n代理の方として登録されていません', '보호자 앱에 금일 등·하원\n대리인으로 등록되어 있지 않아요')}</Sub>
        <Img src="unregistered.png" box={[256, 434, 569, 666]} />
        <Btn box={[64, 1200, 464, 124]} kind="mint" onClick={() => act('kiosk_reset')}>{L('最初に戻る', '처음으로')}</Btn>
        <Btn box={[552, 1200, 464, 124]} onClick={() => act('kiosk_unreg_retry')}>{L('もう一度試す', '다시 시도하기')}</Btn>
        {helpAt(1348)}
      </>
    ),
    staff: () => (
      <>
        <Title>{L('職員を呼んでいます', '직원을 부르고 있어요')}</Title>
        <Sub>{call.message || L('その場でお待ちください', '그 자리에서 기다려 주세요')}</Sub>
        {help}
      </>
    ),
  };
  // 화면 낮추기: 지금 화면의 내용이 아래 끝에 닿지 않는 만큼만(최대 360px) 내린다. 버튼이 화면 밖으로 나가지 않게.
  // 화면·글씨 크기·언어가 바뀔 때마다 그 화면의 가장 아래 요소를 재서 다시 정한다.
  useLayoutEffect(() => {
    const el = inner.current;
    if (!access.lower || !el) { if (shift) setShift(0); return; }
    const box = el.getBoundingClientRect();
    const k = box.height / KIOSK_H || 1; // Stage 축소 비율
    let bottom = 0;
    for (const c of el.querySelectorAll('*')) {
      const r = c.getBoundingClientRect();
      if (r.width && r.height) bottom = Math.max(bottom, (r.bottom - box.top) / k);
    }
    const next = Math.max(0, Math.min(LOWER_MAX, Math.floor(KIOSK_H - LOWER_GAP - bottom)));
    if (next !== shift) setShift(next);
  });
  return (
    <div className={`k ${access.larger ? 'larger' : ''}`} data-screen={`k-${step}`}>
      <div ref={inner} className={`k-inner ${access.lower ? 'lowered' : ''}`} style={shift ? { transform: `translateY(${shift}px)` } : undefined}>{screens[step]()}</div>
    </div>
  );
}
