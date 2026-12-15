// 화면 기록 이벤트에서 히트맵 점과 분석 지표를 만든다. (서버·브라우저 공용)
export function analyze(events) {
  const sorted = [...events].sort((a, b) => a.t - b.t || a.seq - b.seq);
  const taps = sorted.filter((e) => e.kind === 'tap' && e.label !== '#tool');
  const misses = taps.filter((e) => !e.hit);
  const rapid = [];
  for (let i = 2; i < taps.length; i += 1) {
    const [a, b, c] = [taps[i - 2], taps[i - 1], taps[i]];
    const near = (p, q) => p.screen === q.screen && Math.hypot(p.x - q.x, p.y - q.y) <= 30;
    if (c.t - a.t <= 1000 && near(a, b) && near(a, c) && !(rapid.length && c.t - rapid.at(-1).t <= 1000)) rapid.push(c);
  }
  const visits = [];
  for (const e of sorted) {
    if (e.kind === 'end') { if (visits.at(-1)) visits.at(-1).end ??= e.t; continue; }
    if (!e.screen) continue;
    const last = visits.at(-1);
    if (!last || last.screen !== e.screen || last.end) { if (last) last.end ??= e.t; visits.push({ screen: e.screen, start: e.t, last: e.t, first: null }); }
    const v = visits.at(-1); v.last = e.t;
    if (e.kind === 'tap' && e.label !== '#tool' && !v.first) v.first = { ms: e.t - v.start, label: e.label || '(빈 곳)', x: Math.round(e.x), y: Math.round(e.y) };
  }
  const dwell = {};
  for (const v of visits) dwell[v.screen] = (dwell[v.screen] || 0) + ((v.end ?? v.last) - v.start);
  const path = visits.map((v) => v.screen);
  const backtracks = path.filter((s, i) => i >= 2 && path[i - 2] === s).length;
  return { taps, misses, rapid, dwell, path, backtracks, firstTaps: visits.filter((v) => v.first).map((v) => ({ screen: v.screen, ...v.first })) };
}

/** 빠진 순번 구간(녹화 누락) */
export function gaps(events) {
  const byRun = new Map();
  for (const e of events) { if (!byRun.has(e.run)) byRun.set(e.run, []); byRun.get(e.run).push(e.seq); }
  const out = [];
  for (const [run, seqs] of byRun) {
    seqs.sort((a, b) => a - b);
    for (let i = 1; i < seqs.length; i += 1) if (seqs[i] > seqs[i - 1] + 1) out.push({ run, from: seqs[i - 1] + 1, to: seqs[i] - 1 });
  }
  return out;
}

export function toCsv(header, rows) {
  const cell = (v) => {
    let s = String(v ?? '');
    if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
    return /[",\r\n]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s;
  };
  return `﻿${[header, ...rows].map((r) => r.map(cell).join(',')).join('\r\n')}`;
}
