'use client';
import { forwardRef, useEffect, useState } from 'react';

// 설계 크기(402×874 등) 그대로 그리고 화면에 맞춰 축소·확대한다.
export const Stage = forwardRef(function Stage({ w, h, children }, ref) {
  const [scale, setScale] = useState(1);
  useEffect(() => {
    const fit = () => setScale(Math.min(window.innerWidth / w, window.innerHeight / h));
    fit(); window.addEventListener('resize', fit);
    return () => window.removeEventListener('resize', fit);
  }, [w, h]);
  return (
    <div className="stage-wrap">
      <div style={{ width: w * scale, height: h * scale }}>
        <div ref={ref} className="stage" style={{ width: w, height: h, transform: `scale(${scale})` }} data-w={w} data-h={h}>{children}</div>
      </div>
    </div>
  );
});
