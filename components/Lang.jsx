'use client';
import { createContext, useContext, useEffect, useState } from 'react';

const Ctx = createContext({ lang: 'ja', setLang: () => {}, L: (ja) => ja });
export const useLang = () => useContext(Ctx);

export function LangProvider({ children }) {
  const [lang, set] = useState('ja'); // 기본 일본어, 기기(브라우저)마다 저장
  useEffect(() => { try { if (localStorage.getItem('ut-lang') === 'ko') set('ko'); } catch {} }, []);
  useEffect(() => { document.documentElement.lang = lang; }, [lang]);
  const setLang = (l) => { set(l); try { localStorage.setItem('ut-lang', l); } catch {} };
  return <Ctx.Provider value={{ lang, setLang, L: (ja, ko) => (lang === 'ko' ? ko : ja) }}>{children}</Ctx.Provider>;
}

export function LangSwitch({ className = '' }) {
  const { lang, setLang } = useLang();
  return (
    <div className={`lang ${className}`} role="group" aria-label="language">
      {[['ja', '日本語'], ['ko', '한국어']].map(([v, t]) => (
        <button key={v} type="button" className={lang === v ? 'on' : ''} aria-pressed={lang === v} onClick={() => setLang(v)}>{t}</button>
      ))}
    </div>
  );
}
