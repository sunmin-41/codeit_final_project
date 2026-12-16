'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import { analyze, gaps } from '@/lib/metrics';
import { useLang } from './Lang';
import { Frame } from './Replay';

const SIZE = { guardian: [402, 874], kiosk: [1080, 1920], teacher: [1210, 834] };
const viewWidth = (role) => ({ guardian: 360, kiosk: 400, teacher: 760 }[role]);
const clock = (ms) => `${Math.floor(ms / 60000)}:${String(Math.floor(ms / 1000) % 60).padStart(2, '0')}`;

const TRAIL_MS = 1500; // 커서 뒤에 남기는 경로 길이

// 마우스 묶음을 시간순 점으로 편다. out 은 커서가 화면 밖으로 나간 때.
function mousePoints(events) {
  const pts = [];
  for (const e of events) {
    if (e.kind !== 'move') continue;
    if (e.out) pts.push({ t: e.t, out: true });
    else for (const [d, x, y] of e.pts) pts.push({ t: e.t + d, x, y });
  }
  return pts.sort((a, b) => a.t - b.t);
}

function Cursor({ points, now, k }) {
  let i = points.length - 1;
  while (i >= 0 && points[i].t > now) i -= 1;
  if (i < 0 || points[i].out) return null;
  const trail = [];
  for (let j = i; j >= 0 && now - points[j].t <= TRAIL_MS && !points[j].out; j -= 1) trail.unshift(points[j]);
  const { x, y } = points[i];
  return (
    <svg className="cursor-layer" aria-hidden="true">
      {trail.length > 1 && <polyline points={trail.map((p) => `${p.x * k},${p.y * k}`).join(' ')} />}
      <path transform={`translate(${x * k} ${y * k})`} d="M0 0 L0 17 L4.5 13 L7.5 20 L10.5 18.6 L7.6 12 L13 12 Z" />
    </svg>
  );
}

export function Player({ events, role, marks, live, connected }) {
  const { L } = useLang();
  const [w, h] = SIZE[role];
  const start = events[0]?.t || 0; const end = events.at(-1)?.t || 0;
  const [pos, setPos] = useState(0); const [playing, setPlaying] = useState(false); const [speed, setSpeed] = useState(1);
  useEffect(() => {
    if (!playing) return undefined;
    const id = setInterval(() => setPos((p) => { const n = Math.min(end - start, p + 50 * speed); if (n >= end - start) setPlaying(false); return n; }), 50); // 커서가 부드럽게 보이게 50ms
    return () => clearInterval(id);
  }, [playing, speed, start, end]);
  const now = live ? end : start + pos;
  // 마우스 기록(데스크톱 참가)은 첫 화면 기록보다 먼저 올 수 있다: 그 사이에는 첫 화면을 보여 준다
  let snap = null; for (const e of events) { if (e.t > now) break; if (e.kind === 'snap') snap = e; }
  if (!snap) snap = events.find((e) => e.kind === 'snap') || null;
  const taps = events.filter((e) => e.kind === 'tap' && e.t <= now && now - e.t < 1200);
  const mouse = useMemo(() => mousePoints(events), [events]);
  const hasMouse = mouse.length > 0;
  const missing = gaps(events);
  if (!snap) return <p className="muted">{L('記録がありません', '기록이 없어요')}</p>;
  return (
    <div>
      {live && <p className={connected ? 'ok' : 'error'}>{connected ? L('接続中', '연결됨') : L('接続が切れました', '연결 끊김')} · {L('最後の画面', '마지막 화면')} {new Date(end).toLocaleTimeString()}</p>}
      {!live && (
        <div className="controls">
          <button className="btn sm" onClick={() => { if (pos >= end - start) setPos(0); setPlaying(!playing); }}>{playing ? L('一時停止', '일시정지') : L('再生', '재생')}</button>
          {[1, 2, 4].map((s) => <button key={s} className={`btn sm ${speed === s ? '' : 'ghost'}`} onClick={() => setSpeed(s)}>{s}×</button>)}
          <input type="range" aria-label="seek" min="0" max={end - start} value={pos} onChange={(e) => setPos(Number(e.target.value))} />
          <span>{clock(pos)} / {clock(end - start)}</span>
        </div>
      )}
      {!live && <div className="chips">{marks.filter((m) => m.t >= start && m.t <= end).map((m) => <button key={m.id} onClick={() => setPos(m.t - start)}>{clock(m.t - start)} {m.label}</button>)}</div>}
      {hasMouse && <p className="muted">🖱 {L('マウスの動きを表示中（デスクトップ参加）', '마우스 움직임 표시 중 (데스크톱 참가)')}</p>}
      {missing.length > 0 && <p className="error">{L('記録が抜けた区間', '기록이 빠진 구간')}: {missing.length}</p>}
      <Frame html={snap.html} w={w} h={h} width={viewWidth(role)}>
        {(k) => <>
          {taps.map((tp) => <i key={`${tp.run}-${tp.seq}`} className="tapdot" style={{ left: tp.x * k, top: (tp.y - tp.sy) * k }} />)}
          {hasMouse && <Cursor points={mouse} now={live ? mouse.at(-1).t : now} k={k} />}
        </>}
      </Frame>
    </div>
  );
}

function paint(canvas, points, k) {
  const c = canvas.getContext('2d');
  for (const p of points) {
    const x = p.x * k; const y = p.y * k; const r = 26;
    const g = c.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, 'rgba(227,60,40,.55)'); g.addColorStop(0.5, 'rgba(255,170,0,.3)'); g.addColorStop(1, 'rgba(255,200,0,0)');
    c.fillStyle = g; c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.fill();
  }
}

/** sessions: 같은 역할의 여러 세션 이벤트를 겹쳐 본다. */
export function Heatmap({ events, role }) {
  const { L } = useLang();
  const [w, h] = SIZE[role];
  const [screen, setScreen] = useState(''); const [lang, setLang] = useState('all');
  const list = useMemo(() => events.filter((e) => lang === 'all' || e.lang === lang), [events, lang]);
  const stats = useMemo(() => analyze(list), [list]);
  const screens = [...new Set(list.filter((e) => e.kind === 'snap').map((e) => e.screen))];
  const current = screens.includes(screen) ? screen : screens[0];
  const snap = list.filter((e) => e.kind === 'snap' && e.screen === current).at(-1);
  const points = stats.taps.filter((e) => e.screen === current);
  const tall = Math.max(h, ...points.map((p) => p.y + 40));
  const width = viewWidth(role); const k = width / w;
  const canvas = useRef(null);
  useEffect(() => { const c = canvas.current; if (!c) return; c.getContext('2d').clearRect(0, 0, c.width, c.height); paint(c, points, k); });
  const download = () => {
    // PNG 는 화면 골격(누를 수 있는 영역) 위에 히트맵을 그린다.
    const doc = canvas.current.closest('.frame').querySelector('iframe').contentDocument;
    const stage = doc.querySelector('.stage').getBoundingClientRect();
    const out = document.createElement('canvas'); out.width = width; out.height = tall * k;
    const c = out.getContext('2d'); c.fillStyle = '#fff'; c.fillRect(0, 0, out.width, out.height);
    c.strokeStyle = '#8b95a1'; c.fillStyle = '#333d4b'; c.font = '11px sans-serif';
    doc.querySelectorAll('button,input,select,textarea,h1,h2').forEach((el) => {
      const r = el.getBoundingClientRect();
      if (!r.width) return;
      c.strokeRect(r.left - stage.left, r.top - stage.top, r.width, r.height);
      c.fillText((el.textContent || el.getAttribute('aria-label') || '').trim().slice(0, 24), r.left - stage.left + 3, r.top - stage.top + 13);
    });
    paint(out, points, k);
    const a = document.createElement('a'); a.download = `heatmap_${current}.png`; a.href = out.toDataURL('image/png'); a.click();
  };
  if (!snap) return <p className="muted">{L('記録がありません', '기록이 없어요')}</p>;
  return (
    <div className="heat">
      <div>
        <div className="controls">
          <select value={current} onChange={(e) => setScreen(e.target.value)} aria-label="screen">{screens.map((s) => <option key={s}>{s}</option>)}</select>
          <select value={lang} onChange={(e) => setLang(e.target.value)} aria-label="lang"><option value="all">{L('全言語', '전체 언어')}</option><option value="ja">日本語</option><option value="ko">한국어</option></select>
          <button className="btn sm ghost" onClick={download}>PNG</button>
        </div>
        <Frame html={snap.html} w={w} h={tall} width={width} expand>
          {() => <canvas ref={canvas} width={width} height={tall * k} />}
        </Frame>
      </div>
      <div className="metrics">
        <p>{L('タッチ', '터치')} <b>{points.length}</b> · {L('外れ', '빗나감')} <b>{stats.misses.filter((e) => e.screen === current).length}</b> · {L('連打', '반복')} <b>{stats.rapid.filter((e) => e.screen === current).length}</b></p>
        <p>{L('戻った回数', '되돌아간 횟수')} <b>{stats.backtracks}</b></p>
        <h3>{L('画面ごとの滞在と最初のタッチ', '화면별 체류와 첫 터치')}</h3>
        <table><tbody>{Object.entries(stats.dwell).map(([s, ms]) => { const f = stats.firstTaps.find((x) => x.screen === s); return <tr key={s}><td>{s}</td><td>{(ms / 1000).toFixed(1)}s</td><td>{f ? `${f.label} (${(f.ms / 1000).toFixed(1)}s)` : '—'}</td></tr>; })}</tbody></table>
        <h3>{L('移動経路', '이동 경로')}</h3><p>{stats.path.join(' → ')}</p>
      </div>
    </div>
  );
}
