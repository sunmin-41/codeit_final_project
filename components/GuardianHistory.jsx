'use client';
import { useEffect, useState } from 'react';
import { relOf, kanaOf } from './gko';

// 출결 기록 탭 — Figma 4187:14951 (S034~S054). 문구·수치는 Figma 그대로, 오늘 하원 상태와 담당자만 미션 상태를 따른다.
const G = '/assets/fig/g/';
const WEEK_ROW = [['29', 'x'], ['30', 'p'], ['1', 'p'], ['2', 'p'], ['3', 'w'], ['4', 'w'], ['5', 'x']];
const MONTH = [
  WEEK_ROW,
  [['6', 'e'], ['7', 'w'], ['8', 'w'], ['9', 'w'], ['10', 'w'], ['11', 'w'], ['12', 'e']],
  [['13', 'e'], ['14', 'w'], ['15', 'w'], ['16', 'w'], ['17', 'w'], ['18', 'w'], ['19', 'e']],
  [['20', 'e'], ['21', 'w'], ['22', 'w'], ['23', 'w'], ['24', 'w'], ['25', 'w'], ['26', 'e']],
  [['27', 'e'], ['28', 'w'], ['29', 'w'], ['30', 'w'], ['31', 'w'], ['1', 'x'], ['2', 'x']], // 31일 뒤는 다음 달 1·2일(흐리게)
];

export default function GuardianHistory({ state, L, lang, first, onScreen }) {
  const [mode, setMode] = useState('day'); // day(S034) / week(S048) / month(S045)
  const [mon, setMon] = useState(12); // 월별에서 고른 달
  const [menu, setMenu] = useState(false); // 基準 메뉴(S036)
  const [openA, setOpenA] = useState(false); // 등원 흐름 펼침 (KR 4449:17963)
  const [openP, setOpenP] = useState(false); // 하원 흐름 펼침
  const [tab, setTab] = useState('health'); // 일 보기 아래 탭(S034·S040·S041)
  const [open, setOpen] = useState(false); // 주·월 달력 펼침(S047·S050)
  const [list, setList] = useState('rec'); // 주·월 아래 탭(S045·S046)
  const [detail, setDetail] = useState(null); // 상세(S051~S054)
  const [day, setDay] = useState('0-4'); // 고른 날짜(행-열). 기본은 오늘 12월 3일
  const [dayOpen, setDayOpen] = useState(false); // 일 보기 달력 펼침

  const screen = detail ? 'g-history-detail' : mode === 'day' ? 'g-history' : `g-history-${mode}`;
  useEffect(() => { onScreen?.(screen); }, [screen, onScreen]);

  const h = state.handover;
  const agent = state.agents.find((a) => a.id === state.assignment.agentId);
  const time = (iso) => (iso ? new Date(iso).toLocaleTimeString('ja-JP', { hour: '2-digit', minute: '2-digit' }) : '--:--');
  const week = (lang === 'ko' ? '일월화수목금토' : '日月火水木金土').split('');
  const [dr, dc] = day.split('-').map(Number);
  const isToday = day === '0-4';
  const dayNum = MONTH[dr][dc][0];
  const future = dr > 0 || dc > 4; // 오늘(3일)보다 뒤: 아직 기록이 없고 예정만 있음
  const pick = (m) => { setMode(m); setMenu(false); setOpen(false); };

  const rows = (items) => <div className="gy-rows">{items.map(([k, v]) => <div key={k}><span>{k}</span><b>{v}</b></div>)}</div>;
  const health = (
    <>
      <div className="gy-hcard">
        <img className="bg" src={`${G}health-card.svg`} alt="" />
        <p><small>{L('今日の健康', '오늘의 건강')}</small><b>{L('体調は良いです', '컨디션이 좋아요')}</b></p>
        <div className="fr"><div><img src={`${G}frog-heart.png`} alt="" /></div></div>
      </div>
      {rows([[L('昨夜の睡眠', '어젯밤 수면'), '21:00 ~ 7:00'], [L('朝ごはん', '아침밥'), L('普通', '보통')], [L('排便', '배변'), L('出ました', '했어요')], [L('機嫌', '기분'), L('良いです', '좋아요')], [L('今日のお願い', '오늘의 부탁'), L('いつも通り', '평소대로')]])}
    </>
  );
  const msg = (
    <div className="gy-msg">
      <div className="me"><small>{L('わたし · 09:12', '나 · 09:12')}</small><p>{L('今日は叔母がお迎えに行きます。水泳\nバッグも持たせてください', '오늘은 이모가 데리러 가요. 수영\n가방도 챙겨 주세요')}</p></div>
      <div className="gy-tch"><small>{L('先生 · 16:34', '선생님 · 16:34')}</small><p>{L('水泳バッグを持たせますね', '수영 가방 챙겨 보낼게요')}</p></div>
    </div>
  );
  const ext = (fee, span, fare, end = '18:00') => (
    <div className="gy-ext">
      <b>{L('延長保育料', '연장 보육료')}</b><strong>{fee}</strong>
      {rows([[L('保育時間', '보육 시간'), end], [L('延長時間', '연장 시간'), span], [L('料金', '요금'), fare]])}
    </div>
  );
  const tabs = (items, cur, set, cls = '') => (
    <div className={`gy-tabs ${cls}`}>{items.map(([v, ja, ko]) => <button key={v} className={cur === v ? 'on' : ''} onClick={() => set(v)}>{L(ja, ko)}</button>)}</div>
  );

  if (detail) {
    const TL = [['07:45', L('健康情報を入力', '건강 정보 입력')], ['09:02', L('正門でQR認証・叔母', '정문에서 QR 인증・이모')], ['09:05', L('先生に引き渡し', '선생님께 인계')],
      ['13:10', L('先生が降園準備を開始', '선생님이 하원 준비 시작'), L('19:30に変更', '19:30으로 변경'), 'w'], ['18:00', L('通常保育時間終了', '기본 보육 시간 종료'), L('延長保育開始', '연장 보육 시작')],
      ['19:28', L('正門でQR認証・叔母', '정문에서 QR 인증・이모')], ['19:28', L('先生が降園準備を開始', '선생님이 하원 준비 시작')], ['19:30', L('引き渡し完了', '인계 완료'), L('延長保育終了', '연장 보육 종료')]];
    return (
      <div className="gyd">
        <div className="gyd-top"><button onClick={() => setDetail(null)} aria-label="back"><img src={`${G}back30.svg`} alt="" /></button><b>{L('12月2日 水曜日', '12월 2일 수요일')}</b></div>
        <div className="gyd-scroll">
          <h2>{L(`${first}は`, `${first}는`)}<br /><em>{L('11時間25分', '11시간 25분')}</em>{L('いました', ' 있었어요')}</h2>
          <div className="gyd-frog"><img src={`${G}frog-sheet.png`} alt="" /></div>
          <div className="gyd-times"><div><span>{L('登園', '등원')}</span><b>08:05</b></div><i /><div><span>{L('降園', '하원')}</span><b>19:30</b></div></div>
          {tabs([['rec', '記録', '기록'], ['health', '健康状態', '건강 상태'], ['msg', 'メッセージ', '메시지'], ['ext', '延長保育料', '연장 보육료']], detail, setDetail, 'd')}
          <div className="gyd-body">
            {detail === 'rec' && <ol className="gyd-tl">{TL.map(([t, s, sub, w], i) => <li key={i} className={`${sub ? 'two' : ''} ${w ? 'w' : ''}`}><img src={`${G}dot.svg`} alt="" /><time>{t}</time><span>{s}{sub && <small>{sub}</small>}</span></li>)}</ol>}
            {detail === 'health' && <div className="gy-pane">{health}</div>}
            {detail === 'msg' && <div className="gy-pane">{msg}</div>}
            {detail === 'ext' && ext('750円', L('1時間30分 (18:00〜19:30)', '1시간 30분 (18:00〜19:30)'), L('30分ごとに250円', '30분마다 250엔'), '18:00')}
          </div>
        </div>
      </div>
    );
  }

  // ── KR 새 디자인 (Figma 4449:17390~20070): 일별 요약 카드 + 아래 탭 / 주별·월별 요약 + 기록 목록
  const who = (a) => (!a || a.id === 'self' ? L('ママ', '엄마') : `${relOf(a, lang)} (${lang === 'ko' ? kanaOf(a, lang) : a.name})`);
  const escortP = state.assignment.agentId === 'self' ? null : agent;
  const pickWho = isToday ? who(escortP) : who(state.agents.find((a) => a.id === 'agent-grandma'));
  const pickShort = isToday && !escortP ? L('ママ', '엄마') : relOf(isToday ? escortP : state.agents.find((a) => a.id === 'agent-grandma'), lang) || L('ママ', '엄마');
  const absentDay = day === '0-2'; // 12월 1일(화) 결석
  const noRecord = future || absentDay;
  // 오늘 하원 상태: 인계 끝 / 정문 도착(QR 인증) / 예정
  const pState = !isToday ? 'done' : h.state === 'done' ? 'done' : h.verifiedAt ? 'gate' : 'plan';
  const pTime = isToday ? time(h.doneAt) : '16:32';
  const dateHead = L(`12月${dayNum}日の登降園`, `12월 ${dayNum}일 등하원`);
  const subText = absentDay ? L('お休みしました', '결석했어요')
    : future ? L('まだ記録がありません', '아직 기록이 없어요')
    : L(`ママと登園し、${pickShort}と降園しました`, `엄마와 등원하고, ${pickShort}와 하원했어요`); // KR: 예정·정문 도착도 같은 문구
  const step = (name, sub, t, off) => (
    <div className={`hy-step ${off ? 'off' : ''}`}><div><p>{name}</p><small>{sub}</small></div><b>{t || '--:--'}</b></div>
  );
  const ITO = L('伊藤先生', '이토 선생님');
  const flowA = [step(L('健康情報を入力', '건강 정보 입력'), L('体温 36.5℃', '체온 36.5℃'), '07:45'), step(L('正門でQR認証', '정문에서 QR 인증'), L('保護者確認完了', '보호자 확인 완료'), '08:03'), step(L('先生に引き渡し完了', '선생님께 인계 완료'), ITO, '08:05')];
  const flowP = isToday
    ? [step(L('正門でQR認証', '정문에서 QR 인증'), pickWho, h.verifiedAt && time(h.verifiedAt), !h.verifiedAt), step(L('降園準備を開始', '하원 준비 시작'), ITO, h.prepAt && time(h.prepAt), !h.prepAt), step(L('先生から引き取り', '선생님께 인계 받음'), pickWho, h.doneAt && time(h.doneAt), !h.doneAt)]
    : [step(L('正門でQR認証', '정문에서 QR 인증'), pickWho, '16:28'), step(L('降園準備を開始', '하원 준비 시작'), ITO, '16:29'), step(L('先生から引き取り', '선생님께 인계 받음'), pickWho, '16:32')];
  const sumRow = (label, frog, status, statusCls, right, opened, toggle, flow) => (
    <div className="hy-seg">
      <div className="hy-row" onClick={toggle} role={toggle ? 'button' : undefined}>
        <img className="hy-fr" src={`${G}${frog}.svg`} alt="" />
        <b>{label}</b><em className={statusCls}>{status}</em>
        <span>{right}</span>{toggle && <img className={`hy-chev ${opened ? 'up' : ''}`} src={`${G}hy-chev.svg`} alt="" />}
      </div>
      {opened && <div className="hy-flow">{flow}</div>}
    </div>
  );
  const daySummary = (
    <section className="hy-sum">
      <div className="hy-sum-t"><h3>{dateHead}</h3><p>{subText}</p></div>
      <div className="hy-segs">
        {(openA || openP) && !noRecord && <i className="hy-vline" />}
        {absentDay
          ? sumRow(L('登園', '등원'), 'hy-frog-red', L('欠席', '결석'), 'red', L('家族旅行', '가족 여행'))
          : future
            ? <>{sumRow(L('登園', '등원'), 'hy-frog-gray', L('08:30 予定', '08:30 예정'), 'gray', L('ママ', '엄마'))}{sumRow(L('降園', '하원'), 'hy-frog-gray', L('18:30 予定', '18:30 예정'), 'gray', pickWho)}</>
            : <>
              {sumRow(L('登園', '등원'), 'hy-frog', L('08:05 到着', '08:05 도착'), '', L('ママ', '엄마'), openA, () => setOpenA((v) => !v), flowA)}
              {sumRow(L('降園', '하원'), pState === 'done' ? 'hy-frog' : pState === 'gate' ? 'hy-frog-light' : 'hy-frog-gray',
                pState === 'done' ? L(`${pTime} 完了`, `${pTime} 완료`) : pState === 'gate' ? L('正門に到着', '정문 도착') : L('18:30 予定', '18:30 예정'),
                pState === 'plan' ? 'gray' : '', pickWho, openP, () => setOpenP((v) => !v), flowP)}
            </>}
      </div>
    </section>
  );
  const STATS = [['hy-moon', '21:00~7:00', L('昨夜の睡眠', '어젯밤 수면')], ['hy-rice', L('ふつう', '보통'), L('朝ごはん', '아침 식사')], ['hy-poop', L('出ました', '했어요'), L('排便', '배변')], ['hy-smile', L('良い', '좋아요'), L('機嫌', '기분')]];
  const healthPane = noRecord ? (
    <div className="hy-empty"><img src={`${G}hy-nodata.png`} alt="" /><b>{L('健康記録がありません', '건강 기록이 없어요')}</b><small>{L('登園する日の朝に入力するとここに表示されます', '등원하는 날 아침에 입력하면 여기에 보여요')}</small></div>
  ) : (
    <div className="hy-health">
      <div className="hy-hcard">
        <img className="bg" src={`${G}hy-hcard.svg`} alt="" />
        <div className="hy-ht"><small>{L('今日の健康状態', '오늘 건강 상태')}</small><b>{L('体調は良いです', '컨디션 좋아요')}</b><p><span>{L('体温 ', '체온 ')}</span><b>36.5℃</b><i>{L('07:40 測定', '07:40 측정')}</i></p></div>
        <div className="fr"><div><img src={`${G}frog-sheet.png`} alt="" /></div></div>
      </div>
      <div className="hy-stats">{STATS.map(([ic, v, k]) => <div key={k}><img src={`${G}${ic}.svg`} alt="" /><p><b>{v}</b><small>{k}</small></p></div>)}</div>
      <i className="hy-hr" />
      <div className="hy-req"><img src={`${G}hy-talk.svg`} alt="" /><p><b>{L('いつも通り遊ばせてください', '평소대로 놀게 해 주세요')}</b><small>{L('今日のお願い', '오늘 요청 사항')}</small></p></div>
    </div>
  );
  const msgPane = noRecord ? (
    <div className="hy-empty nomsg"><b>{L('メッセージがありません', '메시지가 없어요')}</b></div>
  ) : (
    <div className="hy-msg">
      <div className="me"><small>{L('わたし · 09:12', '나 · 09:12')}</small><p>{L('今日は叔母がお迎えに行きます\n水泳バッグも持たせてください', '오늘은 이모가 데리러 가요\n수영 가방도 챙겨 주세요')}</p></div>
      <div className="tc"><small>{L('先生 · 16:34', '선생님 · 16:34')}</small><p>{L('水泳バッグを準備しておきますね', '수영 가방 챙겨 둘게요')}</p></div>
    </div>
  );
  const extPane = noRecord ? (
    <div className="hy-empty nomsg"><b>{L('延長保育はありません', '연장보육이 없어요')}</b></div>
  ) : (
    <div className="hy-ext">
      <b className="amt">{L('750円', '750엔')}</b>
      <div className="gt-ext-bar"><i style={{ width: '67.7%' }} /><i /></div>
      <div className="gt-ext-lbl"><span>{L('通常保育 〜18:00', '기본 보육 ~ 18:00')}</span><em>{L('延長 18:00〜19:30', '연장 18:00 ~ 19:30')}</em></div>
      <div className="hy-ext-rows">
        <div><span>{L('通常保育', '기본 보육')}</span><b>{L('18:00 まで', '18:00 까지')}</b></div>
        <div><span>{L('延長時間', '연장 시간')}</span><b>{L('1時間30分 (18:00〜19:30)', '1시간 30분 (18:00〜19:30)')}</b></div>
        <div><span>{L('料金', '요금')}</span><b>{L('30分ごとに250円', '30분당 250엔')}</b></div>
      </div>
    </div>
  );
  const tabBar = (items, cur, set) => (
    <div className="hy-tabs">{items.map(([v, ja, ko]) => <button key={v} className={cur === v ? 'on' : ''} onClick={() => set(v)}>{L(ja, ko)}</button>)}</div>
  );
  const MODE = { day: L('日別', '일별'), week: L('週別', '주별'), month: L('月別', '월별') };
  const calHead = (
    <div className="hy-mrow">
      <div><img src={`${G}arrow-left.svg`} alt="" /><b>{L(`2026年${mode === 'month' ? mon : 12}月`, `2026년 ${mode === 'month' ? mon : 12}월`)}</b><img src={`${G}arrow-right.svg`} alt="" /></div>
      <button onClick={() => setMenu(true)}>{MODE[mode]}<img src={`${G}hy-ddchev.svg`} alt="" /></button>
    </div>
  );
  const legend3 = <div className="gs-legend v1"><span><i className="red" />{L('欠席', '결석')}</span><span><i className="org" />{L('早退', '조퇴')}</span><span><i className="blue" />{L('遅刻', '지각')}</span></div>;
  const calOpen = mode === 'day' ? dayOpen : open;
  const toggleCal = () => (mode === 'day' ? setDayOpen((v) => !v) : setOpen((v) => !v));
  const calendar = (
    <section className="hy-card hy-cal">
      <div className="gs-grid">
        {calHead}
        {mode === 'month'
          ? <div className={`gy-months hy-months ${calOpen ? 'all' : ''}`}>{(calOpen ? [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12] : mon <= 6 ? [1, 2, 3, 4, 5, 6] : [7, 8, 9, 10, 11, 12]).map((m) => <span key={m} role="button" className={m === mon ? 'sel' : ''} onClick={() => setMon(m)}>{m === mon && <img src={`${G}cal-frog34.svg`} alt="" />}<em>{L(`${m}月`, `${m}월`)}</em></span>)}</div>
          : <>
            <div className="gs-week">{week.map((x) => <span key={x}>{x}</span>)}</div>
            {(calOpen ? MONTH : [WEEK_ROW]).map((r, ri) => (
              <div key={ri} className={`gs-days ${mode === 'week' && ri === 0 ? 'hy-band' : ''}`}>{r.map(([n, k], ci) => {
                const key = `${ri}-${ci}`; const on = mode === 'day' && key === day; const can = mode === 'day' && (k === 'p' || k === 'w');
                return <span key={ci} className={on ? 'sel' : k} role={can ? 'button' : undefined} onClick={can ? () => { setDay(key); setOpenA(false); setOpenP(false); } : undefined}>{on && <img src={`${G}cal-frog2.svg`} alt="" />}<em>{n}</em></span>;
              })}</div>
            ))}
            <i className="gs-dot red" />
          </>}
      </div>
      {mode !== 'month' && legend3}
      <img className="gs-more" src={`${G}${calOpen ? 'cal-chev-up' : 'cal-chev'}.svg`} alt="" onClick={toggleCal} />
    </section>
  );
  // 월별 요약: 12월은 Figma 값(출석 3·결석 1·남은 평일 19), 지난달은 평일 수로 만든 예시 기록
  const md = (() => {
    const WDN = L('日月火水木金土', '일월화수목금토');
    const wk = []; for (let dd = 1; dd <= new Date(2026, mon, 0).getDate(); dd++) { const w = new Date(2026, mon - 1, dd).getDay(); if (w > 0 && w < 6) wk.push([dd, w]); }
    if (mon === 12) return { att: 3, abs: 1, rest: wk.length - 4, ext: 2, rec: [] };
    const abs = mon % 3; const ext = (mon * 5) % 4;
    const last = wk.slice(-4).reverse();
    const rec = last.map(([dd, w], i) => [String(dd), L(`${WDN[w]}曜日`, `${WDN[w]}요일`), i === 1 && abs ? null : '08:05 ~ 16:30', i === 0 && ext > 0]);
    return { att: wk.length - abs, abs, rest: 0, ext, rec };
  })();
  const WEEK5 = [['月', '월', '30', true], ['火', '화', '1', false], ['水', '수', '2', true], ['木', '목', '3', false], ['金', '금', '4', true]];
  const periodSum = mode === 'week' ? (
    <section className="hy-card hy-psum">
      <div className="hy-psum-t"><small>{L('11. 29 ~ 12. 05 出欠', '11. 29 ~ 12. 05 출결')}</small><h3><em>{L('3日', '3일')}</em>{L('出席しました', '출석 했어요')}</h3></div>
      <div className="hy-week5">{WEEK5.map(([ja, ko, n, ok]) => <div key={n}><img src={`${G}${ok ? 'hy-frog' : 'hy-frog-red'}.svg`} alt="" /><b>{L(ja, ko)}</b><small>{n}</small></div>)}</div>
    </section>
  ) : (
    <section className="hy-card hy-psum">
      <div className="hy-psum-t"><small>{L(`${mon}月の出欠`, `${mon}월 출결`)}</small><h3><em>{L(`${md.att}日`, `${md.att}일`)}</em>{L('出席しました', '출석 했어요')}</h3></div>
      <div className="hy-bar"><i className="ok" style={{ flex: md.att }} />{md.abs > 0 && <i className="no" style={{ flex: md.abs }} />}{md.rest > 0 && <i className="rest" style={{ flex: md.rest }} />}</div>
      <div className="hy-blg"><span><i className="ok" />{L('出席', '출석')} <b>{L(`${md.att}日`, `${md.att}일`)}</b></span><span><i className="no" />{L('欠席', '결석')} <b>{L(`${md.abs}日`, `${md.abs}일`)}</b></span>{md.rest > 0 && <span><i className="rest" />{L('残りの平日', '남은 평일')} <b>{L(`${md.rest}日`, `${md.rest}일`)}</b></span>}</div>
    </section>
  );
  const REC = mode === 'month' && mon !== 12 ? md.rec : [
    ['4', L('金曜日', '금요일'), '08:05 ~ 16:30', true],
    ['3', L('木曜日', '목요일'), '08:05 ~ 16:30', false],
    ['2', L('水曜日', '수요일'), '08:05 ~ 16:30', true],
    ['1', L('火曜日', '화요일'), null, false],
  ];
  const recList = (
    <div className="hy-list">{REC.map(([d, wd, t, ag]) => (
      <div key={d} className={`hy-item ${t ? '' : 'off'}`} onClick={t ? () => setDetail('rec') : undefined} role={t ? 'button' : undefined}>
        <div className="d"><b>{d}</b><small>{wd}</small></div>
        <img className="fr" src={`${G}${t ? 'hy-frog' : 'hy-frog-red'}.svg`} alt="" />
        <div className="m"><b>{t || L('欠席', '결석')}</b>{ag && <em>{L('代理人変更', '대리인 변경')}</em>}</div>
        <div className="r">{ag ? <><b>{L('+250円', '+250엔')}</b><small>{L('延長保育料', '연장보육료')}</small></> : !t && <span>{L('病院', '병원')}</span>}</div>
        {t ? <img className="ch" src={`${G}row-chev.svg`} alt="" /> : <i className="ch" />}
      </div>
    ))}</div>
  );
  const monthExt = (
    <div className="hy-ext">
      <b className="amt">{L(`${md.ext * 250}円`, `${md.ext * 250}엔`)}</b>
      <div className="hy-ext-rows">
        <div><span>{L('延長回数', '연장 횟수')}</span><b>{L(`${md.ext}回`, `${md.ext}회`)}</b></div>
        <div><span>{L('料金', '요금')}</span><b>{L('30分ごとに250円', '30분당 250엔')}</b></div>
        <div><span>{L('請求', '청구')}</span><b>{L('翌月の保育料と一緒に', '다음 달 보육료와 함께')}</b></div>
      </div>
    </div>
  );

  return (
    <>
      <div className="gyh hy-h"><b>{first}<img src={`${G}chev-down2.svg`} alt="" /></b><img className="mb" role="button" aria-label="基準" src={`${G}hy-meat.svg`} alt="" onClick={() => setMenu(true)} style={{ cursor: 'pointer' }} /></div>
      <div className={`gy hy is-${mode}`} data-scroll>
        {calendar}
        {mode === 'day'
          ? <>
            {daySummary}
            <section className="hy-card hy-tabcard">
              {tabBar([['health', '健康状態', '건강 상태'], ['msg', 'メッセージ', '메시지'], ['ext', '延長保育料', '연장보육료']], tab, setTab)}
              <div className="hy-pane">{tab === 'health' ? healthPane : tab === 'msg' ? msgPane : extPane}</div>
            </section>
          </>
          : <>
            {periodSum}
            <section className="hy-card hy-tabcard">
              {tabBar([['rec', '記録', '기록'], ['ext', '延長保育料', '연장보육료']], list, setList)}
              <div className="hy-pane">{list === 'rec' ? recList : monthExt}</div>
            </section>
          </>}
      </div>
      {menu && (
        <div className="gy-menu-dim" onClick={() => setMenu(false)}>
          <div className="gy-menu" onClick={(e) => e.stopPropagation()}>
            <span>{L('基準', '기준')}</span>
            {[['day', '日別', '일별'], ['week', '週別', '주별'], ['month', '月別', '월별']].map(([v, ja, ko]) => <button key={v} onClick={() => pick(v)}>{L(ja, ko)}</button>)}
          </div>
        </div>
      )}
    </>
  );
}
