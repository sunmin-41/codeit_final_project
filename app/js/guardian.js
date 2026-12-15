// Guardian (parent) app — 402x874 phone frame, original Bujikaeru design.
// Contract: renderGuardian(root, ctx). UI state lives in module scope so it
// survives snapshot re-renders and language switches. All styling is scoped
// in GUARDIAN_CSS below; semantic design tokens only (yellow mascot bubble
// is the one documented exception).
const G = {
  tab: 'home', // home | history | schedule | agents (original IA order)
  homeTab: 'pickup', // arrival | pickup (home card tabs)
  seg: 'pickup', // arrival | pickup (schedule segment)
  attendance: 'attendance',
  calOpen: false,
  selDate: null, // ISO yyyy-mm-dd, calendar selection
  healthOpen: false,
  noteOpen: false,
  sheet: null, // changeAgent | changeTime | sendMessage | editField | kebab
  selectedAgentId: null,
  reason: '',
  reasonError: false,
  newTime: '',
  localTimes: {}, // IA flow: time change reflected in form (UT local)
  health: { none: true, fever: false, cough: false, appetite: false, sleep: false, temp: '' },
  teacherNote: '',
  messageDraft: '',
  histMode: 'month', // month | week
  histMonth: undefined, // yyyy-mm filter chip (undefined = latest month)
  histId: null,
  histTab: 'record', // record | health | message | fee
  agentId: null,
  editField: null,
  editValue: '',
  editError: '',
  noticeId: null,
  toast: '',
  error: '',
  busy: false,
  wizard: null,
  lastScreen: '',
  scrollKey: '',
};
let lastCtx = null;
let toastTimer = null;
let verifyTimer = null;

const FIELDS = [
  { key: 'name', label: 'common.name', error: 'common.nameError', type: 'text' },
  { key: 'furigana', label: 'common.furigana', error: 'common.furiganaError', type: 'text' },
  { key: 'relation', label: 'common.relation', error: 'common.relationError', type: 'text' },
  { key: 'occupation', label: 'common.occupation', error: 'common.occupationError', type: 'text' },
  { key: 'phone', label: 'common.phone', error: 'common.phoneError', type: 'tel' },
  { key: 'birthDate', label: 'common.birthDate', error: 'common.birthDateError', type: 'date' },
];
// Candidate info from the design (S097/S102) pre-filled for the wizard.
const WIZARD_DEFAULTS = {
  name: '中村 莉子',
  furigana: 'なかむら りこ',
  relation: 'ベビーシッター',
  phone: '070-3318-2264',
  birthDate: '2004-08-21',
  occupation: '大学生',
};
const ASSET = '/assets/';

function stateOf(ctx) {
  if (ctx.state) return ctx.state;
  if (ctx.snapshot && ctx.snapshot.state) return ctx.snapshot.state;
  return ctx.snapshot || {};
}
function validateField(key, raw) {
  const v = String(raw == null ? '' : raw).trim();
  if (!v) return false;
  if (key === 'name') return v.length >= 2 && v.length <= 30;
  if (key === 'furigana') return /^[ぁ-んァ-ヶー\s　]+$/.test(v);
  if (key === 'relation') return v.length <= 20;
  if (key === 'phone') {
    const d = v.replace(/[^\d]/g, '');
    return /^[0-9\-+() ]+$/.test(v) && d.length >= 10 && d.length <= 11;
  }
  if (key === 'birthDate') {
    const m = v.replace(/\//g, '-').match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
    if (!m) return false;
    const d = new Date(+m[1], +m[2] - 1, +m[3]);
    const now = new Date();
    const age = now.getFullYear() - d.getFullYear() - ((now.getMonth() < d.getMonth() || (now.getMonth() === d.getMonth() && now.getDate() < d.getDate())) ? 1 : 0);
    return d.getFullYear() === +m[1] && d.getMonth() === +m[2] - 1 && d.getDate() === +m[3] && age >= 18;
  }
  if (key === 'occupation') return v.length <= 30;
  return true;
}
function agentVerified(a) {
  if (!a) return false;
  if (typeof a.verified === 'boolean') return a.verified;
  if (a.verifiedAt) return true;
  const s = String(a.status || a.verificationStatus || '').toLowerCase();
  return s.includes('verified') || s === 'complete' || s === 'done';
}
function agentFirstVisit(a) {
  return !!(a && (a.firstVisit || a.isFirstVisit || String(a.status || '').includes('first')));
}
function givenName(person) {
  if (!person) return '';
  const src = String(person.furigana || person.name || '').trim();
  const parts = src.split(/[\s　]+/).filter(Boolean);
  return parts.length ? parts[parts.length - 1] : src;
}
function isoOf(d) {
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}
function parseISO(s) {
  const m = String(s || '').match(/(\d{4})-(\d{1,2})-(\d{1,2})/);
  return m ? new Date(+m[1], +m[2] - 1, +m[3]) : null;
}

export function renderGuardian(root, ctx) {
  lastCtx = ctx;
  const S = stateOf(ctx);
  const t = ctx.t;
  const esc = ctx.esc || ((s) => String(s == null ? '' : s));
  const ko = ctx.getLang() === 'ko';
  const children = S.children || [];
  const child = children[0] || {};
  const childName = child.name || child.childName || '';
  const childGiven = givenName(child) || childName;
  const agents = S.agents || [];
  const assignment = S.assignment || {};
  const hov = S.handover || {};
  const history = [...(S.history || [])].sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));
  const notices = S.notices || [];
  const agentById = (id) => agents.find((a) => String(a.id) === String(id));
  const todayAgent = agentById(assignment.agentId) || agents[0] || null;
  const classRow = (S.classList || []).find((r) => String(r.childId) === String(child.id)) || {};
  const arrivalTime = G.localTimes.arrival || classRow.arrivalTime || child.arrivalTime || '8:30';
  const pickupRaw = assignment.pickupTime || hov.pickupTime || child.pickupTime || '';
  const pickupTime = G.localTimes.pickup || (!pickupRaw ? '--:--' : String(pickupRaw).includes('T') ? ctx.fmtTime(pickupRaw) : String(pickupRaw));
  const timeOf = (iso) => (iso ? ctx.fmtTime(iso) : '--:--');
  const minusMin = (hm, mins) => {
    const m = String(hm || '').match(/^(\d{1,2}):(\d{2})/);
    if (!m) return '--:--';
    const total = Math.max(0, +m[1] * 60 + +m[2] - mins);
    return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
  };
  const msgRec = history.find((h) => h.message);
  const msgCount = Math.min(3, history.filter((h) => h.message).length); // S032: 3つ
  const chev = '<span class="g-chev" aria-hidden="true">›</span>';

  const feeLabel = (n) => (ko ? `${Number(n || 0).toLocaleString()}원` : `${Number(n || 0).toLocaleString()}円`);
  const dateLabel = (d) => {
    const m = String(d || '').match(/(\d{4})-(\d{1,2})-(\d{1,2})/);
    return m ? `${+m[2]}/${+m[3]}` : String(d || '');
  };
  const mdLabel = (d) => (ko ? `${d.getMonth() + 1}월 ${d.getDate()}일` : `${d.getMonth() + 1}月${d.getDate()}日`);
  const amPm = (time) => {
    const m = String(time || '').match(/^(\d{1,2}):(\d{2})/);
    if (!m) return String(time || '');
    const h = +m[1];
    return `${t(h < 12 ? 'guardian.am' : 'guardian.pm')} ${h % 12 === 0 ? 12 : h % 12}:${m[2]}`;
  };
  const badge = (a) => agentVerified(a)
    ? `<span class="g-badge g-badge-green">${esc(t('common.verified'))}</span>`
    : `<span class="g-badge g-badge-red">${esc(t('common.unverified'))}</span>`;
  // Photo avatar matched by relation/id (aunt / grandmother), initial otherwise.
  const agentPhoto = (a) => {
    if (!a) return '';
    const rel = String(a.relation || '');
    const id = String(a.id || '');
    if (rel.includes('祖母') || rel.includes('할머니') || id.includes('grandmother') || id.includes('grandma')) return ASSET + 'agent-grandma.jpg';
    if (rel.includes('叔母') || rel.includes('이모') || rel.includes('고모') || id.includes('aunt')) return ASSET + 'agent-aunt.jpg';
    return a.photoUrl || a.photo || '';
  };
  const avatar = (a, cls = '') => {
    const src = a && typeof a === 'object' ? agentPhoto(a) : '';
    const name = a && typeof a === 'object' ? a.name : a;
    return src
      ? `<img class="g-avatar g-avatar-img ${cls}" src="${esc(src)}" alt="">`
      : `<span class="g-avatar ${cls}">${esc(String(name || '?').trim().charAt(0) || '?')}</span>`;
  };

  function view(screen) {
    if (G.lastScreen === screen) return;
    G.lastScreen = screen;
    try { Promise.resolve(ctx.action('view', { screen })).catch(() => {}); } catch (e) { /* ignore */ }
  }
  function toast(msg) {
    G.toast = msg;
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { G.toast = ''; if (lastCtx) lastCtx.rerender(); }, 3200);
  }
  function screenName() {
    if (G.wizard) return 'guardian_register_' + G.wizard.step;
    if (G.tab === 'agents' && G.agentId) return 'guardian_agent_detail';
    if (G.tab === 'history' && G.histId) return 'guardian_history_detail';
    return 'guardian_' + G.tab;
  }

  // ---------- header ----------
  function headerHTML() {
    if (G.wizard) {
      return `<header class="g-header">
        <div class="g-header-title">${esc(t('common.newAgent'))}</div>
        <div class="g-header-right">${ctx.langToggleHTML()}</div>
      </header>`;
    }
    const right = G.tab === 'schedule'
      ? `<div class="g-att-seg" role="tablist">
           <button class="${G.attendance === 'attendance' ? 'g-att-on' : ''}" data-act="attendance" data-v="attendance">${esc(t('common.attendance'))}</button>
           <button class="${G.attendance === 'absence' ? 'g-att-on' : ''}" data-act="attendance" data-v="absence">${esc(t('common.absence'))}</button>
         </div>`
      : `<button class="g-icon-btn" data-act="bell" aria-label="${esc(t('common.notice'))}">
           <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.7 21a2 2 0 0 1-3.4 0"/></svg>
           ${msgCount ? '<span class="g-bell-dot"></span>' : ''}
         </button>
         <button class="g-profile-btn" data-act="profile" aria-label="${esc(t('guardian.profile'))}">
           <img src="${ASSET}child.png" alt="">
         </button>`;
    return `<header class="g-header ${G.tab === 'home' ? '' : 'g-header-white'}">
      <button class="g-child-switch" data-act="child-switch">
        <span>${esc(childGiven)}</span><span class="g-switch-chev" aria-hidden="true">⌄</span>
      </button>
      <div class="g-header-right">${right}${ctx.langToggleHTML()}</div>
    </header>`;
  }

  // ---------- home (S032 / S033) ----------
  function homeHTML() {
    const pickup = G.homeTab === 'pickup';
    const agentLabel = todayAgent ? `${todayAgent.relation || ''}（${givenName(todayAgent)}）` : '';
    const steps = pickup
      ? [
          { label: t('guardian.tlQr'), actor: agentLabel, at: hov.verifiedAt, done: !!hov.verifiedAt },
          { label: t('guardian.tlPrep'), actor: '', at: hov.prepStartedAt, done: !!hov.prepStartedAt },
          { label: t('guardian.tlPickup'), actor: '', at: hov.handedOverAt, done: !!hov.handedOverAt },
        ]
      : [
          { label: t('guardian.tlHealth'), actor: '', at: null, done: true, fixedTime: '07:45' },
          { label: t('guardian.tlQr'), actor: agentLabel, at: null, done: true, fixedTime: minusMin(arrivalTime, 10) },
          { label: t('common.teacherHandover'), actor: '', at: null, done: true, fixedTime: arrivalTime },
        ];
    const hero = pickup
      ? (hov.handedOverAt
          ? `<span class="g-hero-time">${esc(timeOf(hov.handedOverAt))}</span>${esc(t('guardian.handedSuffix'))}`
          : `<span class="g-hero-time">${esc(pickupTime)}</span>${esc(t('guardian.pickupPlannedSuffix'))}`)
      : `<span class="g-hero-time">${esc(arrivalTime)}</span>${esc(t('guardian.arrivedSuffix'))}`;
    const firstNotice = notices[0];
    const noticeTitle = (n) => (String(n.id) === 'notice-1' ? t('guardian.notice1Title') : (ko ? (n.titleKo || n.titleJa) : (n.titleJa || n.titleKo)));
    const noticeBody = (n) => (String(n.id) === 'notice-1' ? t('guardian.notice1Body') : (ko ? (n.bodyKo || n.bodyJa) : (n.bodyJa || n.bodyKo)));
    return `
    <div class="g-mascot-row">
      <img class="g-frog" src="${ASSET}frog.png" alt="">
      <div class="g-bubble">${esc(t('guardian.bubblePickup', { time: pickupTime, name: childGiven }))}</div>
    </div>
    <section class="g-card g-home-card">
      <div class="g-card-tabs" role="tablist">
        <button class="${!pickup ? 'g-card-tab-on' : ''}" data-act="home-tab" data-v="arrival">${esc(t('guardian.arrivalTab'))}</button>
        <button class="${pickup ? 'g-card-tab-on' : ''}" data-act="home-tab" data-v="pickup">${esc(t('guardian.pickupTab'))}</button>
      </div>
      <div class="g-hero-row">
        <span class="g-house-box"><img class="g-house" src="${ASSET}house.png" alt=""></span>
        <span class="g-hero-texts">
          <span class="g-status-label">${esc(t(pickup ? 'guardian.todayPickup' : 'guardian.todayArrival'))}</span>
          <span class="g-hero">${hero}</span>
        </span>
      </div>
      <div class="g-timeline">
        ${steps.map((s) => `
          <div class="g-tl-row ${s.done ? 'g-tl-done' : ''}">
            <span class="g-tl-dot"></span>
            <span class="g-tl-time">${esc(s.fixedTime || timeOf(s.at))}</span>
            <span class="g-tl-label">${esc(s.label)}${s.actor ? ` <span class="g-tl-actor">・${esc(s.actor)}</span>` : ''}</span>
          </div>`).join('')}
      </div>
      ${hov.state === 'prep_started' ? `<div class="g-inline-notice">${esc(t('common.prepStartedNotice'))}</div>` : ''}
      ${pickup
        ? `<button class="g-msg-banner" data-act="open-message">
             <span>${esc(t('guardian.tellTeacher'))}</span>${chev}
           </button>`
        : (msgCount ? `<button class="g-msg-banner" data-act="open-msg" data-id="${esc(msgRec.id)}">
             <span>${esc(t('guardian.teacherMsgPre'))}<strong class="g-msg-count">${msgCount}${esc(t('guardian.msgUnit'))}</strong>${esc(t('guardian.teacherMsgPost'))}</span>${chev}
           </button>` : '')}
      <div class="g-split-actions">
        <button data-act="open-time">${esc(t(pickup ? 'guardian.changePickupTime' : 'guardian.changeArrivalTime'))}</button>
        <span class="g-split-divider"></span>
        <button data-act="go-change-agent">${esc(t(pickup ? 'guardian.designateAgent' : 'guardian.changeAgentShort'))}</button>
      </div>
    </section>
    <section class="g-card g-notice-section">
      <div class="g-notice-head">${esc(t('guardian.noticeFromSchool'))}</div>
      ${firstNotice ? `
        <button class="g-notice-card" data-act="toggle-notice" data-id="${esc(firstNotice.id)}">
          <img class="g-notice-img" src="${ASSET}notice.png" alt="">
          <span class="g-notice-text">
            <strong>${esc(noticeTitle(firstNotice) || '')}<span class="g-notice-dot"></span></strong>
            <span class="g-notice-body">${esc(noticeBody(firstNotice) || '')}</span>
          </span>
          <span class="g-notice-divider"></span>
          <span class="g-notice-more">${esc(t('guardian.seeMore'))}</span>
        </button>
        ${String(G.noticeId) === String(firstNotice.id) && notices.length > 1 ? notices.slice(1).map((n) => `
          <button class="g-notice-row" data-act="toggle-notice" data-id="${esc(n.id)}">
            <span class="g-grow g-left"><strong>${esc(noticeTitle(n) || '')}</strong>
            <span class="g-block g-muted">${esc(noticeBody(n) || '')}</span></span>
            <span class="g-muted">${esc(dateLabel(n.date))}</span>
          </button>`).join('') : ''}`
      : `<div class="g-empty">${esc(t('common.none'))}</div>`}
    </section>`;
  }

  // ---------- schedule (S001 / S007) ----------
  function calendarHTML() {
    const today = new Date();
    const anchor = parseISO(G.selDate) || today;
    const weekdays = t('guardian.weekdays').split(',');
    const legendAgents = agents.slice(0, 3);
    const dotFor = (d) => {
      const iso = isoOf(d);
      if (iso === isoOf(today) && todayAgent) {
        const i = legendAgents.findIndex((a) => String(a.id) === String(todayAgent.id));
        if (i >= 0) return i;
      }
      const rec = history.find((h) => h.date === iso);
      if (rec) {
        const i = legendAgents.findIndex((a) => a.name === rec.agentName);
        if (i >= 0) return i;
      }
      return -1;
    };
    const cell = (d, inMonth) => {
      const iso = isoOf(d);
      const selected = iso === isoOf(anchor);
      const isToday = iso === isoOf(today);
      const dot = dotFor(d);
      return `<button class="g-cal-cell ${inMonth ? '' : 'g-cal-out'} ${selected ? 'g-cal-selected' : ''} ${isToday ? 'g-cal-today' : ''}"
          data-act="cal-day" data-v="${iso}" aria-label="${iso}">
          ${selected ? `<img class="g-cal-frog" src="${ASSET}frog.png" alt="">` : ''}
          <span class="g-cal-num">${d.getDate()}</span>
          <span class="g-cal-dot ${dot >= 0 ? 'g-dot-' + (dot + 1) : 'g-dot-none'}"></span>
        </button>`;
    };
    let cells = '';
    if (G.calOpen) {
      const first = new Date(anchor.getFullYear(), anchor.getMonth(), 1);
      const start = new Date(first);
      start.setDate(first.getDate() - first.getDay());
      for (let i = 0; i < 42; i++) {
        const d = new Date(start);
        d.setDate(start.getDate() + i);
        if (i >= 35 && d.getMonth() !== anchor.getMonth()) break;
        cells += cell(d, d.getMonth() === anchor.getMonth());
      }
    } else {
      const start = new Date(anchor);
      start.setDate(anchor.getDate() - anchor.getDay());
      for (let i = 0; i < 7; i++) {
        const d = new Date(start);
        d.setDate(start.getDate() + i);
        cells += cell(d, d.getMonth() === anchor.getMonth());
      }
    }
    return `
    <section class="g-card g-cal-card">
      <div class="g-cal-head">
        <button class="g-cal-nav" data-act="cal-prev" aria-label="prev">‹</button>
        <div class="g-cal-month">${esc(t('guardian.yearMonth', { year: anchor.getFullYear(), month: anchor.getMonth() + 1 }))}</div>
        <button class="g-cal-nav" data-act="cal-next" aria-label="next">›</button>
      </div>
      <div class="g-cal-weekdays">${weekdays.map((w) => `<span>${esc(w)}</span>`).join('')}</div>
      <div class="g-cal-grid">${cells}</div>
      <div class="g-cal-legend">
        ${legendAgents.map((a, i) => `<span class="g-legend-item"><span class="g-legend-dot g-dot-${i + 1}"></span>${esc(a.relation || '')}（${esc(givenName(a))}）</span>`).join('')}
      </div>
      <button class="g-cal-toggle" data-act="cal-toggle"
        aria-label="${esc(t(G.calOpen ? 'guardian.collapseCalendar' : 'guardian.expandCalendar'))}">
        <span class="${G.calOpen ? 'g-chev-up' : 'g-chev-down'}">⌄</span>
      </button>
    </section>
    <div class="g-divider-band"></div>`;
  }

  function scheduleHTML() {
    const pickup = G.seg === 'pickup';
    const anchor = parseISO(G.selDate) || new Date();
    const healthChips = [
      ['none', 'common.healthNone'], ['fever', 'common.fever'], ['cough', 'common.cough'],
      ['appetite', 'common.appetite'], ['sleep', 'common.sleep'],
    ];
    const tempNum = parseFloat(G.health.temp);
    const healthDone = Number.isFinite(tempNum) && tempNum >= 34 && tempNum <= 42.5;
    const symptom = healthChips.filter(([k]) => k !== 'none' && G.health[k]).map(([, l]) => t(l)).join('・');
    const conditionValue = healthDone
      ? `${G.health.temp}℃${symptom ? ' · ' + symptom : ''}`
      : symptom;
    const escortValue = todayAgent && String(assignment.agentId) === String(todayAgent.id) && assignment.changed ? `${todayAgent.relation || ''}（${givenName(todayAgent)}）` : (todayAgent ? `${todayAgent.relation || ''}（${givenName(todayAgent)}）` : t('guardian.self'));
    return `
    ${calendarHTML()}
    <section class="g-card g-form-card">
      <div class="g-card-tabs" role="tablist">
        <button class="${!pickup ? 'g-card-tab-on' : ''}" data-act="seg" data-v="arrival">${esc(t('guardian.arrivalTab'))}</button>
        <button class="${pickup ? 'g-card-tab-on' : ''}" data-act="seg" data-v="pickup">${esc(t('guardian.pickupTab'))}</button>
      </div>
      <div class="g-form-sub">${esc(t('guardian.escortSub', {
        date: mdLabel(anchor),
        kind: t(pickup ? 'guardian.pickupTab' : 'guardian.arrivalTab'),
      }))}</div>
      <div class="g-hero g-hero-form">
        <span class="g-hero-time">${esc(pickup ? pickupTime : arrivalTime)}</span>
        <span>${esc(t(pickup ? 'common.scheduledPickup' : 'guardian.arrivalPlanned'))}</span>
      </div>

      ${pickup ? '' : `<button class="g-form-row" data-act="toggle-health">
        <span class="g-form-label">${esc(t('guardian.todayCondition'))}<span class="g-required-badge">${esc(t('common.required'))}</span></span>
        <span class="g-form-value ${conditionValue ? 'g-form-value-strong' : 'g-form-placeholder'}">${esc(conditionValue || t('guardian.tempOnly'))}</span>
        ${chev}
      </button>`}
      ${!pickup && G.healthOpen ? `<div class="g-expand-panel">
        <div class="g-chip-row">
          ${healthChips.map(([k, label]) => `<button class="g-chip ${G.health[k] ? 'g-chip-on' : ''}" data-act="health-chip" data-v="${k}">${esc(t(label))}</button>`).join('')}
        </div>
        <label class="g-field-label" for="g-temp">${esc(t('common.healthStatus'))} · ${esc(t('common.required'))}</label>
        <input id="g-temp" class="g-input" inputmode="decimal" data-bind="health.temp" data-focus="health-temp"
          value="${esc(G.health.temp)}" placeholder="36.5">
      </div>` : ''}

      <button class="g-form-row" data-act="open-change-agent">
        <span class="g-form-label">${esc(t('guardian.escort'))}</span>
        <span class="g-form-value g-form-value-strong">${todayAgent ? avatar(todayAgent, 'g-avatar-xs') : ''}${esc(escortValue)}</span>
        ${chev}
      </button>

      <button class="g-form-row" data-act="open-time">
        <span class="g-form-label">${esc(t(pickup ? 'guardian.pickupTimeLabel' : 'guardian.arrivalTimeLabel'))}</span>
        <span class="g-form-value g-form-value-strong">${esc(pickup ? pickupTime : arrivalTime)}</span>
        ${chev}
      </button>

      <button class="g-form-row g-form-row-last" data-act="toggle-note">
        <span class="g-form-label">${esc(t('guardian.teacherNoteLabel'))}</span>
        <span class="g-form-value ${G.teacherNote ? 'g-form-value-strong' : 'g-form-placeholder'}">${esc(G.teacherNote || t('common.none'))}</span>
        ${chev}
      </button>
      ${G.noteOpen ? `<div class="g-expand-panel">
        <textarea class="g-input g-textarea" rows="3" data-bind="teacherNote" data-focus="teacher-note"
          placeholder="${esc(t('common.noteFromGuardian'))}">${esc(G.teacherNote)}</textarea>
        <button class="g-btn g-btn-ghost g-btn-block" data-act="submit-note">${esc(t('common.sendMessage'))}</button>
      </div>` : ''}
    </section>
    <button class="g-cta" data-act="submit-health" ${!pickup && !healthDone ? 'disabled' : ''}>
      ${esc(t(pickup || healthDone ? 'guardian.submitForm' : 'guardian.ctaHealth'))}
    </button>`;
  }

  // ---------- history (S045) ----------
  function avgTime(list, key) {
    const vals = list.map((h) => {
      const m = String(h[key] || '').match(/^(\d{1,2}):(\d{2})/);
      return m ? +m[1] * 60 + +m[2] : null;
    }).filter((v) => v != null);
    if (!vals.length) return '--:--';
    const avg = Math.round(vals.reduce((a, b) => a + b, 0) / vals.length);
    return `${String(Math.floor(avg / 60)).padStart(2, '0')}:${String(avg % 60).padStart(2, '0')}`;
  }

  function historyHTML() {
    if (G.histId) {
      const rec = history.find((h) => String(h.id) === String(G.histId));
      if (rec) return historyDetailHTML(rec);
      G.histId = null;
    }
    if (G.histMonth === undefined && history[0]) G.histMonth = String(history[0].date || '').slice(0, 7);
    let list = history;
    if (G.histMode === 'week' && history.length) {
      const max = new Date(history[0].date);
      list = history.filter((h) => (max - new Date(h.date)) / 86400000 < 7);
    }
    if (G.histMonth) list = list.filter((h) => String(h.date || '').startsWith(G.histMonth));
    const attended = list.filter((h) => h.status !== 'absence');
    const absent = list.filter((h) => h.status === 'absence');
    const feeTotal = list.reduce((s, h) => s + Number(h.extendedFee || 0), 0);
    const months = [...new Set(history.map((h) => String(h.date || '').slice(0, 7)).filter(Boolean))].sort().slice(-6);
    const anchorMonth = G.histMonth
      ? +G.histMonth.slice(5, 7)
      : (history[0] ? +String(history[0].date).slice(5, 7) : new Date().getMonth() + 1);
    const anchorYear = G.histMonth
      ? +G.histMonth.slice(0, 4)
      : (history[0] ? +String(history[0].date).slice(0, 4) : new Date().getFullYear());
    const weekdayLong = t('guardian.weekdayLong').split(',');
    return `
    <div class="g-hist-head">
      <div class="g-hist-month-title">${esc(t('guardian.yearMonth', { year: anchorYear, month: anchorMonth }))}</div>
      <div class="g-seg-small">
        <button class="${G.histMode === 'month' ? 'g-seg-small-on' : ''}" data-act="hist-mode" data-v="month">${esc(t('common.month'))}</button>
        <button class="${G.histMode === 'week' ? 'g-seg-small-on' : ''}" data-act="hist-mode" data-v="week">${esc(t('common.week'))}</button>
      </div>
    </div>
    ${months.length > 1 ? `<div class="g-month-chips">
      ${months.map((m) => `<button class="g-month-chip ${G.histMonth === m ? 'g-month-chip-on' : ''}" data-act="hist-month" data-v="${m}">${esc(t('guardian.monthOnly', { month: +m.slice(5, 7) }))}</button>`).join('')}
    </div>` : ''}
    <div class="g-summary-title">${esc(t('guardian.attendanceSummary'))}</div>
    <section class="g-card g-summary-card">
      <div class="g-hero-row">
        <span class="g-house-box"><img class="g-house" src="${ASSET}house.png" alt=""></span>
        <span class="g-hero-texts">
          <span class="g-status-label">${esc(t('guardian.monthAttendance', { month: anchorMonth }))}</span>
          <span class="g-hero">${esc(t('guardian.attendedDays', { count: attended.length }))}</span>
        </span>
      </div>
      <div class="g-summary-rows">
        <div class="g-summary-row"><span>${esc(t('guardian.arrivalTab'))}</span><strong>${esc(t('guardian.average', { time: avgTime(attended, 'arrivalTime') }))}</strong></div>
        <div class="g-summary-row"><span>${esc(t('guardian.pickupTab'))}</span><strong>${esc(t('guardian.average', { time: avgTime(attended, 'pickupTime') }))}</strong></div>
        <div class="g-summary-row"><span>${esc(t('common.absence'))}</span><strong>${esc(t('guardian.absentDays', { count: absent.length }))}</strong></div>
        <div class="g-summary-row g-summary-row-last"><span>${esc(t('common.extendedFee'))}</span><strong>${esc(feeLabel(feeTotal))}</strong></div>
      </div>
    </section>
    <div class="g-section-title">${esc(t('guardian.record'))}</div>
    <section class="g-card g-list-card g-record-list">
      ${list.length ? list.map((h, hi) => {
        const d = parseISO(h.date);
        const isAbsent = h.status === 'absence';
        return `<button class="g-record-row" data-act="open-history" data-id="${esc(h.id)}">
          <span class="g-record-date"><strong>${d ? d.getDate() : esc(dateLabel(h.date))}</strong>
            <span>${d ? esc(weekdayLong[d.getDay()] || '') : ''}</span></span>
          <span class="g-grow g-left">
            ${isAbsent
              ? `<span class="g-record-absent">${esc(t('common.absence'))}${h.reason ? ` · ${esc(h.reason)}` : ''}</span>`
              : `<span class="g-record-times"><strong>${esc(t('guardian.arrivalTab'))} ${esc(h.arrivalTime || '--:--')}</strong>
                   <strong>${esc(t('guardian.pickupTab'))} ${esc(h.pickupTime || '--:--')}</strong></span>
                 <span class="g-muted g-block">${esc(h.agentName || '')}${h.relation ? ` · ${esc(h.relation)}` : ''}</span>`}
          </span>
          ${h.agentName && list[hi + 1] && h.agentName !== list[hi + 1].agentName && !isAbsent
            ? `<span class="g-badge g-badge-gray">${esc(t('guardian.agentChanged'))}</span>` : ''}
          ${h.extendedFee ? `<span class="g-record-fee"><span class="g-muted">${esc(t('common.extendedFee'))}</span><strong>+${esc(feeLabel(h.extendedFee))}</strong></span>` : ''}
          ${chev}
        </button>`;
      }).join('') : `<div class="g-empty">${esc(t('common.none'))}</div>`}
    </section>`;
  }

  function historyDetailHTML(rec) {
    const tabs = [['record', 'common.tabRecord'], ['health', 'common.tabHealth'], ['message', 'common.tabMessage'], ['fee', 'common.tabFee']];
    const d = parseISO(rec.date);
    const weekdayLong = t('guardian.weekdayLong').split(',');
    const toMin = (s) => {
      const m = String(s || '').match(/^(\d{1,2}):(\d{2})/);
      return m ? +m[1] * 60 + +m[2] : null;
    };
    const stay = toMin(rec.arrivalTime) != null && toMin(rec.pickupTime) != null
      ? Math.max(0, toMin(rec.pickupTime) - toMin(rec.arrivalTime)) : null;
    let body = '';
    if (G.histTab === 'record') {
      body = `<div class="g-timeline">
        ${[[t('guardian.arrivalTab'), rec.arrivalTime], [t('guardian.pickupTab'), rec.pickupTime], [t('common.handoverTime'), rec.handoverTime]]
          .map(([label, time]) => `<div class="g-tl-row g-tl-done"><span class="g-tl-dot"></span>
            <span class="g-tl-time">${esc(time || '--:--')}</span><span class="g-tl-label">${esc(label)}</span></div>`).join('')}
      </div>
      <div class="g-form-row g-form-row-static"><span class="g-form-label">${esc(t('common.agent'))}</span>
        <span class="g-form-value g-form-value-strong">${esc(rec.agentName || '')} ${esc(rec.relation || '')}</span></div>
      <div class="g-form-row g-form-row-static g-form-row-last"><span class="g-form-label">${esc(t('common.child'))}</span>
        <span class="g-form-value g-form-value-strong">${esc(rec.childName || childName)}</span></div>`;
    } else if (G.histTab === 'health') {
      const h = rec.health;
      body = h ? (typeof h === 'string'
        ? `<div class="g-inline-notice">${esc(h)}</div>`
        : Object.entries(h).map(([k, v]) => `<div class="g-form-row g-form-row-static"><span class="g-form-label">${esc(k)}</span><span class="g-form-value g-form-value-strong">${esc(v)}</span></div>`).join(''))
        : `<div class="g-empty">${esc(t('common.healthNone'))}</div>`;
      body = `<div class="g-card-title">${esc(t('common.healthStatus'))}</div>` + body;
    } else if (G.histTab === 'message') {
      body = rec.message
        ? `<div class="g-msg-box"><div class="g-muted">${esc(t('common.teacherMessage'))}</div><p>${esc(rec.message)}</p></div>`
        : `<div class="g-empty">${esc(t('common.none'))}</div>`;
    } else {
      body = `<div class="g-fee-head"><img class="g-report-img" src="${ASSET}report.png" alt="">
          <div><div class="g-muted">${esc(t('common.extendedFee'))}</div>
          <div class="g-hero">${esc(feeLabel(rec.extendedFee))}</div></div></div>
        <div class="g-form-row g-form-row-static g-form-row-last"><span class="g-form-label">${esc(t('guardian.pickupTimeLabel'))}</span>
          <span class="g-form-value g-form-value-strong">${esc(rec.pickupTime || '--:--')}</span></div>`;
    }
    return `
    <button class="g-back-btn" data-act="back-history">‹ ${esc(t('common.back'))}</button>
    <section class="g-card">
      <div class="g-detail-date">${d ? esc(mdLabel(d)) + ' ' + esc(weekdayLong[d.getDay()] || '') : esc(dateLabel(rec.date))}
        <span class="g-badge ${rec.status === 'absence' ? 'g-badge-red' : 'g-badge-green'}">${esc(t(rec.status === 'absence' ? 'common.absence' : 'common.attendance'))}</span>
      </div>
      ${stay != null ? `<div class="g-hero g-stay-hero">${esc(t('guardian.stayed', {
        name: childGiven, hours: Math.floor(stay / 60), mins: stay % 60,
      }))}</div>` : ''}
      <div class="g-stay-times">
        <div><span class="g-muted">${esc(t('guardian.arrivalTab'))}</span><strong>${esc(rec.arrivalTime || '--:--')}</strong></div>
        <div><span class="g-muted">${esc(t('guardian.pickupTab'))}</span><strong>${esc(rec.pickupTime || '--:--')}</strong></div>
      </div>
      <div class="g-detail-tabs">
        ${tabs.map(([k, label]) => `<button class="${G.histTab === k ? 'g-card-tab-on' : ''}" data-act="hist-tab" data-v="${k}">${esc(t(label))}</button>`).join('')}
      </div>
      <div class="g-detail-body">${body}</div>
    </section>`;
  }

  // ---------- agents (S055 / S063) ----------
  function agentsHTML() {
    if (G.agentId) {
      const a = agentById(G.agentId);
      if (a) return agentDetailHTML(a);
      G.agentId = null;
    }
    const verified = agents.filter(agentVerified).length;
    const unverified = agents.length - verified;
    return `
    <section class="g-card g-agent-summary">
      <div class="g-agent-stat"><strong>${agents.length}</strong><span class="g-muted">${esc(t('guardian.registeredAgents'))}</span></div>
      <div class="g-agent-stat"><strong>${verified}</strong><span class="g-muted">${esc(t('common.verified'))}</span></div>
      <div class="g-agent-stat"><strong>${unverified}</strong><span class="g-muted">${esc(t('guardian.beforeAuth'))}</span></div>
    </section>
    ${unverified > 0 ? `<div class="g-unverified-banner">${esc(t('guardian.unverifiedBanner'))}</div>` : ''}
    <div class="g-section-title">${esc(t('common.agentList'))}</div>
    <section class="g-card g-list-card g-agent-list">
      ${agents.length ? agents.map((a) => `
        <button class="g-agent-row" data-act="open-agent" data-id="${esc(a.id)}">
          ${avatar(a, 'g-avatar-md')}
          <span class="g-grow g-left">
            <span class="g-agent-relation">${esc(a.relation || '')}</span>
            <span class="g-agent-name">${esc(a.name || '')}${a.furigana ? ` <span class="g-muted">(${esc(a.furigana)})</span>` : ''}</span>
          </span>
          ${agentFirstVisit(a) ? `<span class="g-badge g-badge-gray">${esc(t('common.firstVisit'))}</span>` : ''}
          ${agentVerified(a) ? '' : `<span class="g-unverified-text">${esc(t('common.unverified'))}</span>`}
          ${chev}
        </button>`).join('') : `<div class="g-empty">${esc(t('common.none'))}</div>`}
    </section>
    <button class="g-add-agent" data-act="start-register">
      <span class="g-add-plus" aria-hidden="true">+</span><span>${esc(t('guardian.addAgent'))}</span>
    </button>`;
  }

  function agentDetailHTML(a) {
    const labels = {
      name: 'guardian.labelName', furigana: 'guardian.labelFurigana', relation: 'common.relation',
      phone: 'guardian.labelPhone', birthDate: 'common.birthDate', occupation: 'common.occupation',
    };
    const display = (f) => (f.key === 'phone' ? (a.phone || a.phoneMasked || '') : (a[f.key] || ''));
    return `
    <div class="g-detail-top">
      <button class="g-back-btn" data-act="back-agents">‹ ${esc(t('common.back'))}</button>
      <button class="g-icon-btn" data-act="open-kebab" aria-label="menu">⋮</button>
    </div>
    <section class="g-card g-agent-detail-head">
      ${avatar(a, 'g-avatar-xl')}
      <div class="g-grow">
        <div class="g-agent-detail-name">${esc(a.name || '')}</div>
        <div class="g-muted">${esc(a.furigana || '')} · ${esc(a.relation || '')}</div>
        <div class="g-identity ${agentVerified(a) ? 'g-identity-done' : 'g-identity-pending'}">
          ${esc(t(agentVerified(a) ? 'guardian.identityDone' : 'guardian.identityPending'))}
        </div>
      </div>
    </section>
    ${!agentVerified(a) ? `<div class="g-unverified-banner g-left">
      <strong>${esc(t('common.firstVisit'))}</strong>
      <div>${esc(t('common.bringCard'))}</div><div>${esc(t('common.phoneAuthGuide'))}</div>
    </div>` : ''}
    <div class="g-section-title">${esc(t('guardian.info'))}</div>
    <section class="g-card g-list-card">
      ${FIELDS.map((f) => `
        <button class="g-info-row" data-act="edit-field" data-v="${f.key}">
          <span class="g-info-label">${esc(t(labels[f.key]))}</span>
          <span class="g-grow g-left g-info-value">${esc(display(f))}</span>
          <span class="g-muted">${esc(t('common.edit'))}</span>${chev}
        </button>`).join('')}
    </section>`;
  }

  // ---------- wizard (S078 / S100) ----------
  function wizardHTML() {
    const w = G.wizard;
    const total = FIELDS.length + 7; // steps 0..12
    const progress = `<div class="g-progress"><div style="width:${Math.min(100, ((w.step + 1) / total) * 100)}%"></div></div>
      <div class="g-muted g-step-text">${esc(t('common.step', { current: w.step + 1, step: w.step + 1, total, count: w.step + 1 }))}</div>`;
    const backBtn = `<button class="g-back-btn" data-act="wiz-back">‹ ${esc(t('common.back'))}</button>`;
    const summary = FIELDS.filter((f) => w.data[f.key]).map((f) =>
      `<button class="g-chip" data-act="wiz-jump" data-v="${FIELDS.indexOf(f) + 1}">${esc(t(f.label))}: ${esc(w.data[f.key])}</button>`).join('');
    const questions = {
      name: ['guardian.qName', 'guardian.hintName'],
      furigana: ['guardian.qFurigana', 'guardian.hintFurigana'],
      relation: ['guardian.qRelation', 'guardian.hintRelation'],
      phone: ['guardian.qPhone', 'guardian.hintPhone'],
      birthDate: ['guardian.qBirth', 'guardian.hintBirth'],
      occupation: ['guardian.qOccupation', 'guardian.hintOccupation'],
    };
    const infoRows = (tappable) => FIELDS.map((f, i) => tappable
      ? `<button class="g-info-row" data-act="wiz-jump" data-v="${i + 1}">
           <span class="g-info-label">${esc(t(f.label))}</span>
           <span class="g-grow g-left g-info-value">${esc(w.data[f.key] || '')}</span>${chev}</button>`
      : `<div class="g-info-row g-info-row-static">
           <span class="g-info-label">${esc(t(f.label))}</span>
           <span class="g-grow g-left g-info-value">${esc(w.data[f.key] || '')}</span></div>`).join('');
    let body = '';
    if (w.step === 0) {
      const flow = [
        [ASSET + 'report.png', 'guardian.wizBasic', 'guardian.wizBasicSub'],
        [ASSET + 'child.png', 'common.photoRegister', 'guardian.wizPhotoSub'],
        [ASSET + 'qr-phone.png', 'guardian.wizQr', 'guardian.wizQrSub'],
        [ASSET + 'phone-beep.png', 'guardian.wizAgentPhoto', 'guardian.wizPhotoOk'],
      ];
      body = `
        <div class="g-wiz-hero">
          <img class="g-wiz-frog" src="${ASSET}frog.png" alt="">
          <div>
            <div class="g-wiz-title">${esc(t('guardian.wizTitle'))}</div>
            <p class="g-muted">${esc(t('guardian.wizSub'))}</p>
          </div>
        </div>
        <div class="g-section-title">${esc(t('guardian.wizPrepare'))}</div>
        <section class="g-card g-list-card">
          ${flow.map(([img, title, sub]) => `<div class="g-flow-row">
            <img class="g-flow-img" src="${img}" alt="">
            <span class="g-grow g-left"><strong>${esc(t(title))}</strong>
            <span class="g-muted g-block">${esc(t(sub))}</span></span>
          </div>`).join('')}
          <div class="g-flow-row g-flow-row-last">
            <span class="g-flow-check" aria-hidden="true">✓</span>
            <span class="g-grow g-left"><strong>${esc(t('guardian.wizConsentTitle'))}</strong>
            <span class="g-muted g-block">${esc(t('guardian.wizConsentSub'))}</span></span>
          </div>
        </section>
        <label class="g-consent"><input type="checkbox" data-bind-check="wizard.consent" ${w.consent ? 'checked' : ''}>
          <span>${esc(t('common.consent'))}</span></label>
        ${w.error ? `<div class="g-error">${esc(w.error)}</div>` : ''}
        <button class="g-cta" data-act="wiz-start">${esc(t('guardian.start'))}</button>
        <button class="g-btn g-btn-ghost g-btn-block" data-act="wiz-exit">${esc(t('common.cancel'))}</button>`;
    } else if (w.step >= 1 && w.step <= FIELDS.length) {
      const f = FIELDS[w.step - 1];
      const [q, hint] = questions[f.key];
      body = `
        <div class="g-wiz-title">${esc(t(q))}</div>
        <p class="g-muted">${esc(t(hint))}</p>
        ${summary ? `<div class="g-chip-row g-summary-chips">${summary}</div>` : ''}
        <section class="g-card">
          <label class="g-field-label" for="g-wiz-input">${esc(t(f.label))} <span class="g-required-text">${esc(t('common.required'))}</span></label>
          <input id="g-wiz-input" class="g-input g-wiz-input" type="${f.type}" data-bind="wizard.data.${f.key}" data-focus="wiz-${f.key}"
            value="${esc(w.data[f.key] || '')}" autocomplete="off">
          ${w.errors[f.key] ? `<div class="g-error">${esc(t(f.error))}</div>` : ''}
        </section>
        <button class="g-cta" data-act="wiz-next">${esc(t('common.next'))}</button>`;
    } else if (w.step === 7) {
      body = `
        <div class="g-wiz-title">${esc(t('guardian.allFilledQ'))}</div>
        <p class="g-muted">${esc(t('guardian.tapToFix'))}</p>
        <section class="g-card g-list-card">${infoRows(true)}</section>
        <button class="g-cta" data-act="wiz-to-photo">${esc(t('common.photoRegister'))}</button>`;
    } else if (w.step === 8) {
      body = `
        <div class="g-wiz-title">${esc(t('common.photoRegister'))}</div>
        <p class="g-muted">${esc(t('common.photoGuide'))}</p>
        <div class="g-photo-grid">
          <button class="g-photo-sample" data-act="wiz-photo" data-v="good">
            <img class="g-photo-img" src="${ASSET}child.png" alt="">
            <span>${esc(t('common.photo'))} 1</span><span class="g-muted">${esc(t('common.photoChoose'))}</span>
          </button>
          <button class="g-photo-sample" data-act="wiz-photo" data-v="bad">
            <span class="g-photo-bad-wrap"><img class="g-photo-img g-photo-bad" src="${ASSET}child.png" alt="">
            <span class="g-photo-cover"></span></span>
            <span>${esc(t('common.photo'))} 2</span><span class="g-muted">${esc(t('common.photoChoose'))}</span>
          </button>
        </div>
        ${w.error ? `<div class="g-error">${esc(w.error)}</div>` : ''}`;
    } else if (w.step === 9) {
      body = `<section class="g-card g-center g-verify-card">
        <img class="g-verify-frog" src="${ASSET}frog.png" alt="">
        <div class="g-spinner" aria-hidden="true"></div>
        <div class="g-wiz-title">${esc(t('common.verifying'))}</div>
        <p class="g-muted">${esc(t('common.verifyPhoto'))}</p>
      </section>`;
    } else if (w.step === 10 && w.photoResult === 'fail') {
      body = `
        <div class="g-photo-result">
          <span class="g-photo-bad-wrap g-photo-result-wrap"><img class="g-photo-img g-photo-bad" src="${ASSET}child.png" alt="">
          <span class="g-photo-cover"></span></span>
        </div>
        <div class="g-wiz-title g-center">${esc(t('guardian.faceHidden'))}</div>
        <p class="g-muted g-center">${esc(t('guardian.faceHiddenSub'))}</p>
        ${w.error ? `<div class="g-error g-center">${esc(w.error)}</div>` : ''}
        <button class="g-cta" data-act="wiz-photo-retry">${esc(t('guardian.reselect'))}</button>`;
    } else if (w.step === 10) {
      body = `
        <div class="g-photo-result"><img class="g-photo-result-img" src="${ASSET}child.png" alt=""></div>
        <div class="g-wiz-title g-center">${esc(t('guardian.faceClear'))}</div>
        <p class="g-muted g-center">${esc(t('guardian.faceClearSub'))}</p>
        <button class="g-cta" data-act="wiz-photo-use">${esc(t('guardian.usePhotoRegister'))}</button>
        <button class="g-btn g-btn-ghost g-btn-block" data-act="wiz-photo-retry">${esc(t('guardian.chooseAnother'))}</button>`;
    } else if (w.step === 11) {
      body = `
        <div class="g-wiz-title">${esc(t('guardian.finalQ'))}</div>
        <p class="g-muted">${esc(t('guardian.tapToFixFinal'))}</p>
        <section class="g-card g-agent-detail-head">
          <img class="g-avatar g-avatar-img g-avatar-xl" src="${ASSET}child.png" alt="">
          <div class="g-grow">
            <div class="g-agent-detail-name">${esc(w.data.name || '')}</div>
            <div class="g-muted">${esc(w.data.furigana || '')} · ${esc(w.data.relation || '')}</div>
          </div>
          <span class="g-badge g-badge-gray">${esc(t('guardian.pendingRegister'))}</span>
        </section>
        <div class="g-section-title">${esc(t('guardian.info'))}</div>
        <section class="g-card g-list-card">${infoRows(true)}</section>
        ${w.error ? `<div class="g-error">${esc(w.error)}</div>` : ''}
        <button class="g-cta" data-act="wiz-register" ${G.busy ? 'disabled' : ''}>${esc(t('common.register'))}</button>`;
    } else if (w.step === 12) {
      body = `
        <div class="g-center"><img class="g-done-frog" src="${ASSET}frog.png" alt=""></div>
        <div class="g-wiz-title g-center">${esc(t('guardian.doneTitle2'))}</div>
        <p class="g-muted g-center">${esc(t('guardian.doneSub'))}</p>
        <section class="g-card g-list-card">
          <div class="g-flow-row">
            <img class="g-flow-img" src="${ASSET}qr-phone.png" alt="">
            <span class="g-grow g-left"><strong>${esc(t('guardian.doneCard'))}</strong>
            <span class="g-muted g-block">${esc(t('guardian.doneCardSub'))}</span></span>
          </div>
          <div class="g-flow-row g-flow-row-last">
            <img class="g-flow-img" src="${ASSET}phone-beep.png" alt="">
            <span class="g-grow g-left"><strong>${esc(t('guardian.donePhone'))}</strong>
            <span class="g-muted g-block">${esc(t('guardian.donePhoneSub'))}</span></span>
          </div>
        </section>
        <button class="g-cta" data-act="wiz-designate">${esc(t('guardian.designateToday'))}</button>
        <button class="g-btn g-btn-ghost g-btn-block" data-act="wiz-done">${esc(t('guardian.confirmedDone'))}</button>`;
    }
    return `${w.step > 0 && w.step < 12 ? backBtn : ''}${progress}<div class="g-wiz-stack">${body}</div>`;
  }

  // ---------- sheets / overlays ----------
  function sheetHTML() {
    if (!G.sheet) return '';
    let inner = '';
    if (G.sheet === 'changeAgent') {
      inner = `<div class="g-sheet-title">${esc(t('common.changeTodayAgent'))}</div>
        <p class="g-muted">${esc(t('guardian.todayPickup'))} ${esc(pickupTime)} · ${esc(t('common.select'))}</p>
        <div class="g-sheet-list">
        ${agents.map((a) => `<button class="g-agent-row g-sheet-agent ${String(G.selectedAgentId) === String(a.id) ? 'g-selected' : ''}"
            data-act="pick-agent" data-id="${esc(a.id)}">
            ${avatar(a, 'g-avatar-md')}
            <span class="g-grow g-left">
              <span class="g-agent-relation">${esc(a.relation || '')}</span>
              <span class="g-agent-name">${esc(a.name || '')}${a.furigana ? ` <span class="g-muted">(${esc(a.furigana)})</span>` : ''}</span>
            </span>
            ${String(assignment.agentId) === String(a.id) ? `<span class="g-badge g-badge-gray">${esc(t('common.currentAgent'))}</span>` : ''}
            ${badge(a)}
            <span class="g-radio">${String(G.selectedAgentId) === String(a.id) ? '●' : '○'}</span>
          </button>`).join('') || `<div class="g-empty">${esc(t('common.none'))}</div>`}
        </div>
        <button class="g-add-agent" data-act="sheet-add-agent">＋ ${esc(t('guardian.addAgent'))}</button>
        ${G.error ? `<div class="g-error">${esc(G.error)}</div>` : ''}
        <button class="g-cta" data-act="confirm-change" ${G.busy || !G.selectedAgentId ? 'disabled' : ''}>${esc(t('common.confirmChange'))}</button>
        <button class="g-btn g-btn-ghost g-btn-block" data-act="close-sheet">${esc(t('common.cancel'))}</button>`;
    } else if (G.sheet === 'changeTime') {
      inner = `<div class="g-sheet-title">${esc(t(G.seg === 'pickup' ? 'guardian.changePickupTime' : 'guardian.changeArrivalTime'))}</div>
        <p class="g-muted">${esc(t(G.seg === 'pickup' ? 'guardian.pickupTimeLabel' : 'guardian.arrivalTimeLabel'))}: ${esc(G.seg === 'pickup' ? pickupTime : arrivalTime)}</p>
        <label class="g-field-label" for="g-new-time">${esc(t('common.pickupDay'))}</label>
        <input id="g-new-time" class="g-input" type="time" data-bind="newTime" data-focus="new-time" value="${esc(G.newTime || (pickupTime.includes(':') ? pickupTime : ''))}">
        <label class="g-field-label" for="g-time-reason">${esc(t('common.reason'))}</label>
        <input id="g-time-reason" class="g-input" data-bind="reason" data-focus="time-reason" value="${esc(G.reason)}" placeholder="${esc(t('common.reasonPlaceholder'))}">
        <button class="g-cta" data-act="confirm-time">${esc(t('common.confirmChange'))}</button>
        <button class="g-btn g-btn-ghost g-btn-block" data-act="close-sheet">${esc(t('common.cancel'))}</button>`;
    } else if (G.sheet === 'sendMessage') {
      inner = `<div class="g-sheet-title">${esc(t('guardian.tellTeacher'))}</div>
        <label class="g-field-label" for="g-msg">${esc(t('guardian.teacherNoteLabel'))}</label>
        <textarea id="g-msg" class="g-input g-textarea" rows="4" data-bind="messageDraft" data-focus="msg-draft">${esc(G.messageDraft)}</textarea>
        <button class="g-cta" data-act="confirm-message">${esc(t('common.sendMessage'))}</button>
        <button class="g-btn g-btn-ghost g-btn-block" data-act="close-sheet">${esc(t('common.cancel'))}</button>`;
    } else if (G.sheet === 'editField') {
      const f = FIELDS.find((x) => x.key === G.editField) || FIELDS[0];
      inner = `<div class="g-sheet-title">${esc(t('common.editField'))} · ${esc(t(f.label))}</div>
        <label class="g-field-label" for="g-edit">${esc(t(f.label))} <span class="g-required-text">${esc(t('common.required'))}</span></label>
        <input id="g-edit" class="g-input" type="${f.type}" data-bind="editValue" data-focus="edit-value" value="${esc(G.editValue)}">
        ${G.editError ? `<div class="g-error">${esc(G.editError)}</div>` : ''}
        <button class="g-cta" data-act="confirm-edit" ${G.busy ? 'disabled' : ''}>${esc(t('common.apply'))}</button>
        <button class="g-btn g-btn-ghost g-btn-block" data-act="close-sheet">${esc(t('common.cancel'))}</button>`;
    } else if (G.sheet === 'kebab') {
      inner = `<div class="g-sheet-title">${esc(t('common.agentDetail'))}</div>
        <button class="g-btn g-btn-ghost g-btn-block" data-act="kebab-edit">${esc(t('common.editInfo'))}</button>
        <button class="g-btn g-btn-ghost g-btn-block" data-act="kebab-qr">${esc(t('common.kebabQr'))}</button>
        <button class="g-btn g-btn-danger g-btn-block" data-act="kebab-delete">${esc(t('common.kebabDelete'))}</button>
        <button class="g-btn g-btn-ghost g-btn-block" data-act="close-sheet">${esc(t('common.close'))}</button>`;
    }
    return `<div class="g-backdrop" data-act="backdrop">
      <div class="g-sheet" role="dialog" aria-modal="true"><div class="g-sheet-grab"></div>${inner}</div></div>`;
  }

  const content = G.wizard ? wizardHTML()
    : G.tab === 'home' ? homeHTML()
    : G.tab === 'schedule' ? scheduleHTML()
    : G.tab === 'history' ? historyHTML()
    : agentsHTML();

  // Preserve focus + scroll across snapshot re-renders.
  const focusEl = root.querySelector && root.querySelector(':focus');
  const focusId = focusEl && focusEl.dataset ? focusEl.dataset.focus : null;
  const selStart = focusEl && typeof focusEl.selectionStart === 'number' ? focusEl.selectionStart : null;
  const scrollEl = root.querySelector && root.querySelector('.g-scroll');
  const scrollKey = screenName() + '|' + G.tab;
  const scrollTop = scrollEl && G.scrollKey === scrollKey ? scrollEl.scrollTop : 0;
  G.scrollKey = scrollKey;

  const tabIcon = (k) => {
    const paths = {
      home: '<path d="M3 10.5 12 3l9 7.5"/><path d="M5 9.5V21h14V9.5"/><path d="M9.5 21v-6h5v6"/>',
      history: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/><path d="m9 16 2 2 4-4"/>',
      schedule: '<path d="M7 4v13M7 17l-3-3M7 17l3-3"/><path d="M17 20V7M17 7l-3 3M17 7l3 3"/>',
      agents: '<circle cx="9" cy="8" r="3.5"/><path d="M3 20c0-3.3 2.7-5.5 6-5.5s6 2.2 6 5.5"/><path d="M16 5.2a3.5 3.5 0 0 1 0 5.9M18.5 14.9c1.7.8 2.5 2.4 2.5 5.1"/>',
    };
    return `<svg class="g-tab-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths[k]}</svg>`;
  };

  root.innerHTML = `
  <style>${GUARDIAN_CSS}</style>
  <div class="phone g-phone">
    ${headerHTML()}
    <main class="g-scroll"><div class="g-stack">${content}</div></main>
    ${G.toast ? `<div class="g-toast" role="status">${esc(G.toast)}</div>` : ''}
    ${sheetHTML()}
    ${G.wizard || G.agentId || G.histId ? '' : `<nav class="g-tabbar">
      ${[['home', 'common.home'], ['history', 'common.history'], ['schedule', 'common.schedule'], ['agents', 'common.agents']]
        .map(([k, label]) => `<button class="g-tab ${G.tab === k && !G.wizard ? 'g-tab-on' : ''}" data-act="tab" data-v="${k}">
          ${tabIcon(k)}<span>${esc(t(label))}</span></button>`).join('')}
    </nav>`}
  </div>`;
  ctx.bindLangToggle(root);
  const newScroll = root.querySelector('.g-scroll');
  if (newScroll && scrollTop) newScroll.scrollTop = scrollTop;
  if (focusId) {
    const el = root.querySelector(`[data-focus="${focusId}"]`);
    if (el) {
      el.focus({ preventScroll: true });
      if (selStart != null && el.setSelectionRange) { try { el.setSelectionRange(selStart, selStart); } catch (e) { /* date/time inputs */ } }
    }
  }
  view(screenName());

  // ---------- events ----------
  root.querySelectorAll('[data-bind]').forEach((el) => {
    el.addEventListener('input', () => {
      const path = el.dataset.bind.split('.');
      let obj = G;
      for (let i = 0; i < path.length - 1; i++) obj = obj[path[i]];
      obj[path[path.length - 1]] = el.value;
      if (path[0] === 'wizard' && G.wizard) delete G.wizard.errors[path[path.length - 1]];
      if (el.dataset.bind === 'reason') G.reasonError = false;
      if (el.dataset.bind === 'editValue') G.editError = '';
      // CTA label/enabled state depends on the temperature (required input).
      if (el.dataset.bind === 'health.temp') ctx.rerender();
    });
  });
  root.querySelectorAll('[data-bind-check]').forEach((el) => {
    el.addEventListener('change', () => {
      if (el.dataset.bindCheck === 'wizard.consent' && G.wizard) { G.wizard.consent = el.checked; G.wizard.error = ''; }
    });
  });

  async function doAction(type, payload) {
    G.busy = true;
    try {
      const r = await ctx.action(type, payload);
      G.busy = false;
      return r;
    } catch (e) {
      G.busy = false;
      throw e;
    }
  }
  const errText = (e) => (e && (e.message || e.code)) || t('common.errorGeneric');

  root.querySelectorAll('[data-act]').forEach((el) => {
    el.addEventListener('click', async (ev) => {
      const act = el.dataset.act;
      const v = el.dataset.v;
      const id = el.dataset.id;
      if (act === 'backdrop' && ev.target !== el) return;
      switch (act) {
        case 'tab':
          G.tab = v; G.wizard = null; G.sheet = null; G.error = '';
          if (v !== 'agents') G.agentId = null;
          if (v !== 'history') G.histId = null;
          ctx.rerender(); break;
        case 'home-tab': G.homeTab = v; ctx.rerender(); break;
        case 'seg': G.seg = v; ctx.rerender(); break;
        case 'attendance':
          G.attendance = v; view('guardian_attendance_' + v); ctx.rerender(); break;
        case 'cal-toggle': G.calOpen = !G.calOpen; ctx.rerender(); break;
        case 'cal-prev': case 'cal-next': {
          const anchor = parseISO(G.selDate) || new Date();
          anchor.setMonth(anchor.getMonth() + (act === 'cal-next' ? 1 : -1));
          G.selDate = isoOf(anchor); ctx.rerender(); break;
        }
        case 'cal-day': G.selDate = v; ctx.rerender(); break;
        case 'toggle-health': G.healthOpen = !G.healthOpen; ctx.rerender(); break;
        case 'toggle-note': G.noteOpen = !G.noteOpen; ctx.rerender(); break;
        case 'bell':
          if (msgRec) { G.tab = 'history'; G.histId = msgRec.id; G.histTab = 'message'; }
          else toast(t('common.none'));
          ctx.rerender(); break;
        case 'profile': case 'child-switch':
          toast(`${childName}${child.className ? ' · ' + child.className : ''}`); ctx.rerender(); break;
        case 'go-change-agent':
          G.tab = 'schedule'; G.seg = G.homeTab;
          G.selectedAgentId = assignment.agentId || (agents[0] && agents[0].id);
          G.sheet = null; G.error = ''; ctx.rerender(); break;
        case 'sheet-add-agent':
          G.sheet = null;
          G.wizard = { step: 0, data: { ...WIZARD_DEFAULTS }, errors: {}, consent: false, error: '', photoChoice: null, photoResult: null };
          ctx.rerender(); break;
        case 'open-change-agent':
          G.selectedAgentId = assignment.agentId || (agents[0] && agents[0].id);
          G.sheet = 'changeAgent'; G.error = ''; ctx.rerender(); break;
        case 'pick-agent': G.selectedAgentId = id; ctx.rerender(); break;
        case 'confirm-change': {
          try {
            await doAction('change_assignment', { agentId: G.selectedAgentId, reason: G.reason.trim() });
            G.sheet = null; G.reason = ''; toast(t('common.changeDone'));
          } catch (e) { G.error = errText(e); }
          ctx.rerender(); break;
        }
        case 'open-time': G.sheet = 'changeTime'; ctx.rerender(); break;
        case 'confirm-time':
          view('guardian_time_change');
          if (G.newTime) G.localTimes[G.seg] = G.newTime;
          G.sheet = null; G.reason = ''; G.newTime = ''; toast(t('common.changeDone')); ctx.rerender(); break;
        case 'open-message': G.sheet = 'sendMessage'; ctx.rerender(); break;
        case 'confirm-message':
          view('guardian_send_message');
          G.sheet = null; G.messageDraft = ''; toast(t('common.sentToTeacher')); ctx.rerender(); break;
        case 'close-sheet': case 'backdrop': G.sheet = null; G.error = ''; ctx.rerender(); break;
        case 'health-chip':
          if (v === 'none') G.health = { ...G.health, none: true, fever: false, cough: false, appetite: false, sleep: false };
          else { G.health[v] = !G.health[v]; if (G.health[v]) G.health.none = false; }
          ctx.rerender(); break;
        case 'submit-health':
          view('guardian_health_input'); G.healthOpen = false; toast(t('common.submit')); ctx.rerender(); break;
        case 'submit-note':
          view('guardian_teacher_note'); G.teacherNote = ''; G.noteOpen = false; toast(t('common.sentToTeacher')); ctx.rerender(); break;
        case 'toggle-notice':
          G.noticeId = String(G.noticeId) === String(id) ? null : id; ctx.rerender(); break;
        case 'open-msg':
          G.tab = 'history'; G.histId = id; G.histTab = 'message'; ctx.rerender(); break;
        case 'hist-mode': G.histMode = v; ctx.rerender(); break;
        case 'hist-month': G.histMonth = G.histMonth === v ? '' : v; ctx.rerender(); break;
        case 'open-history': G.histId = id; G.histTab = 'record'; ctx.rerender(); break;
        case 'back-history': G.histId = null; ctx.rerender(); break;
        case 'hist-tab': G.histTab = v; ctx.rerender(); break;
        case 'open-agent': G.agentId = id; ctx.rerender(); break;
        case 'back-agents': G.agentId = null; ctx.rerender(); break;
        case 'open-kebab': G.sheet = 'kebab'; ctx.rerender(); break;
        case 'kebab-edit':
          G.sheet = null; toast(t('common.editField')); ctx.rerender(); break;
        case 'kebab-qr':
          view('guardian_agent_qr_reissue'); G.sheet = null; toast(t('common.notAvailable')); ctx.rerender(); break;
        case 'kebab-delete':
          view('guardian_agent_delete'); G.sheet = null; toast(t('common.notAvailable')); ctx.rerender(); break;
        case 'edit-field': {
          const a = agentById(G.agentId);
          G.editField = v; G.editValue = a ? String(a[v] || '') : ''; G.editError = '';
          G.sheet = 'editField'; ctx.rerender(); break;
        }
        case 'confirm-edit': {
          const f = FIELDS.find((x) => x.key === G.editField);
          if (!validateField(G.editField, G.editValue)) { G.editError = t(f.error); ctx.rerender(); break; }
          try {
            await doAction('edit_agent', { agentId: G.agentId, field: G.editField, value: G.editValue.trim() });
            G.sheet = null; toast(t('common.save'));
          } catch (e) { G.editError = errText(e); }
          ctx.rerender(); break;
        }
        case 'start-register':
          G.wizard = { step: 0, data: { ...WIZARD_DEFAULTS }, errors: {}, consent: false, error: '', photoChoice: null, photoResult: null };
          ctx.rerender(); break;
        case 'wiz-exit': G.wizard = null; G.tab = 'agents'; ctx.rerender(); break;
        case 'wiz-start':
          if (!G.wizard.consent) { G.wizard.error = t('common.consentCheck'); }
          else { G.wizard.error = ''; G.wizard.step = 1; }
          ctx.rerender(); break;
        case 'wiz-back': {
          const w = G.wizard;
          if (w.step <= 0) { G.wizard = null; G.tab = 'agents'; }
          else if (w.step === 9) w.step = 8;
          else if (w.step === 10) w.step = 8;
          else w.step -= 1;
          w.error = ''; ctx.rerender(); break;
        }
        case 'wiz-jump': G.wizard.step = Number(v); G.wizard.error = ''; ctx.rerender(); break;
        case 'wiz-next': {
          const w = G.wizard;
          const f = FIELDS[w.step - 1];
          if (!validateField(f.key, w.data[f.key])) { w.errors[f.key] = true; }
          else { delete w.errors[f.key]; w.step += 1; }
          ctx.rerender(); break;
        }
        case 'wiz-to-photo': {
          const w = G.wizard;
          const bad = FIELDS.find((f) => !validateField(f.key, w.data[f.key]));
          if (bad) { w.errors[bad.key] = true; w.step = FIELDS.indexOf(bad) + 1; }
          else w.step = 8;
          ctx.rerender(); break;
        }
        case 'wiz-photo': {
          const w = G.wizard;
          w.photoChoice = v; w.error = ''; w.step = 9; ctx.rerender();
          if (verifyTimer) clearTimeout(verifyTimer);
          verifyTimer = setTimeout(async () => {
            if (!G.wizard || G.wizard.step !== 9 || !root.isConnected) return;
            if (v === 'bad') {
              // Server must reject a failed photo (422); then show re-select.
              try {
                await ctx.action('register_agent', { ...w.data, photoResult: 'fail' });
                w.step = 12; // unexpectedly accepted: stay truthful
              } catch (e) {
                w.photoResult = 'fail'; w.step = 10; w.error = errText(e);
              }
            } else {
              w.photoResult = 'success'; w.step = 10;
            }
            if (lastCtx) lastCtx.rerender();
          }, 1100);
          break;
        }
        case 'wiz-photo-retry':
          G.wizard.step = 8; G.wizard.photoChoice = null; G.wizard.photoResult = null; G.wizard.error = '';
          ctx.rerender(); break;
        case 'wiz-photo-use': G.wizard.step = 11; G.wizard.error = ''; ctx.rerender(); break;
        case 'wiz-register': {
          const w = G.wizard;
          try {
            await doAction('register_agent', { ...w.data, photoResult: 'success' });
            w.step = 12; w.error = '';
          } catch (e) { w.error = errText(e); }
          ctx.rerender(); break;
        }
        case 'wiz-done':
          G.wizard = null; G.tab = 'agents'; G.agentId = null; ctx.rerender(); break;
        case 'wiz-designate': {
          // Overall flow: registration complete -> designate today's pickup.
          const newest = agents[agents.length - 1];
          G.wizard = null; G.tab = 'schedule'; G.seg = 'pickup'; G.agentId = null;
          G.selectedAgentId = newest ? newest.id : G.selectedAgentId;
          G.sheet = 'changeAgent'; G.error = ''; ctx.rerender(); break;
        }
        default: break;
      }
    });
  });
}

const GUARDIAN_CSS = `
/* Figma-measured (docs/figma-geometry.md): 402x874 stage, header 60 fixed,
   body scroll only, tabbar 83 fixed. Status bar / home indicator omitted. */
.g-phone{position:relative;display:flex;flex-direction:column;width:min(402px,100vw);height:min(874px,100dvh);min-height:0;overflow:hidden;margin:0 auto;background:#F2F4F6;color:#191F28;font-family:var(--bujikaeru-font-family);line-height:1.5;overscroll-behavior:none}
.g-phone button{font:inherit;cursor:pointer;background:none;border:0;color:inherit;padding:0}
.g-phone button:focus-visible,.g-phone input:focus-visible,.g-phone textarea:focus-visible{outline:2px solid #12B886;outline-offset:1px}
.g-grow{flex:1;min-width:0}.g-left{text-align:left}.g-block{display:block}.g-center{text-align:center}
.g-muted{color:#6B7684;font-size:14px}
.g-chev{color:#B0B8C1;font-size:20px;line-height:1;flex:none}
.g-empty{padding:28px 16px;text-align:center;color:#8B95A1;font-size:14px}
.g-error{color:#E35C57;font-size:12px;font-weight:700;margin-top:8px}
.g-stack{display:flex;flex-direction:column}
.g-scroll{flex:1;min-height:0;overflow-y:auto;overflow-x:hidden;overscroll-behavior:contain;-webkit-overflow-scrolling:touch;scrollbar-width:none}
.g-scroll::-webkit-scrollbar{display:none}
.g-card{background:#fff;border-radius:16px;padding:20px;margin:0 20px}
.g-list-card{padding:4px 20px}
.g-card-title{font-size:16px;font-weight:700}
.g-section-title{font-size:16px;font-weight:700;margin:20px 20px 12px}
.g-hero{font-size:20px;font-weight:700;line-height:1.5;color:#191F28}
.g-hero-time{color:inherit}
.g-hero-form .g-hero-time{color:#12B886}
.g-badge{display:inline-flex;align-items:center;padding:3px 8px;border-radius:6px;font-size:12px;font-weight:500;white-space:nowrap;flex:none}
.g-badge-green{background:#EFF8F5;color:#12B886;font-weight:700}
.g-badge-red{background:#F2F4F6;color:#E35C57;font-weight:700}
.g-badge-gray{background:#D1D6DB;color:#4E5968}
.g-avatar{display:inline-flex;align-items:center;justify-content:center;width:40px;height:40px;border-radius:50%;background:#EFF8F5;color:#12B886;font-weight:700;flex:none;box-sizing:border-box}
.g-avatar-img{object-fit:cover;object-position:top center}
.g-avatar-xs{width:24px;height:24px;font-size:11px}
.g-avatar-md{width:49px;height:49px}
.g-avatar-xl{width:72px;height:72px;font-size:26px}
/* header 60 */
.g-phone .g-header-white{background:#fff}
.g-header{display:flex;align-items:center;justify-content:space-between;gap:8px;height:60px;padding:0 20px;flex:none;background:#F2F4F6}
.g-header-title{font-size:16px;font-weight:700}
.g-header-right{display:flex;align-items:center;gap:12px}
.g-child-switch{display:flex;align-items:center;gap:2px;font-size:16px;font-weight:700;height:24px}
.g-switch-chev{font-size:16px;line-height:1;color:#B0B8C1;transform:rotate(-90deg)}
.g-icon-btn{position:relative;display:inline-flex;align-items:center;justify-content:center;width:30px;height:30px;font-size:22px}
.g-icon-btn svg{width:20px;height:20px}
.g-bell-dot{position:absolute;top:3px;right:3px;width:6px;height:6px;border-radius:50%;background:#DD0707}
.g-profile-btn{width:30px;height:30px;border-radius:50%;overflow:hidden;flex:none;padding:0}
.g-profile-btn img{width:100%;height:100%;object-fit:cover;object-position:top center;display:block}
.g-att-seg{display:flex;background:#E5E8EB;border-radius:6px;padding:4px;width:130px;height:40px;box-sizing:border-box}
.g-att-seg button{flex:1;border-radius:6px;font-size:14px;font-weight:500;color:#6B7684}
.g-att-seg button.g-att-on{background:#fff;color:#191F28}
.g-phone .lang-toggle{padding:2px;gap:2px}
.g-phone .lang-toggle-btn{padding:3px 8px;font-size:11px}
/* home S032/S033 */
.g-mascot-row{position:relative;z-index:2;height:122px;margin:0 20px}
.g-frog{position:absolute;left:14px;bottom:0;width:99px;height:101px;object-fit:contain}
.g-bubble{position:absolute;left:108px;top:0;width:229px;min-height:69px;box-sizing:border-box;padding:13px 21px;border-radius:20px;background:#FEF7DF;color:#523A23;font-size:14px;font-weight:700;line-height:1.5}
.g-bubble::before{content:'';position:absolute;left:-5px;bottom:14px;width:14px;height:14px;background:#FEF7DF;transform:rotate(45deg);border-radius:3px}
.g-home-card{margin-top:-29px;padding:0 20px}
.g-card-tabs{display:flex;height:44px}
.g-card-tabs button,.g-detail-tabs button{width:48px;height:44px;padding:0;font-size:16px;font-weight:500;color:#6B7684;border-bottom:2px solid transparent;text-align:center;flex:none}
.g-detail-tabs button{width:auto;padding:0 8px}
.g-card-tabs button.g-card-tab-on,.g-detail-tabs button.g-card-tab-on{color:#333D4B;font-weight:700;border-bottom-color:#12B886}
.g-hero-row{display:flex;align-items:center;gap:4px;margin-top:20px}
.g-house-box{width:58px;height:58px;flex:none;display:flex;align-items:center;justify-content:center}
.g-house{width:48px;height:48px;object-fit:contain}
.g-hero-texts{display:flex;flex-direction:column;gap:4px;min-width:0}
.g-status-label{font-size:12px;font-weight:500;color:#6B7684;line-height:1.5}
.g-timeline{margin-top:12px;display:flex;flex-direction:column;gap:14px}
.g-tl-row{position:relative;display:flex;align-items:center;gap:6px;height:21px;padding-left:24px}
.g-tl-row::before{content:'';position:absolute;left:7px;top:17px;height:21px;width:1px;background:#E5E8EB}
.g-tl-row:last-child::before{display:none}
.g-tl-dot{position:absolute;left:4px;top:7px;width:8px;height:8px;border-radius:50%;background:#B7F3DC}
.g-tl-time{width:38px;flex:none;font-size:14px;font-weight:500;color:#9EA7B1;text-align:center}
.g-tl-label{font-size:14px;font-weight:500;color:#191F28;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.g-tl-actor{color:#191F28}
.g-inline-notice{background:#EFF8F5;border-radius:8px;padding:12px;font-size:14px;margin-top:12px}
.g-msg-banner{display:flex;align-items:center;justify-content:space-between;gap:10px;width:100%;height:44px;margin-top:12px;padding:0 12px;box-sizing:border-box;border-radius:8px;background:#EFF8F5;font-size:14px;font-weight:500;color:#6B7684;text-align:left}
.g-msg-count{color:#12B886;font-weight:700}
.g-split-actions{display:flex;align-items:center;height:60px;margin:20px -20px 0;border-top:1px solid #F2F4F6}
.g-split-actions button{flex:1;height:60px;font-size:14px;font-weight:700;color:#6B7684}
.g-split-divider{width:1px;height:40px;background:#F2F4F6;flex:none}
.g-notice-section{margin-top:12px;padding:20px}
.g-notice-head{font-size:12px;font-weight:500;color:#6B7684;margin-bottom:12px}
.g-notice-card{display:flex;flex-direction:column;width:100%;text-align:left;padding:0}
.g-notice-img{width:100%;height:152px;object-fit:cover;object-position:top center;border-radius:10px;display:block}
.g-notice-text{display:flex;flex-direction:column;gap:4px;margin-top:16px;min-width:0}
.g-notice-text strong{font-size:14px;font-weight:500;color:#191F28;display:flex;align-items:center;gap:4px}
.g-notice-dot{width:6px;height:6px;border-radius:50%;background:#DD0707;flex:none}
.g-notice-body{font-size:12px;line-height:1.5;color:#8B95A1;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.g-notice-divider{height:1px;background:#F2F4F6;margin:12px 0}
.g-notice-more{align-self:center;font-size:16px;font-weight:500;color:#6B7684;height:24px}
.g-notice-row{display:flex;gap:10px;align-items:center;width:100%;text-align:left;padding:14px 0;border-top:1px solid #F2F4F6;font-size:14px}
/* schedule S001/S007: white full-bleed sections */
.g-cal-card{margin:0;border-radius:0;padding:24px 20px 8px}
.g-cal-head{display:flex;align-items:center;justify-content:center;gap:4px;height:24px}
.g-cal-month{width:100px;text-align:center;font-size:14px;font-weight:700}
.g-cal-nav{width:24px;height:24px;font-size:20px;color:#B0B8C1;line-height:1}
.g-cal-weekdays{display:grid;grid-template-columns:repeat(7,1fr);text-align:center;font-size:14px;font-weight:500;color:#9EA7B1;margin:12px 0 8px;height:21px}
.g-cal-grid{display:grid;grid-template-columns:repeat(7,1fr)}
.g-cal-cell{position:relative;display:flex;flex-direction:column;align-items:center;justify-content:flex-start;height:48px;padding-top:8px}
.g-cal-num{font-size:16px;font-weight:500;line-height:1.5;color:#8B95A1;position:relative;z-index:1}
.g-cal-out .g-cal-num{color:#D1D6DB}
.g-cal-frog{position:absolute;top:2px;width:32px;height:32px;object-fit:contain}
.g-cal-selected .g-cal-num{color:#fff;font-weight:500}
.g-cal-dot{width:6px;height:6px;border-radius:50%;margin-top:2px}
.g-dot-1{background:#5788E3}.g-dot-2{background:#E35C57}.g-dot-3{background:#E3A957}.g-dot-none{background:transparent}
.g-cal-legend{display:flex;justify-content:center;flex-wrap:wrap;gap:16px;margin:6px 0 2px;font-size:12px;font-weight:500;color:#8B95A1}
.g-legend-item{display:inline-flex;align-items:center;gap:8px}
.g-legend-dot{width:6px;height:6px;border-radius:50%;display:inline-block}
.g-cal-toggle{width:100%;height:24px;font-size:20px;line-height:1;color:#B0B8C1}
.g-chev-down,.g-chev-up{display:inline-block}
.g-chev-up{transform:rotate(180deg)}
.g-divider-band{height:12px;background:#F2F4F6}
.g-form-card{margin:0;border-radius:0;padding:0 20px 24px}
.g-form-sub{font-size:12px;font-weight:500;color:#6B7684;margin-top:20px}
.g-hero-form{margin-top:4px}
.g-form-row{display:flex;align-items:center;gap:10px;width:100%;height:24px;margin-top:20px;text-align:left}
.g-form-label{display:inline-flex;align-items:center;gap:6px;font-size:14px;font-weight:500;color:#8B95A1;flex:none}
.g-required-badge{font-size:12px;font-weight:700;color:#E35C57}
.g-required-text{color:#E35C57}
.g-form-value{margin-left:auto;display:inline-flex;align-items:center;gap:6px;font-size:14px;font-weight:500;color:#8B95A1;text-align:right}
.g-form-value-strong{font-weight:700;color:#191F28}
.g-form-placeholder{color:#8B95A1}
.g-expand-panel{padding:14px 0 0}
.g-chip-row{display:flex;flex-wrap:wrap;gap:8px}
.g-chip{padding:7px 14px;border:1px solid #E5E8EB;border-radius:999px;background:#fff;font-size:14px}
.g-chip-on{background:#12B886;border-color:#12B886;color:#fff;font-weight:700}
.g-field-label{display:block;font-size:12px;font-weight:700;color:#B0B8C1;margin:16px 0 4px}
.g-input{width:100%;min-height:50px;padding:10px;border:0;border-bottom:2px solid #D1D6DB;border-radius:0;background:#fff;color:#191F28;font:inherit;box-sizing:border-box}
.g-textarea{resize:vertical;border:1px solid #E5E8EB;border-radius:8px}
.g-cta{width:calc(100% - 40px);height:52px;margin:16px 20px 0;border-radius:12px;background:#12B886;color:#F2F4F6;font-size:16px;font-weight:700;flex:none}
.g-wiz-stack .g-cta{width:100%;margin:16px 0 0}
.g-cta:disabled{background:#E5E8EB;color:#8B95A1;cursor:not-allowed}
.g-btn{display:inline-flex;align-items:center;justify-content:center;min-height:48px;padding:0 16px;border-radius:12px;font-weight:500}
.g-btn-block{display:flex;width:100%}
.g-btn-ghost{color:#8B95A1;font-weight:700}
.g-btn-danger{background:#E35C57;color:#fff}
/* history S045 */
.g-hist-head{display:flex;align-items:center;justify-content:space-between;gap:10px;background:#fff;padding:24px 20px 0}
.g-hist-month-title{font-size:14px;font-weight:700}
.g-seg-small{display:flex;background:#E5E8EB;border-radius:6px;padding:4px}
.g-seg-small button{padding:4px 14px;border-radius:6px;font-size:14px;font-weight:500;color:#6B7684}
.g-seg-small button.g-seg-small-on{background:#fff;color:#191F28}
.g-month-chips{display:flex;gap:24px;background:#fff;padding:16px 20px 8px;overflow-x:auto;scrollbar-width:none}
.g-month-chip{flex:none;width:40px;height:40px;border-radius:50%;color:#8B95A1;font-size:14px;font-weight:500;position:relative}
.g-month-chip-on{background:#12B886;color:#fff}
.g-summary-title{font-size:16px;font-weight:700;color:#8B95A1;margin:20px 20px 0}
.g-summary-card{margin-top:20px;padding:20px;background:#fff}
.g-record-list,.g-agent-list{margin:0;border-radius:0;padding:8px 20px 20px}
.g-summary-card .g-hero-row{margin-top:0}
.g-summary-rows{margin-top:12px;display:flex;flex-direction:column;gap:20px}
.g-summary-row{display:flex;align-items:center;justify-content:space-between;height:24px;font-size:14px}
.g-summary-row span{color:#8B95A1;font-weight:500}
.g-summary-row strong{font-weight:700;color:#191F28}
.g-record-row{display:flex;align-items:center;gap:20px;width:100%;min-height:51px;padding:8px 0;text-align:left}
.g-record-date{width:36px;flex:none;display:flex;flex-direction:column;gap:4px;text-align:center}
.g-record-date strong{font-size:16px;line-height:1.5}
.g-record-date span{font-size:12px;font-weight:500;color:#8B95A1}
.g-record-times{display:flex;flex-wrap:wrap;gap:4px 8px}
.g-record-times strong{font-size:14px}
.g-record-absent{font-size:14px;font-weight:700;color:#191F28}
.g-record-fee{display:flex;flex-direction:column;align-items:flex-end;flex:none;gap:2px}
.g-record-fee .g-muted{font-size:12px;color:#8B95A1}
.g-record-fee strong{font-size:14px;color:#E35C57}
.g-back-btn{align-self:flex-start;font-size:14px;font-weight:700;color:#4E5968;padding:12px 20px 0}
.g-detail-date{display:flex;align-items:center;gap:10px;font-size:16px;font-weight:700}
.g-stay-hero{margin:14px 0 10px}
.g-stay-times{display:flex;gap:32px}
.g-stay-times>div{display:flex;flex-direction:column}
.g-stay-times strong{font-size:20px}
.g-detail-tabs{display:flex;height:44px;border-bottom:1px solid #F2F4F6;margin-top:16px;overflow-x:auto}
.g-detail-body{padding-top:12px}
.g-msg-box{background:#EFF8F5;border-radius:12px;padding:16px}
.g-msg-box p{margin:6px 0 0;font-size:14px}
.g-fee-head{display:flex;align-items:center;gap:16px;margin-bottom:8px}
.g-report-img{width:64px;height:auto}
/* agents S055 */
.g-agent-summary{display:flex;margin:0;border-radius:0;padding:24px 20px}
.g-agent-stat{flex:1;display:flex;flex-direction:column;gap:4px;text-align:center}
.g-agent-stat+.g-agent-stat{border-left:1px solid #F2F4F6}
.g-agent-stat .g-muted{font-size:12px;font-weight:500;color:#6B7684}
.g-agent-stat strong{font-size:16px;line-height:1.5}
.g-unverified-banner{background:#EFF8F5;border-radius:8px;padding:14px 16px;margin:12px 20px 0;font-size:14px;font-weight:700;color:#333D4B}
.g-agent-row{display:flex;align-items:center;gap:12px;width:100%;min-height:49px;padding:8px 0;text-align:left}
.g-agent-relation{display:block;font-size:16px;font-weight:500;color:#191F28}
.g-agent-name{display:block;font-size:14px;font-weight:500;color:#6B7684}
.g-unverified-text{font-size:12px;font-weight:500;color:#4E5968;background:#D1D6DB;border-radius:6px;padding:4px 8px;flex:none}
.g-add-agent{display:flex;align-items:center;gap:12px;width:calc(100% - 40px);margin:16px 20px 24px;font-size:16px;font-weight:500;color:#6B7684;text-align:left}
.g-add-plus{width:49px;height:49px;border-radius:50%;background:#F2F4F6;display:inline-flex;align-items:center;justify-content:center;font-size:24px;color:#4E5968;flex:none}
.g-detail-top{display:flex;align-items:center;justify-content:space-between;padding-right:20px}
.g-agent-detail-head{display:flex;align-items:center;gap:14px;margin-top:12px}
.g-agent-detail-name{font-size:20px;font-weight:700}
.g-identity{margin-top:6px;font-size:14px;font-weight:700}
.g-identity-done{color:#12B886}.g-identity-pending{color:#E35C57}
.g-info-row{display:flex;align-items:center;gap:12px;width:100%;min-height:52px;padding:12px 0;border-bottom:1px solid #F2F4F6;text-align:left}
.g-info-row:last-child{border-bottom:0}
.g-info-label{width:84px;flex:none;font-size:14px;color:#8B95A1}
.g-info-value{font-size:14px;font-weight:700;color:#333D4B}
/* wizard */
.g-progress{height:4px;background:#E5E8EB;margin:0 20px}
.g-progress>div{height:100%;background:#12B886;transition:width .3s}
.g-step-text{font-size:12px;margin:6px 20px 0;color:#8B95A1}
.g-wiz-stack{padding:12px 20px 24px;display:flex;flex-direction:column}
.g-wiz-hero{display:block}
.g-wiz-frog{display:none}
.g-wiz-title{font-size:20px;font-weight:700;line-height:1.5;color:#191F28}
.g-wiz-hero p,.g-wiz-stack>p{margin:8px 0 0;font-size:16px;font-weight:500;color:#8B95A1}
.g-flow-row{display:flex;align-items:center;gap:14px;padding:14px 0}
.g-flow-img{width:48px;height:48px;object-fit:cover;object-position:top center;border-radius:12px;background:#EFF8F5;flex:none}
.g-flow-check{width:48px;height:48px;border-radius:12px;background:#EFF8F5;color:#12B886;display:flex;align-items:center;justify-content:center;font-size:22px;font-weight:800;flex:none}
.g-flow-row strong{font-size:16px;font-weight:700}
.g-consent{display:flex;gap:10px;align-items:flex-start;padding:14px;background:#EFF8F5;border-radius:12px;cursor:pointer;font-size:14px;margin-top:12px}
.g-consent input{width:22px;height:22px;flex:none;accent-color:#12B886}
.g-summary-chips{margin:12px 0}
.g-wiz-input{font-size:20px;font-weight:500;min-height:50px;padding:10px}
.g-photo-grid{display:grid;grid-template-columns:1fr 1fr;gap:12px;margin-top:16px}
.g-photo-sample{display:flex;flex-direction:column;align-items:center;gap:8px;padding:14px 10px;background:#fff;border:2px solid #F2F4F6;border-radius:16px;font-size:14px}
.g-photo-sample:active{border-color:#12B886}
.g-photo-img{width:100%;height:170px;object-fit:cover;object-position:top center;border-radius:12px;display:block}
.g-photo-bad-wrap{position:relative;display:block;width:100%}
.g-photo-bad{filter:blur(2px) brightness(.82)}
.g-photo-cover{position:absolute;left:0;right:0;top:42%;height:36%;background:rgba(25,31,40,.75);border-radius:4px}
.g-photo-result{text-align:center;margin-top:16px}
.g-photo-result-img{width:220px;height:280px;object-fit:cover;object-position:top center;border-radius:16px}
.g-photo-result-wrap{width:220px;height:280px;margin:0 auto}
.g-photo-result-wrap .g-photo-img{height:100%}
.g-verify-card{padding:32px 20px;margin:16px 0 0}
.g-verify-frog{width:96px;height:auto}
.g-spinner{width:44px;height:44px;margin:18px auto;border-radius:50%;border:5px solid #EFF8F5;border-top-color:#12B886;animation:g-spin .8s linear infinite}
@keyframes g-spin{to{transform:rotate(360deg)}}
.g-done-frog{width:110px;height:auto}
/* sheet / toast / tabbar 83 */
.g-backdrop{position:absolute;inset:0;background:rgba(25,31,40,.45);display:flex;align-items:flex-end;z-index:30}
.g-sheet{background:#fff;width:100%;max-height:88%;overflow-y:auto;overscroll-behavior:contain;border-radius:16px 16px 0 0;padding:10px 20px calc(20px + env(safe-area-inset-bottom));box-sizing:border-box;display:flex;flex-direction:column;gap:10px}
.g-sheet-grab{width:40px;height:4px;border-radius:999px;background:#E5E8EB;margin:0 auto 8px}
.g-sheet-title{font-size:18px;font-weight:700}
.g-sheet-agent{padding:12px 8px;border-radius:12px}
.g-selected{background:#EFF8F5}
.g-radio{color:#12B886;font-size:18px;flex:none}
.g-toast{position:absolute;left:20px;right:20px;bottom:96px;z-index:40;background:#191F28;color:#fff;border-radius:12px;padding:14px 16px;text-align:center;font-weight:700;box-shadow:0 8px 24px rgba(25,31,40,.25)}
.g-tabbar{display:flex;background:#fff;height:83px;padding:13px 0 calc(13px + env(safe-area-inset-bottom));box-sizing:border-box;flex:none}
.g-tab{flex:1;display:flex;flex-direction:column;align-items:center;gap:2px;font-size:12px;font-weight:500;color:#191F28;height:44px}
.g-tab-icon{width:24px;height:24px}
.g-tab-on{color:#12B886}
`;

// App shell calls module.render(root, ctx).
export const render = renderGuardian;
