'use client';
// 화면 상태·터치·스크롤을 시각과 함께 저장해 관리자 화면에서 다시 그린다(영상 아님).
import { useEffect, useRef, useState } from 'react';
import { api } from './api';

const INTERACTIVE = 'button,a,input,select,textarea,label,[role="button"]';

export function useRecorder(stageRef, enabled) {
  const [failed, setFailed] = useState(false);
  const queue = useRef([]);
  useEffect(() => {
    const stage = stageRef.current;
    if (!enabled || !stage) return undefined;
    const run = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
    let seq = 0; let timer = null; let sending = false; let last = '';
    const W = Number(stage.dataset.w);
    const scale = () => stage.getBoundingClientRect().width / W || 1;
    const screen = () => stage.querySelector('[data-screen]')?.dataset.screen || 'unknown';
    const push = ({ t0, ...e }) => { // t0: 마우스 묶음은 첫 점의 시각
      queue.current.push({ run, e: { ...e, seq: seq++, t: t0 || Date.now(), screen: screen(), lang: document.documentElement.lang } });
      if (queue.current.length > 2000) queue.current.shift(); // 빠진 순번은 재생 화면에 표시된다
    };
    const snapshot = () => {
      timer = null;
      const clone = stage.cloneNode(true);
      const src = stage.querySelectorAll('input,textarea,select,[data-scroll]');
      clone.querySelectorAll('input,textarea,select,[data-scroll]').forEach((el, i) => {
        const o = src[i];
        if (el.hasAttribute('data-scroll')) { el.setAttribute('data-top', String(Math.round(o.scrollTop))); return; }
        const masked = !!o.closest('[data-mask]');
        const v = masked && o.value ? '••••' : o.value;
        if (o.type === 'checkbox' || o.type === 'radio') el.toggleAttribute('checked', o.checked);
        else if (el.tagName === 'SELECT') [...el.options].forEach((op) => op.toggleAttribute('selected', op.value === o.value));
        else if (el.tagName === 'TEXTAREA') el.textContent = v;
        else { el.setAttribute('value', v); if (masked) el.setAttribute('type', 'text'); }
      });
      clone.querySelectorAll('[data-mask-text]').forEach((el) => { if (el.textContent.trim()) el.textContent = '•'; });
      clone.querySelectorAll('script').forEach((el) => el.remove());
      const html = clone.innerHTML;
      if (html === last) return;
      last = html; push({ kind: 'snap', html });
      flush(); // 실시간 보기를 위해 바로 보낸다
    };
    const schedule = () => { timer ||= setTimeout(snapshot, 100); };
    const onTap = (ev) => {
      const rect = stage.getBoundingClientRect(); const k = scale();
      let x = (ev.clientX - rect.left) / k; let y = (ev.clientY - rect.top) / k;
      const el = ev.target.closest(INTERACTIVE);
      let label = el ? (el.getAttribute('aria-label') || el.dataset.label || el.textContent.trim().slice(0, 30) || el.tagName) : '';
      const pad = ev.target.closest('[data-mask-tap]');
      if (pad) { // 비밀번호·코드 키패드는 누른 숫자를 알 수 없게 중앙 좌표로 저장
        const p = pad.getBoundingClientRect();
        x = (p.left + p.width / 2 - rect.left) / k; y = (p.top + p.height / 2 - rect.top) / k; label = 'keypad';
      }
      if (ev.target.closest('[data-tool]')) label = '#tool';
      const scroller = ev.target.closest('[data-scroll]');
      const sy = scroller ? scroller.scrollTop : 0;
      push({ kind: 'tap', x, y: y + sy, sy, label, hit: !!(el || pad) });
    };
    // 마우스 움직임(데스크톱만: 터치에서는 생기지 않는다). 화면(디자인) 위에 있을 때만 25회/초 이하로 모아 250ms마다 한 묶음으로 남긴다.
    let moves = []; let moveStart = 0; let lastMove = null; let inside = false;
    const flushMoves = () => {
      if (!moves.length) return;
      push({ kind: 'move', pts: moves, t0: moveStart }); moves = [];
    };
    const onMove = (ev) => {
      if (ev.pointerType !== 'mouse') return;
      const rect = stage.getBoundingClientRect(); const k = scale();
      const x = (ev.clientX - rect.left) / k; const y = (ev.clientY - rect.top) / k;
      const now = Date.now();
      const over = x >= 0 && y >= 0 && x <= W && y <= Number(stage.dataset.h);
      if (!over) { if (inside) { flushMoves(); push({ kind: 'move', pts: [], out: true }); inside = false; } return; }
      inside = true;
      if (lastMove && now - lastMove.t < 40 && Math.hypot(x - lastMove.x, y - lastMove.y) < 2) return;
      if (!moves.length) moveStart = now;
      moves.push([now - moveStart, Math.round(x), Math.round(y)]); lastMove = { t: now, x, y };
    };
    const moveTimer = setInterval(flushMoves, 250);
    let scrollAt = 0;
    const onScroll = () => { if (Date.now() - scrollAt > 200) { scrollAt = Date.now(); schedule(); } else setTimeout(schedule, 250); };
    const observer = new MutationObserver(schedule);
    observer.observe(stage, { subtree: true, childList: true, attributes: true, characterData: true });
    stage.addEventListener('pointerdown', onTap, true);
    window.addEventListener('pointermove', onMove, { passive: true });
    stage.addEventListener('input', schedule, true);
    stage.addEventListener('scroll', onScroll, true);
    const flush = async () => {
      if (sending || !queue.current.length) return;
      sending = true;
      const runId = queue.current[0].run;
      const batch = []; let size = 0;
      for (const item of queue.current) {
        size += (item.e.html?.length || 200);
        if (item.run !== runId || batch.length >= 50 || (batch.length && size > 400_000)) break;
        batch.push(item);
      }
      try {
        await api('/api/me/record', { method: 'POST', data: { run: runId, events: batch.map((b) => b.e) } });
        queue.current = queue.current.filter((x) => !batch.includes(x));
        setFailed(false);
      } catch { setFailed(true); } // 과업 진행은 막지 않고 다음에 다시 보낸다
      sending = false;
    };
    const interval = setInterval(flush, 400);
    schedule();
    return () => {
      flushMoves(); push({ kind: 'end' }); flush();
      clearInterval(moveTimer); window.removeEventListener('pointermove', onMove);
      observer.disconnect(); clearInterval(interval); clearTimeout(timer);
      stage.removeEventListener('pointerdown', onTap, true);
      stage.removeEventListener('input', schedule, true);
      stage.removeEventListener('scroll', onScroll, true);
    };
  }, [enabled, stageRef]);
  return failed;
}
