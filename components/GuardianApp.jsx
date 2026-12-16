'use client';
import { useState } from 'react';
import { useLang } from './Lang';
import GuardianSchedule from './GuardianSchedule';
import GuardianHistory from './GuardianHistory';
import GuardianAgents from './GuardianAgents';

const G = '/assets/fig/g/';

export default function GuardianApp({ state, act }) {
  const { L, lang } = useLang();
  const [tab, setTab] = useState('home');
  const [seg, setSeg] = useState('pickup');
  const [homeSeg, setHomeSeg] = useState('pickup'); // 홈 카드 탭: 등원(S032) / 하원(S033)
  const [sheet, setSheet] = useState(false);
  const [sub, setSub] = useState('g-schedule-pickup'); // 등하원 관리 안에서 보고 있는 화면(시트·팝업 포함)
  const [hsub, setHsub] = useState('g-history'); // 출결 기록 안에서 보고 있는 화면
  const [asub, setAsub] = useState('g-agents-list'); // 대리인 관리 안에서 보고 있는 화면
  const [view, setView] = useState({ name: 'list' });
  const child = state.children[0];
  const hl = tab === 'schedule' ? 'history' : tab;
  const first = lang === 'ko' ? '하루토' : (child.kana.split(' ')[1] || child.kana); // Figma: 「はると」/「하루토」
  const agent = state.agents.find((a) => a.id === state.assignment.agentId);
  const escortName = state.assignment.agentId === 'self' ? '' : agent?.relation;
  const h = state.handover;
  const time = (iso) => (iso ? new Date(iso).toLocaleTimeString('ja-JP', { hour: '2-digit', minute: '2-digit' }) : '--:--');
  const go = (t) => { setTab(t); setView({ name: 'list' }); setSheet(false); };

  const screen = tab === 'schedule' ? sub : tab === 'history' ? hsub : tab === 'agents' ? asub : `g-${tab}`;

  return (
    <div className={`g is-${tab}`} data-screen={screen}>
      <div className="gsb"><span>9:41</span><i /><div><img src={`${G}sb-cell.svg`} alt="" /><img src={`${G}sb-wifi.svg`} alt="" /><img src={`${G}sb-battery.svg`} alt="" /></div></div>
      {tab === 'home' && <div className="ghd"><b>{first}<img src={`${G}chev-down.svg`} alt="" /></b><span><img src={`${G}bell.svg`} alt="" /><img src={`${G}person.svg`} alt="" /></span></div>}
      {tab === 'home' && <div className={`g-scroll ${tab === 'home' ? 'is-home' : ''}`} data-scroll>
        {tab === 'home' && (
          // Figma 4187:14827 (S033) 홈_하원_기본
          <div className="gh">
            <div className="gh-bubble">
              <img className="gh-bubble-bg" src={`${G}bubble.svg`} alt="" />
              <div className="gh-frog"><img src={`${G}frog-sheet.png`} alt="" /></div>
              <p>{L('今日は', '오늘은 ')}<b>18:30</b>{L(`に\n${first}をお迎えに行く日です！`, ` 에\n${first}를 데리러 가요!`)}</p>
            </div>
            <section className="gh-card">
              <div className="gh-tabs">
                <button className={homeSeg === 'arrival' ? 'on' : ''} onClick={() => setHomeSeg('arrival')}>{L('登園', '등원')}</button>
                <button className={homeSeg === 'pickup' ? 'on' : ''} onClick={() => setHomeSeg('pickup')}>{L('降園', '하원')}</button>
              </div>
              <div className="gh-body">
                <div className="gh-head">
                  <div className="gh-daycare"><div><img src={`${G}daycare.png`} alt="" /></div></div>
                  {homeSeg === 'arrival'
                    ? <div><small>{L('今日の登園', '오늘의 등원')}</small><h2><em>9:12</em>{L('に着きました！', '에 등원했어요')}</h2></div>
                    : <div><small>{L('今日の降園', '오늘의 하원')}</small>
                      <h2>{h.state === 'done' ? <><em>{time(h.doneAt)}</em>{L('に引き渡しました', '에 인계했어요')}</> : <><em>18:30</em>{L('にお迎え予定です', '에 하원 예정이에요')}</>}</h2></div>}
                </div>
                <ol className="gh-line">
                  {(homeSeg === 'arrival'
                    ? [['07:45', L('健康情報を入力', '건강 정보 입력')], ['09:02', L('正門でQR認証・叔母(ゆい)', '정문 QR 인증・이모(유이)')], ['09:12', L('先生に引き渡し', '선생님께 아이 인계')]].map(([v, s]) => [v, s, true])
                    : [[h.verifiedAt, L('正門でQR認証', '정문에서 QR 인증')], [h.prepAt, L('降園準備を開始', '하원 준비 시작')], [h.doneAt, L('先生から引き取り', '선생님에게 아이 인계')]]).map(([at, label, fixed], i) => (
                    <li key={i} className={at ? 'on' : ''}><img src={`${G}dot-on.svg`} alt="" /><time>{fixed ? at : time(at)}</time><span>{label}{!fixed && i === 0 && at && escortName ? `・${escortName}` : ''}</span></li>
                  ))}
                </ol>
                <img className="gh-tl a" src={`${G}tl-line.svg`} alt="" /><img className="gh-tl b" src={`${G}tl-line.svg`} alt="" />
                {homeSeg === 'arrival'
                  ? <div className="gh-msg"><span>{L('先生からのメッセージが', '선생님 메세지가 ')}<b>{L('3つ', '3개')}</b>{L('あります', ' 있어요')}</span><img src={`${G}chev-right-green.svg`} alt="" /></div>
                  : <div className="gh-msg" role="button" onClick={() => { go('schedule'); setSeg('pickup'); setSheet('msg'); }}><span>{L('先生に', '선생님께 ')}<b>{L('お伝えしたいこと', '전할 말')}</b>{L('はありますか？', ' 이 있나요?')}</span><img src={`${G}chev-right-green.svg`} alt="" /></div>}
              </div>
              {homeSeg === 'arrival'
                ? <div className="gh-actions off"><button disabled>{L('登園時間変更', '등원 시간 변경')}</button><i /><button disabled>{L('代理人の変更', '대리인 변경')}</button></div>
                : <div className="gh-actions">
                  <button onClick={() => { go('schedule'); setSeg('pickup'); setSheet('time'); }}>{L('降園時間を変更', '하원 시간 변경')}</button><i />
                  <button onClick={() => { go('schedule'); setSeg('pickup'); setSheet('escort'); }}>{L('代理人を指定', '대리인 지정')}</button>
                </div>}
            </section>
            <section className="gh-notice">
              <small>{L('園からのお知らせ', '어린이집 공지')}</small>
              <div className="gh-notice-img"><div><img src={`${G}notice.png`} alt="" /><i /></div></div>
              <div className="gh-notice-text">
                <p className="nt">{L('🏃 10月12日（日）うんどうかいのお知らせ', '🏃  10월 12일 (일) 운동회 안내')}<img src={`${G}new-dot.svg`} alt="" /></p>
                <p className="d">{L('10月12日（日）に、幼稚園のうんどうじょうで「うんどうかい」を開催します。\n 子どもたちは毎日、元気いっぱい練習をがんばっています。\n 当日はぜひ、あたたかい応援をよろしくお願いします！', '10월 12일 (일) , 어린이집 운동장에서 운동회가 열려요.\n 아이들이 매일 신나게 연습하고 있어요.\n당일 따듯한 응원 부탁드려요!')}</p>
                <img className="hl" src={`${G}hline2.svg`} alt="" />
                <p className="more">{L('もっと見る', '더보기')}</p>
              </div>
            </section>
          </div>
        )}
      </div>}
      <nav className="gtab">{/* Figma [KR]: 등하원관리 화면에서도 출결관리 탭이 켜져 있다 */}
        {[['home', 'tab-home', 'ホーム', '홈'], ['history', 'tab-hist', '出欠履歴', '출결관리'], ['schedule', 'tab-sched', '登降園管理', '등하원관리'], ['agents', 'tab-agents', '代理人管理', '대리인관리']].map(([v, ic, ja, ko]) => (
          <button key={v} className={hl === v ? 'on' : ''} onClick={() => go(v)}><img src={`${G}${ic}${hl === v ? '-on' : ''}.svg`} alt="" />{L(ja, ko)}</button>
        ))}
        <i className="gtab-home" />
      </nav>
      {tab === 'agents' && <GuardianAgents {...{ state, act, L, view, setView }} onScreen={setAsub} />}
      {tab === 'history' && <GuardianHistory {...{ state, L, lang, first }} onScreen={setHsub} />}
      {tab === 'schedule' && <GuardianSchedule {...{ state, act, L, lang, first, seg, setSeg }} open={sheet} setOpen={setSheet} onScreen={setSub} />}
    </div>
  );
}
