// Bujikaeru UT — guardian screens drawn from the original frames (Untitled.fig).
// Copy is the original's (verbatim). Buttons reuse guardian.js's data-act
// contract; hot areas are located from the original's own text lines, and
// inputs are overlaid on the original field positions.
import { figScreen, figScrollScreen, figSpec, registerFig } from './fig.js?v=20261215b';
import { FIG } from './fig-spec-guardian.js?v=20261215b';

registerFig(FIG);

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const W = 402;

function lineOf(sid, text, nth = 0) {
  const ls = (figSpec(sid)?.lines || []).filter((l) => l.text.replace(/\s+/g, '') === String(text).replace(/\s+/g, ''));
  return ls[nth] || null;
}
function linesOf(sid, pred) { return (figSpec(sid)?.lines || []).filter(pred); }
const btn = (box, act, v, label = '', extra = '') =>
  `<button class="fig-hot" style="left:${box[0]}px;top:${box[1]}px;width:${box[2]}px;height:${box[3]}px" data-act="${esc(act)}"${v !== undefined && v !== null ? ` data-v="${esc(v)}" data-id="${esc(v)}"` : ''} aria-label="${esc(label || act)}" ${extra}></button>`;
// Hot area around a text line: 'row' = full width row, 'cta' = 362-wide button, 'pad' = text + padding
function at(sid, text, act, v, mode = 'pad', nth = 0, extra = '') {
  const L = lineOf(sid, text, nth);
  if (!L) return '';
  const cx = L.align === 'CENTER' ? L.x + L.w / 2 : L.align === 'RIGHT' ? L.x + L.w : L.x;
  let box;
  if (mode === 'row') box = [0, L.y - 12, W, L.lh + 24];
  else if (mode === 'cta') box = [20, L.y + L.lh / 2 - 26, 362, 52];
  else if (mode === 'half') box = [cx - 85, L.y + L.lh / 2 - 26, 170, 52];
  else box = [(L.align === 'CENTER' ? cx - L.w / 2 : L.x) - 12, L.y - 10, L.w + 24, L.lh + 20];
  return btn(box, act, v, text, extra);
}
const back = (act, v) => btn([4, 52, 48, 44], act, v, 'back');
// Input placed exactly over an original value line (same font/colour), transparent background.
function input(L, bind, value, { type = 'text', focus = bind, placeholder = '', inputmode = '', width } = {}) {
  if (!L) return '';
  return `<input class="fig-input" style="left:${L.x}px;top:${L.y}px;width:${width || 300}px;height:${L.lh}px;font-size:${L.size}px;font-weight:${L.weight};color:${L.color || '#191F28'};line-height:${L.lh}px"
    type="${type}" ${inputmode ? `inputmode="${inputmode}"` : ''} data-bind="${esc(bind)}" data-focus="${esc(focus)}" value="${esc(value)}" placeholder="${esc(placeholder)}" autocomplete="off">`;
}

// ---------- registration wizard (S078–S103) ----------
const WIZ_FRAMES = [null,
  { key: 'name', empty: 'S079', filled: 'S080', error: 'S081', orig: '中村 莉子', ph: '例) 山田 花子' },
  { key: 'furigana', empty: 'S082', filled: 'S083', error: 'S084', orig: 'なかむら りこ', ph: '例) ヤマダ ハナコ' },
  { key: 'relation', empty: 'S085', filled: 'S086', error: 'S087', orig: 'ベビーシッター', ph: '例) 叔母、祖母、ベビーシッター' },
  { key: 'phone', empty: 'S088', filled: 'S089', error: 'S090', orig: '070-3318-2264', ph: '例) 090-1234-5678' },
  { key: 'birthDate', empty: 'S091', filled: 'S092', error: 'S093', orig: '2004/08/21', ph: '例) 1990/05/15' },
  { key: 'occupation', empty: 'S094', filled: 'S095', error: 'S096', orig: '大学生', ph: '例) 会社員' },
];
const ORIG_VALUES = { name: '中村 莉子', furigana: 'なかむら りこ', relation: 'ベビーシッター', phone: '070-3318-2264', birthDate: '2004/08/21', occupation: '大学生' };
const showDate = (v) => String(v || '').replace(/-/g, '/');

function wizardFig(w) {
  const d = w.data || {};
  // replace the original sample values shown for already-entered fields with what was typed
  const valueText = (sid, skipKey) => {
    const text = {};
    for (const [k, orig] of Object.entries(ORIG_VALUES)) {
      if (k === skipKey) continue;
      for (const L of linesOf(sid, (l) => l.text === orig || l.text === orig.replace(/\//g, '年').replace(/年(\d+)$/, '日'))) {
        text[L.id] = k === 'birthDate' ? showDate(d[k]) : (d[k] || '');
      }
    }
    return text;
  };
  if (w.step === 0) {
    return figScreen('S078', { extra: back('wiz-exit') + at('S078', 'はじめる', 'wiz-start-fig', null, 'cta') });
  }
  if (w.step >= 1 && w.step <= 6) {
    const F = WIZ_FRAMES[w.step];
    const val = w.step === 5 ? showDate(d[F.key]) : (d[F.key] || '');
    const sid = w.errors && w.errors[F.key] ? F.error : val ? F.filled : F.empty;
    const text = valueText(sid, F.key);
    // the active field's own value line (original sample or placeholder) becomes the input
    const own = lineOf(sid, F.orig) || linesOf(sid, (l) => l.y > 100 && l.y < 150 && l.size >= 15)[0] || lineOf(F.empty, F.ph);
    if (own) text[own.id] = null;
    const ph = lineOf(F.empty, F.ph);
    const field = own || ph;
    const clear = val ? btn([346, 112, 44, 34], 'wiz-clear', F.key, 'clear') : '';
    return figScreen(sid, {
      text,
      extra: back('wiz-back') + input(field && { ...field, color: '#191F28' }, `wizard.data.${F.key}`, val,
        { focus: `wiz-${F.key}`, placeholder: val ? '' : F.ph.replace(/^例\)\s*/, '例) '), inputmode: F.key === 'phone' ? 'tel' : '', width: 320 })
        + clear + '<button class="fig-hot" data-act="wiz-next" data-enter hidden></button>',
    });
  }
  if (w.step === 7) {
    const text = valueText('S097');
    return figScreen('S097', {
      text,
      extra: back('wiz-back') + ['occupation', 'birthDate', 'phone', 'relation', 'furigana', 'name']
        .map((k, i) => { const L = lineOf('S097', ORIG_VALUES[k]); return L ? btn([0, L.y - 30, W, 56], 'wiz-jump', String(6 - i), k) : ''; }).join('')
        + at('S097', 'はじめる', 'wiz-to-photo', null, 'cta'),
    });
  }
  if (w.step === 8) {
    return figScreen('S098', { extra: back('wiz-back') + at('S098', 'アルバムから選ぶ', 'wiz-photo', 'album', 'half') + at('S098', '写真を撮る', 'wiz-photo', 'camera', 'half') });
  }
  if (w.step === 9) return figScreen('S099', {});
  if (w.step === 10) {
    if (w.photoResult === 'fail') return figScreen('S101', { extra: at('S101', 'えらびなおす', 'wiz-photo-retry', null, 'cta') + at('S101', '別の写真を選ぶ', 'wiz-photo-retry') });
    return figScreen('S100', { extra: at('S100', 'この写真で登録する', 'wiz-photo-use', null, 'cta') + at('S100', '別の写真を選ぶ', 'wiz-photo-retry') });
  }
  if (w.step === 11) {
    const text = valueText('S102');
    return figScreen('S102', {
      text,
      extra: back('wiz-back') + ['name', 'furigana', 'relation', 'phone', 'birthDate', 'occupation']
        .map((k, i) => { const L = linesOf('S102', (l) => l.y > 600 && l.align === 'RIGHT')[i]; return L ? btn([0, L.y - 10, W, 40], 'wiz-jump', String(i + 1), k) : ''; }).join('')
        + at('S102', 'はじめる', 'wiz-register', null, 'cta'),
    });
  }
  if (w.step === 12) return figScreen('S103', { extra: at('S103', '確認しました', 'wiz-done', null, 'cta') });
  return null;
}

// ---------- agents (S055–S077) ----------
const EDIT_FRAMES = {
  name: { base: 'S057', ok: 'S058', error: 'S059' },
  furigana: { base: 'S060', ok: 'S061', error: 'S062' },
  relation: { base: 'S065', ok: 'S066', error: 'S067' },
  phone: { base: 'S069', ok: 'S070', error: 'S071' },
  birthDate: { base: 'S072', ok: 'S073', error: 'S074' },
  occupation: { base: 'S075', ok: 'S076', error: 'S077' },
};
function agentsFig(G, s) {
  if (G.agentId && G.sheet === 'editField' && EDIT_FRAMES[G.editField]) {
    const E = EDIT_FRAMES[G.editField];
    const sid = G.editError ? E.error : (G.editDirty ? E.ok : E.base);
    const field = linesOf(sid, (l) => l.y > 110 && l.y < 150 && l.size >= 15)[0];
    const text = {};
    if (field) text[field.id] = null;
    return figScreen(sid, {
      text,
      extra: btn([4, 52, 48, 44], 'close-sheet', null, 'back') + input(field, 'editValue', G.editValue, { focus: 'edit-value', inputmode: G.editField === 'phone' ? 'tel' : '', width: 320 })
        + btn([346, 112, 44, 34], 'edit-clear', null, 'clear') + at(sid, '変更する', 'confirm-edit', null, 'cta')
        + '<button class="fig-hot" data-act="confirm-edit" data-enter hidden></button>',
    });
  }
  if (G.agentId) {
    const a = s.agents.find((x) => String(x.id) === String(G.agentId));
    const verified = a ? !!(a.verifiedAt || a.verified === true) : true;
    const sid = G.sheet === 'kebab' ? 'S068' : verified ? 'S063' : 'S064';
    const rows = ['name', 'furigana', 'relation', 'phone', 'birthDate', 'occupation'];
    const valueLines = linesOf(sid, (l) => l.align === 'RIGHT' && l.y > 380);
    let extra = back('back-agents') + btn([350, 52, 48, 44], 'open-kebab', null, 'menu')
      + rows.map((k, i) => { const L = valueLines[i]; return L ? btn([0, L.y - 9, W, 40], 'edit-field', k, k) : ''; }).join('');
    if (G.sheet === 'kebab') {
      extra = back('back-agents') + btn([0, 0, W, 874], 'close-sheet', null, 'close') + at(sid, '情報を編集', 'kebab-edit', null, 'row')
        + at(sid, 'QRを再発行', 'kebab-qr', null, 'row') + at(sid, '代理人を削除', 'kebab-delete', null, 'row');
    }
    return figScreen(sid, { extra });
  }
  const unverified = s.agents.filter((x) => !(x.verifiedAt || x.verified === true));
  const sid = unverified.length ? 'S056' : 'S055';
  const text = {};
  if (unverified.length) {
    // the original's unverified row shows the newest unverified agent
    const u = unverified[unverified.length - 1];
    const L = linesOf(sid, (l) => l.text.includes('矢野 結衣') && l.y > 560).pop();
    if (L) text[L.id] = `${u.name || ''} (${u.furigana || ''})`;
  }
  const rowLines = linesOf(sid, (l) => /\(|（/.test(l.text) && l.size <= 12 && l.y > 150);
  const agentIds = s.agents.map((a) => a.id);
  return figScreen(sid, {
    text,
    extra: rowLines.map((L, i) => btn([0, L.y - 28, W, 56], 'open-agent', agentIds[Math.min(i, agentIds.length - 1)], 'agent')).join('')
      + at(sid, '代理人を追加', 'start-register', null, 'row')
      + (unverified.length ? at(sid, '認証されていない代理人がいます', 'open-agent', unverified[unverified.length - 1].id, 'row') : '')
      + tabbar(sid, 'agents'),
  });
}

// ---------- history (S034–S054) ----------
function historyFig(G, s) {
  if (G.histId) {
    const sid = { record: 'S051', health: 'S052', message: 'S053', fee: 'S054' }[G.histTab] || 'S051';
    return figScrollScreen(sid, {
      fixedExtra: back('back-history'),
      extra: back('back-history') + at(sid, '記録', 'hist-tab', 'record') + at(sid, '健康状態', 'hist-tab', 'health')
        + at(sid, 'メッセージ', 'hist-tab', 'message') + at(sid, '延長保育料', 'hist-tab', 'fee'),
    });
  }
  let sid;
  if (G.histMode === 'day') {
    sid = G.histTab === 'message' ? 'S040' : G.histTab === 'fee' ? 'S041' : 'S034';
  } else if (G.histMode === 'week') {
    sid = G.histMonthsOpen ? 'S050' : G.histListTab === 'fee' ? 'S049' : 'S048';
  } else {
    sid = G.histMonthsOpen ? 'S047' : G.histListTab === 'fee' ? 'S046' : 'S045';
  }
  let extra = tabbar(sid, 'history')
    + at(sid, '記録', 'hist-list-tab', 'record') + at(sid, '延長保育料', 'hist-list-tab', 'fee')
    + at(sid, '健康状態', 'hist-tab', 'health') + at(sid, 'メッセージ', 'hist-tab', 'message')
    + btn([330, 112, 60, 34], 'hist-mode-menu', null, 'mode');
  if (G.histModeMenu) {
    const menu = 'S036';
    return figScreen(menu, {
      extra: btn([0, 0, W, 874], 'hist-mode-menu', null, 'close') + at(menu, '日で見る', 'hist-mode', 'day', 'row')
        + at(menu, '週で見る', 'hist-mode', 'week', 'row') + at(menu, '月で見る', 'hist-mode', 'month', 'row') + tabbar(menu, 'history'),
    });
  }
  // list rows open the detail
  const rows = linesOf(sid, (l) => /^[0-9]$/.test(l.text) && l.size >= 16 && l.x < 40);
  const hist = s.history || [];
  const idFor = (day) => ((hist.find((h) => Number(String(h.date || '').slice(8, 10)) === Number(day)) || hist[0] || {}).id);
  extra += rows.map((L) => { const id = idFor(L.text); return id ? btn([0, L.y - 14, W, 60], 'open-history', id, 'record') : ''; }).join('');
  extra += btn([150, 225, 100, 40], 'hist-months-toggle', null, 'expand');
  const fixedExtra = tabbar(sid, 'history') + btn([330, 112, 60, 34], 'hist-mode-menu', null, 'mode');
  return figScrollScreen(sid, { extra, fixedExtra }, 103, 99);
}

// ---------- schedule sub-states (S002–S031) ----------
function scheduleFig(G, s) {
  const pickup = G.seg === 'pickup';
  if (G.confirmModal) {
    const sid = pickup ? 'S031' : 'S030';
    return figScreen(sid, { extra: at(sid, 'この内容で変更', 'confirm-modal-ok', null, 'cta') + at(sid, '閉じる', 'confirm-modal-close') });
  }
  if (G.healthPage) {
    const sid = G.health.temp ? 'S029' : 'S028';
    const L = linesOf(sid, (l) => /℃/.test(l.text))[0];
    const text = {}; if (L) text[L.id] = null;
    return figScrollScreen(sid, {
      text,
      fixedExtra: back('health-page-close'),
      extra: back('health-page-close') + input(L, 'health.temp', G.health.temp ? `${G.health.temp}` : '', { focus: 'health-temp', inputmode: 'decimal', placeholder: '36.5 ℃', width: 300 })
        + at(sid, '祖母に変更', 'health-page-save', null, 'cta'),
    });
  }
  if (G.calOpen && !G.sheet && s.cal) {
    // S002 (登園) / S008 (降園): expanded calendar, copied from the frame; only the selection follows the state.
    const sid = pickup ? 'S008' : 'S002';
    const c = s.cal; const sel = G.selDate || c.today;
    const COLS = [40, 94, 147, 201, 255, 308, 362]; const ROW0 = 212; const STEP = 48;
    const start = new Date(2026, 10, 29); // grid of the original starts on 11/29
    const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    const text = {}; const style = {}; const cover = []; let extra = '';
    // the original's frog sits on 12/3; clear it, then draw it on the selected day
    cover.push({ box: [233, 189, 44, 44], color: '#fff' });
    for (let i = 0; i < 35; i++) {
      const d = new Date(start); d.setDate(start.getDate() + i);
      const cx = COLS[i % 7]; const cy = ROW0 + STEP * Math.floor(i / 7);
      const day = iso(d);
      if (d.getMonth() !== 11) continue;
      const L = linesOf(sid, (l) => l.text === String(d.getDate()) && l.size === 16 && Math.abs(l.x + l.w / 2 - cx) < 12 && Math.abs(l.y + l.lh / 2 - cy) < 14)[0];
      if (day === c.today && day !== sel) {
        // today marker when another day is selected (as S004/S009)
        extra += `<img class="fig-img" src="/assets/fig/frog-cal-today.svg" style="position:absolute;left:${cx - 16}px;top:${cy - 18}px;width:32px;height:32px" alt="">`;
        if (L) style[L.id] = 'color:#4e5968;z-index:2';
      }
      if (day === sel) {
        extra += `<img class="fig-img" src="/assets/fig/frog-cal.svg" style="position:absolute;left:${cx - 16}px;top:${cy - 18}px;width:32px;height:32px" alt="">`;
        if (L) style[L.id] = 'color:#fff;z-index:2';
      } else if (L && d.getDate() === 3) {
        style[L.id] = 'color:#8b95a1';
      }
      extra += btn([cx - 26, cy - 24, 52, 48], 'cal-day', day, day);
    }
    const ids = (t) => linesOf(sid, (l) => l.text === t && l.size === 14);
    const self = ids('自分')[0]; if (self) text[self.id] = c.escort;
    const hero = linesOf(sid, (l) => l.size === 20 && /^\d/.test(l.text))[0]; if (hero) text[hero.id] = pickup ? c.pickup : c.arrival;
    const tm = linesOf(sid, (l) => l.size === 14 && /^\d+:\d+$/.test(l.text))[0]; if (tm) text[tm.id] = pickup ? c.pickup : c.arrival;
    const sub = linesOf(sid, (l) => /月\d+日 登園の付き添い/.test(l.text))[0];
    if (sub) { const m = /^(\d+)-(\d+)-(\d+)$/.exec(sel); if (m) text[sub.id] = `${Number(m[2])}月${Number(m[3])}日 登園の付き添い`; }
    extra += btn([180, 474, 42, 36], 'cal-toggle', null, 'collapse')
      + at(sid, '登園', 'seg', 'arrival') + at(sid, '降園', 'seg', 'pickup') + at(sid, '今日の体調', 'toggle-health', null, 'row') + at(sid, '付き添い', 'open-change-agent', null, 'row')
      + at(sid, '登園時間', 'open-time', null, 'row') + at(sid, '先生への伝言', 'open-message', null, 'row') + tabbar(sid);
    return figScreen(sid, { text, style, cover, extra });
  }
  if (G.sheet === 'changeAgent') {
    const sid = pickup ? (G.sheetMax ? 'S015' : 'S014') : (G.sheetMax ? 'S012' : 'S011');
    // rows of the original sheet, matched to the session's people by relation
    const REL = ['自分', 'パパ', '伯母', '叔母'];
    const rowIds = REL.map((rel) => (rel === '自分' ? 'self' : ((s.agents || []).find((a) => a.relation === rel) || {}).id || null));
    const sel = G.selectedAgentId || 'self';
    let extra = btn([0, 0, W, 120], 'close-sheet', null, 'close') + btn([150, 120, 100, 40], 'sheet-max', null, 'expand');
    const cover = []; const text = {};
    REL.forEach((rel, i) => {
      const L = linesOf(sid, (l) => l.text === rel && l.size === 16)[0];
      if (!L) return;
      const iy = L.y + 14.5;
      cover.push({ box: [358, iy, 24, 24], color: '#fff' });
      extra += `<img class="fig-img" src="/assets/fig/${String(rowIds[i]) === String(sel) ? 'check-on' : 'check-off'}.svg" style="position:absolute;left:358px;top:${iy}px;width:24px;height:24px" alt="">`;
      if (rowIds[i]) extra += btn([0, L.y - 14, W, 69], 'pick-agent', rowIds[i], rel);
    });
    const selAgent = (s.agents || []).find((a) => String(a.id) === String(sel));
    const cta = lineOf(sid, '祖母に変更');
    if (cta) text[cta.id] = `${sel === 'self' ? '自分' : (selAgent && selAgent.relation) || '代理人'}に変更`;
    return figScreen(sid, {
      text, cover,
      extra: extra + at(sid, '代理人を追加', 'sheet-add-agent', null, 'row') + at(sid, '祖母に変更', 'confirm-change-ask', null, 'cta'),
    });
  }
  if (G.sheet === 'changeTime') {
    const usual = pickup ? '14:00' : '8:30';
    const cur = G.newTime || (G.localTimes && G.localTimes[G.seg]) || usual;
    const toMin = (x) => { const [h, m] = x.split(':').map(Number); return h * 60 + m; };
    const diff = toMin(cur) - toMin(usual);
    const changed = diff !== 0;
    // S017/S022 = unchanged; S018 (登園), S023 (降園) = changed; S024 = 降園 + その他 (memo field)
    // S019 = 登園 with both answers chosen (CTA enabled in the original)
    const ready = changed && !!G.reason && (pickup ? (G.reason !== 'その他' || !!(G.reasonNote || '').trim()) : !!G.firstAfterIllness);
    const sid = pickup ? (changed ? (G.reason === 'その他' ? 'S024' : 'S023') : 'S022') : (changed ? (ready ? 'S019' : 'S018') : 'S017');
    const text = {}; const style = {}; const cover = []; let extra = btn([0, 0, W, changed ? 60 : 450], 'close-sheet', null, 'close');
    // picker values follow the state (the frame's 7/8/10 and 29/30/31 are dummy values)
    const [h, m] = cur.split(':').map(Number);
    const col = (x, pred) => linesOf(sid, (l) => pred(l) && Math.abs(l.x - x) < 12);
    const hourL = col(117, (l) => /^\d+$/.test(l.text)).sort((a, b) => a.y - b.y);
    const minL = col(270, (l) => /^\d+$/.test(l.text)).sort((a, b) => a.y - b.y);
    const pad = (n) => String(n).padStart(2, '0');
    if (hourL.length === 3) { [h - 1, h, h + 1].forEach((v, i) => { text[hourL[i].id] = String(v); }); }
    if (minL.length === 3) { [(m + 59) % 60, m, (m + 1) % 60].forEach((v, i) => { text[minL[i].id] = pad(v); }); }
    if (hourL.length === 3) {
      const yTop = hourL[0].y - 10; const yBot = hourL[2].y - 10;
      extra += btn([20, yTop, 181, 40], 'time-step', '-1h', 'hour -1') + btn([20, yBot, 181, 40], 'time-step', '1h', 'hour +1')
        + btn([201, yTop, 181, 40], 'time-step', '-1', 'minute -1') + btn([201, yBot, 181, 40], 'time-step', '1', 'minute +1');
    }
    if (changed) {
      // いつもより … : the three original runs are replaced by one centred line with the same styles
      const parts = linesOf(sid, (l) => Math.abs(l.y - 331) < 2);
      parts.forEach((l) => { text[l.id] = null; });
      const a = Math.abs(diff); const span = `${Math.floor(a / 60) ? Math.floor(a / 60) + '時間' : ''}${a % 60 ? (a % 60) + '分' : ''}`;
      const tail = pickup ? (diff < 0 ? ['早', 'くお迎えです'] : ['遅', 'くお迎えです']) : ['', diff > 0 ? '遅いです' : '早いです'];
      extra += `<div class="fig-l" style="left:0;top:331px;width:${W}px;text-align:center;font-size:14px;line-height:21px;font-weight:500;color:#6b7684">いつもより<span style="color:#12b886;font-weight:700;margin:0 4px">${esc(span + tail[0])}</span>${esc(tail[1])}</div>`;
      const CHIPS = [['通院', [20, 407, 54, 40]], ['家庭の用事', [82, 407, 96, 40]], ['その他', [186, 407, 68, 40]]];
      const chip = (label, box, on, act, v) => {
        const L = linesOf(sid, (l) => l.text === label && l.y > 380)[0];
        if (L) style[L.id] = on ? 'color:#12b886;z-index:2' : 'color:#6b7684;z-index:2';
        cover.push({ box, color: '#fff' });
        return `<div style="position:absolute;left:${box[0]}px;top:${box[1]}px;width:${box[2]}px;height:${box[3]}px;box-sizing:border-box;border-radius:8px;border:1px solid ${on ? '#12b886' : '#e5e8eb'};background:${on ? '#eff8f5' : '#fff'};pointer-events:none"></div>`
          + btn(box, act, v, label);
      };
      extra += CHIPS.map(([l, b]) => chip(l, b, G.reason === l, 'pick-reason', l)).join('');
      if (!pickup) {
        extra += chip('はい', [20, 502, 177, 39], G.firstAfterIllness === 'はい', 'pick-first', 'はい')
          + chip('いいえ', [205, 502, 177, 39], G.firstAfterIllness === 'いいえ', 'pick-first', 'いいえ');
      }
      if (sid === 'S024') {
        const ph = linesOf(sid, (l) => /^例\)/.test(l.text))[0]; const cnt = linesOf(sid, (l) => /\/100$/.test(l.text))[0];
        if (ph) text[ph.id] = null;
        if (cnt) text[cnt.id] = `${(G.reasonNote || '').length}/100`;
        if (ph) extra += `<textarea class="fig-input" style="left:${ph.x}px;top:${ph.y}px;width:330px;height:56px;font-size:14px;line-height:${ph.lh}px;color:#191F28;resize:none" maxlength="100" data-bind="reasonNote" data-focus="reason-note" placeholder="${esc(ph.text)}">${esc(G.reasonNote || '')}</textarea>`;
      }
    }
    const ctaL = lineOf(sid, '祖母に変更');
    const greyCta = ctaL && ctaL.color !== '#ffffff';
    if (greyCta && ready) {
      // enabled look taken from S017/S019's CTA (#12b886, white label) — the 降園 originals have no enabled frame
      cover.push({ box: [20, 790, 362, 52], color: '#12b886', radius: 12 });
      style[ctaL.id] = 'color:#fff;z-index:2';
    }
    const ctaBtn = ctaL ? btn([20, 790, 362, 52], 'confirm-time', null, '祖母に変更', changed && !ready ? 'disabled' : '') : '';
    return figScreen(sid, { text, style, cover, extra: extra + ctaBtn });
  }
  if (G.sheet === 'sendMessage') {
    const sid = G.teacherNote ? 'S027' : 'S026';
    const L = linesOf(sid, (l) => l.y > 560 && l.size <= 12 && !/\/100/.test(l.text))[0];
    const text = {}; if (L) text[L.id] = null;
    const cnt = linesOf(sid, (l) => /\/100/.test(l.text))[0];
    if (cnt) text[cnt.id] = `${(G.teacherNote || '').length}/100`;
    return figScreen(sid, {
      text,
      extra: btn([0, 0, W, 500], 'close-sheet', null, 'close')
        + (L ? `<textarea class="fig-input" style="left:${L.x}px;top:${L.y}px;width:330px;height:60px;font-size:${L.size}px;line-height:${L.lh}px;color:#191F28;resize:none" data-bind="teacherNote" data-focus="teacher-note" placeholder="例) ぐっすり眠れて、今朝はとても元気です。">${esc(G.teacherNote)}</textarea>` : '')
        + at(sid, '祖母に変更', 'confirm-message', null, 'cta'),
    });
  }
  return null;
}

function tabbar(sid, on) {
  const labels = [['ホーム', 'home'], ['出欠履歴', 'history'], ['登降園管理', 'schedule'], ['代理人管理', 'agents']];
  return labels.map(([txt, k]) => {
    const L = linesOf(sid, (l) => l.text === txt && l.y > 760).pop();
    return L ? btn([L.x + L.w / 2 - 50, L.y - 30, 100, 54], 'tab', k, txt) : '';
  }).join('');
}

/** @returns {string|null} */
export function guardianFigHTML(G, s) {
  if (G.wizard) return wizardFig(G.wizard);
  if (G.tab === 'agents') return agentsFig(G, s);
  if (G.tab === 'history') return historyFig(G, s);
  if (G.tab === 'schedule') return scheduleFig(G, s);
  return null;
}
