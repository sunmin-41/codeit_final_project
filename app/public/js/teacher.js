// Bujikaeru UT — teacher tablet (1210x834), redesigned to the original
// frames S104 home / S105 gate / S108+S110 gate detail & staff call /
// S113+S114 attendance / S116 child info. State lives on the server; this
// module only keeps UI state so language switches / snapshot re-renders
// preserve the current screen, modal and selections. All API actions and
// payloads are unchanged from the previous implementation.

import { teacherFigHTML, TEACHER_FIG_CSS } from './teacher-fig.js?v=20261215b';
import { FIG_CSS } from './fig.js?v=20261215b';

const ui = {
  screen: 'home', // home | gate | attendance | children | gateDetail | childDetail | records
  segment: 'pickup', // pickup | arrival
  filter: 'all', // all | arrival | absent
  sortAsc: true,
  childId: null,
  childReturn: 'children',
  eventId: null,
  recordId: null,
  modal: null, // gateOpen | handover | staff | record
  gateWho: 'agent',
  staffMsgKey: 'common.staffWait',
  modalReturn: null,
  talking: false,
  busy: null,
  blocked: null, // SAFETY_BLOCKED message from the server
  error: null,
  notice: null,
  access: { voice: false, lower: false, larger: false },
  searchQuery: '',
  msgDraft: null,
};

let clockTimer = null;

// S110 presets: selecting one displays it on the kiosk immediately (flow).
const STAFF_MESSAGES = [
  ['common.staffWait', '少々お待ちください', '잠시만 기다려 주세요'],
  ['common.staffBox', '宅配便は横のボックスに入れてください', '택배는 옆 박스에 넣어 주세요'],
  ['common.staffComing', '今から確認に行きます', '지금 확인하러 갈게요'],
  ['common.staffRegisterFirst', '先に保護者アプリで登録してください', '먼저 보호자 앱에서 등록해 주세요'],
];

const ASSET = '/assets/';

function pick(obj, keys) {
  if (!obj) return undefined;
  for (const k of keys) if (obj[k] !== undefined && obj[k] !== null && obj[k] !== '') return obj[k];
  return undefined;
}

export function renderTeacher(root, ctx) {
  // Design-inspection hook (read/drive UI state from automated captures; no effect on behaviour).
  window.__ut = { state: ui, rerender: () => ctx.rerender(), ctx };
  const t = ctx.t;
  const esc = ctx.esc;
  const lang = ctx.getLang ? ctx.getLang() : 'ja';
  // Original-frame wording whose i18n keys do not exist yet: use the key
  // when i18n provides it, otherwise fall back to the ja/ko pair inline.
  // (Keys are listed in the handover report for i18n.js.)
  const L = (key, ja, ko, vars) => {
    const v = t(key, vars);
    if (v !== key) return v;
    let s = lang === 'ko' ? ko : ja;
    if (vars) s = s.replace(/\{(\w+)\}/g, (m, n) => (vars[n] == null ? m : String(vars[n])));
    return s;
  };
  const state = ctx.state || (ctx.snapshot && ctx.snapshot.state) || {};
  const children = state.children || [];
  const agents = state.agents || [];
  const classList = state.classList || [];
  const gateEvents = state.gateEvents || [];
  const history = state.history || [];
  const notices = state.notices || [];
  const handover = state.handover || {};
  const assignment = state.assignment || {};
  const auth = state.auth || {};
  const staffCall = state.staffCall || null;

  const childById = (id) => children.find((c) => String(c.id) === String(id));
  const agentById = (id) => agents.find((a) => String(a.id) === String(id));
  const hChild = childById(pick(handover, ['childId']) ?? pick(assignment, ['childId']))
    || (classList[0] ? childById(classList[0].childId) : null) || children[0] || null;
  const hAgent = agentById(pick(handover, ['agentId']) ?? pick(assignment, ['agentId', 'todayAgentId', 'pickupAgentId']))
    || agents[0] || null;
  const hState = handover.state || 'awaiting_arrival';
  const verified = Boolean(handover.verifiedAt) || ['verified', 'prep_started', 'gate_opened', 'handed_over'].includes(hState);
  const blockedState = ['auth_failed', 'blocked_unregistered'].includes(hState);
  const staffActive = Boolean(staffCall && staffCall.status && staffCall.status !== 'closed' && staffCall.status !== 'ended');
  const prepDone = ['prep_started', 'gate_opened', 'handed_over'].includes(hState);
  const handed = hState === 'handed_over';

  const className = pick(state, ['className'])
    || (hChild && hChild.className)
    || (classList[0] && classList[0].className)
    || (children[0] && children[0].className) || '';
  const teacherName = pick(state, ['teacherName', 'teacher'])
    || L('common.teacherName', '伊藤 直子 先生', '이토 나오코 선생님');

  const dupNames = new Set();
  {
    const seen = new Map();
    for (const c of children) seen.set(c.name, (seen.get(c.name) || 0) + 1);
    for (const [name, n] of seen) if (n > 1) dupNames.add(name);
  }
  const isDup = (c) => Boolean(c && c.identityRequired && dupNames.has(c.name));
  const identityOkFor = (c) => Boolean(handover.identityConfirmedAt || (c && c.identityConfirmedAt));

  const fmt = (iso) => (iso ? esc(ctx.fmtTime(iso)) : '—');
  const avatar = (name, cls = '') =>
    `<span class="avatar ${cls}" aria-hidden="true">${esc(String(name || '?').trim().charAt(0) || '?')}</span>`;

  // Photos: only the seeded handover child / known agents have real photos;
  // everyone else keeps the initial avatar (original frames do the same).
  function childPhoto(childOrId, cls = 't-photo') {
    const c = typeof childOrId === 'object' ? childOrId : childById(childOrId);
    if (c && hChild && String(c.id) === String(hChild.id))
      return `<img class="${cls}" src="${ASSET}child.png" alt="" aria-hidden="true">`;
    return avatar(c ? c.name : '', cls === 't-photo' ? '' : cls);
  }
  function agentPhoto(agent, cls = 't-photo') {
    const a = typeof agent === 'object' ? agent : agentById(agent);
    const src = a && (/aunt/.test(String(a.id)) || a.relation === '叔母') ? 'agent-aunt.jpg'
      : a && (/grand/.test(String(a.id)) || a.relation === '祖母') ? 'agent-grandma.jpg' : null;
    if (src) return `<img class="${cls}" src="${ASSET}${src}" alt="" aria-hidden="true">`;
    return avatar(a ? a.name : '', cls === 't-photo' ? '' : cls);
  }
  // Guardian colour-coding (design system: guardian1 blue / 2 red / 3 orange).
  function relationDot(relation) {
    const cls = relation === '父' ? 't-dot-1' : relation === '母' ? 't-dot-2' : 't-dot-3';
    return `<span class="t-dot ${cls}" aria-hidden="true"></span>`;
  }
  const isAgentRelation = (relation, name) =>
    Boolean(name && agents.some((a) => a.name === name))
    || ['叔母', '叔父', '祖母', '祖父', 'シッター', 'ベビーシッター'].includes(relation);
  const agentBadge = (relation, name) => (isAgentRelation(relation, name)
    ? `<span class="badge badge-green t-agent-badge">${esc(t('common.agent'))}</span>` : '');

  const noticeTitle = (n) => (typeof n === 'string' ? n
    : pick(n, lang === 'ko' ? ['titleKo', 'title', 'titleJa', 'from'] : ['titleJa', 'title', 'titleKo', 'from'])
      || t('common.notice'));
  const noticeBody = (n) => (typeof n === 'string' ? ''
    : pick(n, lang === 'ko' ? ['bodyKo', 'body', 'message', 'bodyJa'] : ['bodyJa', 'body', 'message', 'bodyKo']) || '');

  function statusBadge(status) {
    const s = String(status || '');
    if (/done|complete|handed|picked/i.test(s))
      return `<span class="badge badge-green">${esc(t('common.handoverDone'))}</span>`;
    if (/arrived|present|verified/i.test(s))
      return `<span class="badge badge-green">${esc(L('common.inSchool', '園内', '원내'))}</span>`;
    if (/late/i.test(s)) return `<span class="badge badge-red">${esc(t('common.late'))}</span>`;
    if (/absent/i.test(s)) return `<span class="badge badge-gray">${esc(t('common.absence'))}</span>`;
    if (/fail|block|unregistered/i.test(s)) return `<span class="badge badge-red">${esc(t('common.blocked'))}</span>`;
    if (/prep/i.test(s)) return `<span class="badge badge-green">${esc(t('common.prepStartedNotice'))}</span>`;
    if (/wait|pending|await/i.test(s)) return `<span class="badge badge-gray">${esc(t('common.waiting'))}</span>`;
    return s ? `<span class="badge badge-gray">${esc(s)}</span>` : '';
  }

  function handoverLabel(s) {
    const map = {
      awaiting_arrival: 'common.waiting',
      auth_in_progress: 'common.verifying',
      verified: 'common.verified',
      auth_failed: 'common.faceFail',
      blocked_unregistered: 'common.unregisteredTitle',
      awaiting_first_visit_code: 'common.codeTitle',
      prep_started: 'common.prepStartedNotice',
      gate_opened: 'common.gateOpen',
      handed_over: 'common.handoverDone',
      cancelled: 'common.cancel',
      expired: 'common.expired',
    };
    return t(map[s] || 'common.status');
  }

  // Inline icons (24px base, stroke currentColor). Original glyphs are
  // vector instances whose exact shapes are not in the measured doc.
  const ICONS = {
    bell: '<path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/>',
    kebab: '<circle cx="12" cy="5" r="1.6" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="1.6" fill="currentColor" stroke="none"/><circle cx="12" cy="19" r="1.6" fill="currentColor" stroke="none"/>',
    chevR: '<path d="m9 6 6 6-6 6"/>',
    chevL: '<path d="m15 6-6 6 6 6"/>',
    search: '<circle cx="11" cy="11" r="7"/><path d="m21 21-4.3-4.3"/>',
    phone: '<path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6A19.79 19.79 0 0 1 2.12 4.18 2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.13.96.36 1.9.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.91.34 1.85.57 2.81.7A2 2 0 0 1 22 16.92z"/>',
    mail: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/>',
    mic: '<rect x="9" y="2" width="6" height="12" rx="3"/><path d="M5 10a7 7 0 0 0 14 0"/><path d="M12 19v3"/>',
    send: '<path d="m22 2-7 20-4-9-9-4Z"/><path d="M22 2 11 13"/>',
    check: '<path d="M20 6 9 17l-5-5"/>',
    video: '<rect x="2" y="6" width="13" height="12" rx="2"/><path d="m15 10 7-3v10l-7-3"/>',
    door: '<path d="M13 4h3a2 2 0 0 1 2 2v14"/><path d="M2 20h20"/><path d="M13 20V5.5A1.5 1.5 0 0 0 11.5 4h-5A1.5 1.5 0 0 0 5 5.5V20"/><circle cx="10.5" cy="12" r="1" fill="currentColor" stroke="none"/>',
    expand: '<path d="M15 3h6v6"/><path d="m21 3-7 7"/><path d="M9 21H3v-6"/><path d="m3 21 7-7"/>',
  };
  const icon = (name, size = 24) =>
    `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name] || ''}</svg>`;

  function eventKind(ev) {
    const s = `${ev.type || ''} ${ev.status || ''}`.toLowerCase();
    const warn = /unregistered|staff|fail|block|reject|late/.test(s) || ev.status === 'warn';
    let label = ev.title || '';
    if (!label) {
      if (/unregistered/.test(s)) label = L('teacher.unregisteredVisitor', '認証されていない訪問者', '인증되지 않은 방문자');
      else if (/staff/.test(s)) label = L('teacher.staffCallTitle', '職員呼び出し', '직원 호출');
      else if (/qr/.test(s)) label = L('teacher.qrFailTitle', 'QR認証 2回失敗', 'QR 인증 2회 실패');
      else if (/face|fail|block|reject/.test(s)) label = L('teacher.faceFailTitle', '顔認証の失敗', '얼굴 인증 실패');
      else if (/late/.test(s)) label = L('teacher.lateTitle', '降園予定時刻を過ぎました', '하원 예정 시각이 지났습니다');
      else if (/handed|handover/.test(s)) label = t('common.handoverDone');
      else if (/gate/.test(s)) label = t('common.gateOpen');
      else if (/prep/.test(s)) label = t('common.prepStartedNotice');
      else if (/verif|auth.*(ok|success|complete)/.test(s)) label = t('common.authComplete');
      else if (/arrival|arrived/.test(s)) label = L('common.arrival', '登園', '등원');
      else label = ev.type || t('common.event');
    }
    const dot = /late/.test(s) ? '#E3A957' : /qr/.test(s) ? '#B0B8C1' : warn ? '#DD0707' : '#12B886';
    return { warn, label, dot };
  }

  // "対応が必要なこと" (S105): verified arrival waiting for prep, plus the
  // unregistered/staff call. Warning events belong to 今日の特記事項, and a
  // duplicate-name identity check is its own card (UT state variant).
  function needsItems() {
    const needs = [];
    if (verified && !prepDone && !handed && hChild)
      needs.push({
        tone: 'green', act: 'gateDetail', childId: hChild.id,
        title: L('teacher.childDeparture', '{child} · 降園', '{child} · 하원', { child: hChild.name }),
        sub: L('teacher.agentCame', '{relation}が来ました · 2分前', '{relation}님이 왔습니다 · 2분 전',
          { relation: hAgent ? `${hAgent.relation || hAgent.name}${isAgentRelation(hAgent.relation, hAgent.name) ? `（${t('common.agent')}）` : ''}` : '' }),
      });
    if (staffActive || blockedState)
      needs.push({
        tone: 'red', act: 'staff',
        title: L('teacher.unregisteredVisitor', '認証されていない訪問者', '인증되지 않은 방문자'),
        sub: L('teacher.unregisteredCalled', '未登録の人が呼び出しました · たった今', '미등록 방문자가 호출했습니다 · 방금'),
      });
    for (const c of children.filter((x) => isDup(x) && !handover.identityConfirmedAt))
      needs.push({ tone: 'red', act: 'child', childId: c.id, title: t('common.identityRequired'), sub: `${c.name} · ${c.className || ''}` });
    return needs;
  }

  // Table row status, derived from the row plus the live handover state.
  function rowStatus(r) {
    const s = String(r.status || '');
    if (/absent/i.test(s)) return 'absent';
    if (hChild && String(r.childId) === String(hChild.id)) {
      if (handed) return 'done';
      if (prepDone) return 'prep';
      if (verified) return 'gate';
    }
    if (/late/i.test(s)) return 'late';
    if (/prep/i.test(s)) return 'prep';
    if (/gate|arrived_gate/i.test(s)) return 'gate';
    if (/done|picked|handed/i.test(s)) return 'done';
    return 'present';
  }
  const isAgentRow = (r) => isAgentRelation(r.relation, r.pickupAgent);


  // ---- actions (unchanged API surface) -----------------------------------
  function go(screen) {
    ui.screen = screen;
    ui.filter = 'all';
    ui.modal = null;
    ui.blocked = null;
    ui.error = null;
    ui.notice = null;
    ctx.rerender();
    Promise.resolve(ctx.action('view', { screen })).catch(() => {});
  }

  async function doAction(type, payload, opts = {}) {
    if (ui.busy) return;
    ui.busy = type;
    ui.blocked = null;
    ui.error = null;
    ctx.rerender();
    try {
      await ctx.action(type, payload || {});
      if (opts.closeModal) ui.modal = null;
      if (opts.successKey) ui.notice = t(opts.successKey);
      if (opts.after) opts.after();
    } catch (e) {
      if (e && e.code === 'SAFETY_BLOCKED') {
        // Keep the modal open and show the block reason in place (D7).
        ui.blocked = e.message || t('common.blocked');
      } else {
        ui.error = (e && e.message) || t('common.errorGeneric');
      }
    } finally {
      ui.busy = null;
      ctx.rerender();
    }
  }

  const busyAttr = () => (ui.busy ? 'disabled' : '');

  // ---- shared fragments --------------------------------------------------
  function navHTML() {
    const items = [
      ['home', t('common.home')],
      ['gate', L('common.gateNav', '正門', '정문')],
      ['attendance', L('common.attendanceNav', '登降園', '등하원')],
      ['children', t('common.childrenInfo')],
    ];
    const active = { gateDetail: 'gate', records: 'gate', childDetail: ui.childReturn }[ui.screen] || ui.screen;
    const cameraOff = state.cameraConnected === false;
    // IA: gate waiting badge (verified waiting + staff call), hidden at 0.
    const gateBadge = (verified && !prepDone && !handed ? 1 : 0) + (staffActive ? 1 : 0);
    return `
    <header class="t-topbar">
      <div class="t-brand">
        <img class="t-brand-img" src="${ASSET}rabbit.png" alt="" aria-hidden="true">
        <span class="t-brand-text">
          <strong>${esc(className)}</strong>
          <span class="t-brand-teacher">${esc(teacherName)}</span>
        </span>
      </div>
      <span class="t-brand-divider" aria-hidden="true"></span>
      <nav class="t-nav" aria-label="${esc(t('common.home'))}">
        ${items.map(([s, label]) => `
          <button type="button" class="t-nav-item ${active === s ? 'is-active' : ''}"
            data-go="${s}" aria-current="${active === s ? 'page' : 'false'}"><span>${esc(label)}</span>${
            s === 'gate' && gateBadge ? `<span class="t-nav-badge">${gateBadge}</span>` : ''}</button>`).join('')}
      </nav>
      <span class="t-lang">${ctx.langToggleHTML()}</span>
      <span class="t-camera-pill ${cameraOff ? 'is-off' : ''}">
        <span class="t-camera-dot" aria-hidden="true"></span>
        ${esc(cameraOff ? t('common.disconnected')
          : L('common.gateCameraConnected', '正門カメラ接続中', '정문 카메라 연결 중'))}
      </span>
      <span class="t-clock" data-t-clock></span>
      <span class="t-top-icon" aria-hidden="true">${icon('bell')}</span>
      <span class="t-top-icon t-top-kebab" aria-hidden="true">${icon('kebab')}</span>
    </header>
    ${ui.blocked && !ui.modal ? `<div class="t-toast t-toast-error" role="alert">${esc(ui.blocked)}</div>` : ''}
    ${ui.error ? `<div class="t-toast t-toast-error" role="alert">${esc(ui.error)}</div>` : ''}
    ${ui.notice ? `<div class="t-toast" role="status">${icon('check')}<span>${esc(ui.notice)}</span></div>` : ''}`;
  }


  // 今日の特記事項 row (S105): time, status dot, title + sub. No avatar,
  // no divider line, no badge.
  function gateEventRow(ev) {
    const kind = eventKind(ev);
    const sub = [ev.actorName, ev.childName, ev.detail].filter(Boolean).join(' · ');
    return `
    <button type="button" class="t-note-row" data-event="${esc(ev.id)}"
      data-search-text="${esc(`${kind.label} ${sub}`.toLowerCase())}">
      <span class="t-note-time">${fmt(ev.time)}</span>
      <span class="t-note-dot" style="background:${kind.dot}" aria-hidden="true"></span>
      <span class="t-grow"><strong>${esc(kind.label)}</strong>
      ${sub ? `<span class="t-note-sub">${esc(sub)}</span>` : ''}</span>
    </button>`;
  }

  function historyRow(h) {
    const childName = h.childName || (childById(h.childId) || {}).name || '';
    const agentName = h.agentName || (agentById(h.agentId) || {}).name || '';
    const when = pick(h, ['time', 'at', 'createdAt', 'date', 'handedOverAt', 'handoverTime']);
    const label = h.type || (h.relation ? `${h.relation} · ${fmt(when)}` : t('common.handoverDone'));
    return `
    <button type="button" class="t-row" data-record="${esc(h.id)}">
      ${avatar(childName || agentName)}
      <span class="t-grow">
        <strong>${esc(label)}</strong>
        <span class="muted">${esc([childName, agentName].filter(Boolean).join(' · '))}</span>
        ${h.detail || h.message ? `<span class="muted">${esc(h.detail || h.message)}</span>` : ''}
      </span>
      <span class="t-row-time">${esc(h.date || '')}</span>
      ${statusBadge(h.status)}
    </button>`;
  }

  // Gate camera (S105: 630x514). LIVE pill top-left, timestamp pill
  // top-right, face box, name pill. The mini variant is the S104 home card.
  function cameraPanel({ compact = false } = {}) {
    const visitor = blockedState && !verified
      ? L('teacher.unregisteredVisitor', '認証されていない訪問者', '인증되지 않은 방문자')
      : hAgent
        ? `${hAgent.name}${hAgent.relation ? ` · ${hAgent.relation}` : ''}${isAgentRelation(hAgent.relation, hAgent.name) ? ` (${t('common.agent')})` : ''}`
        : t('common.gateEmpty');
    if (compact) {
      return `
      <div class="t-camera t-camera-compact">
        <img class="t-camera-bg" src="${ASSET}house.png" alt="" aria-hidden="true">
        <span class="t-live t-live-sm"><span class="t-live-dot" aria-hidden="true"></span>LIVE · CAM 01 ${esc(L('common.gateNav', '正門', '정문'))}</span>
        <span class="t-camera-name">${esc(visitor)}</span>
        <button type="button" class="t-camera-expand" data-go="gate">${icon('expand', 16)}${esc(L('teacher.viewLarger', '大きく見る', '크게 보기'))}</button>
      </div>`;
    }
    return `
    <div class="t-camera">
      <img class="t-camera-bg" src="${ASSET}house.png" alt="" aria-hidden="true">
      <span class="t-live"><span class="t-live-dot" aria-hidden="true"></span>LIVE · CAM 01 ${esc(L('common.gateNav', '正門', '정문'))}</span>
      <span class="t-camera-stamp" data-t-stamp></span>
      ${hAgent ? `<div class="t-face-box ${blockedState ? 'is-ng' : ''}">${agentPhoto(hAgent, 't-face-img')}</div>` : ''}
      <span class="t-camera-name t-camera-name-lg">${esc(visitor)}</span>
    </div>`;
  }


  // ---- 今日の降園順 (S104 home) / 今日の登降園 (S113 arrival, S114 pickup)
  function tableBase() {
    return classList.length ? classList : children.map((c) => ({
      childId: c.id, childName: c.name, furigana: c.furigana, className: c.className, status: '',
    }));
  }
  function tableRows(mode) {
    const base = tableBase();
    const arrival = mode === 'attendance' && ui.segment === 'arrival';
    const match = (r) => {
      const st = rowStatus(r);
      switch (ui.filter) {
        case 'all': return true;
        case 'remaining': return st !== 'done' && st !== 'absent';
        case 'agent': return isAgentRow(r) && st !== 'absent';
        case 'arrival': return st !== 'absent';
        case 'absent': return st === 'absent';
        case 'gate': return st === 'gate';
        case 'late': return st === 'late';
        case 'prep': return st === 'prep';
        case 'in': return st === 'present';
        default: return true;
      }
    };
    const key = arrival ? 'arrivalTime' : 'pickupTime';
    const rank = (r) => { const st = rowStatus(r); return st === 'absent' ? 3 : st === 'done' ? 2 : 0; };
    const rows = base.filter(match).sort((a, b) => {
      if (rank(a) !== rank(b)) return rank(a) - rank(b);
      const cmp = String(a[key] || '99:99').localeCompare(String(b[key] || '99:99'));
      return ui.sortAsc ? cmp : -cmp;
    });
    return { base, rows };
  }

  function personCell(r, relation, name) {
    if (!relation && !name) return `<span class="t-person"><span class="t-person-sub">—</span></span>`;
    const agent = isAgentRelation(relation, name);
    return `<span class="t-person"><span class="t-person-relation">${esc(relation || name)}</span>${
      agent ? `<span class="t-person-sub">${esc(t('common.agent'))}${r.firstVisit ? ` · ${esc(L('teacher.firstTime', '初めて', '처음'))}` : ''}</span>` : ''}</span>`;
  }

  function statusText(r, mode) {
    const st = rowStatus(r);
    const late = L('teacher.lateMinutes', '{n}分遅れ', '{n}분 늦음', { n: r.lateMinutes || 12 });
    if (mode === 'home') {
      const map = {
        late: [late, 'is-late'],
        prep: [L('teacher.preparing', '準備中', '준비 중'), 'is-ok'],
        gate: [L('teacher.arrivedGate', '正門に到着', '정문에 도착'), 'is-ok'],
        present: [L('common.inSchool', '園内', '원내'), 'is-muted'],
        done: [L('common.departure', '降園', '하원'), 'is-faint'],
        absent: [t('common.absence'), 'is-faint'],
      };
      const [label, cls] = map[st];
      return `<span class="t-status ${cls}">${esc(label)}</span>`;
    }
    // S114 今の状態: 16 Medium text, with the next action beside it.
    const prepBtn = `<button type="button" class="t-row-action is-primary" data-act="prep"
      ${ui.busy ? 'disabled' : ''}>${esc(t('common.prepStart'))}</button>`;
    const handoverBtn = `<button type="button" class="t-row-action" data-open-handover
      ${ui.busy ? 'disabled' : ''}>${esc(t('common.handoverDone'))}</button>`;
    const phoneBtn = `<button type="button" class="t-row-action" data-notice-msg="${esc(L('teacher.callAgent', '代理人に電話', '대리인에게 전화'))}">${esc(L('teacher.callAgent', '代理人に電話', '대리인에게 전화'))}</button>`;
    const map = {
      late: `<span class="t-state is-late">${esc(late)}</span>${phoneBtn}`,
      prep: `<span class="t-state">${esc(L('teacher.preparing', '準備中', '준비 중'))} <span class="t-state-sub">${esc(r.prepElapsed || '0:42')}</span></span>${handoverBtn}`,
      gate: `<span class="t-state">${esc(L('common.gateArrival', '正門到着', '정문 도착'))} <span class="t-state-sub">${esc(L('teacher.minutesAgo', '{n}分前', '{n}분 전', { n: r.arrivedMinutes || 2 }))}</span></span>${prepBtn}`,
      present: `<span class="t-state">${esc(L('teacher.inSchoolNow', '園内にいます', '원내에 있습니다'))}</span>`,
      done: `<span class="t-state">${esc(fmt(r.pickupTime))} ${esc(L('teacher.departed', '降園済み', '하원 완료'))}</span>`,
      absent: `<span class="t-state">${esc(t('common.absence'))}</span>`,
    };
    return `<span class="t-state-cell">${map[st]}</span>`;
  }

  function verifyText(r) {
    const st = rowStatus(r);
    if (hChild && String(r.childId) === String(hChild.id) && verified)
      return L('teacher.verifiedShort', '確認済み', '확인 완료');
    if (r.firstVisit && isAgentRow(r))
      return `${L('teacher.firstTime', '初めて', '처음')} · ${L('teacher.beforeAuth', '認証前', '인증 전')}`;
    if (st === 'done' && !isAgentRow(r))
      return L('teacher.noVerifyNeeded', '本人確認不要', '본인 확인 불필요');
    return '';
  }

  function attendanceTable(mode = 'home') {
    const { base, rows } = tableRows(mode);
    const arrival = mode === 'attendance' && ui.segment === 'arrival';
    const count = (f) => base.filter((r) => {
      const st = rowStatus(r);
      if (f === 'all') return true;
      if (f === 'remaining') return st !== 'done' && st !== 'absent';
      if (f === 'agent') return isAgentRow(r) && st !== 'absent';
      if (f === 'arrival') return st !== 'absent';
      if (f === 'absent') return st === 'absent';
      if (f === 'in') return st === 'present';
      return st === f;
    }).length;
    const filters = mode === 'home'
      ? [['all', L('common.all', 'すべて', '전체')], ['remaining', L('teacher.remaining', '残り', '남음')],
         ['agent', t('common.agent')]]
      : arrival
        ? [['all', L('common.all', 'すべて', '전체')], ['arrival', L('common.arrival', '登園', '등원')],
           ['absent', t('common.absence')]]
        : [['all', L('common.all', 'すべて', '전체')], ['gate', L('common.gateArrival', '正門到着', '정문 도착')],
           ['late', L('teacher.lateShort', '遅れ', '늦음')], ['prep', L('teacher.preparing', '準備中', '준비 중')],
           ['in', L('common.inSchool', '園内', '원내')],
           ['agent', L('teacher.agentChildren', '代理人が来る子ども', '대리인이 오는 아이')]];
    const cols = mode === 'home'
      ? [L('teacher.timeCol', '時間', '시간'), L('common.childCol', '子ども', '아이'),
         L('teacher.pickupPerson', 'お迎えの人', '데리러 오는 사람'), t('common.status')]
      : arrival
        ? [L('common.arrivalTimeCol', '登園時間', '등원 시간'), L('common.childCol', '子ども', '아이'),
           L('common.sender', '送ってきた人', '보내준 사람'), L('common.todayDeparture', '今日の降園', '오늘 하원'),
           L('common.messageCall', '伝言・連絡', '전언·연락')]
        : [t('common.scheduledPickup'), L('common.childCol', '子ども', '아이'),
           L('teacher.pickupPerson', 'お迎えの人', '데리러 오는 사람'),
           L('teacher.verifyCol', '本人確認', '본인 확인'), L('teacher.nowState', '今の状態', '지금 상태'),
           L('common.messageCall', '伝言・連絡', '전언·연락')];
    const gridCls = mode === 'home' ? 't-grid-home' : arrival ? 't-grid-arrival' : 't-grid-pickup';
    return `
    <div class="t-card t-table-card">
      <div class="t-table-head">
        ${mode === 'home'
          ? `<h2 class="t-table-title">${esc(L('teacher.pickupOrder', '今日の降園順', '오늘 하원 순서'))}</h2>`
          : `<div class="t-segment" role="tablist">
              <button type="button" class="${arrival ? 'is-active' : ''}" data-segment="arrival"
                role="tab" aria-selected="${arrival}">${esc(L('common.arrival', '登園', '등원'))}</button>
              <button type="button" class="${!arrival ? 'is-active' : ''}" data-segment="pickup"
                role="tab" aria-selected="${!arrival}">${esc(L('common.departure', '降園', '하원'))}</button>
            </div>`}
        <label class="t-search">
          ${icon('search', 16)}
          <input type="search" data-search-input value="${esc(ui.searchQuery || '')}"
            placeholder="${esc(L('common.searchChildName', '子どもの名前で探す', '아이 이름으로 찾기'))}"
            aria-label="${esc(L('common.searchChildName', '子どもの名前で探す', '아이 이름으로 찾기'))}">
        </label>
        ${mode === 'attendance' ? `<button type="button" class="t-sort" data-sort aria-pressed="${!ui.sortAsc}">
          ${esc(L('common.timeOrder', '時間順', '시간순'))} ${ui.sortAsc ? '↑' : '↓'}</button>` : ''}
      </div>
      <div class="t-filters" role="tablist">
        ${filters.map(([f, label]) => `
          <button type="button" class="t-filter ${ui.filter === f ? 'is-active' : ''}" data-filter="${f}"
            role="tab" aria-selected="${ui.filter === f}">${esc(label)} <strong>${count(f)}</strong></button>`).join('')}
      </div>
      <div class="t-table-cols ${gridCls}" aria-hidden="true">
        ${cols.map((c) => `<span>${esc(c)}</span>`).join('')}
      </div>
      <div class="t-table-body">
      ${rows.length ? rows.map((r) => {
        const c = childById(r.childId);
        const st = rowStatus(r);
        const isAbsent = st === 'absent';
        return `
        <div class="t-table-row ${gridCls} ${isAbsent ? 'is-absent' : ''}" data-child="${esc(r.childId)}" role="button" tabindex="0"
          data-search-text="${esc(`${r.childName || ''} ${r.furigana || ''} ${r.pickupAgent || ''}`.toLowerCase())}">
          <span class="t-table-time">${isAbsent ? '—' : fmt(arrival ? r.arrivalTime : r.pickupTime)}</span>
          <span class="t-table-child">${childPhoto(c || { id: r.childId, name: r.childName }, 't-photo-sm')}
            <span class="t-child-name">${esc(r.childName || '')}</span></span>
          ${isAbsent ? `<span class="t-person"><span class="t-person-sub">—</span></span>`
            : personCell(r, arrival ? (r.senderRelation || r.relation) : r.relation,
              arrival ? (r.sender || r.pickupAgent) : r.pickupAgent)}
          ${mode === 'home' ? statusText(r, mode)
            : arrival
              ? (isAbsent
                ? `<span class="t-state">${esc(L('teacher.absentContact', '欠席 · 保護者から連絡あり', '결석 · 보호자 연락 있음'))}</span>`
                : `<span class="t-pickup-cell"><span class="t-table-time">${fmt(r.pickupTime)}</span>
                   ${personCell(r, r.relation, r.pickupAgent)}</span>`)
              : `<span class="t-verify">${esc(verifyText(r))}</span>${statusText(r, mode)}`}
          ${mode === 'attendance' ? `<span class="t-table-actions">
            <button type="button" class="t-icon-btn" data-child="${esc(r.childId)}"
              aria-label="${esc(t('common.message'))}" title="${esc(t('common.message'))}">${icon('mail', 20)}</button>
            <button type="button" class="t-icon-btn" data-notice-msg="${esc(L('teacher.callAgent', '代理人に電話', '대리인에게 전화'))}"
              aria-label="${esc(L('teacher.callAgent', '代理人に電話', '대리인에게 전화'))}" title="${esc(L('teacher.callAgent', '代理人に電話', '대리인에게 전화'))}">${icon('phone', 20)}</button>
          </span>` : ''}
        </div>`;
      }).join('') : `<p class="empty">${esc(t('common.none'))}</p>`}
      </div>
    </div>`;
  }


  // ---- screens -----------------------------------------------------------
  function homeHTML() {
    const base = tableBase();
    const total = base.length;
    const arrived = base.filter((r) => rowStatus(r) !== 'absent').length;
    const picked = base.filter((r) => rowStatus(r) === 'done').length;
    const agentToday = base.filter((r) => isAgentRow(r) && rowStatus(r) !== 'absent').length;
    const identityNeeded = isDup(hChild) && !handover.identityConfirmedAt;
    // 今やること (S104): gate camera card, then action cards, then the
    // first-visit agent note. Count is the action cards only.
    const actions = [];
    if (staffActive || blockedState)
      actions.push({
        title: L('teacher.unregisteredVisitor', '認証されていない訪問者', '인증되지 않은 방문자'),
        sub: L('teacher.unregisteredCalled', '未登録の人が呼び出しました · たった今', '미등록 방문자가 호출했습니다 · 방금'),
        btn: `<button type="button" class="t-row-action is-primary" data-open-staff>${esc(L('common.respondCall', '呼び出しに応答する', '호출에 응답하기'))}</button>`,
      });
    if (verified && !prepDone && !handed && hChild)
      actions.push({
        title: L('teacher.childAtGate', '{child} · 正門に到着', '{child} · 정문에 도착', { child: hChild.name }),
        sub: `${hAgent ? `${hAgent.relation || hAgent.name}${isAgentRelation(hAgent.relation, hAgent.name) ? `（${t('common.agent')}）` : ''}` : ''} · ${L('teacher.minutesAgo', '{n}分前', '{n}분 전', { n: 2 })}`,
        btn: identityNeeded
          ? `<button type="button" class="t-row-action is-primary" data-child="${esc(hChild.id)}">${esc(t('common.identityRequired'))} ›</button>`
          : `<button type="button" class="t-row-action is-primary" data-act="prep" ${ui.busy ? 'disabled' : ''}>${esc(t('common.prepStart'))}</button>`,
      });
    for (const r of base.filter((x) => rowStatus(x) === 'prep' && !(hChild && String(x.childId) === String(hChild.id))))
      actions.push({
        title: L('teacher.childPreparing', '{child} · 準備中', '{child} · 준비 중', { child: r.childName }),
        sub: `${r.relation || ''} · ${r.prepElapsed || '0:42'}`,
        btn: `<button type="button" class="t-row-action" data-open-handover ${ui.busy ? 'disabled' : ''}>${esc(t('common.handoverDone'))}</button>`,
      });
    if (prepDone && !handed && hChild)
      actions.push({
        title: L('teacher.childPreparing', '{child} · 準備中', '{child} · 준비 중', { child: hChild.name }),
        sub: `${hAgent ? hAgent.relation || hAgent.name : ''} · 0:42`,
        btn: `<button type="button" class="t-row-action" data-open-handover ${ui.busy ? 'disabled' : ''}>${esc(t('common.handoverDone'))}</button>`,
      });
    for (const r of base.filter((x) => rowStatus(x) === 'late'))
      actions.push({
        title: L('teacher.childLate', '{child} · {n}分遅れ', '{child} · {n}분 늦음', { child: r.childName, n: r.lateMinutes || 12 }),
        sub: `${r.relation || ''}${isAgentRow(r) ? ` (${t('common.agent')})` : ''} · ${fmt(r.pickupTime)}`,
        btn: `<button type="button" class="t-row-action" data-notice-msg="${esc(L('teacher.callAgent', '代理人に電話', '대리인에게 전화'))}">${esc(L('teacher.callAgent', '代理人に電話', '대리인에게 전화'))}</button>`,
      });
    const firstVisitRow = base.find((r) => r.firstVisit && isAgentRow(r) && rowStatus(r) !== 'absent');
    return `
    <section class="t-screen">
      <div class="t-screen-head">
        <h1 class="t-title">${esc(L('common.classToday', '{class}の今日', '{class}의 오늘', { class: className }))}</h1>
        <span class="t-head-date" data-t-date></span>
        <span class="t-summary">
          <span>${esc(L('common.arrival', '登園', '등원'))} <strong>${arrived}/${total}</strong></span>
          <span>${esc(L('common.departure', '降園', '하원'))} <strong>${picked}</strong></span>
          <span>${esc(L('common.agentToday', '今日の代理人', '오늘 대리인'))} <strong>${agentToday}${esc(lang === 'ko' ? '명' : '人')}</strong></span>
        </span>
      </div>
      <div class="t-home-grid">
        <div class="t-card t-todo-card">
          <div class="t-card-head">
            <h2 class="t-card-title">${esc(L('common.nowTodo', '今やること', '지금 할 일'))}</h2>
            ${actions.length ? `<span class="t-count">${actions.length}</span>` : ''}
          </div>
          ${hAgent && (verified || staffActive || blockedState) ? `
          <p class="t-todo-gate-title">${esc(L('common.agentAtGate', '{agent}が正門にいます', '{agent}님이 정문에 있어요',
            { agent: `${hAgent.relation || hAgent.name}${isAgentRelation(hAgent.relation, hAgent.name) ? `（${t('common.agent')}）` : ''}` }))}</p>
          ${cameraPanel({ compact: true })}` : ''}
          ${actions.length ? actions.map((a) => `
            <div class="t-todo-row">
              <span class="t-grow"><strong>${esc(a.title)}</strong><span class="t-todo-sub">${esc(a.sub)}</span></span>
              ${a.btn}
            </div>`).join('')
          : `<p class="t-empty-note"><img src="${ASSET}frog.png" alt="" aria-hidden="true">${esc(t('common.allChecked'))}</p>`}
          ${firstVisitRow ? `
          <p class="t-first-note">${esc(L('teacher.firstVisitNote',
            '{time} {child} · 初めての代理人（{relation}）\n正門で顔を確認してください',
            '{time} {child} · 처음 오는 대리인({relation})\n정문에서 얼굴을 확인해 주세요',
            { time: fmt(firstVisitRow.pickupTime), child: firstVisitRow.childName, relation: firstVisitRow.relation }))}</p>` : ''}
        </div>
        ${attendanceTable('home')}
      </div>
    </section>`;
  }

  function attendanceHTML() {
    return `
    <section class="t-screen">
      <div class="t-screen-head">
        <h1 class="t-title">${esc(L('common.todayAttendance', '今日の登降園', '오늘 등하원'))}</h1>
        <span class="t-head-date" data-t-date></span>
      </div>
      ${attendanceTable('attendance')}
    </section>`;
  }

  function gateHTML() {
    const needs = needsItems();
    const notes = gateEvents.filter((e) => eventKind(e).warn);
    const showWarning = staffActive || blockedState;
    return `
    <section class="t-screen">
      <div class="t-screen-head">
        <h1 class="t-title">${esc(L('common.gateNav', '正門', '정문'))}</h1>
        <span class="t-rec-pill"><span class="t-rec-dot" aria-hidden="true"></span>${esc(t('common.recording'))}</span>
        <span class="t-head-date t-head-date-right" data-t-date></span>
      </div>
      <div class="t-gate-grid">
        <div class="t-card t-gate-panel">
          ${cameraPanel()}
          ${showWarning ? `
          <p class="t-gate-warning"><span class="t-note-dot" style="background:#DD0707" aria-hidden="true"></span>${esc(
            hState === 'auth_failed' ? t('common.faceFail')
              : L('common.respondBeforeOpen', '未登録の呼び出しがあります。応答してから正門を開けてください', '미등록 호출이 있습니다. 응답한 뒤 정문을 열어 주세요'))}</p>` : ''}
          <div class="t-gate-actions">
            <button type="button" class="t-btn t-btn-rec" data-go="records">${icon('video')}${esc(L('common.watchRecording', '録画を見る', '녹화 보기'))}</button>
            <button type="button" class="t-btn t-btn-open" data-open-gate ${handed || ui.busy ? 'disabled' : ''}>${icon('door')}${esc(t('common.gateOpen'))}</button>
            <button type="button" class="t-btn t-btn-respond" data-open-staff>${icon('phone')}${esc(L('common.respondCall', '呼び出しに応答する', '호출에 응답하기'))}</button>
          </div>
        </div>
        <div class="t-card t-gate-side">
          <div class="t-card-head">
            <h2 class="t-card-title">${esc(L('common.needsAction', '対応が必要なこと', '대응이 필요한 일'))}</h2>
            ${needs.length ? `<span class="t-count">${needs.length}</span>` : ''}
          </div>
          <div class="t-needs">
          ${needs.length ? needs.map((n, i) => `
            <button type="button" class="t-need-card is-${n.tone}" data-need="${i}">
              ${n.tone === 'green' && n.childId ? childPhoto(n.childId, 't-photo-md')
                : `<span class="t-need-icon" aria-hidden="true">${icon(n.act === 'child' ? 'search' : 'bell', 20)}</span>`}
              <span class="t-grow"><strong>${esc(n.title)}</strong><span class="t-need-sub">${esc(n.sub)}</span></span>
              <span class="t-need-chev" aria-hidden="true">${icon('chevR', 16)}</span>
            </button>`).join('')
          : `<p class="empty">${esc(t('common.gateEmpty'))}</p>`}
          </div>
          <div class="t-card-head t-notes-head">
            <h2 class="t-card-title">${esc(L('common.todayNotes', '今日の特記事項', '오늘 특기 사항'))}</h2>
            <span class="t-notes-sub">${esc(L('common.verifiedHidden', '認証済みの来訪は表示されません', '인증 완료된 방문은 표시되지 않습니다'))}</span>
          </div>
          <div class="t-notes">
            ${notes.length ? notes.map(gateEventRow).join('') : `<p class="empty">${esc(t('common.none'))}</p>`}
          </div>
        </div>
      </div>
    </section>`;
  }


  function gateDetailHTML() {
    const faceOk = pick(auth, ['faceMatch', 'faceMatched']) ?? (verified ? true : undefined);
    const faceText = typeof faceOk === 'number' ? `${Math.round(faceOk <= 1 ? faceOk * 100 : faceOk)}%` : undefined;
    const approval = pick(auth, ['guardianApproval', 'guardianApproved']) ?? pick(assignment, ['guardianApproval', 'approved']);
    const identityNeeded = isDup(hChild);
    const identityOk = identityOkFor(hChild) || !identityNeeded;
    const note = pick(assignment, ['note', 'noteFromGuardian', 'message'])
      || pick(handover, ['note', 'noteFromGuardian'])
      || (notices.map(noticeBody).find(Boolean));
    const recent = history.filter((h) =>
      !hChild || String(h.childId) === String(hChild.id) || h.childName === hChild.name).slice(0, 3);
    const title = hChild && hAgent
      ? L('common.pickupArrival', '{child}のお迎えに{relation}が来ました', '{child} 데리러 {relation}님이 왔어요',
          { child: hChild.name, relation: hAgent.relation || hAgent.name })
      : t('common.gateDetail');
    const chip = (label, ok) =>
      `<span class="t-chip ${ok ? 'is-ok' : 'is-ng'}">${icon('check', 20)}${esc(label)}</span>`;
    const recentDate = (h) => {
      const d = String(h.date || '');
      const m = d.match(/^(\d{4})-(\d{2})-(\d{2})/);
      if (!m) return d;
      return lang === 'ko' ? `${Number(m[2])}월 ${Number(m[3])}일` : `${Number(m[2])}月${Number(m[3])}日`;
    };
    const recentValue = (h) => h.label
      || [h.relation, h.handoverTime ? fmt(h.handoverTime) : ''].filter(Boolean).join(' · ');
    return `
    <section class="t-screen t-screen-detail">
      <div class="t-screen-head t-detail-head">
        <button type="button" class="t-back" data-go="gate" aria-label="${esc(t('common.back'))}">${icon('chevL')}</button>
        <h1 class="t-title">${esc(title)}</h1>
        ${assignment.pickupTime ? `<span class="t-arrival-pill">${esc(fmt(assignment.pickupTime))} ${esc(L('common.gateArrival', '正門到着', '정문 도착'))}</span>` : ''}
        ${staffActive ? `<button type="button" class="t-row-action is-primary t-detail-respond" data-open-staff>${esc(L('common.respondCall', '呼び出しに応答する', '호출에 응답하기'))}</button>` : ''}
      </div>
      <div class="t-detail-grid">
        <div class="t-card t-detail-left">
          <div class="t-photo-pair">
            <figure class="t-photo-tile">
              ${agentPhoto(hAgent, 't-photo-big')}
              <figcaption class="t-photo-label is-light">${esc(L('common.registeredPhotoLabel', '保護者が登録した写真', '보호자가 등록한 사진'))}</figcaption>
            </figure>
            <figure class="t-photo-tile">
              ${agentPhoto(hAgent, 't-photo-big')}
              <figcaption class="t-photo-label is-dark"><span class="t-live-dot" aria-hidden="true"></span>${esc(L('common.currentGatePhoto', '今の正門', '지금 정문'))}${assignment.pickupTime ? ` · ${esc(fmt(assignment.pickupTime))}` : ''}</figcaption>
              <span class="t-face-box t-face-box-photo ${blockedState ? 'is-ng' : ''}" aria-hidden="true"></span>
              ${faceText ? `<span class="t-face-pill">${esc(L('teacher.faceMatchPct', '顔一致', '얼굴 일치'))} ${esc(faceText)}</span>` : ''}
            </figure>
          </div>
          <div class="t-agent-name-row">
            <strong class="t-name">${esc(hAgent ? hAgent.name : t('common.none'))}</strong>
            <span class="t-agent-relation">${esc(hAgent
              ? `${hAgent.relation || ''}${isAgentRelation(hAgent.relation, hAgent.name) ? ` · ${t('common.agent')}` : ''}` : '')}</span>
          </div>
          <div class="t-chips">
            ${chip(L('common.cardCheck', 'マイナカード', '마이넘버 카드'), verified)}
            ${chip(L('teacher.faceChip', '顔', '얼굴'), faceOk !== false && verified)}
            ${chip(L('teacher.guardianApproval', '保護者の承認', '보호자 승인'), approval !== false && verified)}
            ${verified ? `<span class="t-chips-done">${esc(L('teacher.allConfirmed', 'すべて確認しました', '모두 확인했습니다'))}</span>` : ''}
          </div>
          ${blockedState ? `<p class="t-gate-warning"><span class="t-note-dot" style="background:#DD0707" aria-hidden="true"></span>${esc(
            hState === 'blocked_unregistered' ? t('common.unregisteredBody') : t('common.faceFail'))}</p>` : ''}
          ${identityNeeded && !identityOk && hChild ? `
          <button type="button" class="t-btn t-btn-identity" data-child="${esc(hChild.id)}">${esc(t('common.identityRequired'))} ›</button>` : ''}
        </div>
        <div class="t-card t-detail-right">
          <h2 class="t-section-label">${esc(L('teacher.childToHandover', '引き渡す子ども', '인계할 아이'))}</h2>
          ${hChild ? `
            <button type="button" class="t-child-row" data-child="${esc(hChild.id)}">
              ${childPhoto(hChild, 't-photo-md')}
              <span class="t-grow"><strong>${esc(hChild.name)}</strong>
              <span class="t-child-sub">${esc([hChild.className,
                hChild.age != null ? `${hChild.age}${lang === 'ko' ? '세' : '歳'}` : ''].filter(Boolean).join(' · '))}</span></span>
              <span class="t-need-chev" aria-hidden="true">${icon('chevR', 16)}</span>
            </button>
            ${hChild.specialNotes || hChild.notes ? `
            <div class="t-ref-box"><strong>${esc(L('teacher.reference', '参考', '참고'))}</strong>
              <span>${esc(hChild.specialNotes || hChild.notes)}</span></div>` : ''}`
          : `<p class="empty">${esc(t('common.none'))}</p>`}
          ${note ? `
          <h2 class="t-section-label t-section-gap">${esc(L('teacher.noteFromGuardian', '保護者からの伝言', '보호자 전언'))}</h2>
          <div class="t-note-box">${esc(note)}</div>` : ''}
          <h2 class="t-section-label t-section-gap">${esc(L('common.recentPickup', '最近の降園記録', '최근 하원 기록'))}</h2>
          <div class="t-recent">
            ${recent.length ? recent.map((h) => `
              <div class="t-recent-row"><span class="t-recent-date">${esc(recentDate(h))}</span>
              <span class="t-recent-value">${esc(recentValue(h))}</span></div>`).join('')
            : `<p class="empty">${esc(t('common.none'))}</p>`}
          </div>
          <div class="t-detail-actions">
            <button type="button" class="t-btn" data-go="records">${icon('video')}${esc(L('common.watchRecording', '録画を見る', '녹화 보기'))}</button>
            <button type="button" class="t-btn" data-open-gate ${handed || ui.busy ? 'disabled' : ''}>${icon('door')}${esc(t('common.gateOpen'))}</button>
          </div>
          ${handed
            ? `<span class="t-cta t-cta-done">${icon('check')}${esc(t('common.handoverDone'))} ${fmt(handover.handedOverAt)}</span>`
            : prepDone
              ? `<button type="button" class="t-cta" data-open-handover ${ui.busy ? 'disabled' : ''}>${esc(t('common.handoverDone'))}</button>`
              : `<button type="button" class="t-cta" data-act="prep"
                  ${!verified || !identityOk || ui.busy ? 'disabled' : ''}>${esc(t('common.prepStart'))}</button>`}
        </div>
      </div>
    </section>`;
  }


  // ---- 子供情報 (S116): list left, detail right ----------------------------
  function childListEntries() {
    const entries = classList.map((r) => ({
      id: r.childId, name: r.childName, furigana: r.furigana, className: r.className,
      status: r.status, row: r, child: childById(r.childId),
    }));
    for (const c of children)
      if (!entries.some((e) => String(e.id) === String(c.id)) && c.className === className)
        entries.push({ id: c.id, name: c.name, furigana: c.furigana, className: c.className, status: '', row: {}, child: c });
    if (!entries.length)
      return children.map((c) => ({ id: c.id, name: c.name, furigana: c.furigana, className: c.className, status: '', row: {}, child: c }));
    return entries;
  }

  function fieldRow(label, value) {
    return `<div class="t-field"><span class="muted t-field-label">${esc(label)}</span>
      <span class="t-grow">${esc(value === undefined || value === null || value === '' ? t('common.none') : String(value))}</span></div>`;
  }

  function childrenHTML() {
    const entries = childListEntries();
    const selectedId = ui.childId ?? (hChild && hChild.id) ?? (entries[0] && entries[0].id);
    const entry = entries.find((e) => String(e.id) === String(selectedId)) || entries[0];
    const c = (entry && entry.child) || (entry && {
      id: entry.id, name: entry.name, furigana: entry.furigana, className: entry.className,
    }) || hChild;
    return `
    <section class="t-screen t-screen-children">
      <div class="t-children-grid">
        <div class="t-child-list">
          <h1 class="t-list-title">${esc(className)} ${entries.length}${esc(lang === 'ko' ? '명' : '人')}</h1>
          <label class="t-search t-search-block">
            ${icon('search', 16)}
            <input type="search" data-search-input value="${esc(ui.searchQuery || '')}"
              placeholder="${esc(L('common.searchChildName', '子どもの名前で探す', '아이 이름으로 찾기'))}"
              aria-label="${esc(L('common.searchChildName', '子どもの名前で探す', '아이 이름으로 찾기'))}">
          </label>
          <div class="t-child-items">
          ${entries.map((e) => {
            const selected = c && String(e.id) === String(c.id);
            return `
            <button type="button" class="t-child-item ${selected ? 'is-selected' : ''}" data-child="${esc(e.id)}"
              aria-current="${selected ? 'true' : 'false'}"
              data-search-text="${esc(`${e.name || ''} ${e.furigana || ''}`.toLowerCase())}">
              ${childPhoto(e.child || { id: e.id, name: e.name }, 't-photo-sm')}
              <span class="t-child-item-name">${esc(e.name || '')}</span>
            </button>`;
          }).join('')}
          </div>
        </div>
        <div class="t-child-detail">${c ? childDetailBody(c, entry ? entry.row : {}) : `<p class="empty">${esc(t('common.none'))}</p>`}</div>
      </div>
      ${prepDone && !handed ? `<div class="t-toast t-toast-prep" role="status">${icon('check')}<span>${esc(L('common.prepSentNote',
        '正門キオスクと保護者アプリに「お子さんを連れて行きます」と送りました',
        '정문 키오스크와 보호자 앱에 "아이를 데려가겠습니다"라고 보냈습니다'))}</span></div>` : ''}
    </section>`;
  }

  function childDetailBody(c, row) {
    row = row || classList.find((r) => String(r.childId) === String(c.id)) || {};
    const dupes = children.filter((x) => x.name === c.name);
    const childAgents = agents.filter((a) =>
      String(a.childId) === String(c.id)
      || (hChild && String(c.id) === String(hChild.id) && hAgent && String(a.id) === String(hAgent.id)));
    const childNotices = notices.filter((n) => typeof n === 'string' || !n.childId || String(n.childId) === String(c.id));
    const identityOk = !isDup(c) || identityOkFor(c);
    const ageText = c.age != null ? `${c.age}${lang === 'ko' ? '세' : '歳'}` : '';
    const birthText = c.birthDate
      ? (lang === 'ko'
        ? `${String(c.birthDate).replace(/^(\d+)-(\d+)-(\d+)$/, (m, y, mo, d) => `${y}년 ${Number(mo)}월 ${Number(d)}일생`)}`
        : `${String(c.birthDate).replace(/^(\d+)-(\d+)-(\d+)$/, (m, y, mo, d) => `${y}年${Number(mo)}月${Number(d)}日生まれ`)}`)
      : '';
    const genderText = c.gender === '男' ? (lang === 'ko' ? '남아' : '男の子')
      : c.gender === '女' ? (lang === 'ko' ? '여아' : '女の子') : c.gender;
    const medical = pick(c, ['medical', 'medicalNotes', 'medication']);
    const contacts = [];
    if (c.guardianName) contacts.push({
      name: c.guardianName,
      sub: [c.guardianRelation || t('common.guardian'), c.guardianPhone].filter(Boolean).join(' · '),
    });
    for (const a of childAgents) contacts.push({
      name: a.name, sub: [a.relation, a.phoneMasked || a.phone].filter(Boolean).join(' · '),
    });
    const noticeMeta = (n) => {
      if (typeof n === 'string') return '';
      const when = lang === 'ko' ? (n.whenKo || n.whenJa) : (n.whenJa || n.whenKo);
      const from = n.from || '';
      if (when) return [when, from].filter(Boolean).join(' · ');
      const time = pick(n, ['time', 'at', 'createdAt']);
      return [time ? fmt(time) : '', from].filter(Boolean).join(' · ');
    };
    const noticeMain = (n) => noticeBody(n) || noticeTitle(n);
    const draft = ui.msgDraft != null ? ui.msgDraft
      : L('teacher.msgSample', '今日はお昼寝をよくして、給食も全部食べました。', '오늘은 낮잠을 잘 자고 급식도 다 먹었습니다.');
    const isHandoverChild = hChild && String(c.id) === String(hChild.id);

    return `
    <div class="t-detail-col">
      <div class="t-profile">
        ${childPhoto(c, 't-photo-lg')}
        <div class="t-grow">
          <div class="t-profile-name-row">
            <h1 class="t-name">${esc(c.name)}</h1>
            <span class="t-furigana">${esc(c.furigana || '')}</span>
          </div>
          <span class="t-profile-meta">${esc([c.className, genderText, birthText, ageText].filter(Boolean).join(' · '))}</span>
        </div>
        ${ui.screen === 'childDetail' && ui.childReturn !== 'children'
          ? `<button type="button" class="t-btn t-btn-back" data-go="${esc(ui.childReturn)}">‹ ${esc(t('common.back'))}</button>` : ''}
      </div>
      ${dupes.length > 1 && isDup(c) ? `
      <div class="t-card t-identity">
        <div class="t-card-head">
          <h2 class="t-card-title">${esc(t('common.identityRequired'))}</h2>
          ${identityOk ? `<span class="badge badge-green">${esc(t('common.allConfirmed'))}</span>`
            : `<span class="badge badge-red">${esc(t('common.blocked'))}</span>`}
        </div>
        <div class="t-identity-grid">
          ${dupes.map((d) => {
            const dRow = classList.find((r) => String(r.childId) === String(d.id)) || {};
            const selected = String(d.id) === String(c.id);
            return `
            <div class="t-identity-card ${selected ? 'is-selected' : ''}">
              <div class="t-agent-head">${childPhoto(d, 't-photo-md')}
                <span class="t-grow"><strong>${esc(d.name)}</strong>
                <span class="muted">${esc(d.furigana || '')}</span></span>
                ${selected ? `<span class="badge badge-green">${esc(t('common.selected'))}</span>` : ''}</div>
              ${fieldRow(t('common.className'), d.className)}
              ${fieldRow(t('common.birthDate'), d.birthDate)}
              ${fieldRow(t('common.age'), d.age)}
              ${fieldRow(t('common.guardian'), d.guardianName)}
              ${fieldRow(t('common.todayAgent'), dRow.pickupAgent)}
              ${fieldRow(t('common.pickupTime'), dRow.pickupTime ? ctx.fmtTime(dRow.pickupTime) : undefined)}
              ${selected
                ? (identityOk
                  ? `<span class="badge badge-green">${esc(t('common.allConfirmed'))}</span>`
                  : `<button type="button" class="t-cta t-cta-sm" data-identity="${esc(d.id)}" ${busyAttr()}>${esc(t('common.identityConfirm'))}</button>`)
                : `<button type="button" class="t-btn btn-block" data-child="${esc(d.id)}">${esc(t('common.select'))}</button>`}
            </div>`;
          }).join('')}
        </div>
      </div>` : (c.identityRequired && !identityOk ? `
      <div class="t-banner t-banner-blocked" role="alert">
        <strong>${esc(t('common.identityRequired'))}</strong>
        <button type="button" class="t-row-action is-primary" data-identity="${esc(c.id)}" ${busyAttr()}>${esc(t('common.identityConfirm'))}</button>
      </div>` : '')}
      <div class="t-info-grid">
        <div class="t-card t-info-left">
          <h2 class="t-section-label is-gray">${esc(L('teacher.guardianAgent', '保護者 · 代理人', '보호자 · 대리인'))}</h2>
          <div class="t-contacts">
            ${contacts.length ? contacts.map((p) => `
            <div class="t-contact-row">
              <span class="t-grow"><strong>${esc(p.name)}</strong><span class="t-contact-sub">${esc(p.sub)}</span></span>
              <button type="button" class="t-call-btn" data-notice-msg="${esc(p.name)}"
                aria-label="${esc(p.name)}" title="${esc(p.name)}">${icon('phone', 20)}</button>
            </div>`).join('') : `<p class="empty">${esc(t('common.none'))}</p>`}
          </div>
          <div class="t-info-divider" aria-hidden="true"></div>
          <div class="t-section-head">
            <h2 class="t-section-label is-gray">${esc(L('teacher.medicalMedication', '病気 · 服薬', '병력 · 복약'))}</h2>
            <button type="button" class="t-edit-btn" data-notice-msg="${esc(t('common.edit'))}">${esc(t('common.edit'))}</button>
          </div>
          <p class="t-info-bold">${esc(medical || t('common.healthNone'))}</p>
          ${medical ? `<p class="t-info-sub">${esc(L('teacher.medicalSub', '服薬なし ・ 担任 ・ 園長のみ閲覧可', '복약 없음 · 담임·원장만 열람 가능'))}</p>` : ''}
          <h2 class="t-section-label is-gray t-section-gap">${esc(t('common.specialNotes'))}</h2>
          <p class="t-info-bold">${esc(c.specialNotes || c.notes || t('common.none'))}</p>
          <h2 class="t-section-label is-gray t-section-gap">${esc(L('common.todayAttendance', '今日の登降園', '오늘 등하원'))}</h2>
          <div class="t-today-rows">
            <div class="t-today-row"><span class="t-today-label">${esc(L('common.arrival', '登園', '등원'))}</span>
              <span class="t-today-value"><strong class="t-today-time">${fmt(row.arrivalTime)}</strong>${
                row.senderRelation || row.relation ? ` · ${esc(row.senderRelation || row.relation)}` : ''}</span></div>
            <div class="t-today-row"><span class="t-today-label">${esc(t('common.scheduledPickup'))}</span>
              <span class="t-today-value"><strong class="t-today-time">${fmt(row.pickupTime)}</strong>${
                row.relation ? ` · ${esc(row.relation)}${isAgentRow(row) ? `(${esc(t('common.agent'))})` : ''}` : ''}</span></div>
          </div>
        </div>
        <div class="t-card t-info-right">
          <h2 class="t-section-label is-gray">${esc(L('common.receivedContacts', '受け取った連絡', '받은 연락'))}</h2>
          <div class="t-received">
            ${childNotices.length ? childNotices.slice(0, 2).map((n, i) => `
            <div class="t-received-item ${i === 0 ? 'is-latest' : ''}">
              <p class="t-info-bold">${esc(noticeMain(n))}</p>
              ${noticeMeta(n) ? `<p class="t-received-meta">${esc(noticeMeta(n))}</p>` : ''}
            </div>`).join('') : `<p class="empty">${esc(t('common.none'))}</p>`}
          </div>
          <h2 class="t-section-label is-gray t-section-gap">${esc(L('teacher.sendToGuardian', '保護者に送る', '보호자에게 보내기'))}</h2>
          <textarea class="t-msg-input" data-msg-input rows="6"
            aria-label="${esc(L('teacher.sendToGuardian', '保護者に送る', '보호자에게 보내기'))}">${esc(draft)}</textarea>
          <div class="t-msg-chips">
            ${[[L('common.nap', 'お昼寝', '낮잠')], [L('teacher.mealChip', '食事', '식사')],
               [L('common.condition', '体調', '컨디션')], [L('common.belongings', '持ち物', '준비물')]]
              .map(([label]) => `<button type="button" class="t-msg-chip" data-chip="${esc(label)}">${esc(label)}</button>`).join('')}
          </div>
          ${handed
            ? `<span class="t-cta t-cta-done">${icon('check')}${esc(t('common.handoverDone'))}</span>`
            : prepDone && isHandoverChild
              ? `<button type="button" class="t-cta" data-open-handover ${ui.busy ? 'disabled' : ''}>${esc(t('common.handoverDone'))}</button>`
              : `<button type="button" class="t-cta" data-act="prep"
                  ${!isHandoverChild || !verified || !identityOk || ui.busy ? 'disabled' : ''}>${esc(t('common.prepStart'))}</button>`}
        </div>
      </div>
    </div>`;
  }


  function childDetailHTML() { return childrenHTML(); }

  function recordsHTML() {
    const selected = history.find((h) => String(h.id) === String(ui.recordId)) || history[0] || {};
    return `
    <section class="t-screen">
      <div class="t-screen-head">
        <button type="button" class="btn btn-ghost t-btn t-btn-sm" data-go="gate">‹ ${esc(t('common.back'))}</button>
        <h1 class="t-title">${esc(L('common.gateRecording', '正門の録画', '정문 녹화'))}</h1>
        <span class="muted" data-t-date></span>
        <span class="badge badge-red">${esc(t('common.recording'))}</span>
      </div>
      <div class="t-gate-grid">
        <div class="t-col">
          ${cameraPanel()}
          <div class="t-timeline-strip" aria-hidden="true">
            ${['07:00', '10:00', '13:00', '16:00', '19:00'].map((h) => `<span>${h}</span>`).join('')}
          </div>
          <div class="t-card">
            <h2 class="t-card-title">${esc(t('common.recordDetail'))}</h2>
            ${fieldRow(t('common.child'), selected.childName)}
            ${fieldRow(t('common.agent'), selected.agentName)}
            ${fieldRow(t('common.handoverTime'), pick(selected, ['handoverTime', 'time', 'date']))}
            ${fieldRow(t('common.status'), selected.status ? handoverLabel(selected.status) : undefined)}
            ${fieldRow(t('common.reference'), selected.message || selected.detail)}
          </div>
        </div>
        <div class="t-col">
          <div class="t-card t-notes-card">
            <div class="t-card-head">
              <h2 class="t-card-title">${esc(L('common.todayNotes', '今日の特記事項', '오늘 특기 사항'))}</h2>
              <span class="t-count-badge">${gateEvents.filter((e) => eventKind(e).warn).length}</span>
            </div>
            <div class="t-scroll">
              ${gateEvents.filter((e) => eventKind(e).warn).map(gateEventRow).join('')
                || `<p class="empty">${esc(t('common.none'))}</p>`}
            </div>
          </div>
          <div class="t-card t-notes-card">
            <div class="t-card-head">
              <h2 class="t-card-title">${esc(L('common.recentPickup', '最近の降園記録', '최근 하원 기록'))}</h2>
              <span class="t-count-badge">${history.length}</span>
            </div>
            <div class="t-scroll">
              ${history.length ? history.map(historyRow).join('') : `<p class="empty">${esc(t('common.none'))}</p>`}
            </div>
          </div>
        </div>
      </div>
    </section>`;
  }

  // ---- modals (S109 gate open / S112 handover / staff / record) ----------
  function modalShell(title, body, footer) {
    return `
    <div class="modal-backdrop" data-close-modal>
      <div class="modal t-modal" role="dialog" aria-modal="true" aria-label="${esc(title)}">
        <div class="t-modal-head">
          <h2 class="t-modal-title">${esc(title)}</h2>
          <button type="button" class="t-icon-btn" data-close-modal-btn aria-label="${esc(t('common.close'))}">✕</button>
        </div>
        ${ui.blocked ? `<div class="t-banner t-banner-blocked" role="alert">⛔ ${esc(ui.blocked)}</div>` : ''}
        ${body}
        ${footer || ''}
      </div>
    </div>`;
  }

  function summaryRow(photoHTML, label, name, sub, badgeHTML = '') {
    return `<div class="t-summary-row">${photoHTML}
      <span class="t-grow"><span class="muted">${esc(label)}</span>
      <strong>${esc(name)}</strong>
      ${sub ? `<span class="muted">${esc(sub)}</span>` : ''}</span>${badgeHTML}</div>`;
  }

  function modalHTML() {
    if (!ui.modal) return '';
    if (ui.modal === 'gateOpen') {
      const who = [
        ['agent', hAgent ? `${hAgent.name}${hAgent.relation ? ` (${hAgent.relation})` : ''}` : t('common.agent'),
          hChild ? `${t('common.agent')} · ${hChild.name}` : t('common.agent')],
        ['guardian', hChild && hChild.guardianName ? hChild.guardianName : t('common.guardian'), t('common.guardian')],
        ['visitor', t('common.visitorChoice'), L('common.outsider', '外部の人', '외부인')],
      ];
      return modalShell(t('common.gateOpenConfirm'), `
        ${blockedState ? `<div class="t-banner t-banner-blocked" role="alert">⛔ ${esc(
          hState === 'blocked_unregistered' ? t('common.unregisteredBody') : t('common.faceFail'))}</div>` : ''}
        ${hAgent ? summaryRow(agentPhoto(hAgent, 't-photo-md'), t('common.registeredPhoto'), hAgent.name,
          [hAgent.relation, verified ? t('common.verified') : t('common.unverified')].filter(Boolean).join(' · '),
          `<span class="badge ${verified ? 'badge-green' : 'badge-red'}">${esc(t(verified ? 'common.verified' : 'common.unverified'))}</span>`) : ''}
        <p class="t-modal-sub">${esc(L('common.whoEntersQ', '誰が入りますか?', '누가 들어가나요?'))}</p>
        <div class="t-presets" role="radiogroup" aria-label="${esc(t('common.whoEnters'))}">
          ${who.map(([v, label, sub]) => `
            <button type="button" class="t-preset ${ui.gateWho === v ? 'is-selected' : ''}"
              data-gate-who="${v}" role="radio" aria-checked="${ui.gateWho === v}">
              ${v === 'agent' ? agentPhoto(hAgent) : avatar(label)}
              <span class="t-grow"><strong>${esc(label)}</strong><span class="muted">${esc(sub)}</span></span>
              ${ui.gateWho === v ? `<span class="badge badge-green">${esc(t('common.selected'))}</span>` : ''}
            </button>`).join('')}
        </div>
        <p class="muted">${esc(L('common.autoLockNote',
          '5秒後に自動で施錠されます。開けた人と時間が記録されます。',
          '5초 후 자동으로 잠깁니다. 연 사람과 시간이 기록됩니다.'))}</p>`, `
        <div class="t-modal-actions">
          <button type="button" class="btn btn-ghost t-btn t-btn-grow" data-close-modal-btn>${esc(t('common.cancel'))}</button>
          <button type="button" class="btn ${blockedState ? 'btn-danger' : 'btn-primary'} t-btn t-btn-grow" data-act="gate-open" ${busyAttr()}>
            ${esc(t('common.gateOpen'))}
          </button>
        </div>`);
    }
    if (ui.modal === 'prep') {
      return modalShell(L('common.prepStartTitle', '降園準備を開始します', '하원 준비를 시작합니다'), `
        ${summaryRow(childPhoto(hChild, 't-photo-md'), t('common.childToHandover'), hChild ? hChild.name : '—',
          [hChild && hChild.className].filter(Boolean).join(' · '))}
        <p class="muted">${esc(L('common.prepSendNote',
          '正門キオスクと保護者アプリに「お子さんを連れて行きます」と送ります',
          '정문 키오스크와 보호자 앱에 "아이를 데려가겠습니다"라고 보냅니다'))}</p>`, `
        <div class="t-modal-actions">
          <button type="button" class="btn btn-ghost t-btn t-btn-grow" data-close-modal-btn>${esc(t('common.cancel'))}</button>
          <button type="button" class="btn btn-primary t-btn t-btn-grow" data-act="prep-confirm" ${busyAttr()}>
            ${esc(t('common.prepStart'))}
          </button>
        </div>`);
    }
    if (ui.modal === 'handover') {
      return modalShell(
        hChild && hAgent
          ? L('common.handoverQuestion', '{child}を{relation}に引き渡しますか？', '{child}를 {relation}님에게 인계하시겠습니까?',
              { child: hChild.name, relation: hAgent.relation || hAgent.name })
          : t('common.handoverConfirm'), `
        ${summaryRow(childPhoto(hChild, 't-photo-md'), t('common.childToHandover'), hChild ? hChild.name : '—',
          [hChild && hChild.furigana, hChild && hChild.className].filter(Boolean).join(' · '),
          isDup(hChild) ? `<span class="badge badge-red">${esc(t('common.identityRequired'))}</span>` : '')}
        ${summaryRow(agentPhoto(hAgent, 't-photo-md'), t('common.registeredPhoto'), hAgent ? hAgent.name : '—',
          [hAgent && hAgent.furigana, hAgent && hAgent.relation].filter(Boolean).join(' · '),
          `<span class="badge ${verified ? 'badge-green' : 'badge-red'}">${esc(t(verified ? 'common.verified' : 'common.unverified'))}</span>`)}
        <p class="muted">${esc(L('common.handoverNote',
          '押すと保護者アプリに引き渡し時刻が残ります',
          '누르면 보호자 앱에 인계 시각이 남습니다'))}</p>`, `
        <div class="t-modal-actions">
          <button type="button" class="btn btn-ghost t-btn t-btn-grow" data-close-modal-btn>${esc(t('common.cancel'))}</button>
          <button type="button" class="btn btn-primary t-btn t-btn-grow" data-act="handover" ${busyAttr()}>
            ${esc(t('common.handoverDone'))}
          </button>
        </div>`);
    }
    if (ui.modal === 'staff') {
      const elapsed = (() => {
        const start = staffCall && staffCall.createdAt ? Date.parse(staffCall.createdAt) : NaN;
        if (!Number.isFinite(start)) return '0:12';
        const sec = Math.max(0, Math.floor((Date.now() - start) / 1000));
        return `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
      })();
      return `
    <div class="modal-backdrop t-staff-backdrop" data-close-modal>
      <div class="t-staff-modal" role="dialog" aria-modal="true"
        aria-label="${esc(L('common.staffResponding', '職員呼び出しに応答中', '직원 호출 응답 중'))}">
        <div class="t-staff-head">
          <h2 class="t-modal-title">${esc(L('common.staffResponding', '職員呼び出しに応答中', '직원 호출 응답 중'))}</h2>
          <span class="t-call-pill"><span class="t-note-dot" style="background:#DD0707" aria-hidden="true"></span>${esc(t('common.talk'))} ${esc(elapsed)}</span>
        </div>
        ${ui.blocked ? `<div class="t-banner t-banner-blocked" role="alert">${esc(ui.blocked)}</div>` : ''}
        <div class="t-staff-main">
          <div class="t-staff-left">
            <div class="t-staff-camera">
              <img class="t-camera-bg" src="${ASSET}house.png" alt="" aria-hidden="true">
              <span class="t-face-box t-face-box-staff is-ng" aria-hidden="true"></span>
            </div>
            <p class="t-staff-caption">${esc(L('teacher.gateCameraUnregistered', '正門カメラ · 未登録の訪問者', '정문 카메라 · 미등록 방문자'))}</p>
          </div>
          <div class="t-staff-right">
            <h3 class="t-staff-q">${esc(L('common.whoCalled', '誰が呼び出しましたか？', '누가 호출했나요?'))}</h3>
            <p class="t-staff-sub">${esc(L('teacher.unregisteredCalledSub',
              'カード確認なしで呼び出しました。登録されていない人です。',
              '카드 확인 없이 호출했습니다. 등록되지 않은 사람입니다.'))}</p>
            <h3 class="t-staff-label">${esc(L('common.kioskWords', 'キオスクに表示する言葉', '키오스크에 표시할 말'))}</h3>
            <div class="t-presets" role="radiogroup" aria-label="${esc(L('common.kioskWords', 'キオスクに表示する言葉', '키오스크에 표시할 말'))}">
              ${STAFF_MESSAGES.map(([k, ja, ko]) => `
                <button type="button" class="t-preset ${ui.staffMsgKey === k ? 'is-selected' : ''}"
                  data-staff-msg="${esc(k)}" role="radio" aria-checked="${ui.staffMsgKey === k}">
                  <span class="t-grow">${esc(L(k, ja, ko))}</span>${icon('send')}
                </button>`).join('')}
            </div>
          </div>
        </div>
        <p class="t-staff-note">${esc(L('common.unregisteredOpenNote',
          '未登録の方です。開ける場合は、もう一度確認画面が出ます。',
          '미등록 분입니다. 열 경우 확인 화면이 다시 나옵니다.'))}</p>
        <div class="t-staff-actions">
          <button type="button" class="t-btn t-btn-talk ${ui.talking ? 'is-talking' : ''}" data-talk aria-pressed="${ui.talking}">
            ${icon('mic')}${esc(L('common.pushToTalk', '押して話す', '눌러서 말하기'))}</button>
          <button type="button" class="t-btn t-btn-staff-open" data-open-gate>${esc(t('common.gateOpen'))}</button>
          <button type="button" class="t-btn t-btn-end" data-act="staff-close" ${busyAttr()}>
            ${esc(L('common.endCall', '呼び出し終了', '호출 종료'))}</button>
        </div>
      </div>
    </div>`;
    }
    if (ui.modal === 'record') {
      const h = history.find((x) => String(x.id) === String(ui.recordId)) || {};
      const childName = h.childName || (childById(h.childId) || {}).name;
      const agentName = h.agentName || (agentById(h.agentId) || {}).name;
      return modalShell(t('common.recordDetail'), `
        ${summaryRow(avatar(childName, 't-photo-md'), t('common.child'), childName || '—', h.date || '')}
        ${summaryRow(avatar(agentName, 't-photo-md'), t('common.agent'), agentName || '—', h.relation || '')}
        ${fieldRow(t('common.handoverTime'), pick(h, ['handoverTime', 'time', 'at', 'createdAt', 'date', 'handedOverAt']))}
        ${fieldRow(t('common.status'), h.status ? handoverLabel(h.status) : undefined)}
        ${fieldRow(t('common.event'), h.type)}
        ${fieldRow(t('common.reference'), h.detail || h.note || h.message)}`, `
        <div class="t-modal-actions">
          <button type="button" class="btn btn-primary t-btn t-btn-grow" data-close-modal-btn>${esc(t('common.close'))}</button>
        </div>`);
    }
    return '';
  }

  const screens = {
    home: homeHTML, gate: gateHTML, attendance: attendanceHTML,
    children: childrenHTML, gateDetail: gateDetailHTML,
    childDetail: childDetailHTML, records: recordsHTML,
  };

  const figHtml = lang === 'ko' ? null : teacherFigHTML({
    screen: ui.screen, modal: ui.modal, segment: ui.segment, hState, staffActive,
    notice: ui.notice, blocked: ui.blocked, error: ui.error, gateWho: ui.gateWho, talking: ui.talking,
    identityPending: isDup(hChild) && !handover.identityConfirmedAt,
  });
  if (figHtml) root.innerHTML = `<style>${FIG_CSS}${TEACHER_FIG_CSS}
    .teacher-stage.tf-stage{position:relative;width:1210px;height:834px;overflow:hidden;margin:0 auto;background:#fff}</style>
  <div class="teacher-stage tf-stage">${figHtml}</div>`;
  else root.innerHTML = `
  <style>
    /* Teacher tablet 1210x834 — measured geometry: figma-geometry.md
       (S105/S110/S116) + spec text/font sizes (S104/S113/S114). */
    .teacher-stage{position:relative;display:flex;flex-direction:column;width:1210px;height:834px;
      overflow:hidden;background:#F2F4F6;color:#191F28;line-height:1.5;margin:0 auto}
    .t-topbar{flex:none;height:74px;background:#fff;display:flex;align-items:center;padding:0 24px}
    .t-brand{display:flex;align-items:center;gap:8px;width:134px;flex:none}
    .t-brand-img{width:32px;height:32px;object-fit:cover;border-radius:999px;background:#EFF8F5;flex:none}
    .t-brand-text{display:flex;flex-direction:column;line-height:1.5;min-width:0}
    .t-brand-text strong{font-size:16px;font-weight:700;white-space:nowrap}
    .t-brand-teacher{font-size:12px;font-weight:400;color:#8B95A1;white-space:nowrap}
    .t-brand-divider{width:1px;height:24px;background:#E5E8EB;margin:0 23px 0 8px;flex:none}
    .t-nav{display:flex;gap:16px;flex:none}
    .t-nav-item{position:relative;width:82px;height:40px;padding:8px;border:0;border-radius:8px;background:transparent;
      cursor:pointer;font-size:16px;font-weight:500;color:#8B95A1;display:inline-flex;align-items:center;justify-content:center;gap:6px}
    .t-nav-item.is-active{color:#191F28;font-weight:700}
    .t-nav-item.is-active::after{content:'';position:absolute;left:0;right:0;bottom:-17px;height:2px;background:#191F28}
    .t-nav-badge{display:inline-flex;align-items:center;justify-content:center;width:22px;height:21px;flex:none;
      border-radius:999px;background:#DD0707;color:#fff;font-size:12px;font-weight:700;line-height:1}
    .t-lang{position:absolute;top:19px;right:390px}
    .t-lang .lang-toggle-btn{padding:4px 12px;font-size:13px}
    .t-camera-pill{position:absolute;left:834px;top:19px;width:178px;height:36px;box-sizing:border-box;
      display:inline-flex;align-items:center;gap:8px;padding:6px 16px;border-radius:999px;
      background:#F2F4F6;color:#4E5968;font-size:16px;font-weight:700;white-space:nowrap}
    .t-camera-pill.is-off{background:#FBEAE9;color:#AD0505}
    .t-camera-dot{width:10px;height:10px;border-radius:50%;background:#12B886;flex:none}
    .t-camera-pill.is-off .t-camera-dot{background:#DD0707}
    .t-clock{position:absolute;left:1032px;top:25px;width:66px;font-size:16px;font-weight:700;color:#4E5968;
      font-variant-numeric:tabular-nums;white-space:nowrap}
    .t-top-icon{position:absolute;left:1118px;top:25px;width:24px;height:24px;color:#4E5968}
    .t-top-kebab{left:1162px}
    .t-toast{position:absolute;left:50%;bottom:32px;transform:translateX(-50%);z-index:70;
      display:flex;align-items:center;gap:12px;min-height:52px;padding:14px 24px;border-radius:12px;
      background:rgba(25,31,40,.9);color:#fff;font-size:16px;font-weight:700;white-space:nowrap}
    .t-toast svg{color:#12B886;flex:none}
    .t-toast-error{background:#AD0505}
    .t-toast-error svg{color:#fff}
    .t-toast-prep{left:291px;transform:none;width:628px;box-sizing:border-box;white-space:normal}
    .t-screen{flex:1;min-height:0;overflow-y:auto;overflow-x:hidden;overscroll-behavior:contain;
      padding:24px;display:flex;flex-direction:column;gap:16px;scrollbar-width:none}
    .t-screen::-webkit-scrollbar{display:none}
    .t-screen-detail{padding-top:22px;gap:14px}
    .t-screen-children{padding:0;overflow:hidden}
    .t-screen-head{display:flex;align-items:center;gap:16px;min-height:36px;flex:none}
    .t-title{font-size:24px;font-weight:700;margin:0;line-height:1.5}
    .t-name{font-size:24px;font-weight:700;margin:0;line-height:1.5}
    .t-head-date{font-size:16px;font-weight:500;color:#6B7684;white-space:nowrap}
    .t-head-date-right{margin-left:auto;font-weight:700;text-align:right}
    .t-summary{margin-left:auto;display:flex;gap:20px;font-size:16px;font-weight:500;color:#6B7684;white-space:nowrap}
    .t-summary strong{color:#191F28;font-weight:700}
    .t-rec-pill{display:inline-flex;align-items:center;gap:8px;height:33px;padding:6px 12px;border-radius:8px;
      background:#fff;color:#DD0707;font-size:14px;font-weight:700}
    .t-rec-dot{width:8px;height:8px;border-radius:50%;background:#DD0707;flex:none}
    .t-arrival-pill{display:inline-flex;align-items:center;height:33px;padding:6px 12px;border-radius:8px;
      background:#F8FDFB;color:#09A475;font-size:14px;font-weight:700;white-space:nowrap}
    .t-detail-respond{margin-left:auto}
    .t-back{width:24px;height:24px;padding:0;border:0;background:transparent;color:#191F28;cursor:pointer;flex:none;
      display:inline-flex;align-items:center;justify-content:center}
    .t-card{background:#fff;border:0;border-radius:16px;padding:24px}
    .t-card-head{display:flex;align-items:center;gap:8px}
    .t-card-title{font-size:16px;font-weight:700;color:#6B7684;margin:0}
    .t-count{font-size:16px;font-weight:700;color:#09A475}
    .t-section-label{font-size:14px;font-weight:700;color:#6B7684;margin:0}
    .t-section-label.is-gray{color:#8B95A1}
    .t-section-gap{margin-top:24px}
    .t-section-head{display:flex;align-items:center;justify-content:space-between}
    .t-grow{flex:1;display:flex;flex-direction:column;min-width:0;text-align:left}
    .t-btn{display:inline-flex;align-items:center;justify-content:center;gap:8px;min-height:52px;padding:14px 16px;
      border:0;border-radius:8px;background:#F2F4F6;color:#333D4B;font-size:16px;font-weight:700;cursor:pointer;white-space:nowrap}
    .t-btn:disabled{background:#E5E8EB;color:#B0B8C1;cursor:not-allowed}
    .t-btn-back{min-height:40px;padding:8px 14px;font-size:14px}
    .t-btn-sm{min-height:40px;padding:8px 14px;font-size:14px}
    .t-btn-grow{flex:1}
    .t-count-badge{font-size:16px;font-weight:700;color:#09A475}
    .t-cta{display:flex;align-items:center;justify-content:center;gap:8px;width:100%;height:58px;border:0;border-radius:8px;
      background:#09A475;color:#fff;font-size:20px;font-weight:700;cursor:pointer}
    .t-cta:disabled{background:#E5E8EB;color:#B0B8C1;cursor:not-allowed}
    .t-cta-sm{height:52px;font-size:16px}
    .t-cta-done{background:#EFF8F5;color:#09A475;cursor:default}
    .btn-block{display:flex;width:100%}
    .t-row-action{display:inline-flex;align-items:center;justify-content:center;min-height:40px;padding:8px 14px;flex:none;
      border:0;border-radius:8px;background:#F2F4F6;color:#333D4B;font-size:14px;font-weight:700;cursor:pointer;white-space:nowrap}
    .t-row-action.is-primary{background:#09A475;color:#fff}
    .t-row-action:disabled{background:#E5E8EB;color:#B0B8C1;cursor:not-allowed}
    .t-photo,.t-photo-sm,.t-photo-md,.t-photo-lg{object-fit:cover;border-radius:50%;flex:none}
    .t-photo{width:40px;height:40px}
    .t-photo-sm{width:36px;height:36px}
    .t-photo-md{width:48px;height:48px}
    .t-photo-lg{width:60px;height:60px}
    .teacher-stage .avatar{border:0;background:#EFF8F5;color:#09A475;font-weight:700}
    span.t-photo-sm{font-size:16px}
    span.t-photo-md{font-size:20px}
    span.t-photo-lg{font-size:24px}
    .t-empty-note{display:flex;align-items:center;gap:12px;margin:0;color:#6B7684;font-size:16px}
    .t-empty-note img{width:48px;height:48px;object-fit:contain}
    .t-banner{display:flex;align-items:center;gap:12px;flex-wrap:wrap;padding:12px 16px;border-radius:8px;
      background:#EFF8F5;color:#333D4B}
    .t-banner-blocked{background:#FBEAE9;color:#AD0505;font-weight:700}
    /* camera */
    .t-camera{position:relative;height:514px;border-radius:12px;overflow:hidden;background:#333D4B;flex:none}
    .t-camera-compact{height:190px}
    .t-camera-bg{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;opacity:.6}
    .t-live{position:absolute;left:12px;top:12px;display:inline-flex;align-items:center;gap:8px;height:33px;
      padding:6px 10px;border-radius:8px;background:#191F28;color:#fff;font-size:14px;font-weight:700;white-space:nowrap}
    .t-live-sm{height:28px;font-size:12px;padding:4px 8px}
    .t-live-dot{width:10px;height:10px;border-radius:50%;background:#E35C57;flex:none}
    .t-camera-stamp{position:absolute;right:12px;top:12px;display:inline-flex;align-items:center;height:33px;
      padding:6px 10px;border-radius:8px;background:#191F28;color:#fff;font-size:14px;font-weight:700;
      font-variant-numeric:tabular-nums;white-space:nowrap}
    .t-face-box{position:absolute;left:211px;top:106px;width:186px;height:248px;border:4px solid #12B886;
      border-radius:12px;overflow:hidden;box-sizing:border-box}
    .t-face-box.is-ng{border-color:#DD0707}
    .t-face-img{width:100%;height:100%;object-fit:cover;display:block}
    span.t-face-img{display:flex;align-items:center;justify-content:center;font-size:64px;border-radius:0}
    .t-camera-name{position:absolute;left:12px;bottom:12px;display:inline-flex;align-items:center;height:33px;
      padding:6px 10px;border-radius:8px;background:#12B886;color:#fff;font-size:14px;font-weight:700;white-space:nowrap}
    .t-camera-name-lg{left:215px;bottom:116px}
    .t-camera-expand{position:absolute;right:12px;bottom:12px;display:inline-flex;align-items:center;gap:6px;height:33px;
      padding:6px 12px;border:0;border-radius:8px;background:#fff;color:#333D4B;font-size:14px;font-weight:700;cursor:pointer}
    /* home */
    .t-home-grid{display:grid;grid-template-columns:400px 1fr;gap:16px;align-items:start;flex:1;min-height:0}
    .t-todo-card{display:flex;flex-direction:column;gap:12px}
    .t-todo-gate-title{font-size:16px;font-weight:700;margin:0}
    .t-todo-row{display:flex;align-items:center;gap:12px;min-height:52px}
    .t-todo-row strong{font-size:14px;font-weight:700}
    .t-todo-sub{font-size:14px;font-weight:400;color:#6B7684}
    .t-first-note{margin:0;padding:12px;border-radius:8px;background:#EFF8F5;font-size:14px;font-weight:500;
      color:#191F28;white-space:pre-line}
    /* table */
    .t-table-card{padding:24px;display:flex;flex-direction:column;min-height:0}
    .t-table-head{display:flex;align-items:center;gap:16px;flex:none}
    .t-table-title{font-size:16px;font-weight:700;margin:0}
    .t-segment{display:flex;background:#F2F4F6;border-radius:8px;padding:4px;gap:4px}
    .t-segment button{width:82px;height:32px;border:0;background:transparent;cursor:pointer;
      font-size:16px;font-weight:700;color:#8B95A1;border-radius:6px}
    .t-segment button.is-active{background:#fff;color:#191F28;box-shadow:0 1px 3px rgba(25,31,40,.12)}
    .t-search{margin-left:auto;display:flex;align-items:center;gap:8px;width:252px;height:44px;box-sizing:border-box;
      border-radius:8px;padding:12px;color:#8B95A1;background:#F2F4F6}
    .t-search input{border:0;outline:0;font-size:12px;font-weight:500;width:100%;background:transparent;color:#191F28}
    .t-search input::placeholder{color:#8B95A1}
    .t-search-block{margin:16px 0 12px;width:252px}
    .t-sort{border:0;background:transparent;cursor:pointer;font-size:14px;font-weight:700;color:#6B7684;padding:8px;white-space:nowrap}
    .t-filters{display:flex;gap:8px;margin:14px 0 8px;flex-wrap:wrap;flex:none}
    .t-filter{border:0;background:#F2F4F6;cursor:pointer;font-size:14px;font-weight:700;color:#6B7684;
      height:36px;padding:0 14px;border-radius:999px;white-space:nowrap}
    .t-filter.is-active{background:#EFF8F5;color:#09A475}
    .t-grid-home{grid-template-columns:72px 1.3fr 1fr 110px}
    .t-grid-arrival{grid-template-columns:88px 1.3fr 1fr 1.2fr 88px}
    .t-grid-pickup{grid-template-columns:88px 1.2fr 1fr 150px 250px 88px}
    .t-table-cols,.t-table-row{display:grid;gap:12px;align-items:center}
    .t-table-cols{padding:8px;font-size:14px;font-weight:700;color:#6B7684;flex:none}
    .t-table-body{overflow-y:auto;overscroll-behavior:contain;scrollbar-width:none}
    .t-table-body::-webkit-scrollbar{display:none}
    .t-table-row{min-height:52px;padding:8px;cursor:pointer;border-radius:8px}
    .t-table-row:hover{background:#F8FDFB}
    .t-table-time{font-size:16px;font-weight:700;font-variant-numeric:tabular-nums;white-space:nowrap}
    .t-table-child{display:flex;align-items:center;gap:10px;min-width:0}
    .t-child-name{font-size:16px;font-weight:500;white-space:nowrap}
    .t-person{display:flex;align-items:baseline;gap:8px;min-width:0}
    .t-person-relation{font-size:16px;font-weight:500;white-space:nowrap}
    .t-person-sub{font-size:14px;font-weight:400;color:#8B95A1;white-space:nowrap}
    .t-status{font-size:14px;font-weight:700;white-space:nowrap}
    .t-status.is-late{color:#DD0707}
    .t-status.is-ok{color:#09A475}
    .t-status.is-muted{color:#6B7684}
    .t-status.is-faint{color:#B0B8C1}
    .t-state{font-size:16px;font-weight:500;white-space:nowrap}
    .t-state.is-late{color:#DD0707}
    .t-state-sub{color:#8B95A1}
    .t-state-cell{display:flex;align-items:center;gap:12px;min-width:0}
    .t-verify{font-size:16px;font-weight:500;white-space:nowrap}
    .t-pickup-cell{display:flex;align-items:center;gap:12px}
    .t-table-actions{display:flex;gap:8px;justify-content:flex-end}
    .t-icon-btn{width:36px;height:36px;border:0;border-radius:50%;background:transparent;color:#6B7684;cursor:pointer;
      display:inline-flex;align-items:center;justify-content:center;flex:none}
    .t-icon-btn:hover{background:#F2F4F6}
    /* gate */
    .t-gate-grid{display:grid;grid-template-columns:678px 468px;gap:16px;align-items:start}
    .t-gate-panel{height:659px;display:flex;flex-direction:column;gap:12px}
    .t-gate-warning{display:flex;align-items:center;gap:8px;margin:0;font-size:14px;font-weight:700;color:#DD0707}
    .t-gate-actions{display:flex;gap:12px;margin-top:auto}
    .t-btn-rec{width:160px}
    .t-btn-open{width:160px}
    .t-btn-respond{width:286px;background:#09A475;color:#fff}
    .t-gate-side{height:659px;display:flex;flex-direction:column}
    .t-needs{display:flex;flex-direction:column;gap:12px;margin-top:12px}
    .t-need-card{display:flex;align-items:center;gap:12px;height:77px;padding:16px;border:0;border-radius:8px;
      cursor:pointer;text-align:left;color:#191F28;width:100%}
    .t-need-card.is-green{background:#EFF8F5}
    .t-need-card.is-red{background:#FBEAE9}
    .t-need-card strong{font-size:16px;font-weight:700}
    .t-need-sub{font-size:14px;font-weight:400}
    .is-green .t-need-sub{color:#09A475}
    .is-red .t-need-sub{color:#AD0505}
    .t-need-icon{width:40px;height:40px;border-radius:50%;background:#fff;color:#DD0707;flex:none;
      display:inline-flex;align-items:center;justify-content:center}
    .t-need-chev{flex:none;display:inline-flex}
    .is-green .t-need-chev{color:#09A475}
    .is-red .t-need-chev{color:#DD0707}
    .t-notes-head{margin-top:24px}
    .t-notes-sub{font-size:14px;font-weight:400;color:#B0B8C1}
    .t-notes{margin-top:16px;overflow-y:auto;overscroll-behavior:contain;scrollbar-width:none}
    .t-notes::-webkit-scrollbar{display:none}
    .t-note-row{display:flex;align-items:center;gap:16px;width:100%;height:77px;padding:16px;border:0;border-radius:8px;
      background:transparent;cursor:pointer;text-align:left;color:#191F28}
    .t-note-row:hover{background:#F8FDFB}
    .t-note-time{width:43px;flex:none;font-size:16px;font-weight:700;font-variant-numeric:tabular-nums}
    .t-note-dot{width:8px;height:8px;border-radius:50%;flex:none}
    .t-note-row strong{font-size:16px;font-weight:700}
    .t-note-sub{font-size:14px;font-weight:400;color:#6B7684}
    /* gate detail */
    .t-detail-grid{display:grid;grid-template-columns:698px 448px;gap:16px;align-items:start}
    .t-detail-left{height:664px;display:flex;flex-direction:column}
    .t-photo-pair{display:grid;grid-template-columns:315px 315px;gap:20px}
    .t-photo-tile{margin:0;position:relative;width:315px;height:515px}
    .t-photo-big{width:315px;height:515px;object-fit:cover;border-radius:12px;display:block;background:#E5E8EB}
    span.t-photo-big{display:flex;align-items:center;justify-content:center;font-size:96px}
    .t-photo-label{position:absolute;left:12px;top:12px;display:inline-flex;align-items:center;gap:8px;height:33px;
      padding:6px 10px;border-radius:8px;font-size:14px;font-weight:700;white-space:nowrap}
    .t-photo-label.is-light{background:#fff;color:#4E5968}
    .t-photo-label.is-dark{background:#191F28;color:#fff}
    .t-face-box-photo{left:65px;top:95px;background:transparent}
    .t-face-pill{position:absolute;left:110px;top:442px;display:inline-flex;align-items:center;height:33px;
      padding:6px 10px;border-radius:8px;background:#12B886;color:#fff;font-size:14px;font-weight:700;white-space:nowrap}
    .t-agent-name-row{display:flex;align-items:baseline;gap:12px;margin-top:20px}
    .t-agent-relation{font-size:16px;font-weight:500;color:#6B7684}
    .t-chips{display:flex;align-items:center;gap:8px;margin-top:12px;flex-wrap:wrap}
    .t-chip{display:inline-flex;align-items:center;gap:6px;height:33px;padding:6px 10px;border-radius:8px;
      font-size:14px;font-weight:700}
    .t-chip.is-ok{background:#EFF8F5;color:#09A475}
    .t-chip.is-ng{background:#FBEAE9;color:#AD0505}
    .t-chips-done{font-size:14px;font-weight:500;color:#333D4B}
    .t-detail-left .t-gate-warning{margin-top:12px}
    .t-btn-identity{margin-top:12px;align-self:flex-start}
    .t-detail-right{height:664px;display:flex;flex-direction:column}
    .t-child-row{display:flex;align-items:center;gap:12px;width:100%;height:48px;margin-top:12px;padding:0;border:0;
      background:transparent;cursor:pointer;text-align:left;color:#191F28}
    .t-child-row strong{font-size:16px;font-weight:700}
    .t-child-sub{font-size:14px;font-weight:400;color:#8B95A1}
    .t-child-row .t-need-chev{color:#B0B8C1}
    .t-ref-box{margin-top:8px;padding:16px;border-radius:8px;background:#EFF8F5;display:flex;flex-direction:column;gap:2px}
    .t-ref-box strong{font-size:14px;font-weight:700;color:#09A475}
    .t-ref-box span{font-size:14px;font-weight:500;color:#191F28}
    .t-note-box{margin-top:12px;padding:16px;border-radius:8px;background:#F2F4F6;font-size:16px;font-weight:700}
    .t-recent{margin-top:12px;display:flex;flex-direction:column;gap:20px}
    .t-recent-row{display:flex;align-items:center;justify-content:space-between;height:21px}
    .t-recent-date{font-size:14px;font-weight:500;color:#9EA7B1}
    .t-recent-value{font-size:14px;font-weight:700;color:#191F28;text-align:right}
    .t-detail-actions{display:flex;gap:12px;margin-top:auto}
    .t-detail-actions .t-btn{flex:1}
    .t-detail-right .t-cta{margin-top:12px;flex:none}
    /* children */
    .t-children-grid{display:grid;grid-template-columns:300px 856px;gap:20px;height:100%}
    .t-child-list{background:#fff;padding:23px 24px 24px;overflow-y:auto;scrollbar-width:none}
    .t-child-list::-webkit-scrollbar{display:none}
    .t-list-title{font-size:20px;font-weight:700;margin:0}
    .t-child-items{display:flex;flex-direction:column;gap:8px}
    .t-child-item{display:flex;align-items:center;gap:10px;height:52px;padding:8px;border:0;border-radius:8px;
      background:transparent;cursor:pointer;text-align:left;color:#191F28;width:252px;box-sizing:border-box}
    .t-child-item.is-selected{background:#EFF8F5}
    .t-child-item-name{font-size:16px;font-weight:400;white-space:nowrap}
    .t-child-item.is-selected .t-child-item-name{font-weight:500;color:#09A475}
    .t-child-detail{overflow-y:auto;scrollbar-width:none;padding:24px 0}
    .t-child-detail::-webkit-scrollbar{display:none}
    .t-detail-col{display:flex;flex-direction:column;gap:25px}
    .t-profile{display:flex;align-items:center;gap:12px;height:61px}
    .t-profile-name-row{display:flex;align-items:baseline;gap:12px}
    .t-furigana{font-size:14px;font-weight:500;color:#8B95A1}
    .t-profile-meta{font-size:15px;font-weight:400;color:#6B7684}
    .t-info-grid{display:grid;grid-template-columns:417px 417px;gap:20px;align-items:start}
    .t-info-left{height:625px;display:flex;flex-direction:column;overflow-y:auto;scrollbar-width:none}
    .t-info-left::-webkit-scrollbar{display:none}
    .t-info-right{height:626px;border-radius:12px;padding-bottom:16px;display:flex;flex-direction:column;overflow-y:auto;scrollbar-width:none}
    .t-info-right::-webkit-scrollbar{display:none}
    .t-contacts{margin-top:13px;display:flex;flex-direction:column;gap:8px}
    .t-contact-row{display:flex;align-items:center;gap:12px;height:49px}
    .t-contact-row strong{font-size:16px;font-weight:700}
    .t-contact-sub{font-size:14px;font-weight:400;color:#6B7684}
    .t-call-btn{width:44px;height:44px;border:0;border-radius:32px;background:#EFF8F5;color:#12B886;cursor:pointer;
      display:inline-flex;align-items:center;justify-content:center;flex:none}
    .t-info-divider{height:1px;background:#F2F4F6;margin:24px 0}
    .t-edit-btn{border:0;background:transparent;cursor:pointer;font-size:14px;font-weight:700;color:#087F5B;padding:0}
    .t-info-bold{margin:8px 0 0;font-size:16px;font-weight:700;color:#191F28}
    .t-info-sub{margin:4px 0 0;font-size:14px;font-weight:400;color:#6B7684}
    .t-today-rows{margin-top:8px;display:flex;flex-direction:column;gap:8px}
    .t-today-row{display:flex;align-items:center;justify-content:space-between;height:24px}
    .t-today-label{font-size:16px;font-weight:700}
    .t-today-value{font-size:16px;font-weight:700;text-align:right}
    .t-today-time{color:#12B886}
    .t-received{margin-top:11px;display:flex;flex-direction:column;gap:1px}
    .t-received-item{padding:12px;border-radius:8px}
    .t-received-item.is-latest{background:#EFF8F5}
    .t-received-item .t-info-bold{margin:0}
    .t-received-meta{margin:2px 0 0;font-size:14px;font-weight:400;color:#8B95A1}
    .is-latest .t-received-meta{color:#09A475}
    .t-msg-input{margin-top:12px;width:361px;height:200px;box-sizing:border-box;border:0;border-radius:16px;
      background:#F2F4F6;padding:16px;font-size:14px;font-weight:500;color:#191F28;resize:none;outline:0;font-family:inherit}
    .t-msg-chips{display:flex;gap:8px;margin-top:12px}
    .t-msg-chip{height:37px;padding:8px 12px;border:0;border-radius:6px;background:#EFF8F5;color:#12B886;
      font-size:14px;font-weight:700;cursor:pointer}
    .t-info-right .t-cta{margin-top:auto}
    /* identity variant */
    .t-identity-grid{display:grid;grid-template-columns:1fr 1fr;gap:12px;margin-top:12px}
    .t-identity-card{border:1px solid #E5E8EB;border-radius:12px;padding:14px;display:flex;flex-direction:column;gap:2px}
    .t-identity-card.is-selected{border:2px solid #12B886;background:#F8FDFB}
    .t-agent-head{display:flex;align-items:center;gap:12px}
    .t-field{display:flex;align-items:center;gap:12px;padding:8px 0}
    .t-field-label{min-width:110px;flex:none}
    /* records (not in this inspection scope; shared styles only) */
    .t-row{display:flex;align-items:center;gap:12px;width:100%;text-align:left;padding:10px 8px;border:0;
      background:transparent;cursor:pointer;border-radius:8px;color:#191F28}
    .t-row-time{font-weight:700;font-variant-numeric:tabular-nums;color:#333D4B}
    .t-timeline-strip{display:flex;justify-content:space-between;font-size:12px;font-weight:700;color:#8B95A1;padding:0 8px}
    .t-scroll{overflow-y:auto;max-height:430px;overscroll-behavior:contain}
    .t-col{display:flex;flex-direction:column;gap:16px;min-width:0}
    /* modals */
    .t-modal{max-width:560px;border-radius:12px;padding:32px;display:flex;flex-direction:column;gap:16px}
    .t-modal-head{display:flex;align-items:center;justify-content:space-between;gap:12px}
    .t-modal-title{font-size:24px;font-weight:700;margin:0;line-height:1.5}
    .t-modal-sub{font-size:16px;font-weight:700;margin:0}
    .t-modal-actions{display:flex;gap:12px}
    .t-modal-actions .t-btn{flex:1;min-height:60px}
    .t-summary-row{display:flex;align-items:center;gap:14px;padding:12px 16px;border-radius:8px;background:#F8FDFB}
    .t-presets{display:flex;flex-direction:column;gap:12px}
    .t-preset{display:flex;align-items:center;gap:12px;width:100%;height:52px;text-align:left;padding:14px 16px;
      cursor:pointer;font-size:16px;font-weight:700;background:#F2F4F6;color:#191F28;border:0;border-radius:8px}
    .t-preset.is-selected{background:#EFF8F5}
    .t-preset svg{flex:none;color:#6B7684}
    /* staff modal S110 */
    .t-staff-backdrop{background:rgba(0,0,0,.5);align-items:flex-start;padding:122px 0 0}
    .t-staff-modal{width:780px;height:589px;box-sizing:border-box;background:#fff;border-radius:12px;padding:32px;
      display:flex;flex-direction:column}
    .t-staff-head{display:flex;align-items:center;justify-content:space-between;height:36px;flex:none}
    .t-call-pill{display:inline-flex;align-items:center;gap:8px;height:33px;padding:6px 12px;border-radius:999px;
      background:#FBEAE9;color:#AD0505;font-size:14px;font-weight:700}
    .t-staff-main{display:flex;gap:16px;margin-top:16px}
    .t-staff-left{width:300px;flex:none}
    .t-staff-camera{position:relative;width:300px;height:332px;border-radius:16px;overflow:hidden;background:#191F28}
    .t-face-box-staff{left:80px;top:43px;width:123px;height:164px;background:transparent}
    .t-staff-caption{margin:8px 0 0;font-size:14px;font-weight:400;color:#6B7684;text-align:center}
    .t-staff-right{width:400px;flex:none}
    .t-staff-q{font-size:20px;font-weight:700;margin:0}
    .t-staff-sub{font-size:14px;font-weight:500;color:#6B7684;margin:8px 0 0}
    .t-staff-label{font-size:16px;font-weight:700;color:#6B7684;margin:23px 0 12px}
    .t-staff-note{margin:24px 0 0;font-size:13px;font-weight:400;color:#4E5968}
    .t-staff-actions{display:flex;gap:12px;margin-top:auto}
    .t-staff-actions .t-btn{height:60px}
    .t-btn-talk{width:301px;background:#09A475;color:#fff}
    .t-btn-talk.is-talking{background:#E35C57}
    .t-btn-staff-open{width:196px}
    .t-btn-end{width:196px;background:#FBEAE9;color:#AD0505}
  </style>
  <div class="teacher-stage">
    ${navHTML()}
    ${(screens[ui.screen] || homeHTML)()}
    ${modalHTML()}
  </div>`;

  ctx.bindLangToggle(root);

  // Clock: one module-level timer, updates whatever clock nodes are mounted.
  const tick = () => {
    const now = new Date();
    const h = now.getHours();
    const ampm = lang === 'ko' ? (h < 12 ? '오전' : '오후') : (h < 12 ? '午前' : '午後');
    const label = `${ampm}${h % 12 || 12}:${String(now.getMinutes()).padStart(2, '0')}`;
    root.querySelectorAll('[data-t-clock]').forEach((el) => { el.textContent = label; });
    const stamp = `${now.getFullYear()}.${String(now.getMonth() + 1).padStart(2, '0')}.${String(now.getDate()).padStart(2, '0')} `
      + [h, now.getMinutes(), now.getSeconds()].map((n) => String(n).padStart(2, '0')).join(':');
    root.querySelectorAll('[data-t-stamp]').forEach((el) => { el.textContent = stamp; });
    const weekday = now.toLocaleDateString(lang === 'ko' ? 'ko-KR' : 'ja-JP', { weekday: 'long' });
    const dateLabel = lang === 'ko'
      ? `${now.getMonth() + 1}월 ${now.getDate()}일 ${weekday}`
      : `${now.getMonth() + 1}月${now.getDate()}日 ${weekday}`;
    root.querySelectorAll('[data-t-date]').forEach((el) => { el.textContent = dateLabel; });
  };
  tick();
  if (clockTimer) clearInterval(clockTimer);
  clockTimer = setInterval(tick, 20000);

  // ---- binding (same data-* contract as before, plus filter/sort/search) --
  const stop = (e) => e.stopPropagation();
  root.querySelectorAll('[data-go]').forEach((el) =>
    el.addEventListener('click', (e) => { stop(e); go(el.dataset.go); }));
  root.querySelectorAll('[data-segment]').forEach((el) =>
    el.addEventListener('click', () => { ui.segment = el.dataset.segment; ui.filter = 'all'; ctx.rerender(); }));
  root.querySelectorAll('[data-filter]').forEach((el) =>
    el.addEventListener('click', () => { ui.filter = el.dataset.filter; ctx.rerender(); }));
  root.querySelectorAll('[data-sort]').forEach((el) =>
    el.addEventListener('click', () => { ui.sortAsc = !ui.sortAsc; ctx.rerender(); }));
  root.querySelectorAll('[data-search-input]').forEach((el) =>
    el.addEventListener('input', () => {
      ui.searchQuery = el.value;
      const q = el.value.trim().toLowerCase();
      root.querySelectorAll('[data-search-text]').forEach((row) => {
        row.style.display = !q || row.dataset.searchText.includes(q) ? '' : 'none';
      });
    }));
  const openChild = (id) => {
    ui.childId = id;
    if (ui.screen !== 'childDetail' && ui.screen !== 'children')
      ui.childReturn = ui.screen === 'attendance' ? 'attendance' : 'children';
    go('childDetail');
  };
  root.querySelectorAll('[data-child]').forEach((el) => {
    el.addEventListener('click', (e) => { stop(e); openChild(el.dataset.child); });
    if (el.getAttribute('role') === 'button')
      el.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openChild(el.dataset.child); }
      });
  });
  root.querySelectorAll('[data-event]').forEach((el) =>
    el.addEventListener('click', () => { ui.eventId = el.dataset.event; go('gateDetail'); }));
  root.querySelectorAll('[data-record]').forEach((el) =>
    el.addEventListener('click', () => { ui.recordId = el.dataset.record; ui.modal = 'record'; ctx.rerender(); }));
  root.querySelectorAll('[data-need]').forEach((el) =>
    el.addEventListener('click', () => {
      const n = needsItems()[Number(el.dataset.need)];
      if (!n) return;
      if (n.act === 'staff') { ui.modal = 'staff'; ctx.rerender(); }
      else if (n.act === 'child') { ui.childId = n.childId; ui.childReturn = 'home'; go('childDetail'); }
      else { if (n.eventId) ui.eventId = n.eventId; go('gateDetail'); }
    }));
  root.querySelectorAll('[data-open-staff]').forEach((el) =>
    el.addEventListener('click', (e) => { stop(e); ui.modal = 'staff'; ui.blocked = null; ctx.rerender(); }));
  root.querySelectorAll('[data-open-gate]').forEach((el) =>
    el.addEventListener('click', (e) => { stop(e); ui.modalReturn = ui.modal; ui.modal = 'gateOpen'; ui.blocked = null; ctx.rerender(); }));
  root.querySelectorAll('[data-open-handover]').forEach((el) =>
    el.addEventListener('click', (e) => { stop(e); ui.modal = 'handover'; ui.blocked = null; ctx.rerender(); }));
  root.querySelectorAll('[data-gate-who]').forEach((el) =>
    el.addEventListener('click', () => { ui.gateWho = el.dataset.gateWho; ctx.rerender(); }));
  root.querySelectorAll('[data-staff-msg]').forEach((el) =>
    el.addEventListener('click', () => {
      ui.staffMsgKey = el.dataset.staffMsg;
      const entry = STAFF_MESSAGES.find(([k]) => k === ui.staffMsgKey);
      doAction('teacher_staff_respond', { message: entry ? L(entry[0], entry[1], entry[2]) : '', close: false },
        { successKey: 'common.displayMessage' });
    }));
  root.querySelectorAll('[data-child-edit]').forEach((el) =>
    el.addEventListener('click', (e) => { stop(e); ui.modal = 'childEdit'; ctx.rerender(); }));
  root.querySelectorAll('[data-talk]').forEach((el) =>
    el.addEventListener('click', () => { ui.talking = !ui.talking; ctx.rerender(); }));
  root.querySelectorAll('[data-close-modal-btn]').forEach((el) =>
    el.addEventListener('click', () => { ui.modal = ui.modalReturn; ui.modalReturn = null; ui.blocked = null; ctx.rerender(); }));
  root.querySelectorAll('[data-close-modal]').forEach((el) =>
    el.addEventListener('click', (e) => {
      if (e.target === el) { ui.modal = null; ui.blocked = null; ctx.rerender(); }
    }));
  root.querySelectorAll('[data-identity]').forEach((el) =>
    el.addEventListener('click', () =>
      doAction('identity_confirm', { childId: el.dataset.identity }, { successKey: 'common.allConfirmed' })));
  root.querySelectorAll('[data-access]').forEach((el) =>
    el.addEventListener('click', () => {
      const f = el.dataset.access;
      ui.access[f] = !ui.access[f];
      doAction('accessibility', { feature: f, enabled: ui.access[f] });
    }));
  root.querySelectorAll('[data-notice-msg]').forEach((el) =>
    el.addEventListener('click', (e) => { stop(e); ui.notice = el.dataset.noticeMsg; ctx.rerender(); }));
  root.querySelectorAll('[data-msg-input]').forEach((el) =>
    el.addEventListener('input', () => { ui.msgDraft = el.value; }));
  root.querySelectorAll('[data-chip]').forEach((el) =>
    el.addEventListener('click', () => {
      const input = root.querySelector('[data-msg-input]');
      if (!input) return;
      input.value = input.value ? `${input.value} ${el.dataset.chip}` : el.dataset.chip;
      ui.msgDraft = input.value;
      input.focus();
    }));
  root.querySelectorAll('[data-act]').forEach((el) =>
    el.addEventListener('click', (e) => {
      stop(e);
      const act = el.dataset.act;
      if (act === 'prep') { ui.modal = 'prep'; ui.blocked = null; ctx.rerender(); }
      else if (act === 'prep-confirm')
        doAction('teacher_prep', {}, { closeModal: true, successKey: 'common.prepStartedNotice' });
      else if (act === 'gate-open')
        doAction('teacher_gate_open', {}, { closeModal: true, successKey: 'common.gateOpen' });
      else if (act === 'handover')
        doAction('teacher_handover', {}, { closeModal: true, successKey: 'common.handoverDone',
          after: () => { ui.screen = 'home'; } }); // flow: handover -> home
      else if (act === 'staff-send')
        doAction('teacher_staff_respond', { message: t(ui.staffMsgKey), close: false },
          { successKey: 'common.displayMessage' });
      else if (act === 'staff-close')
        doAction('teacher_staff_respond', { message: (() => { const e2 = STAFF_MESSAGES.find(([k]) => k === ui.staffMsgKey); return e2 ? L(e2[0], e2[1], e2[2]) : ''; })(), close: true },
          { closeModal: true, after: () => { ui.talking = false; } });
    }));
}

export const render = renderTeacher;
