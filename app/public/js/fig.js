// Bujikaeru UT — renders an original Figma frame (Untitled.fig) as a screen.
// The frame's shapes, icons and photos come from a text-free render of the
// frame itself (assets/fig/bg/<ID>.jpg); every text line is real HTML placed
// at the line box Figma laid out (fig-spec.js). Screens override text by node
// id, cover parts of the backdrop, and add buttons ("hot" areas) or extra HTML.
const FIG = {};
export function registerFig(specs) { Object.assign(FIG, specs); }

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const FAMILY = (f) => `'${f || 'Noto Sans JP'}','Noto Sans JP','Noto Sans KR',sans-serif`;

export function figSpec(sid) { return FIG[sid]; }

function lineStyle(L, W) {
  const base = `top:${L.y}px;height:${L.lh}px;line-height:${L.lh}px;font-size:${L.size}px;font-weight:${L.weight};` +
    `color:${L.stroke || L.color || '#191F28'};font-family:${FAMILY(L.family)};${L.ls ? `letter-spacing:${L.ls}px;` : ''}`;
  if (L.align === 'CENTER') return `${base}left:${L.x + L.w / 2}px;transform:translateX(-50%)`;
  if (L.align === 'RIGHT') return `${base}left:${L.x + L.w}px;transform:translateX(-100%)`;
  return `${base}left:${L.x}px`;
}

function lineHTML(L, W) {
  const inner = L.runs
    ? L.runs.map((r) => `<span style="color:${r.color || L.color};font-weight:${r.weight};font-size:${r.size}px">${esc(r.t)}</span>`).join('')
    : esc(L.text);
  return `<div class="fig-l" data-fid="${L.id}" style="${lineStyle(L, W)}">${inner}</div>`;
}

// Replacement text for a node: keeps the first line's box/style; multi-line
// nodes wrap inside the node box.
function replaced(lines, value, W, extraStyle = '') {
  const L = lines[0];
  const multi = L.nlines > 1 || String(value).includes('\n');
  if (!multi) return `<div class="fig-l" data-fid="${L.id}" style="${lineStyle(L, W)};${extraStyle}">${value && value.__html ? value.__html : esc(value)}</div>`;
  const b = L.box;
  const ta = L.align === 'CENTER' ? 'center' : L.align === 'RIGHT' ? 'right' : 'left';
  return `<div class="fig-l fig-wrap" data-fid="${L.id}" style="left:${b[0]}px;top:${L.y}px;width:${b[2]}px;line-height:${L.lh}px;font-size:${L.size}px;font-weight:${L.weight};color:${L.stroke || L.color};font-family:${FAMILY(L.family)};text-align:${ta};white-space:pre-wrap;${extraStyle}">${value && value.__html ? value.__html : esc(value)}</div>`;
}

/**
 * @param {string} sid original frame id (S104…)
 * @param {object} o
 *   text:  { nodeId: string|{__html}|null }   replace (null hides) a text node
 *   style: { nodeId: css }                    extra css for a text node
 *   cover: [{ box:[x,y,w,h], color, radius }]  paint over part of the backdrop
 *   hot:   [{ box:[x,y,w,h], act, v, label, attrs }]  transparent buttons
 *   extra: html appended last (absolute children)
 *   bg:    alternative backdrop frame id
 */
export function figScreen(sid, o = {}) {
  const S = FIG[sid];
  if (!S) return `<div>missing frame ${esc(sid)}</div>`;
  const text = o.text || {}; const style = o.style || {};
  const byId = new Map();
  for (const L of S.lines) { if (!byId.has(L.id)) byId.set(L.id, []); byId.get(L.id).push(L); }
  let html = '';
  const dev = o.device === false ? [] : (S.device || []);
  const inDev = (L) => dev.some((d) => L.y + L.lh / 2 >= d.box[1] && L.y + L.lh / 2 <= d.box[1] + d.box[3] && L.x + 1 >= d.box[0] && L.x <= d.box[0] + d.box[2]);
  for (const c of [...dev, ...(o.cover || [])]) {
    html += `<div class="fig-cover" style="left:${c.box[0]}px;top:${c.box[1]}px;width:${c.box[2]}px;height:${c.box[3]}px;background:${c.color || '#fff'};${c.radius ? `border-radius:${c.radius}px;` : ''}${c.css || ''}"></div>`;
  }
  for (const [id, lines0] of byId) {
    const lines = lines0.filter((L) => !inDev(L));
    if (!lines.length) continue;
    if (Object.prototype.hasOwnProperty.call(text, id)) {
      const v = text[id];
      if (v === null || v === undefined || v === '') continue;
      html += replaced(lines, v, S.w, style[id] || '');
    } else {
      for (const L of lines) html += style[id] ? lineHTML(L, S.w).replace(/style="([^"]*)"/, (m, a) => `style="${a};${style[id]}"`) : lineHTML(L, S.w);
    }
  }
  for (const h of o.hot || []) {
    const b = h.box;
    html += `<button class="fig-hot" style="left:${b[0]}px;top:${b[1]}px;width:${b[2]}px;height:${b[3]}px" data-act="${esc(h.act)}"${h.v !== undefined ? ` data-v="${esc(h.v)}"` : ''} aria-label="${esc(h.label || h.act)}"${h.attrs ? ' ' + h.attrs : ''}${h.disabled ? ' disabled' : ''}></button>`;
  }
  html += o.extra || '';
  const bg = o.bg ? FIG[o.bg].bg : S.bg;
  return `<div class="fig-screen ${o.cls || ''}" data-frame="${esc(sid)}" style="width:${S.w}px;height:${S.h}px;background:#fff url('${bg}') 0 0/${S.w}px ${S.h}px no-repeat">${html}</div>`;
}

/**
 * Tall frame shown in a phone viewport: the header (top px) and tab bar (bottom px) stay put while the
 * middle scrolls, as on the device. Each part shows the same original frame through a window.
 * o.fixedExtra: hot areas placed in the fixed parts (frame coordinates).
 */
export function figScrollScreen(sid, o = {}, top = 103, bottom = 0) {
  const S = FIG[sid];
  if (!S || S.h <= 874) return figScreen(sid, o);
  const part = (y0, h, cls, inner) => `<div class="fig-part ${cls}" style="height:${h}px"><div style="position:absolute;left:0;top:${-y0}px">${inner}</div></div>`;
  const fixed = figScreen(sid, { text: o.text, style: o.style, cover: o.cover, extra: o.fixedExtra || '', device: o.device });
  let html = part(0, top, 'fig-sticky-top', fixed);
  html += part(top, S.h - top - bottom, 'fig-mid', figScreen(sid, o));
  if (bottom) html += part(S.h - bottom, bottom, 'fig-sticky-bottom', fixed);
  return `<div class="fig-scroll" style="width:${S.w}px">${html}</div>`;
}

export const FIG_CSS = `
.fig-scroll{position:relative;margin:0 auto}
.fig-part{position:relative;overflow:hidden;width:100%}
.fig-sticky-top{position:sticky;top:0;z-index:3}
.fig-sticky-bottom{position:sticky;bottom:0;z-index:3}
.fig-screen{position:relative;overflow:hidden;flex:none;-webkit-font-smoothing:antialiased}
.fig-l{position:absolute;white-space:pre;margin:0;pointer-events:none}
.fig-img{pointer-events:none}
.fig-wrap{white-space:pre-wrap}
.fig-cover{position:absolute}
.fig-hot{position:absolute;padding:0;margin:0;border:0;background:transparent;cursor:pointer;-webkit-tap-highlight-color:transparent}
.fig-hot:focus-visible{outline:3px solid rgba(18,184,134,.6);outline-offset:2px}
.fig-hot:disabled{cursor:default}
.fig-input{position:absolute;border:0;outline:0;background:transparent;padding:0;margin:0;font-family:'Noto Sans JP',sans-serif}
`;
