'use client';
import { useEffect, useState } from 'react';

// 보호자 앱 · 登降園管理 (Figma S001~S031)
const G = '/assets/fig/g/';
const USUAL = { arrival: 8 * 60 + 30, pickup: 14 * 60 }; // 평소 등원·하원 시각(분)
const EXT_FROM = 18 * 60 + 30; // 연장보육 시작
const fmt = (m) => `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`;
const toMin = (s) => { const m = String(s || '').match(/^(\d{1,2}):(\d{2})$/); return m ? +m[1] * 60 + +m[2] : null; };
// 시·분 고르기(위아래 숫자를 누르면 한 칸씩). step(dm)에 분 단위 변화량을 넘긴다
const picker = (t, step) => (
  <div className="gt-picker">
    <div className="gt-side"><button onClick={() => step(-60)}>{(Math.floor(t / 60) + 23) % 24}</button><button onClick={() => step(-1)}>{(t % 60 + 59) % 60}</button></div>
    <div className="cur"><span>{Math.floor(t / 60)}</span><span>{String(t % 60).padStart(2, '0')}</span></div>
    <div className="gt-side"><button onClick={() => step(60)}>{(Math.floor(t / 60) + 1) % 24}</button><button onClick={() => step(1)}>{(t % 60 + 1) % 60}</button></div>
  </div>
);
const dur = (m, L) => {
  const h = Math.floor(m / 60); const mm = m % 60;
  return L(`${h ? `${h}時間` : ''}${mm ? `${mm}分` : ''}`, `${h ? `${h}시간` : ''}${mm ? ` ${mm}분` : ''}`.trim());
};
// 12월 달력: [날짜, 종류] x=다른 달·주말 흐림, p=지난 날, w=평일, e=주말
const MONTH = [
  [['29', 'x'], ['30', 'p'], ['1', 'p'], ['2', 'p'], ['3', 'w'], ['4', 'w'], ['5', 'x']],
  [['6', 'e'], ['7', 'w'], ['8', 'w'], ['9', 'w'], ['10', 'w'], ['11', 'w'], ['12', 'e']],
  [['13', 'x'], ['14', 'w'], ['15', 'w'], ['16', 'w'], ['17', 'w'], ['18', 'w'], ['19', 'x']],
  [['20', 'e'], ['21', 'w'], ['22', 'w'], ['23', 'w'], ['24', 'w'], ['25', 'w'], ['26', 'e']],
  [['27', 'e'], ['28', 'w'], ['29', 'w'], ['30', 'w'], ['31', 'w'], ['1', 'x'], ['2', 'x']], // 31일 뒤는 다음 달 1·2일(흐리게)
];
// 펼친 달력의 점(행, 열, 색)
const DOTS_OPEN = [[0, 1, 'red'], [0, 4, 'org'], [1, 1, 'red'], [1, 3, 'org'], [2, 1, 'red'], [3, 1, 'red'], [3, 4, 'blue'], [4, 1, 'red']];
const DOTS_SHUT = [[0, 1, 'red'], [0, 4, 'org']];
const dotX = (c) => (c === 1 ? 124 : c === 3 ? 232 : 285);

export default function GuardianSchedule({ state, act, L, lang, first, seg, setSeg, open, setOpen, onScreen }) {
  const [calOpen, setCalOpen] = useState(false);
  const [sel, setSel] = useState(['3']); // 고른 날짜(첫 행 key 기준 'r-c')
  const [draft, setDraft] = useState({ arrival: {}, pickup: {} }); // 제출 전 변경 {escort, time, msg, reason...}
  const [pick, setPick] = useState(null);
  const [tmp, setTmp] = useState(null); // 시트 안에서만 쓰는 임시 값
  const [health, setHealth] = useState(null); // 입력 완료된 건강 정보
  const [hp, setHp] = useState(null); // 건강 정보 입력 페이지(열려 있으면 값)
  const [confirm, setConfirm] = useState(false);
  const [absent, setAbsent] = useState(false); // 상단 出席/欠席
  const [tp, setTp] = useState(null); // 건강 입력의 시각 고르기 시트 {key, v:[분...]}

  const people = [{ id: 'self', relation: L('自分', '본인'), name: '佐藤 美咲', kana: 'さとう みさき', photo: `${G}self.png` }, ...state.agents];
  const d = draft[seg];
  const cur = seg === 'pickup' ? state.assignment.agentId : 'self';
  const chosen = d.escort ?? cur;
  const person0 = people.find((x) => x.id === chosen) || people[0];
  const person = { ...person0, relation: person0.relation.split(' (')[0] }; // 「ファミサポ (提供会員)」은 짧게
  const relOf = (id) => (people.find((x) => x.id === id)?.relation || '').split(' (')[0];
  const isDefaultDay = sel.length === 1 && sel[0] === '3';
  const usual = USUAL[seg];
  const baseTime = seg === 'pickup' && sel.length === 1 && !isDefaultDay ? 19 * 60 : usual; // S009: 다른 날 하원 19:00
  const time = d.time ?? baseTime;
  const changed = absent || d.escort !== undefined && d.escort !== cur || d.time !== undefined || !!d.msg || !isDefaultDay || (seg === 'arrival' && !!health);
  const set = (patch) => setDraft((x) => ({ ...x, [seg]: { ...x[seg], ...patch } }));

  const screen = hp ? 'g-health' : confirm ? 'g-change-confirm' : open === 'escort' ? 'g-change-sheet' : open === 'time' ? 'g-time-sheet' : open === 'msg' ? 'g-msg-sheet' : `g-schedule-${seg}${calOpen ? '-cal' : ''}`;
  useEffect(() => { onScreen(screen); }, [screen, onScreen]);
  useEffect(() => { // 홈에서 시트를 열고 들어온 경우 임시 값 준비
    if (open === 'escort') setPick(chosen);
    if (open === 'time' && !tmp) setTmp({ t: time, reason: d.reason ?? null, infect: d.infect ?? null, file: d.file ?? false, note: d.note ?? '' });
    if (open === 'msg' && !tmp) setTmp({ msg: d.msg ?? '' });
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  const close = () => { setOpen(false); setPick(null); setTmp(null); };

  const dayKey = (r, c) => (r === 0 ? MONTH[0][c][0] : `${r}-${c}`);
  const dayLabel = (key) => (key.includes('-') ? MONTH[key.split('-')[0]][key.split('-')[1]][0] : key);

  const row = (label, value, strong, onClick) => (
    <div className="gs-row" onClick={onClick}><span>{label}</span><b className={strong ? 'on' : ''}>{value}<img src={`${G}row-chev.svg`} alt="" /></b></div>
  );
  const legendDefault = isDefaultDay && !calOpen;
  const healthText = health ? `${health.temp}℃` : isDefaultDay ? L('体温を入力するだけです', '체온만 입력하면 돼요') : L('当日の朝に入力してください', '당일 아침에 입력해 주세요');
  const headSmall = sel.length > 1 ? L(`${sel.length}日を選択しました`, `${sel.length}일을 선택했어요`)
    : seg === 'pickup'
      ? (isDefaultDay ? L('12月3日 降園のお迎え', '12월 3일 하원 마중') : L(`12月${dayLabel(sel[0])}日 降園のお迎え`, `12월 ${dayLabel(sel[0])}일 하원 마중`))
      : (isDefaultDay ? L('12月4日 登園の付き添い', '12월 4일 등원 동행') : L(`12月${dayLabel(sel[0])}日 登園の付き添い`, `12월 ${dayLabel(sel[0])}일 등원 동행`));
  // 확인 모달의 날짜: 「12月8日 (火), 9日 (水)」 (2026년 12월 1일은 화요일)
  const WD = lang === 'ko' ? '일월화수목금토' : '日月火水木金土';
  const days = isDefaultDay ? [seg === 'pickup' ? 3 : 4] : sel.map((k) => Number(dayLabel(k)));
  const dateText = days.map((n, i) => `${i ? '' : L('12月', '12월 ')}${n}${L('日', '일')} (${WD[(n + 1) % 7]})`).join(', ');
  const ctaHealth = seg === 'arrival' && !changed && !absent;

  // ── 시간 변경 시트(S017~S025)
  const timeSheet = () => {
    const t = tmp?.t ?? time;
    const diff = t - usual;
    const step = (dm) => setTmp((x) => ({ ...x, t: Math.max(6 * 60, Math.min(21 * 60, (x?.t ?? time) + dm)) }));
    const late = seg === 'arrival' && diff > 0;
    const early = seg === 'pickup' && diff < 0;
    const ext = seg === 'pickup' && t > EXT_FROM;
    const full = late || early || ext;
    const extMin = t - EXT_FROM; const fee = Math.ceil(extMin / 30) * 250;
    const chips = (label, opts, key, wide) => (
      <div className="gt-q"><p>{label}</p><div className={`gt-chips ${wide ? 'wide' : ''}`}>{opts.map(([v, ja, ko]) => <button key={v} className={tmp?.[key] === v ? 'on' : ''} onClick={() => setTmp((x) => ({ ...x, [key]: v }))}>{L(ja, ko)}</button>)}</div></div>
    );
    const reasons = [['hospital', '通院', '병원'], ['family', '家庭の用事', '집안일'], ['other', 'その他', '기타']];
    const ok = !((early || late) && !tmp?.reason) && !(early && tmp?.reason === 'other' && !tmp.note);
    return (
      <div className="gdim" onClick={close}>
        <div className={`gsheet gt ${full ? 'full' : ''}`} role="dialog" onClick={(e) => e.stopPropagation()}>
          <img className="handle" src={`${G}handle2.svg`} alt="" />
          <div className="gt-body">
            <h2>{seg === 'pickup' ? L('今日は何時に降園しますか？', '오늘은 몇 시에 하원하나요?') : L('今日は何時に登園しますか？', '오늘은 몇 시에 등원하나요?')}</h2>
            <div className="gt-main">
              <div className="gt-pick">
                <div className="gt-picker">
                  <div className="gt-side"><button onClick={() => step(-60)}>{Math.floor(t / 60) - 1}</button><button onClick={() => step(-1)}>{(t % 60 + 59) % 60}</button></div>
                  <div className="cur"><span>{Math.floor(t / 60)}</span><span>{String(t % 60).padStart(2, '0')}</span></div>
                  <div className="gt-side"><button onClick={() => step(60)}>{Math.floor(t / 60) + 1}</button><button onClick={() => step(1)}>{(t % 60 + 1) % 60}</button></div>
                </div>
                <p className="gt-note">
                  {diff === 0 && <>{seg === 'pickup' ? L('通常の降園時間は', '평소 하원 시간은') : L('通常の登園時間は', '평소 등원 시간은')}<b>{fmt(usual)}</b>{L('からです', '부터예요')}</>}
                  {late && <>{L('いつもより', '평소보다')}<b>{dur(diff, L)}</b>{L('遅いです', '늦어요')}</>}
                  {seg === 'arrival' && diff < 0 && <>{L('いつもより', '평소보다')}<b>{dur(-diff, L)}</b>{L('早いです', '빨라요')}</>}
                  {early && <>{L('いつもより', '평소보다')}<b>{L(`${dur(-diff, L)}早`, `${dur(-diff, L)} 일찍`)}</b>{L('くお迎えです', ' 데리러 가요')}</>}
                  {seg === 'pickup' && diff > 0 && <>{L('いつもより', '평소보다')}<b>{L(`${dur(diff, L)}遅`, `${dur(diff, L)} 늦게`)}</b>{L('いです', ' 가요')}</>}
                </p>
              </div>
              {late && <>
                {chips(L('遅れる理由', '늦는 이유'), reasons, 'reason')}
                {chips(L('感染症で休んだ後、今日が初めての登園ですか？', '감염병으로 쉰 뒤 오늘 처음 등원하나요?'), [['yes', 'はい', '네'], ['no', 'いいえ', '아니요']], 'infect', true)}
                {tmp?.infect === 'yes' && <div className="gt-q"><p>{L('登園書類', '등원 서류')}</p>
                  <button className="gt-file" onClick={() => setTmp((x) => ({ ...x, file: true }))}>
                    {tmp.file ? <><i><img src={`${G}file.svg`} alt="" /></i>{L('(提出用) 健康状態所見書_ハルト.pdf', '(제출용) 건강상태소견서_하루토.pdf')}</> : <><i>+</i>{L('意見書または登園届の写真をアップロード', '의견서 또는 등원신청서 사진을 올려 주세요')}</>}
                  </button></div>}
              </>}
              {early && <>
                {chips(L('早くお迎えする理由', '일찍 데리러 가는 이유'), reasons, 'reason')}
                {tmp?.reason === 'other' && <label className="gtext"><textarea maxLength={100} value={tmp.note} placeholder={L('例) 病院に行くため早めにお迎えします', '예) 병원에 가야 해서 일찍 데리러 가요')} onChange={(e) => setTmp((x) => ({ ...x, note: e.target.value }))} /><small><em>{tmp.note.length}</em>/100</small></label>}
              </>}
              {ext && <>
                <div className="gt-ext">
                  <small>{L('延長保育料の目安', '연장 보육료 예상')}</small>
                  <b>{fee}{L('円', '엔')}</b>
                  <dl><div><dt>{L('保育時間', '보육 시간')}</dt><dd>{fmt(EXT_FROM)}</dd></div><div><dt>{L('延長時間', '연장 시간')}</dt><dd>{L(`${extMin}分 (${fmt(EXT_FROM)}〜${fmt(t)})`, `${extMin}분 (${fmt(EXT_FROM)}~${fmt(t)})`)}</dd></div><div><dt>{L('料金', '요금')}</dt><dd>{L('30分ごとに250円', '30분마다 250엔')}</dd></div></dl>
                </div>
                <p className="gt-ext-note">{L('園が定めた料金をもとに計算した目安です。\n実際の金額は園より請求されます。', '원에서 정한 요금으로 계산한 예상 금액이에요.\n실제 금액은 원에서 청구해요.')}</p>
              </>}
            </div>
          </div>
          <button className="gsheet-cta g16" disabled={!ok} onClick={() => { set({ time: tmp?.t ?? time, reason: tmp?.reason, infect: tmp?.infect, file: tmp?.file, note: tmp?.note }); close(); }}>
            {ext ? L('延長保育を申し込む', '연장보육 신청하기') : L('時間を変更する', '시간 변경하기')}
          </button>
        </div>
      </div>
    );
  };

  // ── 건강 정보 입력 페이지(S028/S029)
  if (hp) {
    const ch = (label, opts, key) => (
      <div className="gt-q"><p>{label}</p><div className="gt-chips">{opts.map(([ja, ko]) => <button key={ja} className={hp[key] === ja ? 'on' : ''} onClick={() => setHp((x) => ({ ...x, [key]: ja }))}>{L(ja, ko)}</button>)}</div></div>
    );
    return (
      <div className="ghp">
        <div className="ghp-scroll">
          <div className="ghp-top"><button onClick={() => setHp(null)} aria-label="back"><img src={`${G}back30.svg`} alt="" /></button></div>
          <div className="ghp-in">
            <div className="ghp-t"><h2>{L(`今日の${first}の様子を教えてください`, `오늘 ${first}의 상태를 알려 주세요`)}</h2><p>{L('体温以外は前回の内容を読み込みました', '체온 외에는 지난번 내용을 불러왔어요')}</p></div>
            <div className="ghp-form">
              <div className="ghp-sec">
                <h3>{L('体温', '체온')}</h3>
                <div className="ghp-temp"><label><input inputMode="decimal" value={hp.temp} placeholder="36.5" onChange={(e) => setHp((x) => ({ ...x, temp: e.target.value.replace(/[^0-9.]/g, '').slice(0, 4) }))} /><span>℃</span></label><small>{L('今朝測った体温を入力してください', '오늘 아침 잰 체온을 입력해 주세요')}</small></div>
                <div className="gs-row" onClick={() => setTp({ key: 'at', v: [toMin(hp.at) ?? 7 * 60 + 30] })}><span>{L('測った時刻', '잰 시각')}</span><b className={hp.at ? 'val' : ''}>{hp.at || L('入力する', '입력하기')}<img src={`${G}row-chev.svg`} alt="" /></b></div>
              </div>
              <div className="ghp-sec">
                <h3>{L('今日の体調', '오늘의 컨디션')}</h3>
                <div className="ghp-list">
                  <div className="gs-row" onClick={() => setTp({ key: 'sleep', v: hp.sleep ? hp.sleep.split(' ~ ').map(toMin) : [21 * 60, 7 * 60] })}><span>{L('昨夜の睡眠', '어젯밤 수면')}</span><b className={hp.sleep ? 'val' : ''}>{hp.sleep || L('入力する', '입력하기')}<img src={`${G}row-chev.svg`} alt="" /></b></div>
                  {ch(L('朝ごはん', '아침밥'), [['少なめ', '적게'], ['ふつう', '보통'], ['たくさん', '많이']], 'meal')}
                  {ch(L('排便', '배변'), [['出た', '나왔어요'], ['出ていない', '안 나왔어요']], 'poop')}
                  {ch(L('機嫌', '기분'), [['良い', '좋음'], ['ふつう', '보통'], ['良くない', '안 좋음']], 'mood')}
                </div>
              </div>
              <div className="ghp-sec">
                <h3>{L('今日のお願い', '오늘의 부탁')}</h3>
                <div className="ghp-list">
                  {ch(L('お願い', '부탁'), [['いつも通り', '평소대로'], ['休ませてください', '쉬게 해 주세요']], 'req')}
                  <div className="gt-q"><p>{L('その他', '기타')}</p><label className="gtext"><textarea maxLength={100} value={hp.other} placeholder={L('例）少し鼻水が出ています', '예) 콧물이 조금 나요')} onChange={(e) => setHp((x) => ({ ...x, other: e.target.value }))} /><small><em>{hp.other.length}</em>/100</small></label></div>
                </div>
              </div>
            </div>
            <button className="gs-cta static" disabled={!hp.temp} onClick={() => { setHealth(hp); setHp(null); }}>{L('提出する', '제출하기')}</button>
          </div>
        </div>
        {tp && (
          <div className="gdim" onClick={() => setTp(null)}>
            <div className="gsheet gt" role="dialog" onClick={(e) => e.stopPropagation()}>
              <img className="handle" src={`${G}handle2.svg`} alt="" />
              <div className="gt-body">
                <h2>{tp.key === 'at' ? L('体温を測った時刻', '체온을 잰 시각') : L('昨夜の睡眠', '어젯밤 수면')}</h2>
                <div className="gt-main">{tp.v.map((m, i) => (
                  <div key={i} className="gt-pick">
                    {tp.key === 'sleep' && <p className="gt-note">{i === 0 ? L('寝た時刻', '잠든 시각') : L('起きた時刻', '일어난 시각')}</p>}
                    {picker(m, (dm) => setTp((x) => ({ ...x, v: x.v.map((y, j) => (j === i ? (y + dm + 1440) % 1440 : y)) })))}
                  </div>
                ))}</div>
              </div>
              <button className="gsheet-cta g16" onClick={() => { setHp((x) => ({ ...x, [tp.key]: tp.v.map(fmt).join(' ~ ') })); setTp(null); }}>{L('入力する', '입력하기')}</button>
            </div>
          </div>
        )}
      </div>
    );
  }

  const rows = calOpen ? MONTH : [MONTH[0]];
  const dots = calOpen ? DOTS_OPEN : DOTS_SHUT;
  return (
    <>
      <div className="gsh">
        <b>{first}<img src={`${G}chev-down2.svg`} alt="" /></b>
        <span className="gs-toggle"><i className={absent ? '' : 'on'} role="button" onClick={() => setAbsent(false)}>{L('出席', '출석')}</i><i className={absent ? 'on' : ''} role="button" onClick={() => setAbsent(true)}>{L('欠席', '결석')}</i></span>
      </div>
      <div className={`gs ${calOpen ? 'open' : ''}`}>
        <div className="gs-cal">
          <div className="gs-grid">
            <div className="gs-month"><img src={`${G}arrow-left.svg`} alt="" /><b>2026{L('年', '년 ')}12{L('月', '월')}</b><img src={`${G}arrow-right.svg`} alt="" /></div>
            <div className="gs-week">{(lang === 'ko' ? '일월화수목금토' : '日月火水木金土').split('').map((x) => <span key={x}>{x}</span>)}</div>
            {rows.map((r, ri) => (
              <div className="gs-days" key={ri}>{r.map(([n, k], ci) => {
                const key = dayKey(ri, ci); const on = sel.includes(key); const today = key === '3';
                const can = (k === 'w') && !(ri === 0 && ci < 4) || today;
                return (
                  <span key={ci} className={on ? 'sel' : today ? 'today' : k} onClick={can ? () => setSel((s) => (s.includes(key) ? (s.length > 1 ? s.filter((x) => x !== key) : s) : (s.length === 1 && s[0] === '3' ? [key] : [...s, key]))) : undefined}>
                    {(on || today) && <img src={`${G}${on ? 'cal-frog' : 'cal-frog-today'}.svg`} alt="" />}<em>{n}</em>
                  </span>
                );
              })}</div>
            ))}
            {dots.map(([r, c, color], i) => <i key={i} className={`gs-dot ${color}`} style={{ left: dotX(c), top: 105 + r * 48 }} />)}
          </div>
          <div className={`gs-legend ${legendDefault ? 'v1' : ''}`}>
            {legendDefault
              ? <><span><i className="blue" />{L('ママ (美咲)', '엄마 (미사키)')}</span><span><i className="red" />{L('パパ (健太)', '아빠 (겐타)')}</span><span><i className="org" />{L('叔母(ゆい)', '이모(유이)')}</span></>
              : <><span><i className="red" />{L('パパ (健太)', '아빠 (겐타)')}</span><span><i className="blue" />{L('伯母 (あおい)', '큰이모 (아오이)')}</span><span><i className="org" />{L('叔母(ゆい)', '이모(유이)')}</span></>}
          </div>
          <img className="gs-more" src={`${G}${calOpen ? 'cal-chev-up' : 'cal-chev'}.svg`} alt="" onClick={() => setCalOpen((v) => !v)} />
        </div>
        <div className="gs-card">
          <div className="gh-tabs">{[['arrival', '登園', '등원'], ['pickup', '降園', '하원']].map(([v, ja, ko]) => <button key={v} className={seg === v ? 'on' : ''} onClick={() => setSeg(v)}>{L(ja, ko)}</button>)}</div>
          <div className="gs-body">
            <div className="gs-head">
              <small>{headSmall}</small>
              <h2><em>{fmt(time)}</em>{seg === 'pickup' ? L('降園予定', '하원 예정') : L('登園予定', '등원 예정')}</h2>
            </div>
            <div className="gs-rows">
              {seg === 'arrival' && row(L('今日の体調', '오늘의 컨디션'), healthText, !!health, () => setHp(health ? { ...health } : { temp: '', at: '', sleep: '', meal: null, poop: null, mood: null, req: null, other: '' }))}
              {row(seg === 'pickup' ? L('お迎え', '마중') : L('付き添い', '동행'), person.relation, true, () => { setPick(chosen); setOpen('escort'); })}
              {row(seg === 'pickup' ? L('降園時間', '하원 시간') : L('登園時間', '등원 시간'), fmt(time), true, () => { setTmp({ t: time, reason: d.reason ?? null, infect: d.infect ?? null, file: d.file ?? false, note: d.note ?? '' }); setOpen('time'); })}
              {row(L('先生への伝言', '선생님께 전할 말'), d.msg || L('なし', '없음'), !!d.msg, () => { setTmp({ msg: d.msg ?? '' }); setOpen('msg'); })}
            </div>
          </div>
        </div>
        {!calOpen && (ctaHealth
          ? <button className="gs-cta r8" disabled>{L('健康情報を入力してください', '건강 정보를 입력해 주세요')}</button>
          : <button className={`gs-cta ${changed ? '' : 'r8'}`} disabled={!changed} onClick={() => setConfirm(true)}>{L('提出する', '제출하기')}</button>)}
      </div>

      {open === 'escort' && (
        <div className="gdim" onClick={close}>
          <div className="gsheet" role="dialog" onClick={(e) => e.stopPropagation()}>
            <img className="handle" src={`${G}handle.svg`} alt="" />
            <div className="gsheet-list">
              <h2>{seg === 'pickup' ? L('今日は誰がお迎えに行きますか？', '오늘은 누가 데리러 가나요?') : L('今日は誰が送りますか？', '오늘은 누가 데려다주나요?')}</h2>
              {people.map((a) => (
                <button key={a.id} className="gsheet-p" onClick={() => setPick(a.id)}>
                  <img className="ph" src={a.photo} alt="" />
                  <span><b>{a.relation.split(' (')[0]}{a.verified === false && <em className="gsheet-badge">{L('未認証', '미인증')}</em>}</b><small>{a.name} ({a.kana})</small></span>
                  <img className="ck" src={`${G}${(pick ?? chosen) === a.id ? 'check-on' : 'check-off'}.svg`} alt="" />
                </button>
              ))}
              <div className="gsheet-add"><i><img src={`${G}plus.svg`} alt="" /></i>{L('代理人を追加', '대리인 추가')}</div>
            </div>
            <button className="gsheet-cta" onClick={() => { set({ escort: pick ?? chosen }); close(); }}>{L(`${relOf(pick ?? chosen)}に変更`, `${relOf(pick ?? chosen)}(으)로 변경`)}</button>
          </div>
        </div>
      )}
      {open === 'time' && timeSheet()}
      {open === 'msg' && (
        <div className="gdim" onClick={close}>
          <div className="gsheet gm" role="dialog" onClick={(e) => e.stopPropagation()}>
            <img className="handle" src={`${G}handle2.svg`} alt="" />
            <div className="gm-body">
              <h2>{L('先生への伝言', '선생님께 전할 말')}</h2>
              <label className="gtext"><textarea maxLength={100} value={tmp?.msg ?? ''} placeholder={L('例）ぐっすり眠れて、今朝はとても元気です。', '예) 푹 자서 오늘 아침 아주 건강해요.')} onChange={(e) => setTmp({ msg: e.target.value })} /><small><em>{(tmp?.msg ?? '').length}</em>/100</small></label>
            </div>
            <button className="gsheet-cta g16" disabled={!(tmp?.msg)} onClick={() => { set({ msg: tmp.msg }); close(); }}>{L('伝言を残す', '전할 말 남기기')}</button>
          </div>
        </div>
      )}
      {confirm && (
        <div className="gdim">
          <div className="gmodal" role="dialog">
            <img className="handle" src={`${G}handle2.svg`} alt="" />
            <div className="gmodal-in">
              <div className="gmodal-t"><h2>{L('変更前にご確認ください', '변경 전에 확인해 주세요')}</h2><p>{absent ? L(`${dateText} は欠席します`, `${dateText}은 결석해요`) : seg === 'pickup' ? L(`${dateText} は${person.relation}がお迎えに行きます`, `${dateText}은 ${person.relation}이(가) 데리러 가요`) : L(`${dateText} は${person.relation}が送ります`, `${dateText}은 ${person.relation}이(가) 데려다줘요`)}</p></div>
              {!absent && <div className="gmodal-items">
                <div><i className="ic1"><img src={`${G}m-ic1.svg`} alt="" /></i><span><b>{L(`この日は${person.relation}に変わります`, `이날은 ${person.relation}(으)로 바뀌어요`)}</b><small>{L('代理人の設定より優先されます', '대리인 설정보다 우선돼요')}</small></span></div>
                {seg === 'pickup'
                  ? <div><img className="ic2" src={`${G}m-ic2.svg`} alt="" /><span><b>{L('正門で本人確認が必要です', '정문에서 본인 확인이 필요해요')}</b><small>{L(`確認ができないと${person.relation}は引き取りができません`, `확인되지 않으면 ${person.relation}이(가) 데려갈 수 없어요`)}</small></span></div>
                  : <div><img className="ic2" src={`${G}m-ic2.svg`} alt="" /><span><b>{L('朝に健康情報の入力が必要です', '아침에 건강 정보 입력이 필요해요')}</b><small>{L(`入力がないと${person.relation}が送ることはできません`, `입력하지 않으면 ${person.relation}이(가) 데려다줄 수 없어요`)}</small></span></div>}
              </div>}
              <button className="gmodal-cta" onClick={async () => {
                const escortChanged = seg === 'pickup' && d.escort !== undefined && d.escort !== cur;
                if (!escortChanged || await act('change_assignment', { agentId: d.escort })) { setConfirm(false); setDraft((x) => ({ ...x, [seg]: {} })); setSel(['3']); setAbsent(false); if (seg === 'arrival') setHealth(null); }
              }}>{L('この内容で変更', '이 내용으로 변경')}</button>
            </div>
            <button className="gmodal-close" onClick={() => setConfirm(false)}>{L('閉じる', '닫기')}</button>
          </div>
        </div>
      )}
    </>
  );
}
