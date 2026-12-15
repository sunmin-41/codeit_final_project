'use client';
import { forwardRef, useEffect, useState } from 'react';

const SIDE_W = 300; // 오른쪽 패널 폭(px, 실제 화면 기준)
const SIDE_H = 170; // 아래쪽 패널 높이

// 설계 크기(402×874 등) 그대로 그리고 화면에 맞춰 축소·확대한다.
// side 가 있으면 그 자리를 비워 두고 화면을 줄인다(패널이 디자인을 가리지 않게).
// 오른쪽·아래쪽 중 화면이 더 크게 보이는 쪽에 둔다.
export const Stage = forwardRef(function Stage({ w, h, children, side }, ref) {
  const [fit, setFit] = useState({ scale: 1, mode: null });
  const hasSide = !!side;
  useEffect(() => {
    const calc = () => {
      const W = window.innerWidth; const H = window.innerHeight;
      if (!hasSide) return setFit({ scale: Math.min(W / w, H / h), mode: null });
      const right = Math.min((W - SIDE_W) / w, H / h);
      const bottom = Math.min(W / w, (H - SIDE_H) / h);
      setFit(right >= bottom ? { scale: right, mode: 'right' } : { scale: bottom, mode: 'bottom' });
    };
    calc(); window.addEventListener('resize', calc);
    return () => window.removeEventListener('resize', calc);
  }, [w, h, hasSide]);
  const { scale, mode } = fit;
  const pad = mode === 'right' ? { paddingRight: SIDE_W } : mode === 'bottom' ? { paddingBottom: SIDE_H } : undefined;
  return (
    <>
      <div className="stage-wrap" style={pad}>
        <div style={{ width: w * scale, height: h * scale }}>
          <div ref={ref} className="stage" style={{ width: w, height: h, transform: `scale(${scale})` }} data-w={w} data-h={h}>{children}</div>
        </div>
      </div>
      {mode && <aside className={`side side-${mode}`} style={mode === 'right' ? { width: SIDE_W } : { height: SIDE_H }}>{side}</aside>}
    </>
  );
});
