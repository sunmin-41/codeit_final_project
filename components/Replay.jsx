'use client';
// 저장된 화면을 스크립트가 꺼진 iframe 에 다시 그린다.
import { useEffect, useMemo, useRef, useState } from 'react';

const styles = () => [...document.querySelectorAll('link[rel="stylesheet"],style')].map((e) => e.outerHTML).join('');

export function Frame({ html, w, h, width, expand = false, children }) {
  const ref = useRef(null);
  const [css, setCss] = useState('');
  useEffect(() => setCss(styles()), []);
  const k = width / w;
  const doc = useMemo(() => `<!doctype html><html><head><base href="${typeof location === 'undefined' ? '' : location.origin}/">${css}<style>html,body{margin:0;overflow:hidden;background:#fff}.stage{position:relative;transform-origin:0 0}${expand ? '[data-scroll]{overflow:visible!important;height:auto!important}.g,.stage{overflow:visible!important}' : ''}</style></head><body><div class="stage" style="width:${w}px;height:${h}px;transform:scale(${k})">${html || ''}</div></body></html>`, [css, html, w, h, k, expand]);
  const onLoad = () => { if (!expand) ref.current?.contentDocument?.querySelectorAll('[data-top]').forEach((el) => { el.scrollTop = Number(el.dataset.top); }); };
  return (
    <div className="frame" style={{ width, height: h * k }}>
      <iframe ref={ref} title="screen" sandbox="allow-same-origin" srcDoc={doc} onLoad={onLoad} style={{ width, height: h * k }} />
      <div className="frame-over">{children?.(k)}</div>
    </div>
  );
}
