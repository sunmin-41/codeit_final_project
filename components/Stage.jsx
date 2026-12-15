'use client';
import { forwardRef, useEffect, useRef, useState } from 'react';
import { useLang } from './Lang';

const SIDE_W = 320; // 왼쪽 패널 폭(px, 실제 화면 기준)
const MOBILE_MAX = 767; // 이 폭 이하(휴대폰)는 패널 자리를 비우지 않고 화면 안에 접을 수 있는 카드로 띄운다

// 설계 크기(402×874 등) 그대로 그리고 화면에 맞춰 축소·확대한다.
// 넓은 화면: side 를 왼쪽 패널에 두고 나머지 공간에 화면을 맞춘다(가리지 않음).
// 휴대폰: 화면을 꽉 채우고 side 는 화면 위에 띄우되 완전히 접을 수 있다.
//   sideKey 가 바뀌면(새 미션·새 메시지) 접혀 있어도 다시 펼친다.
export const Stage = forwardRef(function Stage({ w, h, children, side, sideKey }, ref) {
  const { L } = useLang();
  const [view, setView] = useState({ scale: 1, mobile: false });
  const [open, setOpen] = useState(true);
  const lastKey = useRef(sideKey);
  const hasSide = !!side;
  useEffect(() => {
    const fit = () => {
      const W = window.innerWidth; const H = window.innerHeight;
      const mobile = hasSide && W <= MOBILE_MAX;
      const reserve = hasSide && !mobile ? SIDE_W : 0;
      setView({ scale: Math.min((W - reserve) / w, H / h), mobile });
    };
    fit(); window.addEventListener('resize', fit);
    return () => window.removeEventListener('resize', fit);
  }, [w, h, hasSide]);
  useEffect(() => {
    if (lastKey.current !== sideKey) { lastKey.current = sideKey; setOpen(true); }
  }, [sideKey]);
  const { scale, mobile } = view;
  const panel = !hasSide ? null : !mobile ? <aside className="side" style={{ width: SIDE_W }}>{side}</aside>
    : open ? (
      <aside className="side side-mobile">
        <button type="button" className="side-fold" onClick={() => setOpen(false)} aria-expanded="true">{L('閉じる', '접기')} ▲</button>
        {side}
      </aside>
    ) : <button type="button" className="side-tab" onClick={() => setOpen(true)} aria-expanded="false" aria-label={L('ミッションを見る', '미션 보기')}>🐸<span>{L('ミッション', '미션')}</span></button>;
  return (
    <>
      {panel}
      <div className="stage-wrap" style={hasSide && !mobile ? { paddingLeft: SIDE_W } : undefined}>
        <div style={{ width: w * scale, height: h * scale }}>
          <div ref={ref} className="stage" style={{ width: w, height: h, transform: `scale(${scale})` }} data-w={w} data-h={h}>{children}</div>
        </div>
      </div>
    </>
  );
});
