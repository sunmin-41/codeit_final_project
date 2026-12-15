'use client';
import { useEffect, useState } from 'react';
import { useLang } from './Lang';

const A = '/assets/';
const at = (x, y, w, h) => ({ left: x, top: y, width: w, height: h });

export default function KioskApp({ state, act }) {
  const { L, lang, setLang } = useLang();
  const [input, setInput] = useState('');
  const [access, setAccess] = useState({ larger: false, lower: false, voice: false });
  const [printed, setPrinted] = useState(false);
  const a = state.auth; const call = state.staffCall;
  const step = call && call.status !== 'closed' ? 'staff' : a.status === 'none' ? 'main' : a.status === 'unregistered' ? 'unregistered' : a.status === 'failed' ? 'failed'
    : a.status === 'verified' ? (printed ? 'done' : 'print') : a.step;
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

  const screens = {
    main: () => (
      <>
        <img className="kimg" src={`${A}logo.png`} style={at(78, 134, 66, 66)} alt="" />
        <b className="kname" style={at(156, 132, 440, 72)}>{L('アスク保育園', '아스쿠 보육원')}</b>
        <button className="kflag" style={at(634, 114, 100, 100)} aria-label="language" onClick={() => setLang(lang === 'ko' ? 'ja' : 'ko')}><img src={`${A}${lang === 'ko' ? 'circle-ko' : 'circle'}.svg`} alt="" /></button>
        <Btn box={[758, 110, 248, 108]} kind="mint" onClick={() => act('staff_call')}>{L('職員を呼ぶ', '직원 호출')}</Btn>
        <Img src="hero.png" box={[0, 244, 1080, 230]} />
        <h1 className="kt k-title left" style={at(64, 524, 952, 90)} data-speak>{L('本日はどのようなご用件ですか？', '어떻게 오셨나요?')}</h1>
        <p className="kt k-sub left" style={at(64, 636, 952, 72)} data-speak>{L('該当するものをタッチしてください', '방문하신 목적을 골라주세요')}</p>
        <button className="kcard" style={at(64, 800, 952, 360)} onClick={() => act('staff_call')}><b>{L('保護者の方', '보호자')}</b><span>{L('QRコードですぐに入れます', 'QR 코드로 바로 입장해요')}</span><img src={`${A}card-guardian.svg`} alt="" /></button>
        <button className="kcard dark" style={at(64, 1184, 464, 360)} onClick={() => act('kiosk_start')}><b>{L('代理の方', '대리인')}</b><span>{L('本人確認をします', '간단한 인증을 진행해요')}</span><img src={`${A}card-agent.svg`} alt="" /></button>
        <button className="kcard dark" style={at(552, 1184, 464, 360)} onClick={() => act('staff_call')}><b>{L('ご来園の方', '외부인')}</b><span>{L('受付をご案内します', '방문 접수를 도와드려요')}</span><img src={`${A}card-visitor.svg`} alt="" /></button>
        <div className="kaccbar">{accRow}</div>
      </>
    ),
    card: () => (
      <>
        <Title>{L('身分証をかざしてください', '신분증을 태그해주세요')}</Title>
        <Sub>{L('本人確認のため\nマイナンバーカードか運転免許証が必要です', '본인 확인을 위해\n마이넘버카드나 운전면허증이 필요해요')}</Sub>
        <button className="ktap" style={at(64, 499, 952, 749)} aria-label="card" onClick={() => act('kiosk_card')}><img src={`${A}card-reader.png`} alt="" /></button>
        {help}
      </>
    ),
    pin: () => (
      <>
        <Title>{a.failure === 'pin' ? L('暗証番号が正しくありません', '비밀번호가 올바르지 않아요') : L('暗証番号を入力してください', '비밀번호를 입력해주세요')}</Title>
        <Sub red={a.failure === 'pin'}>{a.failure === 'pin' ? L(`もう一度入力してください（残り${5 - a.attempts}回）`, `다시 입력해주세요 (남은 횟수 ${5 - a.attempts}회)`) : L('カードを受け取るときに決めた4桁の番号です', '발급 시 설정한 비밀번호를 입력해 주세요')}</Sub>
        {Pad({ length: 4, x: 186, y: 420, box: 192, submit: (pin) => act('kiosk_pin', { pin }) })}
        {help}
      </>
    ),
    face: () => (
      <>
        <Title>{L('お顔を確認します', '얼굴을 확인할게요')}</Title>
        <Sub>{L('枠に合わせてお顔を撮影してください', '가이드에 맞춰 얼굴을 촬영해주세요')}</Sub>
        <Img src="face-guide.jpg" box={[64, 362, 952, 672]} />
        <p className="kt k-note" style={at(64, 1058, 952, 60)}>{L('マスクと帽子は外してください', '마스크와 모자는 벗어주세요')}</p>
        <Btn box={[64, 1142, 952, 124]} onClick={() => act('kiosk_face')}>{L('撮影をはじめる', '촬영 시작하기')}</Btn>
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
        <Title>{L('QRコードを読み取ります', 'QR코드를 스캔해주세요')}</Title>
        <Sub>{L('LINEに届いたQRコードを\n画面下の読み取り口にかざしてください', 'LINE으로 전송드린 QR 코드를\n기기 아래 스캐너에 인식시켜주세요')}</Sub>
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
    failed: () => (
      <>
        <Title>{a.failure === 'face' ? L('お顔を確認できませんでした', '얼굴 인식에 실패했어요') : L('本人確認ができませんでした', '본인 확인에 실패했어요')}</Title>
        <Sub>{L('お子さんの引き渡しはできません。職員を呼んでください', '아이를 인계할 수 없어요. 직원을 불러주세요')}</Sub>
        <Img src="face-fail.png" box={[340, 506, 400, 400]} />
        <Btn box={[64, 1200, 952, 124]} onClick={() => act('staff_call')}>{L('職員を呼ぶ', '직원 호출')}</Btn>
      </>
    ),
    unregistered: () => (
      <>
        <Title>{L('登録が確認できません', '등록이 확인되지 않아요')}</Title>
        <Sub>{L('保護者アプリで本日の登降園の\n代理の方として登録されていません', '보호자 앱에 금일 등·하원\n대리인으로 등록되어 있지 않아요')}</Sub>
        <Img src="unregistered.png" box={[255, 434, 569, 666]} />
        <Btn box={[64, 1200, 464, 124]} kind="mint" onClick={() => act('kiosk_reset')}>{L('最初に戻る', '처음으로')}</Btn>
        <Btn box={[552, 1200, 464, 124]} onClick={() => act('staff_call')}>{L('職員を呼ぶ', '직원 호출')}</Btn>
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
  return (
    <div className={`k ${access.larger ? 'larger' : ''}`} data-screen={`k-${step}`}>
      <div className={`k-inner ${access.lower ? 'lowered' : ''}`}>{screens[step]()}</div>
    </div>
  );
}
