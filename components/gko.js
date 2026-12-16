// 한국어 화면(Figma [KR])에서 쓰는 인물 표기와 조사 처리
// 기본 인물만 바꾼다. 사용자가 관계·이름을 고쳤거나 새로 등록한 대리인은 입력한 그대로 보여 준다.
const KO = {
  self: { rel: '自分', ko: '나', kanaKo: '사토 미사키' },
  'guardian-papa': { rel: 'パパ', ko: '아빠', name: '佐藤 健太', kanaKo: '사토 켄타' },
  'agent-grandma': { rel: '伯母', ko: '이모', name: '矢野 葵', kanaKo: '야노 아오이' },
  'agent-aunt': { rel: '叔母', ko: '이모', name: '矢野 結衣', kanaKo: '야노 유이' },
  'agent-famisapo': { rel: 'ファミサポ (提供会員)', ko: '패밀리 서포트', full: '패밀리 서포트 (돌봄 제공 회원)', name: '高橋 和子', kanaKo: '타카하시 카즈코' },
};

const short = (r = '') => r.split(' (')[0];
export const relOf = (a, lang) => {
  const k = KO[a?.id];
  if (lang === 'ko' && k && a.relation === k.rel) return k.ko;
  return short(a?.relation);
};
// 상세 화면의 관계(괄호 설명 포함)
export const relFullOf = (a, lang) => {
  const k = KO[a?.id];
  if (lang === 'ko' && k && a.relation === k.rel) return k.full || k.ko;
  return a?.relation;
};
// 기본 직업 표기
const OCC = { 大学院生: '대학원생', 主婦: '주부', 会社員: '회사원', 無職: '무직', 大学生: '대학생' };
export const occOf = (a, lang) => (lang === 'ko' && OCC[a?.occupation]) || a?.occupation;
export const kanaOf = (a, lang) => {
  const k = KO[a?.id];
  if (lang === 'ko' && k && (!k.name || a.name === k.name)) return k.kanaKo;
  return a?.kana;
};

// 받침에 따라 조사 고르기: ro('이모') → '이모로', ro('패밀리 서포트') → '패밀리 서포트로'
const jong = (w) => { const c = (w || '').charCodeAt(w.length - 1) - 0xac00; return c < 0 || c > 11171 ? -1 : c % 28; };
export const ro = (w) => { const j = jong(w); return w + (j === -1 ? '(으)로' : j === 0 || j === 8 ? '로' : '으로'); };
export const ga = (w) => { const j = jong(w); return w + (j === -1 ? '이(가)' : j === 0 ? '가' : '이'); };
export const eun = (w) => { const j = jong(w); return w + (j === -1 ? '은(는)' : j === 0 ? '는' : '은'); };
