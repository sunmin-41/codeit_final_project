// Bujikaeru UT — teacher tablet (1210x834), redesigned to the original
// frames S104 home / S105 gate / S108+S110 gate detail & staff call /
// S113+S114 attendance / S116 child info. State lives on the server; this
// module only keeps UI state so language switches / snapshot re-renders
// preserve the current screen, modal and selections. All API actions and
// payloads are unchanged from the previous implementation.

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
};

let clockTimer = null;

// S110 presets: selecting one displays it on the kiosk immediately (flow).
const STAFF_MESSAGES = [
  ['common.staffWait', '少々お待ちください', '잠시만 기다려 주세요'],
  ['common.staffBox', '宅配便は横のボックスにお願いします', '택배는 옆 박스에 넣어 주세요'],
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
  const isDup = (c) => c && (dupNames.has(c.name) || c.identityRequired);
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

  function eventKind(ev) {
    const s = `${ev.type || ''} ${ev.status || ''}`.toLowerCase();
    if (/unregistered/.test(s)) return { warn: true, label: t('common.unregisteredTitle') };
    if (/staff/.test(s)) return { warn: true, label: t('common.staffCall') };
    if (/fail|block|reject/.test(s)) return { warn: true, label: t('common.faceFail') };
    if (/handed|handover/.test(s)) return { warn: false, label: t('common.handoverDone') };
    if (/gate/.test(s)) return { warn: false, label: t('common.gateOpen') };
    if (/prep/.test(s)) return { warn: false, label: t('common.prepStartedNotice') };
    if (/verif|auth.*(ok|success|complete)/.test(s)) return { warn: false, label: t('common.authComplete') };
    if (/arrival|arrived/.test(s)) return { warn: false, label: L('common.arrival', '登園', '등원') };
    return { warn: false, label: ev.type || t('common.event') };
  }

  // "対応が必要なこと" — one ordering shared by home, gate and the binding.
  function needsItems() {
    const needs = [];
    if (staffActive) needs.push({ label: t('common.staffCall'), sub: staffCall.reason || '', act: 'staff' });
    if (blockedState) needs.push({ label: handoverLabel(hState), sub: hAgent ? hAgent.name : '', act: 'gateDetail' });
    for (const ev of gateEvents.filter((e) => eventKind(e).warn).slice(0, 3))
      needs.push({ label: eventKind(ev).label, sub: [ev.actorName, ev.childName].filter(Boolean).join(' · '), act: 'gateDetail', eventId: ev.id });
    for (const c of children.filter((c) => isDup(c) && !handover.identityConfirmedAt))
      needs.push({ label: t('common.identityRequired'), sub: `${c.name} · ${c.className || ''}`, act: 'child', childId: c.id });
    return needs;
  }

  // ---- actions (unchanged API surface) -----------------------------------
  function go(screen) {
    ui.screen = screen;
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
    const gateBadge = verified && !prepDone && !handed ? 1 : 0; // IA: waiting count, hidden at 0
    return `
    <header class="t-topbar">
      <div class="t-brand">
        <img class="t-brand-img" src="${ASSET}rabbit.png" alt="" aria-hidden="true">
        <span class="t-brand-text">
          <strong>${esc(className)}</strong>
          <span class="t-brand-teacher"><img src="${ASSET}teacher.png" alt="" aria-hidden="true">${esc(teacherName)}</span>
        </span>
      </div>
      <nav class="t-nav" aria-label="${esc(t('common.home'))}">
        ${items.map(([s, label]) => `
          <button type="button" class="t-nav-item ${active === s ? 'is-active' : ''}"
            data-go="${s}" aria-current="${active === s ? 'page' : 'false'}">${esc(label)}${
            s === 'gate' && gateBadge ? `<span class="t-nav-badge">${gateBadge}</span>` : ''}</button>`).join('')}
      </nav>
      <div class="t-top-right">
        <span class="t-camera-pill ${cameraOff ? 'is-off' : ''}">
          <span class="t-camera-dot" aria-hidden="true"></span>
          ${esc(cameraOff ? t('common.disconnected')
            : L('common.gateCameraConnected', '正門カメラ接続中', '정문 카메라 연결 중'))}
        </span>
        <span class="t-clock" data-t-clock></span>
        <span class="t-lang">${ctx.langToggleHTML()}</span>
      </div>
    </header>
    ${staffActive && ui.screen !== 'gateDetail' ? `
      <div class="t-banner t-banner-warn" role="alert">
        <strong>${esc(t('common.staffCall'))}</strong>
        <span>${esc(staffCall.reason || '')}</span>
        <button type="button" class="btn btn-primary t-btn" data-open-staff>${esc(
          L('common.respondCall', '呼び出しに応答する', '호출에 응답하기'))}</button>
      </div>` : ''}
    ${ui.blocked && !ui.modal ? `<div class="t-banner t-banner-blocked" role="alert">⛔ ${esc(ui.blocked)}</div>` : ''}
    ${ui.error ? `<div class="t-banner t-banner-blocked" role="alert">${esc(ui.error)}</div>` : ''}
    ${ui.notice ? `<div class="t-banner" role="status">${esc(ui.notice)}</div>` : ''}`;
  }

  function gateEventRow(ev) {
    const kind = eventKind(ev);
    return `
    <button type="button" class="t-row ${kind.warn ? 't-row-warn' : ''}" data-event="${esc(ev.id)}"
      data-search-text="${esc(`${kind.label} ${ev.actorName || ''} ${ev.childName || ''}`.toLowerCase())}">
      ${avatar(ev.actorName || ev.childName)}
      <span class="t-grow">
        <strong>${esc(kind.label)}</strong>
        <span class="muted">${esc([ev.actorName, ev.childName].filter(Boolean).join(' · '))}</span>
        ${ev.detail ? `<span class="muted">${esc(ev.detail)}</span>` : ''}
      </span>
      <span class="t-row-time">${fmt(ev.time)}</span>
      ${kind.warn ? `<span class="badge badge-red">${esc(t('common.blocked'))}</span>` : statusBadge(ev.status)}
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

  function cameraPanel({ compact = false } = {}) {
    const visitor = hAgent
      ? `${hAgent.name}${hAgent.relation ? ` · ${hAgent.relation}` : ''}${isAgentRelation(hAgent.relation, hAgent.name) ? ` (${t('common.agent')})` : ''}`
      : t('common.gateEmpty');
    return `
    <div class="t-camera ${compact ? 't-camera-compact' : ''}">
      <img class="t-camera-bg" src="${ASSET}house.png" alt="" aria-hidden="true">
      <div class="t-camera-shade" aria-hidden="true"></div>
      <div class="t-camera-top">
        <span class="t-live"><span class="t-live-dot" aria-hidden="true"></span>LIVE · CAM 01 ${esc(L('common.gateNav', '正門', '정문'))}</span>
        <span class="badge badge-red">${esc(t('common.recording'))}</span>
      </div>
      ${hAgent ? `<div class="t-camera-visitor">${agentPhoto(hAgent, 't-camera-face')}</div>` : ''}
      <div class="t-camera-bottom">
        <span class="t-camera-stamp" data-t-stamp></span>
        <strong>${esc(visitor)}</strong>
      </div>
    </div>`;
  }

  // ---- 今日の登降園 table (S104 right / S113 / S114) ----------------------
  function tableRows() {
    const base = classList.length ? classList : children.map((c) => ({
      childId: c.id, childName: c.name, furigana: c.furigana, className: c.className, status: '',
    }));
    const absent = (r) => /absent/i.test(r.status || '');
    let rows = base.filter((r) =>
      ui.filter === 'all' ? true : ui.filter === 'absent' ? absent(r) : !absent(r));
    const key = ui.segment === 'arrival' ? 'arrivalTime' : 'pickupTime';
    rows = [...rows].sort((a, b) => {
      if (absent(a) !== absent(b)) return absent(a) ? 1 : -1;
      const cmp = String(a[key] || '99:99').localeCompare(String(b[key] || '99:99'));
      return ui.sortAsc ? cmp : -cmp;
    });
    return { base, rows };
  }

  function attendanceTable({ segmentTabs = false } = {}) {
    const { base, rows } = tableRows();
    const counts = {
      all: base.length,
      arrival: base.filter((r) => !/absent/i.test(r.status || '')).length,
      absent: base.filter((r) => /absent/i.test(r.status || '')).length,
    };
    const arrival = ui.segment === 'arrival';
    const filters = [
      ['all', L('common.all', 'すべて', '전체')],
      ['arrival', L('common.arrival', '登園', '등원')],
      ['absent', t('common.absence')],
    ];
    return `
    <div class="t-card t-table-card">
      <div class="t-table-head">
        <h2 class="t-card-title">${esc(L('common.todayAttendance', '今日の登降園', '오늘 등하원'))}</h2>
        ${segmentTabs ? `
        <div class="t-segment" role="tablist">
          <button type="button" class="${arrival ? 'is-active' : ''}" data-segment="arrival"
            role="tab" aria-selected="${arrival}">${esc(L('common.arrival', '登園', '등원'))}</button>
          <button type="button" class="${!arrival ? 'is-active' : ''}" data-segment="pickup"
            role="tab" aria-selected="${!arrival}">${esc(L('common.departure', '降園', '하원'))}</button>
        </div>` : ''}
        <label class="t-search">
          <span aria-hidden="true">⌕</span>
          <input type="search" data-search-input
            placeholder="${esc(L('common.searchChildName', '子どもの名前で探す', '아이 이름으로 찾기'))}"
            aria-label="${esc(L('common.searchChildName', '子どもの名前で探す', '아이 이름으로 찾기'))}">
        </label>
        <button type="button" class="t-sort" data-sort aria-pressed="${!ui.sortAsc}">
          ${esc(L('common.timeOrder', '時間順', '시간순'))} ${ui.sortAsc ? '↑' : '↓'}
        </button>
      </div>
      <div class="t-filters" role="tablist">
        ${filters.map(([f, label]) => `
          <button type="button" class="t-filter ${ui.filter === f ? 'is-active' : ''}" data-filter="${f}"
            role="tab" aria-selected="${ui.filter === f}">${esc(label)} <strong>${counts[f]}</strong></button>`).join('')}
      </div>
      <div class="t-table-cols" aria-hidden="true">
        <span>${esc(arrival ? L('common.arrivalTimeCol', '登園時間', '등원 시간') : t('common.scheduledPickup'))}</span>
        <span>${esc(L('common.childCol', '子ども', '아이'))}</span>
        <span>${esc(arrival ? L('common.sender', '送ってきた人', '보내준 사람') : t('common.todayAgent'))}</span>
        <span>${esc(arrival ? L('common.todayDeparture', '今日の降園', '오늘 하원') : t('common.status'))}</span>
        <span class="t-col-actions">${esc(L('common.messageCall', '伝言・連絡', '전언·연락'))}</span>
      </div>
      <div class="t-table-body">
      ${rows.length ? rows.map((r) => {
        const c = childById(r.childId);
        const dup = isDup(c || { name: r.childName, identityRequired: r.identityRequired });
        const isAbsent = /absent/i.test(r.status || '');
        const sender = r.sender || r.pickupAgent || '';
        const senderRelation = r.senderRelation || r.relation || '';
        return `
        <div class="t-table-row ${isAbsent ? 'is-absent' : ''}" data-child="${esc(r.childId)}" role="button" tabindex="0"
          data-search-text="${esc(`${r.childName || ''} ${r.furigana || ''} ${sender}`.toLowerCase())}">
          <span class="t-table-time">${isAbsent ? '—' : fmt(arrival ? r.arrivalTime : r.pickupTime)}</span>
          <span class="t-table-child">
            ${childPhoto(c || r.childId)}
            <span class="t-grow"><strong>${esc(r.childName || '')}</strong>
              <span class="muted">${esc(r.furigana || r.className || '')}</span></span>
            ${dup ? `<span class="badge badge-red">${esc(t('common.identityRequired'))}</span>` : ''}
          </span>
          <span class="t-table-person">
            ${sender ? `${relationDot(senderRelation)}<span>${esc(senderRelation || sender)}</span>${agentBadge(senderRelation, sender)}` : `<span class="muted">—</span>`}
          </span>
          <span class="t-table-sub">
            ${arrival
              ? (isAbsent ? statusBadge(r.status)
                : `<span class="t-table-time-sm">${fmt(r.pickupTime)}</span>
                   <span class="muted">${esc(r.relation || '')}</span>${agentBadge(r.relation, r.pickupAgent)}`)
              : statusBadge(r.status || (prepDone && hChild && String(r.childId) === String(hChild.id) ? 'prep' : ''))}
          </span>
          <span class="t-table-actions">
            <button type="button" class="t-icon-btn" data-child="${esc(r.childId)}"
              aria-label="${esc(t('common.message'))}" title="${esc(t('common.message'))}">✉</button>
            <button type="button" class="t-icon-btn" data-go="gateDetail"
              aria-label="${esc(t('common.staffCall'))}" title="${esc(t('common.staffCall'))}">☎</button>
          </span>
        </div>`;
      }).join('') : `<p class="empty">${esc(t('common.none'))}</p>`}
      </div>
    </div>`;
  }

  // ---- screens -----------------------------------------------------------
  function homeHTML() {
    const total = classList.length || children.length;
    const arrived = classList.filter((r) => !/absent/i.test(r.status || '')).length;
    const picked = classList.filter((r) => /done|picked|handed/i.test(r.status || '')).length;
    const agentToday = classList.filter((r) => isAgentRelation(r.relation, r.pickupAgent)).length;
    const needs = needsItems();
    return `
    <section class="t-screen">
      <div class="t-screen-head">
        <h1 class="t-title">${esc(L('common.classToday', '{class}の今日', '{class}의 오늘', { class: className }))}</h1>
        <span class="muted" data-t-date></span>
        <span class="t-summary">
          <span>${esc(L('common.arrival', '登園', '등원'))} <strong>${arrived}/${total}</strong></span>
          <span>${esc(L('common.departure', '降園', '하원'))} <strong>${picked}</strong></span>
          <span>${esc(L('common.agentToday', '今日の代理人', '오늘 대리인'))} <strong>${agentToday}${esc(t('common.people', { count: '' }).replace('{count}', ''))}</strong></span>
        </span>
      </div>
      <div class="t-home-grid">
        <div class="t-col">
          <div class="t-card">
            <div class="t-card-head">
              <h2 class="t-card-title">${esc(L('common.nowTodo', '今やること', '지금 할 일'))}</h2>
              ${needs.length ? `<span class="t-count-badge">${needs.length}</span>` : ''}
            </div>
            ${needs.length ? needs.map((n, i) => `
              <button type="button" class="t-row t-row-warn" data-need="${i}">
                <span class="t-grow"><strong>${esc(n.label)}</strong><span class="muted">${esc(n.sub)}</span></span>
                <span aria-hidden="true">›</span>
              </button>`).join('')
            : `<p class="t-empty-note"><img src="${ASSET}frog.png" alt="" aria-hidden="true">${esc(t('common.allChecked'))}</p>`}
          </div>
          <div class="t-card t-gate-mini">
            <div class="t-card-head">
              <h2 class="t-card-title">${esc(t('common.currentGate'))}</h2>
              <span class="badge ${blockedState ? 'badge-red' : verified ? 'badge-green' : 'badge-gray'}">${esc(handoverLabel(hState))}</span>
            </div>
            ${cameraPanel({ compact: true })}
            <p class="t-gate-mini-text">${esc(hAgent && hChild
              ? L('common.agentAtGate', '{agent}が正門にいます', '{agent}님이 정문에 있어요', { agent: `${hAgent.relation || hAgent.name}${isAgentRelation(hAgent.relation, hAgent.name) ? `（${t('common.agent')}）` : ''}` })
              : t('common.gateEmpty'))}</p>
            <div class="t-actions">
              <button type="button" class="btn btn-primary t-btn t-btn-grow" data-act="prep"
                ${prepDone || handed || !verified || ui.busy ? 'disabled' : ''}>${esc(t(prepDone ? 'common.prepStartedNotice' : 'common.prepStart'))}</button>
              <button type="button" class="btn btn-ghost t-btn" data-go="gate">${esc(L('common.gateNav', '正門', '정문'))} ›</button>
            </div>
          </div>
          <div class="t-card t-access">
            <h2 class="t-card-title">${esc(t('common.language'))} / ${esc(t('common.voiceGuide'))}</h2>
            <div class="t-actions">
              ${[['voice', 'common.voiceGuide'], ['lower', 'common.lowerScreen'], ['larger', 'common.largerText']].map(([f, k]) => `
                <button type="button" class="btn ${ui.access[f] ? 'btn-primary' : 'btn-ghost'} t-btn t-btn-sm" data-access="${f}"
                  aria-pressed="${ui.access[f]}">${esc(t(k))}</button>`).join('')}
            </div>
          </div>
        </div>
        ${attendanceTable()}
      </div>
      ${notices.length ? `
      <div class="t-card t-notices">
        <h2 class="t-card-title">${esc(t('common.receivedMessage'))}</h2>
        <div class="t-notice-cols">
        ${notices.slice(0, 3).map((n) => `
          <div class="t-notice-item">
            <img src="${ASSET}report.png" alt="" aria-hidden="true">
            <span class="t-grow"><strong>${esc(noticeTitle(n))}</strong>
            ${noticeBody(n) ? `<span class="muted">${esc(noticeBody(n))}</span>` : ''}</span>
          </div>`).join('')}
        </div>
      </div>` : ''}
    </section>`;
  }

  function attendanceHTML() {
    return `
    <section class="t-screen">
      <div class="t-screen-head">
        <h1 class="t-title">${esc(L('common.todayAttendance', '今日の登降園', '오늘 등하원'))}</h1>
        <span class="muted">${esc(className)}</span>
        <span class="muted" data-t-date></span>
      </div>
      ${attendanceTable({ segmentTabs: true })}
    </section>`;
  }

  function gateHTML() {
    const needs = needsItems();
    const warnings = gateEvents.filter((e) => eventKind(e).warn);
    const notes = warnings; // IA: 認証成功は 남기지 않음
    return `
    <section class="t-screen">
      <div class="t-screen-head">
        <h1 class="t-title">${esc(L('common.gateNav', '正門', '정문'))}</h1>
        <span class="muted" data-t-date></span>
        <span class="badge badge-red">${esc(t('common.recording'))}</span>
        <span class="badge ${blockedState ? 'badge-red' : verified ? 'badge-green' : 'badge-gray'}">${esc(handoverLabel(hState))}</span>
      </div>
      <div class="t-gate-grid">
        <div class="t-col">
          ${cameraPanel()}
          ${blockedState || staffActive ? `
          <div class="t-banner t-banner-blocked" role="alert">
            ⛔ ${esc(blockedState
              ? (hState === 'blocked_unregistered' ? t('common.unregisteredBody') : t('common.faceFail'))
              : L('common.respondBeforeOpen', '未登録の呼び出しがあります。応答してから正門を開けてください', '미등록 호출이 있습니다. 응답한 뒤 정문을 열어 주세요'))}
            ${handover.failureReason ? `<span>${esc(handover.failureReason)}</span>` : ''}
          </div>` : ''}
          <div class="t-actions t-gate-actions">
            <button type="button" class="btn btn-ghost t-btn t-btn-grow" data-go="records">${esc(
              L('common.watchRecording', '録画を見る', '녹화 보기'))}</button>
            <button type="button" class="btn ${blockedState ? 'btn-danger' : 'btn-primary'} t-btn t-btn-grow"
              data-open-gate ${handed || ui.busy ? 'disabled' : ''}>${esc(t('common.gateOpen'))}</button>
            <button type="button" class="btn btn-primary t-btn t-btn-grow" data-open-staff>${esc(
              L('common.respondCall', '呼び出しに応答する', '호출에 응답하기'))}</button>
          </div>
        </div>
        <div class="t-col">
          <div class="t-card">
            <div class="t-card-head">
              <h2 class="t-card-title">${esc(L('common.needsAction', '対応が必要なこと', '대응이 필요한 일'))}</h2>
              ${needs.length ? `<span class="t-count-badge">${needs.length}</span>` : ''}
            </div>
            ${needs.length ? needs.map((n, i) => `
              <button type="button" class="t-row t-row-warn" data-need="${i}">
                <span class="t-grow"><strong>${esc(n.label)}</strong><span class="muted">${esc(n.sub)}</span></span>
                <span aria-hidden="true">›</span>
              </button>`).join('')
            : `<p class="empty">${esc(t('common.gateEmpty'))}</p>`}
          </div>
          <div class="t-card t-notes-card">
            <div class="t-card-head">
              <h2 class="t-card-title">${esc(L('common.todayNotes', '今日の特記事項', '오늘 특기 사항'))}</h2>
              <span class="muted">${esc(L('common.verifiedHidden', '認証済みの来訪は表示されません', '인증 완료된 방문은 표시되지 않습니다'))}</span>
            </div>
            <div class="t-scroll">
              ${notes.length ? notes.map(gateEventRow).join('') : `<p class="empty">${esc(t('common.none'))}</p>`}
            </div>
          </div>
        </div>
      </div>
    </section>`;
  }

  function checkRow(label, ok, valueText) {
    return `<div class="t-check-row">
      <span class="t-check-mark ${ok ? 'is-ok' : 'is-ng'}" aria-hidden="true">${ok ? '✓' : '!'}</span>
      <span class="t-grow">${esc(label)}</span>
      ${valueText ? `<span class="muted">${esc(valueText)}</span>` : ''}
      <span class="badge ${ok ? 'badge-green' : 'badge-red'}">${esc(t(ok ? 'common.done' : 'common.unverified'))}</span>
    </div>`;
  }

  function gateDetailHTML() {
    const ev = gateEvents.find((e) => String(e.id) === String(ui.eventId));
    const faceOk = pick(auth, ['faceMatch', 'faceMatched']) ?? (verified ? true : undefined);
    const faceText = typeof faceOk === 'number' ? `${Math.round(faceOk <= 1 ? faceOk * 100 : faceOk)}%` : undefined;
    const approval = pick(auth, ['guardianApproval', 'guardianApproved']) ?? pick(assignment, ['guardianApproval', 'approved']);
    const identityNeeded = isDup(hChild);
    const identityOk = identityOkFor(hChild) || !identityNeeded;
    const allOk = verified && faceOk !== false && approval !== false && identityOk;
    const note = pick(assignment, ['note', 'noteFromGuardian', 'message'])
      || pick(handover, ['note', 'noteFromGuardian'])
      || (notices.map(noticeBody).find(Boolean));
    const recent = history.filter((h) =>
      !hChild || String(h.childId) === String(hChild.id) || h.childName === hChild.name).slice(0, 3);
    const title = staffActive
      ? L('common.staffResponding', '職員呼び出しに応答中', '직원 호출 응답 중')
      : (hChild && hAgent
        ? L('common.pickupArrival', '{child}のお迎えに{relation}が来ました', '{child} 데리러 {relation}님이 왔어요',
            { child: hChild.name, relation: hAgent.relation || hAgent.name })
        : t('common.gateDetail'));

    return `
    <section class="t-screen">
      <div class="t-screen-head">
        <button type="button" class="btn btn-ghost t-btn t-btn-sm" data-go="gate">‹ ${esc(t('common.back'))}</button>
        <h1 class="t-title">${esc(title)}</h1>
        ${staffActive ? `<span class="badge badge-red">${esc(t('common.talk'))}</span>` : ''}
        <span class="badge ${blockedState ? 'badge-red' : verified ? 'badge-green' : 'badge-gray'}">${esc(handoverLabel(hState))}</span>
        ${handover.firstVisit ? `<span class="badge badge-gray">${esc(t('common.firstVisit'))}</span>` : ''}
        ${assignment.pickupTime ? `<span class="muted">${esc(assignment.pickupTime)} ${esc(L('common.gateArrival', '正門到着', '정문 도착'))}</span>` : ''}
      </div>
      ${ev && eventKind(ev).warn ? `
        <div class="t-banner t-banner-blocked" role="alert">
          <strong>${esc(eventKind(ev).label)}</strong>
          <span>${esc([ev.actorName, ev.childName, ev.detail].filter(Boolean).join(' · '))}</span>
          <span class="muted">${fmt(ev.time)}</span>
        </div>` : ''}
      ${blockedState ? `
        <div class="t-banner t-banner-blocked" role="alert">⛔ ${esc(
          hState === 'blocked_unregistered' ? t('common.unregisteredBody') : t('common.faceFail'))}
          ${handover.failureReason ? `<span>${esc(handover.failureReason)}</span>` : ''}
        </div>` : ''}
      <div class="t-detail-grid">
        <div class="t-col">
          <div class="t-photo-pair">
            <figure class="t-photo-tile">
              ${agentPhoto(hAgent, 't-photo-big')}
              <figcaption>${esc(L('common.registeredPhotoLabel', '保護者が登録した写真', '보호자가 등록한 사진'))}</figcaption>
            </figure>
            <figure class="t-photo-tile t-photo-live">
              ${agentPhoto(hAgent, 't-photo-big')}
              <span class="t-live t-live-sm"><span class="t-live-dot" aria-hidden="true"></span>${esc(L('common.currentGatePhoto', '今の正門', '지금 정문'))}</span>
              <figcaption>${assignment.pickupTime ? esc(assignment.pickupTime) : ''} · ${esc(
                faceText ? `${t('common.faceMatch')} ${faceText}` : t(verified ? 'common.verified' : 'common.unverified'))}</figcaption>
            </figure>
          </div>
          <div class="t-card">
            <div class="t-agent-head">
              <div class="t-grow">
                <strong class="t-name">${esc(hAgent ? hAgent.name : t('common.none'))}</strong>
                <span class="muted">${esc([hAgent && hAgent.furigana,
                  hAgent && `${hAgent.relation || ''}${isAgentRelation(hAgent.relation, hAgent.name) ? ` · ${t('common.agent')}` : ''}`]
                  .filter(Boolean).join(' · '))}</span>
              </div>
              ${faceText ? `<span class="badge badge-green">${esc(t('common.faceMatch'))} ${esc(faceText)}</span>` : ''}
            </div>
            <div class="t-badges">
              <span class="badge ${verified ? 'badge-green' : 'badge-red'}">${esc(L('common.cardCheck', 'マイナカード', '마이넘버 카드'))} · ${esc(t(verified ? 'common.done' : 'common.unverified'))}</span>
              <span class="badge ${faceOk !== false && verified ? 'badge-green' : 'badge-red'}">${esc(t('common.faceMatch'))} · ${esc(t(faceOk !== false && verified ? 'common.done' : 'common.unverified'))}</span>
              <span class="badge ${approval !== false && verified ? 'badge-green' : 'badge-red'}">${esc(t('common.guardianApproval'))} · ${esc(t(approval !== false && verified ? 'common.done' : 'common.unverified'))}</span>
            </div>
            ${checkRow(t('common.authResult'), verified, handover.verifiedAt ? ctx.fmtTime(handover.verifiedAt) : undefined)}
            ${checkRow(t('common.faceMatch'), faceOk !== false && verified, faceText)}
            ${checkRow(t('common.guardianApproval'), approval !== false && verified)}
            ${identityNeeded ? checkRow(t('common.identityRequired'), identityOk) : ''}
            ${allOk ? `<p class="t-ok-note">✓ ${esc(t('common.allChecked'))}</p>` : ''}
          </div>
        </div>
        <div class="t-col">
          <div class="t-card">
            <h2 class="t-card-title">${esc(t('common.childToHandover'))}</h2>
            ${hChild ? `
              <button type="button" class="t-row t-child-row" data-child="${esc(hChild.id)}">
                ${childPhoto(hChild, 't-photo-md')}
                <span class="t-grow">
                  <strong class="t-child-name">${esc(hChild.name)}</strong>
                  <span class="muted">${esc([hChild.furigana, hChild.className,
                    hChild.age != null ? `${hChild.age}${lang === 'ko' ? '세' : '歳'}` : ''].filter(Boolean).join(' · '))}</span>
                  ${hChild.specialNotes || hChild.notes
                    ? `<span class="muted">${esc(t('common.reference'))}: ${esc(hChild.specialNotes || hChild.notes)}</span>` : ''}
                </span>
                ${isDup(hChild) ? `<span class="badge badge-red">${esc(t('common.identityRequired'))}</span>` : ''}
                <span aria-hidden="true">›</span>
              </button>` : `<p class="empty">${esc(t('common.none'))}</p>`}
            ${note ? `<div class="t-note"><strong>${esc(t('common.noteFromGuardian'))}</strong><span>${esc(note)}</span></div>` : ''}
          </div>
          <div class="t-card">
            <h2 class="t-card-title">${esc(L('common.recentPickup', '最近の降園記録', '최근 하원 기록'))}</h2>
            ${recent.length ? recent.map(historyRow).join('') : `<p class="empty">${esc(t('common.none'))}</p>`}
          </div>
        </div>
        <div class="t-col">
          ${staffActive ? `<div class="t-card t-staff-card">
            <h2 class="t-card-title">${esc(L('common.whoCalled', '誰が呼び出しましたか？', '누가 호출했나요?'))}</h2>
            ${staffActive ? `
              <p class="muted">${esc(t('common.gateFeed'))} · ${esc(blockedState
                ? L('common.unregisteredVisitor', '未登録の訪問者', '미등록 방문자')
                : (hAgent ? hAgent.name : ''))}</p>
              ${staffCall.reason ? `<p class="t-note">${esc(staffCall.reason)}</p>` : ''}
              ${blockedState ? `<p class="t-banner t-banner-blocked" role="alert">${esc(
                L('common.unregisteredOpenNote', '未登録の方です。開ける場合は、もう一度確認画面が出ます。', '미등록 분입니다. 열 경우 확인 화면이 다시 나옵니다.'))}</p>` : ''}
              <h3 class="t-sub-title">${esc(L('common.kioskWords', 'キオスクに表示する言葉', '키오스크에 표시할 말'))}</h3>` : ''}
            <div class="t-presets" role="radiogroup" aria-label="${esc(L('common.kioskWords', 'キオスクに表示する言葉', '키오스크에 표시할 말'))}">
              ${STAFF_MESSAGES.map(([k, ja, ko]) => `
                <button type="button" class="t-preset ${ui.staffMsgKey === k ? 'is-selected' : ''}"
                  data-staff-msg="${esc(k)}" role="radio" aria-checked="${ui.staffMsgKey === k}">
                  <span class="t-grow">${esc(L(k, ja, ko))}</span>
                </button>`).join('')}
            </div>
            ${ui.talking ? `<p class="t-note"><span class="badge badge-red">${esc(t('common.recording'))}</span> ${esc(t('common.simulationNote'))}</p>` : ''}
            <div class="t-actions">
              <button type="button" class="btn ${ui.talking ? 'btn-danger' : 'btn-ghost'} t-btn t-btn-grow" data-talk
                aria-pressed="${ui.talking}">🎙 ${esc(L('common.pushToTalk', '押して話す', '눌러서 말하기'))}</button>
            </div>
            <button type="button" class="btn btn-ghost t-btn btn-block" data-act="staff-close" ${busyAttr()}>
              ${esc(L('common.endCall', '呼び出し終了', '호출 종료'))}</button>
          </div>` : `<div class="t-card"><h2 class="t-card-title">${esc(L('common.kioskWords', 'キオスクに表示する言葉', '키오스크에 표시할 말'))}</h2>
            <p class="muted">${esc(L('common.noStaffCall', '職員呼び出しはありません', '직원 호출이 없습니다'))}</p></div>`}
        </div>
      </div>
      <div class="t-action-bar">
        <button type="button" class="btn btn-ghost t-btn" data-go="records">${esc(
          L('common.watchRecording', '録画を見る', '녹화 보기'))}</button>
        <button type="button" class="btn ${blockedState ? 'btn-danger' : 'btn-ghost'} t-btn"
          data-open-gate ${handed || ui.busy ? 'disabled' : ''}>${esc(t('common.gateOpen'))}</button>
        ${prepDone && !handed ? `
        <button type="button" class="btn btn-ghost t-btn" data-open-handover ${ui.busy ? 'disabled' : ''}>
          ${esc(t('common.handoverConfirm'))}</button>` : ''}
        ${handed ? `<span class="badge badge-green t-handed-badge">${esc(t('common.handoverDone'))} ${fmt(handover.handedOverAt)}</span>` : ''}
        ${identityNeeded && !identityOk ? `<button type="button" class="btn btn-ghost t-btn" data-child="${esc(hChild.id)}">${esc(t('common.identityRequired'))} ›</button>` : ''}
        <button type="button" class="btn btn-primary t-btn t-cta" data-act="prep"
          ${prepDone || handed || !verified || !identityOk || ui.busy ? 'disabled' : ''}>${esc(t(prepDone ? 'common.prepStartedNotice' : 'common.prepStart'))}</button>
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
      if (!entries.some((e) => String(e.id) === String(c.id)))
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
    <section class="t-screen">
      <div class="t-children-grid">
        <div class="t-card t-child-list">
          <h1 class="t-list-title">${esc(className)} ${entries.filter((e) => e.className === className).length || entries.length}${esc(lang === 'ko' ? '명' : '人')}</h1>
          <label class="t-search t-search-block">
            <span aria-hidden="true">⌕</span>
            <input type="search" data-search-input
              placeholder="${esc(L('common.searchChildName', '子どもの名前で探す', '아이 이름으로 찾기'))}"
              aria-label="${esc(L('common.searchChildName', '子どもの名前で探す', '아이 이름으로 찾기'))}">
          </label>
          <div class="t-scroll">
          ${entries.map((e) => {
            const selected = c && String(e.id) === String(c.id);
            return `
            <button type="button" class="t-child-item ${selected ? 'is-selected' : ''}" data-child="${esc(e.id)}"
              aria-current="${selected ? 'true' : 'false'}"
              data-search-text="${esc(`${e.name || ''} ${e.furigana || ''}`.toLowerCase())}">
              ${childPhoto(e.child || e.id)}
              <span class="t-grow"><strong>${esc(e.name || '')}</strong>
                <span class="muted">${esc([e.furigana, e.className].filter(Boolean).join(' · '))}</span></span>
              ${isDup(e.child || { name: e.name }) ? `<span class="badge badge-red">${esc(t('common.identityRequired'))}</span>` : ''}
              ${/absent/i.test(e.status || '') ? `<span class="badge badge-gray">${esc(t('common.absence'))}</span>` : ''}
            </button>`;
          }).join('')}
          </div>
        </div>
        <div class="t-child-detail">${c ? childDetailBody(c, entry ? entry.row : {}) : `<p class="empty">${esc(t('common.none'))}</p>`}</div>
      </div>
    </section>`;
  }

  function childDetailBody(c, row) {
    row = row || classList.find((r) => String(r.childId) === String(c.id)) || {};
    const dupes = children.filter((x) => x.name === c.name);
    const childAgents = agents.filter((a) =>
      String(a.childId) === String(c.id)
      || (hChild && String(c.id) === String(hChild.id) && hAgent && String(a.id) === String(hAgent.id)));
    const childNotices = notices.filter((n) => typeof n === 'string' || !n.childId || String(n.childId) === String(c.id));
    const identityOk = identityOkFor(c);
    const ageText = c.age != null ? `${c.age}${lang === 'ko' ? '세' : '歳'}` : '';
    const birthText = c.birthDate
      ? (lang === 'ko' ? `${c.birthDate}생` : `${String(c.birthDate).replace(/-/g, '/')}生まれ`) : '';

    return `
    <div class="t-col t-detail-col">
      <div class="t-card t-profile">
        ${childPhoto(c, 't-photo-lg')}
        <div class="t-grow">
          <h1 class="t-name">${esc(c.name)}</h1>
          <span class="muted">${esc(c.furigana || '')}</span>
          <span>${esc([c.className, c.gender, birthText, ageText].filter(Boolean).join(' · '))}</span>
        </div>
        ${isDup(c) ? `<span class="badge badge-red">${esc(t('common.identityRequired'))}</span>` : ''}
        ${ui.screen === 'childDetail' && ui.childReturn !== 'children'
          ? `<button type="button" class="btn btn-ghost t-btn t-btn-sm" data-go="${esc(ui.childReturn)}">‹ ${esc(t('common.back'))}</button>` : ''}
      </div>
      ${dupes.length > 1 ? `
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
                  : `<button type="button" class="btn btn-primary t-btn btn-block" data-identity="${esc(d.id)}" ${busyAttr()}>${esc(t('common.identityConfirm'))}</button>`)
                : `<button type="button" class="btn btn-ghost t-btn btn-block" data-child="${esc(d.id)}">${esc(t('common.select'))}</button>`}
            </div>`;
          }).join('')}
        </div>
      </div>` : (c.identityRequired && !identityOk ? `
      <div class="t-banner t-banner-blocked" role="alert">
        <strong>${esc(t('common.identityRequired'))}</strong>
        <button type="button" class="btn btn-primary t-btn" data-identity="${esc(c.id)}" ${busyAttr()}>${esc(t('common.identityConfirm'))}</button>
      </div>` : '')}
      <div class="t-info-grid">
        <div class="t-card">
          <h2 class="t-card-title">${esc(L('common.guardianAgentContacts', '保護者・代理人', '보호자·대리인'))}</h2>
          ${c.guardianName ? `
          <div class="t-row t-row-static">${avatar(c.guardianName)}
            <span class="t-grow"><strong>${esc(c.guardianName)}</strong>
            <span class="muted">${esc(t('common.guardian'))}${c.guardianPhone ? ` · ${esc(c.guardianPhone)}` : ''}</span></span>
            ${relationDot('母')}</div>` : ''}
          ${childAgents.length ? childAgents.map((a) => `
            <div class="t-row t-row-static">${agentPhoto(a)}
              <span class="t-grow"><strong>${esc(a.name)}</strong>
              <span class="muted">${esc([a.relation, a.phoneMasked || a.phone].filter(Boolean).join(' · '))}</span></span>
              ${agentBadge(a.relation, a.name)}
              <span class="badge ${a.verified === false ? 'badge-red' : 'badge-green'}">${esc(t(a.verified === false ? 'common.unverified' : 'common.verified'))}</span>
            </div>`).join('') : (c.guardianName ? '' : `<p class="empty">${esc(t('common.none'))}</p>`)}
          <h2 class="t-card-title t-card-title-sub">${esc(L('common.medicalMedication', '病気・服薬', '병력·복약'))}
            <button type="button" class="t-edit-btn" data-notice-msg="${esc(t('common.edit'))}">${esc(t('common.edit'))}</button></h2>
          <p class="t-info-text">${esc(pick(c, ['medical', 'medicalNotes', 'medication']) || t('common.healthNone'))}</p>
          <h2 class="t-card-title t-card-title-sub">${esc(t('common.specialNotes'))}</h2>
          <p class="t-info-text">${esc(c.specialNotes || c.notes || t('common.none'))}</p>
        </div>
        <div class="t-col">
          <div class="t-card">
            <h2 class="t-card-title">${esc(L('common.todayAttendance', '今日の登降園', '오늘 등하원'))}</h2>
            <div class="t-field"><span class="muted t-field-label">${esc(L('common.arrival', '登園', '등원'))}</span>
              <span class="t-grow"><strong>${fmt(row.arrivalTime)}</strong>
              <span class="muted">${esc(row.relation || '')}</span></span>${statusBadge(row.status)}</div>
            <div class="t-field"><span class="muted t-field-label">${esc(t('common.scheduledPickup'))}</span>
              <span class="t-grow"><strong>${fmt(row.pickupTime)}</strong>
              <span class="muted">${esc([row.pickupAgent, row.relation].filter(Boolean).join(' · '))}</span></span>
              ${agentBadge(row.relation, row.pickupAgent)}</div>
          </div>
          <div class="t-card">
            <h2 class="t-card-title">${esc(L('common.receivedContacts', '受け取った連絡', '받은 연락'))}</h2>
            ${childNotices.length ? childNotices.slice(0, 3).map((n) => `
              <div class="t-row t-row-static"><span class="t-grow">
                <strong>${esc(noticeTitle(n))}</strong>
                ${noticeBody(n) ? `<span class="muted">${esc(noticeBody(n))}</span>` : ''}
              </span><span class="muted">${fmt(typeof n === 'string' ? null : pick(n, ['time', 'at', 'createdAt']))}</span></div>`).join('')
            : `<p class="empty">${esc(t('common.none'))}</p>`}
          </div>
          <div class="t-card">
            <div class="t-day-grid">
              ${[[t('common.meal'), pick(c, ['meal', 'meals'])],
                 [t('common.nap'), pick(c, ['nap', 'sleep'])],
                 [L('common.exercise', '体操', '체조'), pick(c, ['exercise', 'gym'])],
                 [t('common.belongings'), pick(c, ['belongings', 'items'])],
                 [t('common.condition'), pick(c, ['condition', 'health', 'healthStatus'])]]
                .map(([label, v]) => `
                <div class="t-day-item"><span class="muted">${esc(label)}</span>
                  <strong>${esc(v === undefined || v === '' ? t('common.none') : String(v))}</strong></div>`).join('')}
            </div>
            <button type="button" class="btn btn-ghost t-btn btn-block" data-notice-msg="${esc(t('common.sendToGuardian'))}">
              ${esc(t('common.sendToGuardian'))}</button>
          </div>
        </div>
      </div>
      ${prepDone ? `<p class="t-ok-note">✓ ${esc(L('common.prepSentNote',
        '正門キオスクと保護者アプリに「お子さんを連れて行きます」と送りました',
        '정문 키오스크와 보호자 앱에 "아이를 데려가겠습니다"라고 보냈습니다'))}</p>` : ''}
      <div class="t-action-bar">
        <button type="button" class="btn btn-ghost t-btn" data-go="gateDetail">${esc(t('common.gateDetail'))}</button>
        <button type="button" class="btn btn-primary t-btn t-cta" data-act="prep"
          ${prepDone || ui.busy ? 'disabled' : ''}>${esc(t(prepDone ? 'common.prepStartedNotice' : 'common.prepStart'))}</button>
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
      return modalShell(L('common.staffResponding', '職員呼び出しに応答中', '직원 호출 응답 중'), `
        <div class="t-note" role="alert">
          <strong>${esc(t('common.staffCall'))}</strong>
          <span>${esc(staffCall ? (staffCall.reason || '') : '')}</span>
          ${staffCall && staffCall.responseMessage ? `<span class="muted">${esc(staffCall.responseMessage)}</span>` : ''}
        </div>
        ${blockedState ? `<div class="t-banner t-banner-blocked" role="alert">⛔ ${esc(
          L('common.unregisteredOpenNote', '未登録の方です。開ける場合は、もう一度確認画面が出ます。', '미등록 분입니다. 열 경우 확인 화면이 다시 나옵니다.'))}</div>` : ''}
        <p class="t-modal-sub">${esc(L('common.kioskWords', 'キオスクに表示する言葉', '키오스크에 표시할 말'))}</p>
        <div class="t-presets" role="radiogroup" aria-label="${esc(t('common.displayMessage'))}">
          ${STAFF_MESSAGES.map(([k, ja, ko]) => `
            <button type="button" class="t-preset ${ui.staffMsgKey === k ? 'is-selected' : ''}"
              data-staff-msg="${esc(k)}" role="radio" aria-checked="${ui.staffMsgKey === k}">
              <span class="t-grow">${esc(L(k, ja, ko))}</span>
            </button>`).join('')}
        </div>
        ${ui.talking ? `<p class="t-note"><span class="badge badge-red">${esc(t('common.recording'))}</span> ${esc(t('common.simulationNote'))}</p>` : ''}`, `
        <div class="t-modal-actions">
          <button type="button" class="btn ${ui.talking ? 'btn-danger' : 'btn-ghost'} t-btn t-btn-grow" data-talk aria-pressed="${ui.talking}">
            🎙 ${esc(L('common.pushToTalk', '押して話す', '눌러서 말하기'))}
          </button>
        </div>
        <div class="t-modal-actions">
          <button type="button" class="btn ${blockedState ? 'btn-danger' : 'btn-ghost'} t-btn t-btn-grow" data-open-gate>
            ${esc(t('common.gateOpen'))}
          </button>
          <button type="button" class="btn btn-ghost t-btn t-btn-grow" data-act="staff-close" ${busyAttr()}>
            ${esc(L('common.endCall', '呼び出し終了', '호출 종료'))}
          </button>
        </div>`);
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

  root.innerHTML = `
  <style>
    .teacher-stage{margin:0 auto;background:var(--bujikaeru-color-bg-page);color:var(--bujikaeru-color-text-primary);
      font-family:var(--bujikaeru-font-family);line-height:var(--bujikaeru-line-height)}
    .t-topbar{display:flex;align-items:center;gap:var(--bujikaeru-spacing-24);min-height:64px;
      padding:0 var(--bujikaeru-spacing-24);background:var(--bujikaeru-color-bg-surface);
      border-bottom:1px solid var(--bujikaeru-color-line-timeline);position:sticky;top:0;z-index:20}
    .t-brand{display:flex;align-items:center;gap:var(--bujikaeru-spacing-10);flex:none}
    .t-brand-img{width:44px;height:44px;object-fit:cover;border-radius:var(--bujikaeru-radius-full);
      border:2px solid var(--bujikaeru-color-line-avatar)}
    .t-brand-text{display:flex;flex-direction:column;line-height:1.35}
    .t-brand-text strong{font-size:16px}
    .t-brand-teacher{display:flex;align-items:center;gap:var(--bujikaeru-spacing-4);
      font-size:12px;color:var(--bujikaeru-color-text-secondary)}
    .t-brand-teacher img{width:18px;height:18px;object-fit:cover;border-radius:var(--bujikaeru-radius-full)}
    .t-nav{display:flex;gap:var(--bujikaeru-spacing-8);margin:0 auto}
    .t-nav-item{position:relative;border:0;background:transparent;cursor:pointer;font:inherit;font-size:16px;
      font-weight:500;color:var(--bujikaeru-color-text-secondary);
      padding:var(--bujikaeru-spacing-10) var(--bujikaeru-spacing-16);border-radius:var(--bujikaeru-radius-small)}
    .t-nav-item.is-active{color:var(--bujikaeru-color-text-brand);font-weight:700;
      background:var(--bujikaeru-color-bg-banner)}
    .t-nav-badge{display:inline-flex;align-items:center;justify-content:center;min-width:20px;height:20px;
      margin-left:var(--bujikaeru-spacing-6);padding:0 var(--bujikaeru-spacing-4);border-radius:999px;
      background:var(--bujikaeru-color-icon-badge);color:var(--bujikaeru-white);font-size:12px;font-weight:700}
    .t-top-right{display:flex;align-items:center;gap:var(--bujikaeru-spacing-12);flex:none}
    .t-camera-pill{display:inline-flex;align-items:center;gap:var(--bujikaeru-spacing-6);
      padding:var(--bujikaeru-spacing-6) var(--bujikaeru-spacing-12);border-radius:999px;
      background:var(--bujikaeru-color-bg-banner);color:var(--bujikaeru-color-text-brand);
      font-size:14px;font-weight:700;white-space:nowrap}
    .t-camera-pill.is-off{background:color-mix(in srgb,var(--bujikaeru-color-status-required) 12%,var(--bujikaeru-white));
      color:var(--bujikaeru-color-status-required)}
    .t-camera-dot{width:10px;height:10px;border-radius:var(--bujikaeru-radius-full);
      background:var(--bujikaeru-color-brand-primary)}
    .t-camera-pill.is-off .t-camera-dot{background:var(--bujikaeru-color-status-required)}
    .t-clock{font-size:16px;font-weight:700;font-variant-numeric:tabular-nums;white-space:nowrap}
    .t-lang .lang-toggle-btn{padding:2px var(--bujikaeru-spacing-8);font-size:12px}
    .t-banner{display:flex;align-items:center;gap:var(--bujikaeru-spacing-12);flex-wrap:wrap;
      margin:var(--bujikaeru-spacing-12) var(--bujikaeru-spacing-24) 0;
      padding:var(--bujikaeru-spacing-12) var(--bujikaeru-spacing-16);
      border-radius:var(--bujikaeru-radius-small);background:var(--bujikaeru-color-bg-banner);
      color:var(--bujikaeru-color-text-value)}
    .t-banner-warn{background:color-mix(in srgb,var(--bujikaeru-color-calendar-guardian3) 18%,var(--bujikaeru-white))}
    .t-banner-blocked{border:2px solid var(--bujikaeru-color-status-required);
      background:color-mix(in srgb,var(--bujikaeru-color-status-required) 8%,var(--bujikaeru-white));
      color:var(--bujikaeru-color-text-primary);font-weight:500}
    .t-screen{padding:var(--bujikaeru-spacing-20) var(--bujikaeru-spacing-24) var(--bujikaeru-spacing-24);
      display:flex;flex-direction:column;gap:var(--bujikaeru-spacing-16)}
    .t-screen-head{display:flex;align-items:center;gap:var(--bujikaeru-spacing-16);flex-wrap:wrap}
    .t-title{font-size:24px;font-weight:700;margin:0;line-height:1.5}
    .t-name{font-size:24px;font-weight:700;margin:0;line-height:1.5}
    .t-summary{margin-left:auto;display:flex;gap:var(--bujikaeru-spacing-20);font-size:14px;
      color:var(--bujikaeru-color-text-secondary)}
    .t-summary strong{color:var(--bujikaeru-color-text-brand);font-size:16px}
    .t-card{background:var(--bujikaeru-color-bg-surface);border:1px solid var(--bujikaeru-color-line-default);
      border-radius:var(--bujikaeru-radius-large);padding:var(--bujikaeru-spacing-16)}
    .t-card-head{display:flex;align-items:center;gap:var(--bujikaeru-spacing-8);margin-bottom:var(--bujikaeru-spacing-8)}
    .t-card-title{font-size:16px;font-weight:700;margin:0 0 var(--bujikaeru-spacing-8);
      display:flex;align-items:center;gap:var(--bujikaeru-spacing-8)}
    .t-card-head .t-card-title{margin-bottom:0}
    .t-card-title-sub{margin-top:var(--bujikaeru-spacing-16)}
    .t-sub-title{font-size:14px;font-weight:700;margin:var(--bujikaeru-spacing-12) 0 var(--bujikaeru-spacing-8)}
    .t-count-badge{display:inline-flex;align-items:center;justify-content:center;min-width:24px;height:24px;
      padding:0 var(--bujikaeru-spacing-6);border-radius:999px;background:var(--bujikaeru-color-icon-badge);
      color:var(--bujikaeru-white);font-size:14px;font-weight:700}
    .t-col{display:flex;flex-direction:column;gap:var(--bujikaeru-spacing-16);min-width:0}
    .t-grow{flex:1;display:flex;flex-direction:column;gap:2px;text-align:left;min-width:0}
    .t-actions{display:flex;gap:var(--bujikaeru-spacing-12);flex-wrap:wrap;align-items:center}
    .t-btn{min-height:48px;border-radius:var(--bujikaeru-radius-medium);font-size:16px}
    .t-btn-sm{min-height:40px;font-size:14px;padding:0 var(--bujikaeru-spacing-14)}
    .t-btn-grow{flex:1}
    .t-cta{flex:1;min-height:60px;font-size:20px}
    .t-row{display:flex;align-items:center;gap:var(--bujikaeru-spacing-12);width:100%;text-align:left;
      padding:var(--bujikaeru-spacing-10) var(--bujikaeru-spacing-8);border:0;border-bottom:1px solid var(--bujikaeru-color-line-default);
      background:transparent;font:inherit;color:inherit;cursor:pointer;border-radius:var(--bujikaeru-radius-small)}
    .t-row:last-child{border-bottom:0}
    .t-row-warn{border-left:6px solid var(--bujikaeru-color-status-required)}
    .t-row-static{cursor:default}
    .t-row-time{font-weight:700;font-variant-numeric:tabular-nums;color:var(--bujikaeru-color-text-value)}
    .t-empty-note{display:flex;align-items:center;gap:var(--bujikaeru-spacing-12);margin:0;
      color:var(--bujikaeru-color-text-secondary)}
    .t-empty-note img{width:48px;height:48px;object-fit:contain}
    .t-photo{width:40px;height:40px;object-fit:cover;border-radius:var(--bujikaeru-radius-full);flex:none;
      border:2px solid var(--bujikaeru-color-line-avatar)}
    .t-photo-md{width:56px;height:56px;object-fit:cover;border-radius:var(--bujikaeru-radius-full);flex:none;
      border:2px solid var(--bujikaeru-color-line-avatar)}
    .t-photo-lg{width:88px;height:88px;object-fit:cover;border-radius:var(--bujikaeru-radius-full);flex:none;
      border:3px solid var(--bujikaeru-color-line-avatar)}
    .t-photo-big{width:100%;height:150px;object-fit:cover;border-radius:var(--bujikaeru-radius-medium);display:block}
    span.t-photo-md,span.t-photo-lg{font-size:24px}
    .t-dot{width:10px;height:10px;border-radius:var(--bujikaeru-radius-full);flex:none;display:inline-block}
    .t-dot-1{background:var(--bujikaeru-color-calendar-guardian1)}
    .t-dot-2{background:var(--bujikaeru-color-calendar-guardian2)}
    .t-dot-3{background:var(--bujikaeru-color-calendar-guardian3)}
    .t-agent-badge{flex:none}
    .t-home-grid{display:grid;grid-template-columns:400px 1fr;gap:var(--bujikaeru-spacing-16);align-items:start}
    .t-gate-grid{display:grid;grid-template-columns:1.25fr 1fr;gap:var(--bujikaeru-spacing-16);align-items:start}
    .t-detail-grid{display:grid;grid-template-columns:360px 1fr 340px;gap:var(--bujikaeru-spacing-16);align-items:start}
    .t-children-grid{display:grid;grid-template-columns:300px 1fr;gap:var(--bujikaeru-spacing-16);align-items:start}
    .t-info-grid{display:grid;grid-template-columns:1fr 1fr;gap:var(--bujikaeru-spacing-16);align-items:start}
    .t-camera{position:relative;border-radius:var(--bujikaeru-radius-large);overflow:hidden;min-height:400px;
      background:linear-gradient(160deg,var(--bujikaeru-gray-700),var(--bujikaeru-gray-900))}
    .t-camera-compact{min-height:190px}
    .t-camera-bg{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;opacity:.55}
    .t-camera-shade{position:absolute;inset:0;
      background:linear-gradient(180deg,transparent 40%,color-mix(in srgb,var(--bujikaeru-gray-900) 78%,transparent))}
    .t-camera-top{position:absolute;top:0;left:0;right:0;display:flex;justify-content:space-between;
      align-items:center;padding:var(--bujikaeru-spacing-14) var(--bujikaeru-spacing-16)}
    .t-live{display:inline-flex;align-items:center;gap:var(--bujikaeru-spacing-6);color:var(--bujikaeru-white);
      font-size:14px;font-weight:700;text-shadow:0 1px 4px rgba(25,31,40,.6)}
    .t-live-dot{width:10px;height:10px;border-radius:var(--bujikaeru-radius-full);
      background:var(--bujikaeru-color-icon-badge)}
    .t-live-sm{position:absolute;top:var(--bujikaeru-spacing-8);left:var(--bujikaeru-spacing-8);font-size:12px}
    .t-camera-visitor{position:absolute;right:var(--bujikaeru-spacing-20);bottom:64px}
    .t-camera-face{width:96px;height:96px;object-fit:cover;border-radius:var(--bujikaeru-radius-medium);
      border:3px solid var(--bujikaeru-white);display:block}
    .t-camera-compact .t-camera-face{width:64px;height:64px}
    .t-camera-bottom{position:absolute;left:0;right:0;bottom:0;display:flex;flex-direction:column;gap:2px;
      padding:var(--bujikaeru-spacing-14) var(--bujikaeru-spacing-16);color:var(--bujikaeru-white)}
    .t-camera-bottom strong{font-size:16px}
    .t-camera-stamp{font-size:14px;font-weight:700;font-variant-numeric:tabular-nums}
    .t-gate-mini-text{font-size:16px;font-weight:700;margin:var(--bujikaeru-spacing-12) 0}
    .t-gate-actions .t-btn{min-height:56px}
    .t-notes-card{display:flex;flex-direction:column}
    .t-scroll{overflow-y:auto;max-height:430px}
    .t-table-card{padding:var(--bujikaeru-spacing-20)}
    .t-table-head{display:flex;align-items:center;gap:var(--bujikaeru-spacing-16);flex-wrap:wrap}
    .t-table-head .t-card-title{font-size:20px;margin:0}
    .t-segment{display:flex;background:var(--bujikaeru-color-bg-page);border-radius:var(--bujikaeru-radius-xsmall);
      padding:4px;gap:4px}
    .t-segment button{border:0;background:transparent;cursor:pointer;font:inherit;font-size:16px;font-weight:500;
      color:var(--bujikaeru-color-text-secondary);padding:var(--bujikaeru-spacing-6) var(--bujikaeru-spacing-20);
      border-radius:var(--bujikaeru-radius-xsmall)}
    .t-segment button.is-active{background:var(--bujikaeru-color-bg-surface);
      color:var(--bujikaeru-color-text-brand);font-weight:700;box-shadow:0 1px 3px rgba(25,31,40,.12)}
    .t-search{margin-left:auto;display:flex;align-items:center;gap:var(--bujikaeru-spacing-6);
      border:1px solid var(--bujikaeru-color-line-timeline);border-radius:var(--bujikaeru-radius-small);
      padding:0 var(--bujikaeru-spacing-12);min-height:40px;color:var(--bujikaeru-color-text-tertiary);
      background:var(--bujikaeru-color-bg-surface)}
    .t-search input{border:0;outline:0;font:inherit;font-size:14px;width:170px;background:transparent;color:inherit}
    .t-search-block{margin:0 0 var(--bujikaeru-spacing-12)}
    .t-search-block input{width:100%}
    .t-sort{border:0;background:transparent;cursor:pointer;font:inherit;font-size:14px;font-weight:700;
      color:var(--bujikaeru-color-text-secondary);padding:var(--bujikaeru-spacing-8)}
    .t-filters{display:flex;gap:var(--bujikaeru-spacing-8);margin:var(--bujikaeru-spacing-14) 0 var(--bujikaeru-spacing-8)}
    .t-filter{border:1px solid var(--bujikaeru-color-line-timeline);background:var(--bujikaeru-color-bg-surface);
      cursor:pointer;font:inherit;font-size:14px;font-weight:500;color:var(--bujikaeru-color-text-secondary);
      padding:var(--bujikaeru-spacing-6) var(--bujikaeru-spacing-14);border-radius:999px}
    .t-filter.is-active{background:var(--bujikaeru-color-brand-primary);border-color:var(--bujikaeru-color-brand-primary);
      color:var(--bujikaeru-white);font-weight:700}
    .t-table-cols,.t-table-row{display:grid;grid-template-columns:96px 1.5fr 1.1fr 1fr 96px;
      gap:var(--bujikaeru-spacing-12);align-items:center}
    .t-table-cols{padding:var(--bujikaeru-spacing-8);font-size:14px;font-weight:700;
      color:var(--bujikaeru-color-text-secondary);border-bottom:1px solid var(--bujikaeru-color-line-timeline)}
    .t-col-actions{text-align:right}
    .t-table-body{overflow-y:auto;max-height:520px}
    .t-table-row{padding:var(--bujikaeru-spacing-10) var(--bujikaeru-spacing-8);cursor:pointer;
      border-bottom:1px solid var(--bujikaeru-color-line-default);border-radius:var(--bujikaeru-radius-small)}
    .t-table-row:hover,.t-child-item:hover{background:var(--bujikaeru-color-bg-banner)}
    .t-table-row.is-absent{opacity:.55}
    .t-table-time{font-size:16px;font-weight:700;font-variant-numeric:tabular-nums}
    .t-table-time-sm{font-weight:700;font-variant-numeric:tabular-nums;margin-right:var(--bujikaeru-spacing-6)}
    .t-table-child{display:flex;align-items:center;gap:var(--bujikaeru-spacing-10);min-width:0}
    .t-table-person{display:flex;align-items:center;gap:var(--bujikaeru-spacing-8);font-size:16px;min-width:0}
    .t-table-sub{display:flex;align-items:center;gap:var(--bujikaeru-spacing-6);flex-wrap:wrap}
    .t-table-actions{display:flex;gap:var(--bujikaeru-spacing-8);justify-content:flex-end}
    .t-icon-btn{width:40px;height:40px;border:1px solid var(--bujikaeru-color-line-timeline);
      border-radius:var(--bujikaeru-radius-full);background:var(--bujikaeru-color-bg-surface);
      color:var(--bujikaeru-color-text-button);cursor:pointer;font-size:16px;flex:none}
    .t-notices{margin-top:0}
    .t-notice-cols{display:grid;grid-template-columns:repeat(3,1fr);gap:var(--bujikaeru-spacing-16)}
    .t-notice-item{display:flex;gap:var(--bujikaeru-spacing-12);align-items:flex-start}
    .t-notice-item img{width:44px;height:44px;object-fit:contain;flex:none}
    .t-access .t-btn-sm{flex:1}
    .t-photo-pair{display:grid;grid-template-columns:1fr 1fr;gap:var(--bujikaeru-spacing-12)}
    .t-photo-tile{margin:0;position:relative}
    .t-photo-tile figcaption{font-size:12px;font-weight:700;color:var(--bujikaeru-color-text-secondary);
      padding-top:var(--bujikaeru-spacing-6);text-align:center}
    .t-agent-head{display:flex;align-items:center;gap:var(--bujikaeru-spacing-12)}
    .t-badges{display:flex;gap:var(--bujikaeru-spacing-6);flex-wrap:wrap;margin:var(--bujikaeru-spacing-12) 0}
    .t-check-row{display:flex;align-items:center;gap:var(--bujikaeru-spacing-10);
      padding:var(--bujikaeru-spacing-8) 0;border-bottom:1px solid var(--bujikaeru-color-line-default)}
    .t-check-row:last-child{border-bottom:0}
    .t-check-mark{width:24px;height:24px;border-radius:var(--bujikaeru-radius-full);flex:none;
      display:inline-flex;align-items:center;justify-content:center;font-size:14px;font-weight:700;
      background:var(--bujikaeru-color-bg-banner);color:var(--bujikaeru-color-text-brand)}
    .t-check-mark.is-ng{background:color-mix(in srgb,var(--bujikaeru-color-status-required) 14%,var(--bujikaeru-white));
      color:var(--bujikaeru-color-status-required)}
    .t-ok-note{margin:var(--bujikaeru-spacing-12) 0 0;padding:var(--bujikaeru-spacing-12) var(--bujikaeru-spacing-16);
      border-radius:var(--bujikaeru-radius-small);background:var(--bujikaeru-color-bg-banner);
      color:var(--bujikaeru-color-text-value);font-weight:700}
    .t-child-row{align-items:center}
    .t-child-name{font-size:16px}
    .t-note{display:flex;flex-direction:column;gap:2px;margin-top:var(--bujikaeru-spacing-12);
      padding:var(--bujikaeru-spacing-12) var(--bujikaeru-spacing-16);
      border-radius:var(--bujikaeru-radius-small);background:var(--bujikaeru-color-bg-banner)}
    .t-presets{display:flex;flex-direction:column;gap:var(--bujikaeru-spacing-8)}
    .t-preset{display:flex;align-items:center;gap:var(--bujikaeru-spacing-12);width:100%;text-align:left;
      padding:var(--bujikaeru-spacing-12) var(--bujikaeru-spacing-16);cursor:pointer;font:inherit;font-size:16px;
      background:var(--bujikaeru-color-bg-surface);color:inherit;
      border:1px solid var(--bujikaeru-color-line-timeline);border-radius:var(--bujikaeru-radius-medium)}
    .t-preset.is-selected{border:2px solid var(--bujikaeru-color-brand-primary);
      background:var(--bujikaeru-color-bg-banner);font-weight:700}
    .t-staff-card .t-actions{margin-top:var(--bujikaeru-spacing-12)}
    .t-staff-card .btn-block{margin-top:var(--bujikaeru-spacing-8)}
    .t-action-bar{display:flex;gap:var(--bujikaeru-spacing-12);align-items:center;
      background:var(--bujikaeru-color-bg-surface);border:1px solid var(--bujikaeru-color-line-default);
      border-radius:var(--bujikaeru-radius-large);padding:var(--bujikaeru-spacing-12) var(--bujikaeru-spacing-16)}
    .t-action-bar .t-btn{min-height:56px}
    .t-handed-badge{font-size:14px;min-height:32px}
    .t-child-list{position:sticky;top:88px}
    .t-list-title{font-size:20px;font-weight:700;margin:0 0 var(--bujikaeru-spacing-12)}
    .t-child-item{display:flex;align-items:center;gap:var(--bujikaeru-spacing-12);width:100%;text-align:left;
      padding:var(--bujikaeru-spacing-10) var(--bujikaeru-spacing-12);border:0;background:transparent;
      font:inherit;color:inherit;cursor:pointer;border-radius:var(--bujikaeru-radius-medium)}
    .t-child-item.is-selected{background:var(--bujikaeru-color-bg-banner);
      box-shadow:inset 0 0 0 2px var(--bujikaeru-color-brand-primary)}
    .t-child-item.is-selected strong{color:var(--bujikaeru-color-text-brand)}
    .t-profile{display:flex;align-items:center;gap:var(--bujikaeru-spacing-16)}
    .t-field{display:flex;align-items:center;gap:var(--bujikaeru-spacing-12);
      padding:var(--bujikaeru-spacing-8) 0;border-bottom:1px solid var(--bujikaeru-color-line-default)}
    .t-field:last-child{border-bottom:0}
    .t-field-label{min-width:110px;flex:none}
    .t-identity-grid{display:grid;grid-template-columns:1fr 1fr;gap:var(--bujikaeru-spacing-12)}
    .t-identity-card{border:1px solid var(--bujikaeru-color-line-timeline);
      border-radius:var(--bujikaeru-radius-medium);padding:var(--bujikaeru-spacing-14);
      display:flex;flex-direction:column;gap:2px}
    .t-identity-card.is-selected{border:2px solid var(--bujikaeru-color-brand-primary);
      background:var(--bujikaeru-color-bg-banner)}
    .t-identity-card .btn{margin-top:var(--bujikaeru-spacing-10)}
    .t-edit-btn{margin-left:auto;border:0;background:transparent;cursor:pointer;font:inherit;
      font-size:14px;font-weight:700;color:var(--bujikaeru-color-text-brand)}
    .t-info-text{margin:0;font-size:16px}
    .t-day-grid{display:grid;grid-template-columns:repeat(5,1fr);gap:var(--bujikaeru-spacing-8);
      margin-bottom:var(--bujikaeru-spacing-12)}
    .t-day-item{display:flex;flex-direction:column;gap:2px;text-align:center;
      background:var(--bujikaeru-color-bg-page);border-radius:var(--bujikaeru-radius-small);
      padding:var(--bujikaeru-spacing-10) var(--bujikaeru-spacing-4)}
    .t-timeline-strip{display:flex;justify-content:space-between;font-size:12px;font-weight:700;
      color:var(--bujikaeru-color-text-tertiary);padding:0 var(--bujikaeru-spacing-8)}
    .t-modal{max-width:560px;display:flex;flex-direction:column;gap:var(--bujikaeru-spacing-14)}
    .t-modal-head{display:flex;align-items:center;justify-content:space-between;gap:var(--bujikaeru-spacing-12)}
    .t-modal-title{font-size:24px;font-weight:700;margin:0;line-height:1.5}
    .t-modal-sub{font-size:16px;font-weight:700;margin:0}
    .t-modal-actions{display:flex;gap:var(--bujikaeru-spacing-12)}
    .t-modal-actions .t-btn{min-height:56px}
    .t-summary-row{display:flex;align-items:center;gap:var(--bujikaeru-spacing-14);
      padding:var(--bujikaeru-spacing-12) var(--bujikaeru-spacing-16);
      border:1px solid var(--bujikaeru-color-line-default);border-radius:var(--bujikaeru-radius-medium)}
    .t-summary-row strong{font-size:16px}

    /* Figma-measured overrides S105/S110/S116 */
    .teacher-stage{display:flex;flex-direction:column;width:1210px;height:834px;overflow:hidden;background:#F2F4F6;color:#191F28}
    .t-topbar{height:74px;min-height:74px;padding:0 24px;gap:24px;background:#fff;border-bottom:0;position:static;flex:none}
    .t-brand-img{width:32px;height:32px;border:0;background:#EFF8F5}
    .t-brand-text strong{font-size:16px}
    .t-brand-teacher{font-size:12px;color:#8B95A1}
    .t-brand-teacher img{display:none}
    .t-nav{gap:16px;margin:0}
    .t-nav-item{width:82px;height:40px;padding:8px;border-radius:8px;font-size:16px;font-weight:500;color:#8B95A1;position:relative}
    .t-nav-item.is-active{color:#191F28;font-weight:700;background:transparent}
    .t-nav-item.is-active::after{content:'';position:absolute;left:0;right:0;bottom:-17px;height:2px;background:#191F28}
    .t-camera-pill{background:#F2F4F6;color:#4E5968;font-size:16px;padding:6px 16px;gap:8px;height:36px;box-sizing:border-box}
    .t-clock{color:#4E5968}
    .t-screen{flex:1;min-height:0;overflow-y:auto;overflow-x:hidden;overscroll-behavior:contain;padding:24px;gap:16px;scrollbar-width:none}
    .t-screen::-webkit-scrollbar{display:none}
    .t-card{background:#fff;border:0;border-radius:16px;padding:24px}
    .t-card-title{font-size:16px;color:#6B7684}
    .t-title{font-size:24px}
    .t-btn{min-height:52px;border-radius:8px;font-size:16px;font-weight:700;background:#F2F4F6;color:#333D4B;border:0}
    .t-btn.btn-primary{background:#09A475;color:#fff}
    .t-cta{min-height:58px;font-size:20px;border-radius:8px}
    .t-gate-grid{grid-template-columns:678px 468px}
    .t-camera{min-height:514px;border-radius:12px;background:#333D4B}
    .t-live{background:#191F28;border-radius:8px;padding:6px 10px;text-shadow:none}
    .t-live-dot{background:#E35C57}
    .t-row{padding:16px;border-bottom:0;border-radius:8px;min-height:77px}
    .t-row-warn{border-left:0;background:#FBEAE9}
    .t-preset{background:#F2F4F6;border:0;border-radius:8px;min-height:52px;padding:14px 16px;font-weight:700}
    .t-preset.is-selected{border:0;background:#EFF8F5}
    .t-modal{max-width:780px;border-radius:12px;padding:32px}
    .t-modal-actions .t-btn{min-height:60px;border-radius:8px}
    .t-children-grid{grid-template-columns:300px 1fr;gap:20px}
    .t-child-list{position:static;border-radius:0;padding:24px;margin:-24px 0 -24px -24px}
    .t-child-item{min-height:52px;padding:8px;border-radius:8px}
    .t-child-item.is-selected{background:#EFF8F5;box-shadow:none}
    .t-child-item.is-selected strong{color:#09A475;font-weight:500}
    .t-search{background:#F2F4F6;border:0;border-radius:8px;min-height:44px}
    .t-search input{font-size:12px}
    .t-info-grid{grid-template-columns:417px 417px;gap:20px}
    .t-profile .t-photo-lg{width:60px;height:60px;border:0}
    .t-edit-btn{color:#087F5B}
    .t-table-body{overscroll-behavior:contain}
    .t-scroll{overscroll-behavior:contain}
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
    const locale = lang === 'ko' ? 'ko-KR' : 'ja-JP';
    const label = now.toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' });
    root.querySelectorAll('[data-t-clock]').forEach((el) => { el.textContent = label; });
    const stamp = `${now.getFullYear()}.${String(now.getMonth() + 1).padStart(2, '0')}.${String(now.getDate()).padStart(2, '0')} `
      + now.toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false });
    root.querySelectorAll('[data-t-stamp]').forEach((el) => { el.textContent = stamp; });
    const dateLabel = now.toLocaleDateString(locale, { month: 'long', day: 'numeric', weekday: 'long' });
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
    el.addEventListener('click', () => { ui.segment = el.dataset.segment; ctx.rerender(); }));
  root.querySelectorAll('[data-filter]').forEach((el) =>
    el.addEventListener('click', () => { ui.filter = el.dataset.filter; ctx.rerender(); }));
  root.querySelectorAll('[data-sort]').forEach((el) =>
    el.addEventListener('click', () => { ui.sortAsc = !ui.sortAsc; ctx.rerender(); }));
  root.querySelectorAll('[data-search-input]').forEach((el) =>
    el.addEventListener('input', () => {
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
    el.addEventListener('click', () => { ui.notice = el.dataset.noticeMsg; ctx.rerender(); }));
  root.querySelectorAll('[data-act]').forEach((el) =>
    el.addEventListener('click', () => {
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
