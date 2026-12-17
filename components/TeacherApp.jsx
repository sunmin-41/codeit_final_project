'use client';
import { useEffect, useRef, useState } from 'react';
import { useLang } from './Lang';
import { KIOSK_MSGS } from '../lib/domain';

// 교사 태블릿 (Figma 태블릿 섹션 4469:44883, KR 프레임 기준 · 일본어는 JA 프레임 문구)
const T = '/assets/fig/t/';
const G = '/assets/fig/g/';

// 반 아이들(예시 데이터). 사토 하루토(i=2)만 실제 상태(state)를 따른다.
// [일본어 이름, 한국어 이름, 등원 시각, 등원 보호자, 하원 시각, 하원 보호자, 대리인?, 상태]
const R = { gm: ['祖母', '할머니'], pa: ['父', '아빠'], ma: ['母', '엄마'], ob: ['叔母', '이모'], si: ['シッター', '시터'], gp: ['祖父', '할아버지'] };
const KIDS = [
  ['伊藤 悠真', '이토 유마', '08:42', 'gm', '16:20', 'gm', 1, 'late'],
  ['鈴木 花', '스즈키 하나', '08:30', 'pa', '16:30', 'pa', 0, 'prep'],
  ['佐藤 陽翔', '사토 하루토', '08:05', 'ma', '16:30', 'ob', 1, 'me'],
  ['中村 蒼太', '나카무라 소타', '08:25', 'ma', '16:45', 'ma', 0, 'in'],
  ['小林 結衣', '고바야시 유이', '08:48', 'pa', '17:00', 'pa', 0, 'in'],
  ['木村 玲', '기무라 레이', '08:55', 'ma', '17:30', 'si', 1, 'in'],
  ['加藤 蓮', '가토 렌', '08:15', 'ma', '17:45', 'gm', 1, 'in'],
  ['吉田 陽菜', '요시나 히나', '09:00', 'ma', '18:00', 'ma', 0, 'in'],
  ['森 葵', '모리 아오이', '08:20', 'ma', '16:20', 'ma', 0, 'done'],
  ['田中 空', '다나카 소라', '08:50', 'pa', '16:20', 'pa', 0, 'done'],
  ['山本 陽', '야마모토 하루', '08:35', 'pa', '16:00', 'pa', 0, 'done'],
  ['佐々木 芽依', '사사키 메이', '08:40', 'pa', '15:50', 'pa', 0, 'done'],
  ['山田 澪', '야마다 미오', '09:02', 'ma', '15:40', 'gp', 1, 'done'],
  ['渡辺 莉子', '와타나베 리코', '08:10', 'ma', '15:30', 'ma', 1, 'done'],
  ['小野 健', '오노 겐', null, null, null, null, 0, 'abs'],
  ['松本 碧', '마쓰모토 아오', null, null, null, null, 0, 'abs'],
];
const ST = { late: ['まだ来ていません', '아직 안 왔어요'], prep: ['降園準備中', '하원 준비 중'], arrived: ['正門に到着', '정문 도착'], in: ['園内', '원내'], done: ['降園済み', '하원 완료'], abs: ['欠席', '결석'] };
const FILTERS = [['all', 'すべて', '전체'], ['not', '未登園', '미등원'], ['in', '園内', '원내'], ['done', '降園済み', '하원 완료'], ['abs', '欠席', '결석']];
const MSGS = KIOSK_MSGS.slice(0, 4);
const WD = { 15: ['火', '화'], 14: ['月', '월'], 11: ['金', '금'], 10: ['木', '목'], 9: ['水', '수'], 8: ['火', '화'], 7: ['月', '월'], 4: ['金', '금'] };
const DAYS = [[15, 18, 4], [14, 21, 1], [11, 19, 0], [10, 22, 2], [9, 20, 0], [8, 17, 1], [7, 21, 0], [4, 20, 3]];
// 하루치 녹화 기록 [시각, 일본어, 한국어, 방문객, 인증, 인계]
const REC15 = [
  ['16:32:40', '伊藤 悠真 · 祖母', '이토 유마 · 할머니', ['佐藤 和子 · 祖母（代理人）', '사토 카즈코 · 할머니 (대리인)'], ['マイナンバー · 顔', '마이넘버 · 얼굴'], ['確認待ち', '확인 대기']],
  ['16:31:33', '職員呼び出し · 未登録の来訪者', '직원 호출 · 미등록 방문자', ['未登録の来訪者', '미등록 방문자'], ['なし', '없음'], ['—', '—']],
  ['16:30:20', '佐藤 陽翔 · 叔母', '사토 하루토 · 이모', ['矢野 志保 · 叔母（代理人）', '야노 시호 · 이모 (대리인)'], ['マイナンバー · 顔 · 保護者の承認', '마이넘버 · 얼굴 · 보호자 승인'], ['16:34 · 伊藤 直子', '16:34 · 이토 나오코']],
  ['16:24:46', '鈴木 花 · 父', '스즈키 하나 · 아빠', ['鈴木 花の父 · 保護者', '스즈키 하나 아빠 · 보호자'], ['アプリ確認で通過', '앱 확인으로 통과'], ['16:25 · 伊藤 直子', '16:25 · 이토 나오코']],
  ['15:58:22', '山田 澪 · 父', '야마다 미오 · 아빠', ['山田 澪の父 · 保護者', '야마다 미오 아빠 · 보호자'], ['アプリ確認で通過', '앱 확인으로 통과'], ['15:59 · 伊藤 直子', '15:59 · 이토 나오코']],
];
const REC14 = [['17:05:10', '木村 玲 · シッター', '기무라 레이 · 시터', ['木村 玲のシッター · 代理人', '기무라 레이 시터 · 대리인'], ['マイナンバー · 顔', '마이넘버 · 얼굴'], ['17:07 · 伊藤 直子', '17:07 · 이토 나오코']]];
const CALLEES = [
  { id: 'mom', name: ['佐藤 美咲', '사토 미사키'], rel: ['母', '엄마'], tag: ['保護者', '보호자'], phone: '090-****-2222', photo: `${T}mom.png` },
  { id: 'papa', name: ['佐藤 健太', '사토 켄타'], rel: ['父', '아빠'], tag: ['保護者', '보호자'], phone: '090-****-3333', photo: `${G}av-papa.png` },
  { id: 'yui', name: ['矢野 結衣', '야노 유이'], rel: ['叔母', '이모'], tag: ['代理人', '대리인'], phone: '090-****-4444', photo: `${G}av-ag2.png`, agent: true },
];
const NOTES = [['代理人を確認済み', '대리인 확인함'], ['少し遅れる', '조금 늦게 와요'], ['別の人が来る', '다른 사람이 와요'], ['直接入力', '직접 입력']];
const HON = { 母: 'お母さん', 父: 'お父さん', 叔母: '叔母さん' }; // 통화 기록: 16:33 お母さんと通話
const CHIPS = [['お昼寝', '낮잠', 'お昼寝もぐっすり眠れました。', '낮잠을 푹 잤어요.'], ['食事', '식사', '給食も完食しました。', '급식도 다 먹었어요.'], ['体調', '컨디션', '体調も変わりなく元気に過ごしました。', '컨디션도 좋았어요.'], ['持ち物', '준비물', '明日は水着を持たせてください。', '내일은 수영복을 챙겨 주세요.']];
const mmss = (s) => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;

export default function TeacherApp({ state, act }) {
  const { L, lang } = useLang();
  const ko = lang === 'ko';
  const N = (pair) => (ko ? pair[1] : pair[0]);
  const [tab, setTab] = useState('list'); // list | gate | detail
  const [from, setFrom] = useState('list');
  const [filter, setFilter] = useState('all');
  const [q, setQ] = useState('');
  const [rec, setRec] = useState(null); // null | 'list' | {day} | 'delete'
  const [recSel, setRecSel] = useState('16:30:20');
  const [delSel, setDelSel] = useState([]);
  const [days, setDays] = useState(DAYS);
  const [modal, setModal] = useState(null); // handover | callsel | calling | incall | callend | staff
  const [toast, setToast] = useState(null);
  const [callee, setCallee] = useState('mom');
  const [secs, setSecs] = useState(0);
  const [speaker, setSpeaker] = useState(false);
  const [mute, setMute] = useState(false);
  const [note, setNote] = useState(0);
  const [callLog, setCallLog] = useState(null);
  const [msg, setMsg] = useState(null);
  const [staffSecs, setStaffSecs] = useState(12);
  const toastT = useRef(null);

  const h = state.handover; const call = state.staffCall;
  const callOn = call && call.status !== 'closed';
  const at = h.state === 'arrived' || h.state === 'prep'; // 대리인이 정문에 있음
  const assigned = state.assignment.agentId;
  const pickRel = assigned === 'self' ? R.ma : assigned === 'agent-grandma' ? R.gm : R.ob;
  const pickAgent = assigned !== 'self';
  const meState = h.state === 'done' ? 'done' : h.state === 'prep' ? 'prep' : h.state === 'arrived' ? 'arrived' : 'in';
  const kids = KIDS.map((k) => (k[7] === 'me' ? [...k.slice(0, 5), assigned === 'self' ? 'ma' : assigned === 'agent-grandma' ? 'gm' : 'ob', pickAgent ? 1 : 0, meState] : k));
  const cnt = { all: 16, not: 0, in: kids.filter((k) => ['late', 'prep', 'arrived', 'in'].includes(k[7])).length, done: kids.filter((k) => k[7] === 'done').length, abs: 2 };
  const inGroup = (k) => (filter === 'all' ? true : filter === 'not' ? false : filter === 'in' ? ['late', 'prep', 'arrived', 'in'].includes(k[7]) : k[7] === filter);
  const rows = kids.map((k, i) => [k, i]).filter(([k]) => inGroup(k) && (!q || k[0].includes(q) || k[1].includes(q)));

  const flash = (title, sub) => { clearTimeout(toastT.current); setToast({ title, sub }); toastT.current = setTimeout(() => setToast(null), 3000); };
  useEffect(() => () => clearTimeout(toastT.current), []);
  // 전화: 거는 중 → 2.5초 뒤 연결 → 시간이 흐름
  useEffect(() => {
    if (modal === 'calling') { const t = setTimeout(() => { setSecs(0); setModal('incall'); act('call_guardian', { to: callee }); }, 2500); return () => clearTimeout(t); }
    if (modal === 'incall') { const t = setInterval(() => setSecs((s) => s + 1), 1000); return () => clearInterval(t); }
    if (modal === 'staff') { const t = setInterval(() => setStaffSecs((s) => s + 1), 1000); return () => clearInterval(t); }
    return undefined;
  }, [modal]);
  // 호출이 끝나면 응답 팝업을 닫는다
  useEffect(() => { if (modal === 'staff' && !callOn && !at) setModal(null); }, [modal, callOn, at]);

  const openDetail = () => { setFrom(tab === 'detail' ? from : tab); setTab('detail'); setRec(null); };
  const goTab = (t) => { setTab(t); setRec(null); };
  const startCall = (id) => { setCallee(id); setSpeaker(false); setMute(false); setModal('calling'); };
  const endCall = () => { setNote(0); setModal('callend'); };
  const who = CALLEES.find((c) => c.id === callee);
  const dur = (s) => (ko ? `${Math.floor(s / 60)}분 ${s % 60}초` : `${Math.floor(s / 60)}分${s % 60}秒`);
  const callSecs = modal === 'callend' || callLog ? secs : 0;

  // 키오스크에 보여줄 말: 보내면 토스트로 알리고, 응답 팝업에서 눌렀으면 팝업을 닫는다
  const sendKiosk = async (m) => {
    const ok = callOn ? await act('staff_answer', { message: m[0] }) : await act('gate_message', { message: m[0] }); // 미션 1: 정문 대응
    if (!ok) return;
    setModal((x) => (x === 'staff' ? null : x));
    flash(L('キオスクにメッセージを表示', '키오스크 메시지 전송'), L(`キオスクに「${m[0]}」を表示しました`, `키오스크에 '${m[1]}' 를 보여줬어요`));
  };
  const openGate = async () => {
    await act('open_gate');
  };

  // ── 머리글 ──
  const doneCnt = 6 + (h.state === 'done' ? 1 : 0);
  const header = (
    <header className="tb-head">
      <div className="tb-brand"><span className="tb-logo"><img src={`${T}rabbit.png`} alt="" /></span><span><b>{L('うさぎ組', '토끼반')}</b><small>{L('伊藤 直子 先生', '이토 나오코 선생님')}</small></span></div>
      <i className="tb-vl" />
      <nav className="tb-nav">
        <button type="button" className={tab === 'list' ? 'on' : ''} onClick={() => goTab('list')}>{L('登降園', '등하원')}</button>
        <button type="button" className={tab !== 'list' ? 'on' : ''} onClick={() => goTab('gate')}>{L('正門', '정문')}</button>
      </nav>
      <div className="tb-stat"><i />
        <span>{L('登園', '등원')}<b><em>14</em> / 16<i>{L('人', '명')}</i></b></span><i />
        <span>{L('降園', '하원')}<b><em>{doneCnt}</em> / 14<i>{L('人', '명')}</i></b></span><i />
        <strong>{L('午後4:32', '오후 4:32')}</strong>
        <img src={`${T}bell.svg`} alt="" />
      </div>
      <i className="tb-bar" style={{ left: tab === 'list' ? 206 : 304 }} />
    </header>
  );

  // ── 카메라(정문·녹화 공통) ──
  const camera = (player) => (
    <div className={`tb-cam ${!at && !callOn ? 'empty' : ''}`}>
      {callOn ? <img className="tb-cam-staff" src={`${T}staff-cam.jpg`} alt="" /> : at && <img className="tb-cam-img" src={`${T}gate-aunt.jpg`} alt="" />}
      <span className="tb-live"><i />LIVE · CAM 01 {L('正門', '정문')}</span>
      <span className="tb-time">2026.12.04 16:32:14</span>
      {callOn && <i className="tb-face red" style={{ left: 226, top: 38, width: 266, height: 353 }} />}
      {!callOn && at && <><i className="tb-face" style={{ left: player ? 268 : 272, top: player ? 158 : 160 }} />
        <button type="button" className="tb-tag" style={{ top: player ? 426 : 423 }} onClick={openDetail}>{L('矢野 志保 · 叔母（代理人）', '야노 시호 · 이모 (대리인)')}</button></>}
      {!at && !callOn && <p className="tb-cam-empty">{L('正門前に人はいません', '정문 앞에 사람이 없어요')}</p>}
      {player && (
        <div className="tb-player">
          <div className="tb-pl-top">
            <span className="tb-vol"><img src={`${T}speaker.svg`} alt="" /><i><b /></i></span>
            <span className="tb-pl-mid">
              <button type="button" className="tb-rw" onClick={() => {}}><img src={`${T}ff.svg`} alt="" /></button>
              <button type="button" className="tb-play"><img src={`${T}play.svg`} alt="" /></button>
              <button type="button" onClick={() => {}}><img src={`${T}ff.svg`} alt="" /></button>
            </span>
            <img src={`${T}capture.svg`} alt="" />
          </div>
          <div className="tb-pl-bar"><small>00:00</small><i><b /></i><small>19:00</small><em><b>16:24:08</b></em></div>
        </div>
      )}
    </div>
  );

  // ── 등하원 ──
  const listView = (
    <main className="tb-body tb-list">
      <section className="tb-card tb-roster">
        <div className="tb-filter">
          <div>{FILTERS.map(([k, ja, kr]) => <button type="button" key={k} className={filter === k ? 'on' : ''} onClick={() => setFilter(k)}><span>{L(ja, kr)}</span><span>{cnt[k]}</span></button>)}</div>
          <label className="tb-search"><img src={`${T}search.svg`} alt="" /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder={L('園児名で検索', '아이 이름으로 찾기')} /></label>
        </div>
        <div className="tb-thead"><span>{L('園児', '아이')}</span><span>{L('登園', '등원')}</span><span>{L('降園', '하원')}</span><span>{L('現在の状況', '지금 상태')}</span></div>
        <div className="tb-rows">
          {rows.map(([k, i]) => {
            const me = i === 2 && (at || h.state === 'done'); const st = k[7]; const dim = st === 'done';
            return (
              <div key={i} className={`tb-row ${dim ? 'faded' : ''} ${me ? 'me' : ''}`} onClick={me ? openDetail : undefined} role={me ? 'button' : undefined}>
                <span className="tb-kid"><img src={`${T}kid-${i}.png`} alt="" />{N([k[0], k[1]])}</span>
                {k[2] ? <span className="tb-tm">{k[2]}<b>{N(R[k[3]])}</b></span> : <span className="tb-tm none">-</span>}
                {k[4] ? <span className="tb-tm">{k[4]}<b>{N(R[k[5]])}</b>{k[6] ? <small>{L('代理人', '대리인')}</small> : null}</span> : <span className="tb-tm none">-</span>}
                <span className={`tb-st ${st}`}>{N(ST[st])}</span>
                <img className="tb-chev" src={`${T}arrow-r.svg`} alt="" />
              </div>
            );
          })}
          {filter === 'not' && (
            <div className="tb-empty"><i><img src={`${T}check.svg`} alt="" /></i><b>{L('今日の登園予定の園児は全員登園しました', '오늘 올 아이는 모두 등원했어요')}</b><small>{L('欠席の2名は「欠席」で確認できます', '결석 1명은 ‘결석’ 에서 볼 수 있어요')}</small></div>
          )}
        </div>
      </section>
      <div className="tb-side">
        <section className="tb-card tb-live-card">
          <button type="button" className={`tb-mini ${!at && !callOn ? 'empty' : ''}`} onClick={() => goTab('gate')}>
            {callOn ? <img className="staff" src={`${T}staff-cam.jpg`} alt="" /> : at && <img src={`${T}gate-aunt.jpg`} alt="" />}
            <span className="tb-live"><i />LIVE · CAM 01 {L('正門', '정문')}</span>
            <span className="tb-mini-cap"><b>{callOn ? L('正門から職員呼び出しがあります', '정문에서 직원 호출이 왔어요') : at ? L(`${N(pickRel)}（代理人）が正門にいます`, `${N(pickRel)}(대리인)가 정문에 있어요`) : L('正門前に人はいません', '정문 앞에 사람이 없어요')}</b><small>{L('拡大する', '크게 보기')}<img src={`${T}chev-w.svg`} alt="" /></small></span>
          </button>
        </section>
        <section className="tb-card tb-todo">
          <div>
            <h3>{L('いまやること', '지금 할 일')} <em>{2 + (callOn ? 1 : 0) + (at ? 1 : 0)}</em></h3>
            <ul>
              {callOn && (
                <li className="go" onClick={() => { setStaffSecs(12); setModal('staff'); }}><span className="tb-uq"><img src={`${T}user-q.svg`} alt="" /></span><span><b>{L('正門 · ', '정문 · ')}<em className="red">{L('職員呼び出し', '직원 호출')}</em></b><small>{L('未登録の来訪者 · たった今', '미등록 방문자 · 방금')}</small></span><strong className="red">{L('応答する', '응답하기')}</strong><img src={`${T}arrow-r.svg`} alt="" /></li>
              )}
              <li><img src={`${T}kid-0.png`} alt="" /><span><b>{L('伊藤 悠真 · ', '이토 유마 · ')}<em className="red">{L('12分遅れ', '12분 지연')}</em></b><small>{L('祖母（代理人）· 16:20', '할머니 (대리인) · 16:20')}</small></span><strong>{L('要確認', '확인 필요')}</strong><img src={`${T}arrow-r.svg`} alt="" /></li>
              <li><img src={`${T}kid-1.png`} alt="" /><span><b>{L('鈴木 花 · 準備中', '스즈키 하나 · 준비 중')}</b><small>{L('父 · 0:42', '아빠 · 0:42')}</small></span><strong className="grn">{L('引き渡し完了', '인계 완료')}</strong><img src={`${T}arrow-r.svg`} alt="" /></li>
              {at && (
                <li className="go" onClick={openDetail}><img src={`${T}kid-2.png`} alt="" /><span><b>{h.state === 'prep' ? L('佐藤 陽翔 · 準備中', '사토 하루토 · 준비 중') : L('佐藤 陽翔 · 正門に到着', '사토 하루토 · 정문 도착')}</b><small>{L(`${N(R.ob)}（代理人）· 2分前`, `${N(R.ob)} (대리인) · 2분 전`)}</small></span><strong className="grn">{h.state === 'prep' ? L('引き渡し完了', '인계 완료') : L('降園準備を開始', '하원 준비 시작')}</strong><img src={`${T}arrow-r.svg`} alt="" /></li>
              )}
            </ul>
          </div>
        </section>
      </div>
    </main>
  );

  // ── 정문 오른쪽: 기본 / 녹화 내역 / 하루 기록 / 삭제 ──
  const gatePanel = (
    <section className="tb-card tb-gp">
      <div className="tb-gp-main">
        {callOn && (
          <div className="tb-alert"><span><img src={`${T}user-q.svg`} alt="" /></span><p><b>{L('未認証の来訪者', '인증 안 된 방문자')}</b><small>{L('未登録の方から呼び出しがありました · たった今', '등록되지 않은 사람이 호출 했어요 · 방금')}</small></p></div>
        )}
        <div className="tb-msgs"><h4>{L('キオスクに表示するメッセージ', '키오스크에 보여줄 말')}</h4>
          {MSGS.map((m) => <button type="button" key={m[0]} onClick={() => sendKiosk(m)}><span>{N(m)}</span><img src={`${T}plane.svg`} alt="" /></button>)}
        </div>
      </div>
      <div className="tb-gp-btns">
        <div><button type="button" onClick={() => setRec('list')}><img src={`${T}history.svg`} alt="" />{L('録画を見る', '녹화 보기')}</button><button type="button" onClick={openGate}><img src={`${T}door.svg`} alt="" />{L('正門を開ける', '정문 열기')}</button></div>
        <button type="button" className="tb-answer" disabled={!callOn && !at} onClick={() => { setStaffSecs(12); setModal('staff'); if (!callOn) act('gate_message', { kind: 'answer', message: '応答' }); }}><img src={`${T}mic.svg`} alt="" />{L('呼び出しに応答', '호출에 응답하기')}</button>
      </div>
    </section>
  );
  const dayLabel = (d) => `2026.12.${String(d).padStart(2, '0')} ${ko ? `(${WD[d][1]})` : `（${WD[d][0]}）`}`;
  const dayStat = (e, r) => L(`出入り ${e} · ${r ? `対応 ${r}` : '対応なし'}`, `출입 ${e} · ${r ? `대응 ${r}` : '대응 없음'}`);
  const recList = (
    <section className="tb-card tb-rp">
      <div className="tb-rp-head"><button type="button" onClick={() => setRec(null)}><img src={`${T}chev-l.svg`} alt="" />{L('録画履歴', '녹화 내역')}</button><button type="button" className="tb-link" onClick={() => { setDelSel([]); setRec('delete'); }}>{L('記録を削除', '기록 삭제')}</button></div>
      <div className="tb-rp-list">
        {days.map(([d, e, r], i) => (
          <button type="button" key={d} className={`tb-day ${i === 0 ? 'on' : ''}`} onClick={() => { setRecSel(d === 15 ? '16:30:20' : d === 14 ? '17:05:10' : null); setRec({ day: d }); }}>
            <span><b>{dayLabel(d)}{d === 15 && <em>{L('今日', '오늘')}</em>}</b><small>{dayStat(e, r)}</small></span><img src={`${T}arrow-r.svg`} alt="" />
          </button>
        ))}
      </div>
      <p className="tb-rp-note">{L('録画は30日間保存されます · 削除できるのは園長のみです', '녹화는 30일 동안 보관돼요 · 원장만 삭제할 수 있어요')}</p>
    </section>
  );
  const day = rec && rec.day;
  const entries = day === 15 ? [...REC15, ...REC14.map((e) => [...e, 14])] : day === 14 ? REC14 : day ? [['09:12:05', '登園のお迎え · 保護者', '등원 · 보호자', ['保護者', '보호자'], ['アプリ確認で通過', '앱 확인으로 통과'], ['—', '—']]] : [];
  const selE = entries.find((e) => e[0] === recSel);
  const recDay = day && (
    <section className="tb-card tb-rp">
      <div className="tb-rp-head"><button type="button" onClick={() => setRec('list')}><img src={`${T}chev-l.svg`} alt="" />2026.12.{String(day).padStart(2, '0')} {day === 15 ? L('今日', '오늘') : ko ? `(${WD[day][1]})` : `（${WD[day][0]}）`}</button></div>
      <div className="tb-rp-list">
        {entries.map((e) => (
          <button type="button" key={e[0]} className={`tb-ent ${recSel === e[0] ? 'on' : ''}`} onClick={() => setRecSel(e[0])}>
            <span><b>2026.12.{String(e[6] || day).padStart(2, '0')}<em>{e[0]}</em></b><small>{ko ? e[2] : e[1]}</small></span>{recSel === e[0] && <strong>{L('再生中', '재생 중')}</strong>}
          </button>
        ))}
      </div>
      {selE && (
        <div className="tb-sel">
          <h5>{L(`選択中の記録 · ${selE[0]}`, `선택한 기록 · ${selE[0]}`)}</h5>
          <p><span>{L('来た人', '방문객')}</span><b>{N(selE[3])}</b></p>
          <p><span>{L('認証', '인증')}</span><b>{N(selE[4])}</b></p>
          <p><span>{L('引き渡し', '인계')}</span><b>{N(selE[5])}</b></p>
        </div>
      )}
    </section>
  );
  const recDel = (
    <section className="tb-card tb-rp">
      <div className="tb-rp-head"><button type="button" onClick={() => setRec('list')}><img src={`${T}chev-l.svg`} alt="" />{L('記録を削除', '기록 삭제')}</button><button type="button" className="tb-link" onClick={() => setRec('list')}>{L('キャンセル', '취소')}</button></div>
      <div className="tb-rp-list del">
        {days.map(([d, e, r]) => {
          const on = delSel.includes(d); const today = d === 15;
          return (
            <button type="button" key={d} className={`tb-day ${on ? 'del' : ''}`} disabled={today} onClick={() => setDelSel((s) => (on ? s.filter((x) => x !== d) : [...s, d]))}>
              <span><b>{dayLabel(d)}{today && <em>{L('今日', '오늘')}</em>}</b><small>{dayStat(e, r)}</small></span>
              {on ? <img src={`${T}chk-on.svg`} alt="" /> : <i className={`tb-box ${today ? 'off' : ''}`} />}
            </button>
          );
        })}
      </div>
      <p className="tb-rp-note">{L('今日の記録は削除できません · 削除した録画は元に戻せません', '오늘 기록은 삭제할 수 없어요 · 삭제한 녹화는 되돌릴 수 없어요')}</p>
      <button type="button" className="tb-del" disabled={!delSel.length} onClick={() => { setDays((ds) => ds.filter(([d]) => !delSel.includes(d))); setRec('list'); }}>
        {L(`選択した${delSel.length}件を削除`, `선택한 ${delSel.length}개 삭제`)}
      </button>
    </section>
  );
  const gateView = (
    <main className={`tb-body tb-gate ${rec ? 'rec' : ''}`}>
      <section className="tb-card tb-camcard">{camera(!!rec)}</section>
      {!rec ? gatePanel : rec === 'list' ? recList : rec === 'delete' ? recDel : recDay}
    </main>
  );

  // ── 아이 상세 ──
  // 버튼: 「하원 준비 시작」 → (준비 중) 「인계 완료」 → 인계 확인 팝업 → 완료 토스트 뒤 비활성
  const btnGo = h.state === 'done' ? undefined
    : h.state === 'prep' ? () => setModal('handover')
    : async () => { if (await act('start_prep')) flash(L('降園準備を開始', '하원 준비 시작'), L('保護者アプリに「お子さまを正門へお連れしています」と送りました', "보호자 앱에 '아이를 데리고 가는 중이에요' 를 보냈어요")); };
  const detailView = (
    <main className="tb-body tb-detail">
      <div className="tb-dh"><button type="button" onClick={() => goTab(from)}><img src={`${T}arrow-l.svg`} alt="" /></button><b>{L('佐藤 陽翔', '사토 하루토')}</b><i /><span>{at || h.state === 'done' ? L('16:30 正門に到着', '16:30 정문 도착') : L('16:30 降園予定', '16:30 하원 예정')}</span></div>
      <div className="tb-dcards">
        <section className="tb-card tb-faces">
          <div className="tb-fphotos">
            <div className="tb-reg"><img src={`${T}reg-photo.jpg`} alt="" /><span>{L('保護者が登録した写真', '보호자가 등록한 사진')}</span></div>
            <div className={`tb-now ${(at || h.state === 'done') ? '' : 'empty'}`}>
              {(at || h.state === 'done') && <img src={`${T}gate-aunt.jpg`} alt="" />}
              <span className="tb-live"><i />{L('現在の正門', '현재 정문')}<span className="tb-dot">·</span>16:30</span>
              {(at || h.state === 'done') ? <><i className="tb-face" style={{ left: 65, top: 95 }} /><b className="tb-match">{L('本人と一致', '본인과 일치')}</b></> : <p className="tb-cam-empty">{L('正門前に人はいません', '정문 앞에 사람이 없어요')}</p>}
            </div>
          </div>
          <div className="tb-who"><p><b>{L('矢野 志保', '야노 시호')}</b><span>{L('叔母 · 代理人', '이모 · 대리인')}</span></p>
            <div className="tb-checks">{[['マイナンバーカード', '마이넘버 카드'], ['顔', '얼굴'], ['保護者の承認', '보호자 승인']].map((c) => <span key={c[0]} className={at || h.state === 'done' ? '' : 'off'}><img src={`${T}check.svg`} alt="" />{N(c)}</span>)}<em>{at || h.state === 'done' ? L('すべて確認できました', '모두 확인했어요') : L('確認待ち', '확인 대기')}</em></div>
          </div>
        </section>
        <section className={`tb-card tb-info ${callLog ? 'withlog' : ''}`}>
          <div className="tb-info-main">
          <div className="tb-info-top">
            <div className="tb-child"><span className="tb-cav"><img src={`${T}kid-2-lg.png`} alt="" /></span><p><b>{L('佐藤 陽翔', '사토 하루토')}</b><small>{L('うさぎ組', '토끼반')} <i>·</i> {L('5歳', '5세')}</small></p>
              <button type="button" className="tb-callbtn" onClick={() => { setCallee('mom'); setModal('callsel'); }}><img src={`${T}call.svg`} alt="" /></button></div>
            <div className="tb-note"><b>{L('備考', '참고')}</b><p>{L('人見知りがあり、初めて会う大人にはなかなか近づかないことがあります', '낯가림이 있어서 처음 만나는 어른에게는 잘 가지 않을 때가 있어요')}</p></div>
            {callLog && <div className="tb-clog"><img src={`${T}call-s.svg`} alt="" /><b>{L(`16:33 ${HON[callLog.rel[0]]}と通話`, `16:33 ${callLog.rel[1]}와 통화`)}</b><span>{dur(callLog.secs)}</span>{callLog.note && <em>{callLog.note}</em>}</div>}
          </div>
          <div className="tb-pmsg"><h4>{L('保護者からのメッセージ', '보호자 메시지')}</h4><p>{L('水泳バッグも持たせてください', '수영 가방도 같이 보내 주세요')}</p></div>
          <div className="tb-send"><h4>{L('保護者に送る', '보호자에게 보내기')}</h4>
            <div className="tb-ta"><textarea value={msg ?? L('今日はお昼寝もぐっすり、給食も完食しました。', '오늘은 낮잠을 잘 자고, 급식도 다 먹었어요.')} onChange={(e) => setMsg(e.target.value)} />
              <button type="button" onClick={() => flash(L('メッセージを送信しました', '메시지 전송 완료'), L('保護者（お母さん）にメッセージを送りました', '보호자 (어머니)에게 메시지를 보냈어요'))}><img src={`${T}plane-w.svg`} alt="" /></button></div>
            <div className="tb-chips">{CHIPS.map((c) => <button type="button" key={c[0]} onClick={() => setMsg((m) => `${(m ?? '').trim()}${m ? ' ' : ''}${ko ? c[3] : c[2]}`)}>{ko ? c[1] : c[0]}</button>)}</div>
          </div>
          </div>
          <button type="button" className="tb-main" disabled={h.state === 'done'} onClick={btnGo}>{h.state === 'waiting' || h.state === 'arrived' ? L('降園準備を開始', '하원 준비 시작') : L('引き渡し完了', '인계 완료')}</button>
        </section>
      </div>
    </main>
  );

  // ── 팝업 ──
  const kidN = L('佐藤 陽翔', '사토 하루토');
  let pop = null;
  if (modal === 'handover') pop = (
    <div className="tb-mod w584">
      <div className="tb-mh"><h2>{L(`${kidN}を${N(R.ob)}に引き渡しますか？`, `${kidN}를 ${N(R.ob)}에게 인계할까요?`)}</h2><p>{L('降園代理人（叔母）· 矢野 志保さんの本人確認が完了しました', '하원 대리인(이모) · 야노 시호 님의 본인 확인이 끝났어요')}</p></div>
      <div className="tb-hpics"><figure><span className="reg"><img src={`${T}reg-photo.jpg`} alt="" /></span><figcaption>{L('登録写真 · 矢野 志保', '등록 사진 · 야노 시호')}</figcaption></figure><figure><span className="kid"><img src={`${T}kid-2-lg.png`} alt="" /></span><figcaption>{kidN}</figcaption></figure></div>
      <div className="tb-mf"><div><button type="button" className="tb-b2" onClick={() => setModal(null)}>{L('キャンセル', '취소')}</button><button type="button" className="tb-b1" onClick={async () => { if (await act('handover')) { setModal(null); flash(L('引き渡し完了', '인계 완료'), L(`${kidN}の保護者に引き渡し完了を通知しました`, `${kidN}의 보호자에게 인계 완료 알림을 보냈어요`)); } }}>{L('引き渡し完了', '인계 완료하기')}</button></div><small>{L('押すと、保護者アプリに引き渡し時刻が記録されます', '누르면 보호자 앱에 인계 시각이 남아요')}</small></div>
    </div>
  );
  if (modal === 'callsel') pop = (
    <div className="tb-mod w584">
      <div className="tb-mh"><h2>{L('どなたに電話しますか？', '누구에게 전화할까요?')}</h2><p>{L(`${kidN}の保護者 · 代理人`, `${kidN}의 보호자 · 대리인`)}</p></div>
      <div className="tb-opts">{CALLEES.map((c) => (
        <div key={c.id} className={`tb-opt ${callee === c.id ? 'on' : ''}`} onClick={() => setCallee(c.id)} role="button">
          <span><b>{N(c.name)}<em className={c.agent ? 'ag' : ''}>{N(c.tag)}</em></b><small>{N(c.rel)} · {c.phone}</small></span>
          <button type="button" className="tb-ring" onClick={(e) => { e.stopPropagation(); startCall(c.id); }}><img src={callee === c.id ? `${T}call-w.svg` : `${T}call-g.svg`} alt="" /></button>
        </div>
      ))}</div>
      <div className="tb-mf h52"><div><button type="button" className="tb-b2" onClick={() => setModal(null)}>{L('キャンセル', '취소')}</button><button type="button" className="tb-b1" onClick={() => startCall(callee)}><img src={`${T}phone-w.svg`} alt="" />{L('電話をかける', '전화 걸기')}</button></div></div>
    </div>
  );
  if (modal === 'calling' || modal === 'incall') pop = (
    <div className="tb-mod w520 tb-callm">
      <div className={`tb-ava ${modal === 'calling' ? 'ring' : ''}`}><span><img src={who.photo} alt="" /></span></div>
      <div className="tb-cwho"><b>{N(who.name)}</b><small>{N(who.rel)} · {N(who.tag)} · {who.phone}</small>
        <div className="tb-cst"><span><img src={`${T}call-m.svg`} alt="" />{modal === 'calling' ? L('発信中…', '전화 거는 중 ...') : L('通話中', '통화 중')}</span>{modal === 'incall' && <strong>{mmss(secs)}</strong>}</div></div>
      <div className="tb-cbody">
        <p className="tb-cinfo"><img src={`${T}info.svg`} alt="" />{L(`${kidN} · 叔母が16:30から正門で待っています`, `${kidN} · 이모가 16:30 부터 정문에서 기다리고 있어요`)}</p>
        <div className="tb-ctog"><button type="button" className={speaker ? 'on' : ''} onClick={() => setSpeaker((s) => !s)}><img src={speaker ? `${T}spk-w.svg` : `${T}spk-d.svg`} alt="" />{speaker ? L('スピーカーON', '스피커 켜짐') : L('スピーカー', '스피커')}</button>
          <button type="button" className={mute ? 'on' : ''} onClick={() => setMute((m) => !m)}><img src={`${T}micoff.svg`} alt="" />{mute ? L('ミュートON', '음소거 켜짐') : L('ミュート', '음소거')}</button></div>
        <button type="button" className="tb-hang" onClick={endCall}><img src={`${T}phone-w.svg`} alt="" />{L('通話終了', '통화 종료')}</button>
      </div>
    </div>
  );
  if (modal === 'callend') pop = (
    <div className="tb-mod w584">
      <div className="tb-ceh"><span><img src={`${T}call.svg`} alt="" /></span><div><h2>{L('通話を終了しました', '통화를 종료했어요')}</h2><p>{N(who.name)} {ko ? `(${who.rel[1]})` : `（${who.rel[0]}）`} · <b>{dur(callSecs)}</b> · 16:33</p></div></div>
      <div className="tb-notes"><h4>{L('通話内容を記録', '통화 내용 남기기')}</h4>
        <div>{NOTES.map((n, i) => <button type="button" key={n[0]} className={note === i ? 'on' : ''} onClick={() => setNote(i)}>{note === i && <img src={`${T}check.svg`} alt="" />}{N(n)}</button>)}</div>
      </div>
      <div className="tb-mf"><div><button type="button" className="tb-b2" onClick={() => setModal(null)}>{L('スキップ', '건너뛰기')}</button><button type="button" className="tb-b1" onClick={() => { setCallLog({ rel: who.rel, secs: callSecs, note: N(NOTES[note]) }); setModal(null); }}>{L('記録を保存', '기록 저장')}</button></div><small>{L('記録した内容は、陽翔の降園記録に保存されます', '남긴 내용은 하루토의 하원 기록에 함께 저장돼요')}</small></div>
    </div>
  );
  // 응답 팝업: 직원 호출(T2)이면 미등록 방문자, 아니면 정문에 와 있는 대리인(T1)에게 응답
  const agentTalk = !callOn;
  if (modal === 'staff' && (callOn || at)) pop = (
    <div className="tb-mod w780 tb-staff">
      <div className="tb-sh"><h2>{agentTalk ? L('正門に応答中', '정문에 응답 중') : L('職員呼び出しに応答中', '직원 호출에 응답 중')}</h2><span><i />{L(`通話 ${Math.floor(staffSecs / 60)}:${String(staffSecs % 60).padStart(2, '0')}`, `통화 ${Math.floor(staffSecs / 60)}:${String(staffSecs % 60).padStart(2, '0')}`)}</span></div>
      <div className="tb-sb">
        {agentTalk
          ? <figure className="agent"><span><img src={`${T}gate-aunt.jpg`} alt="" /><i /></span><figcaption>{L('正門カメラ · 矢野 志保 · 叔母（代理人）', '정문 카메라 · 야노 시호 · 이모 (대리인)')}</figcaption></figure>
          : <figure><span><img src={`${T}staff-cam.jpg`} alt="" /><i /></span><figcaption>{L('正門カメラ · 未登録の来訪者', '정문 카메라 · 미등록 방문자')}</figcaption></figure>}
        <div className="tb-sr">
          {agentTalk
            ? <div className="tb-sq"><b>{L('佐藤 陽翔の代理人が来ています', '사토 하루토의 대리인이 와 있어요')}</b><small>{L('矢野 志保 · 叔母（代理人）· 本人確認が完了しました', '야노 시호 · 이모 (대리인) · 본인 확인을 마쳤어요')}</small></div>
            : <div className="tb-sq"><b>{L('どなたからの呼び出しですか？', '누가 호출했나요?')}</b><small>{L('カード認証なしで呼び出されました。登録されていない方です。', '카드 확인 없이 호출했어요. 등록된 사람이 아니에요.')}</small></div>}
          <div className="tb-msgs"><h4>{L('キオスクに表示するメッセージ', '키오스크에 보여줄 말')}</h4>
            {MSGS.map((m) => <button type="button" key={m[0]} onClick={() => sendKiosk(m)}><span>{N(m)}</span><img src={`${T}plane.svg`} alt="" /></button>)}
          </div>
          <div className="tb-sbtn"><div><button type="button" onClick={async () => {
              const ok = agentTalk ? await act('open_gate') : (await act('staff_answer', { message: '確認して開ける', kind: 'voice' })) && (await act('staff_end'));
              setModal(null);
              if (ok) flash(L('正門を開ける', '정문 열기'), agentTalk ? L('確認して正門を開けました', '확인하고 정문을 열었어요') : L('確認して正門を開け、呼び出しを終了しました', '확인하고 정문을 연 뒤 호출을 종료했어요'));
            }}>{L('確認して開ける', '확인하고 열기')}</button>
            <button type="button" className="end" onClick={async () => {
              const ok = agentTalk || (await act('staff_end'));
              setModal(null);
              if (ok) flash(agentTalk ? L('応答を終了', '응답 종료') : L('呼び出し終了', '호출 종료'), agentTalk ? L('正門への応答を終了しました', '정문 응답을 종료했어요') : L('職員呼び出しを終了しました', '직원 호출을 종료했어요'));
            }}>{agentTalk ? L('応答を終了', '응답 종료') : L('呼び出し終了', '호출 종료')}</button></div>
            <button type="button" className="talk" onClick={async () => {
              const ok = agentTalk ? await act('gate_message', { kind: 'answer', message: '音声で応答' }) : await act('staff_answer', { message: '音声で応答', kind: 'voice' });
              setModal(null);
              if (ok) flash(L('音声で応答', '음성 응답'), L('キオスクに音声で応答しました', '키오스크에 음성으로 응답했어요'));
            }}><img src={`${T}mic-w.svg`} alt="" />{L('押して話す', '누르고 말하기')}</button>
          </div>
        </div>
      </div>
    </div>
  );

  const screen = modal ? `t-modal-${modal}` : tab === 'gate' ? (rec ? `t-record${rec === 'delete' ? '-delete' : typeof rec === 'object' ? '-day' : ''}` : 't-gate') : tab === 'detail' ? 't-detail' : 't-attendance';
  return (
    <div className="tb" data-screen={screen}>
      {header}
      {tab === 'list' && listView}
      {tab === 'gate' && gateView}
      {tab === 'detail' && detailView}
      {toast && <div className="tb-toast"><img src={`${T}toast-ok.svg`} alt="" /><p><b>{toast.title}</b><small>{toast.sub}</small></p></div>}
      {pop && <div className="tb-dim">{pop}</div>}
    </div>
  );
}
