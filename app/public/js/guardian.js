// Guardian (parent) app — 402x874 phone frame, original Bujikaeru design.
// Contract: renderGuardian(root, ctx). UI state lives in module scope so it
// survives snapshot re-renders and language switches. All styling is scoped
// in GUARDIAN_CSS below; semantic design tokens only (yellow mascot bubble
// is the one documented exception).
import { guardianFigHTML } from './guardian-fig.js?v=20261215b';
import { FIG_CSS } from './fig.js?v=20261215b';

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
  reasonNote: '',
  firstAfterIllness: '',
  reasonError: false,
  newTime: '',
  localTimes: {}, // IA flow: time change reflected in form (UT local)
  health: { none: true, fever: false, cough: false, appetite: false, sleep: false, temp: '' },
  teacherNote: '',
  messageDraft: '',
  histMode: 'month', // month | week | day (S036: 月で見る/週で見る/日で見る)
  histDay: null, // ISO date selected in history calendar
  histMonth: undefined, // yyyy-mm filter chip (undefined = latest month)
  histId: null,
  histTab: 'record', // record | health | message | fee
  histListTab: 'record', // record | fee (S045 tabs)
  histMonthsOpen: false, // S047 month grid expanded
  agentId: null,
  editField: null,
  editValue: '',
  editError: '',
  noticeId: null,
  toast: '',
  error: '',
  busy: false,
  wizard: null,
  healthPage: false, sheetMax: false, histModeMenu: false, editDirty: false, confirmModal: false,
  lastScreen: '',
  scrollKey: '',
};
let lastCtx = null;
let toastTimer = null;
let verifyTimer = null;

const FIELDS = [
  { key: 'name', label: 'guardian.labelName', error: 'common.nameError', type: 'text' },
  { key: 'furigana', label: 'guardian.labelFurigana', error: 'common.furiganaError', type: 'text' },
  { key: 'relation', label: 'common.relation', error: 'common.relationError', type: 'text' },
  { key: 'phone', label: 'common.phone', error: 'common.phoneError', type: 'tel' },
  { key: 'birthDate', label: 'common.birthDate', error: 'common.birthDateError', type: 'date' },
  { key: 'occupation', label: 'common.occupation', error: 'common.occupationError', type: 'text' },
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
  // Design-inspection hook (read/drive UI state from automated captures; no effect on behaviour).
  window.__ut = { state: G, rerender: () => ctx.rerender(), ctx };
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
  const chevImg = `<img class="g-chev-img" src="${ASSET}fig/chev-right.svg" alt="">`;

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
  // The originals have no toast frames, so completion toasts are not drawn (design-match rule: no added elements).
  function toast(msg) {
    return; // eslint-disable-line no-unreachable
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
        ${G.wizard.step > 0 && G.wizard.step < 12
          ? `<button class="g-wiz-back" data-act="wiz-back" aria-label="${esc(t('common.back'))}">‹</button>`
          : '<span></span>'}
        <div class="g-header-right">${ctx.langToggleHTML()}</div>
      </header>`;
    }
    // Header geometry differs per original frame: S033 (home/pickup) uses a 54px header with 14x16
    // icons; the other frames use a 60px header with the 0.8-scaled icon instance (11.2x12.8).
    const compact = G.tab === 'home' && G.homeTab === 'pickup';
    const right = G.tab === 'schedule'
      ? `<div class="g-att-seg" role="tablist">
           <button class="${G.attendance === 'attendance' ? 'g-att-on' : ''}" data-act="attendance" data-v="attendance">${esc(t('common.attendance'))}</button>
           <button class="${G.attendance === 'absence' ? 'g-att-on' : ''}" data-act="attendance" data-v="absence">${esc(t('common.absence'))}</button>
         </div>`
      : `<button class="g-icon-btn g-bell-btn" data-act="bell" aria-label="${esc(t('common.notice'))}">
           <img class="g-bell" src="${ASSET}fig/bell.svg" alt="">
           ${msgCount ? '<span class="g-bell-dot"></span>' : ''}
         </button>
         <button class="g-icon-btn g-person-btn" data-act="profile" aria-label="${esc(t('guardian.profile'))}">
           <img class="g-person" src="${ASSET}fig/person.svg" alt="">
         </button>`;
    return `<header class="g-header ${compact ? 'g-header-compact' : ''}">
      <button class="g-child-switch" data-act="child-switch">
        <span>${esc(childGiven)}</span><img class="g-switch-chev" src="${ASSET}fig/chev-down.svg" alt="">
      </button>
      ${right}
    </header>`;
  }

  // ---------- home (S032 / S033) ----------
  function homeHTML() {
    const pickup = G.homeTab === 'pickup';
    const agentLabel = todayAgent ? `${todayAgent.relation || ''}（${givenName(todayAgent)}）` : '';
    const steps = pickup
      ? [
          { label: t('guardian.tlQr'), actor: hov.verifiedAt ? agentLabel : '', at: hov.verifiedAt, done: !!hov.verifiedAt },
          { label: t('guardian.tlPrep'), actor: '', at: hov.prepStartedAt, done: !!hov.prepStartedAt },
          { label: t('guardian.tlPickup'), actor: '', at: hov.handedOverAt, done: !!hov.handedOverAt },
        ]
      : [
          // S032 original copy (verbatim).
          { label: t('guardian.tlHealth'), actor: '', at: null, done: true, fixedTime: '07:45' },
          { label: '正門でQR認証・叔母(ゆい)', actor: '', at: null, done: true, fixedTime: '09:02' },
          { label: '先生に引き渡し', actor: '', at: null, done: true, fixedTime: '09:12' },
        ];
    const hero = pickup
      ? (hov.handedOverAt
          ? `<span class="g-hero-time">${esc(timeOf(hov.handedOverAt))}</span>${esc(t('guardian.handedSuffix'))}`
          : `<span class="g-hero-time">${esc(pickupTime)}</span>${esc(t('guardian.pickupPlannedSuffix'))}`)
      : `<span class="g-hero-time g-hero-time-plain">${esc(String(arrivalTime).replace(/^0(\d):/, '$1:'))}</span>${esc(t('guardian.arrivedSuffix'))}`;
    const firstNotice = notices[0];
    const noticeTitle = (n) => (String(n.id) === 'notice-1' ? t('guardian.notice1Title') : (ko ? (n.titleKo || n.titleJa) : (n.titleJa || n.titleKo)));
    const noticeBody = (n) => (String(n.id) === 'notice-1' ? t('guardian.notice1Body') : (ko ? (n.bodyKo || n.bodyJa) : (n.bodyJa || n.bodyKo)));
    return `
    <div class="g-mascot-row">
      <img class="g-bubble-bg" src="${ASSET}fig/bubble.png" alt="">
      <div class="g-bubble">${esc(t('guardian.bubblePickup', { time: pickupTime, name: childGiven }).replace('に ', 'に\n'))}</div>
      <img class="g-frog" src="${ASSET}fig/frog.png" alt="">
    </div>
    <section class="g-card g-home-card ${pickup ? '' : 'g-home-arrival'}">
      <div class="g-card-tabs" role="tablist">
        <button class="${!pickup ? 'g-card-tab-on' : ''}" data-act="home-tab" data-v="arrival">${esc(t('guardian.arrivalTab'))}</button>
        <button class="${pickup ? 'g-card-tab-on' : ''}" data-act="home-tab" data-v="pickup">${esc(t('guardian.pickupTab'))}</button>
      </div>
      <div class="g-hero-row">
        <span class="g-house-box"><img class="g-house" src="${ASSET}fig/house.png" alt=""></span>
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
             <span>${(() => {
               const full = t('guardian.tellTeacher');
               const mark = ko ? '전하고 싶은 말' : 'お伝えしたいこと';
               const i = full.indexOf(mark);
               return i < 0 ? esc(full)
                 : `${esc(full.slice(0, i))}<strong class="g-msg-count">${esc(mark)}</strong>${esc(full.slice(i + mark.length))}`;
             })()}</span>${chevImg}
           </button>`
        : (msgCount ? `<button class="g-msg-banner" data-act="open-msg" data-id="${esc(msgRec.id)}">
             <span>${esc(t('guardian.teacherMsgPre'))}<strong class="g-msg-count">${msgCount}${esc(t('guardian.msgUnit'))}</strong>${esc(t('guardian.teacherMsgPost'))}</span>${chevImg}
           </button>` : '')}
      <div class="g-split-actions">
        <button data-act="open-time"${pickup ? '' : ' disabled'}>${esc(t(pickup ? 'guardian.changePickupTime' : 'guardian.changeArrivalTime'))}</button>
        <span class="g-split-divider"></span>
        <button data-act="go-change-agent"${pickup ? '' : ' disabled'}>${esc(t(pickup ? 'guardian.designateAgent' : 'guardian.changeAgentShort'))}</button>
      </div>
    </section>
    <section class="g-card g-notice-section">
      <div class="g-notice-head">${esc(t('guardian.noticeFromSchool'))}</div>
      ${firstNotice ? `
        <button class="g-notice-card" data-act="toggle-notice" data-id="${esc(firstNotice.id)}">
          <img class="g-notice-img" src="${ASSET}fig/${pickup ? 'notice' : 'notice-plain'}.png" alt="">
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

  // Frames S003 (体調入力済み), S004/S009 (他の日を選択), S009 (降園時間を変更) use the second calendar layout.
  function calAlt() {
    const today = assignment.date || '2026-12-04';
    const other = !!G.selDate && G.selDate !== today;
    const t0 = parseFloat(G.health.temp);
    const healthDone = Number.isFinite(t0) && t0 >= 34 && t0 <= 42.5;
    return G.seg === 'pickup' ? (other || !!(G.localTimes.pickup || G.teacherNote)) : (other || healthDone);
  }

  function calendarHTML() {
    const today = parseISO(assignment.date) || new Date();
    const anchor = parseISO(G.selDate) || today;
    const weekdays = t('guardian.weekdays').split(',');
    // Legend and day dots copied from the originals (S001/S007, verbatim per decision).
    // S001/S007 legend vs. S002–S004/S008/S009 legend (each copied from its own frame).
    const alt = calAlt();
    const legend = alt
      ? [['g-dot-2', 'パパ (健太)'], ['g-dot-1', '叔母 (あおい)'], ['g-dot-3', '叔母(ゆい)']]
      : [['g-dot-1', 'ママ (美咲)'], ['g-dot-2', 'パパ (健太)'], ['g-dot-3', '叔母(ゆい)']];
    const DOTS = { '2026-12-01': 2, '2026-12-04': 3 };
    const cell = (d, inMonth) => {
      const iso = isoOf(d);
      const selected = iso === isoOf(anchor);
      const isToday = iso === isoOf(today);
      // Number colours per S001/S002: weekends #D1D6DB, past weekdays #8B95A1, today/future weekdays #4E5968.
      const wkend = d.getDay() === 0 || d.getDay() === 6;
      const tone = selected ? '' : wkend ? 'g-cal-out' : (d < today && !isToday) ? 'g-cal-past' : 'g-cal-today';
      const dot = DOTS[iso];
      return `<button class="g-cal-cell ${tone} ${selected ? 'g-cal-selected' : ''}" data-act="cal-day" data-v="${iso}" aria-label="${iso}">
          ${selected ? `<img class="g-cal-frog" src="${ASSET}fig/frog-cal.svg" alt="">` : isToday ? `<img class="g-cal-frog" src="${ASSET}fig/frog-cal-today.svg" alt="">` : ''}
          <span class="g-cal-num">${d.getDate()}</span>
          ${dot ? `<span class="g-cal-dot g-dot-${dot}"></span>` : ''}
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
    <section class="g-cal-card ${alt ? 'g-cal-alt' : ''}">
      <div class="g-cal-head">
        <button class="g-cal-nav" data-act="cal-prev" aria-label="prev"><img src="${ASSET}fig/chev-left.svg" alt=""></button>
        <div class="g-cal-month">${esc(t('guardian.yearMonth', { year: anchor.getFullYear(), month: anchor.getMonth() + 1 }))}</div>
        <button class="g-cal-nav" data-act="cal-next" aria-label="next"><img src="${ASSET}fig/chev-right-cal.svg" alt=""></button>
      </div>
      <div class="g-cal-weekdays">${weekdays.map((w) => `<span>${esc(w)}</span>`).join('')}</div>
      <div class="g-cal-grid">${cells}</div>
      <div class="g-cal-legend">
        ${legend.map(([c, label]) => `<span class="g-legend-item"><span class="g-legend-dot ${c}"></span>${esc(label)}</span>`).join('')}
      </div>
      <button class="g-cal-toggle" data-act="cal-toggle"
        aria-label="${esc(t(G.calOpen ? 'guardian.collapseCalendar' : 'guardian.expandCalendar'))}">
        <img class="${G.calOpen ? 'g-chev-up' : ''}" src="${ASSET}fig/chev-expand.svg" alt="">
      </button>
    </section>
    <div class="g-divider-band"></div>`;
  }

  // ---------- schedule (S001 / S007) ----------
  function scheduleHTML() {
    const pickup = G.seg === 'pickup';
    const anchor = parseISO(G.selDate) || parseISO(assignment.date) || new Date();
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
    const escortChanged = !!(todayAgent && String(assignment.agentId) === String(todayAgent.id) && assignment.changed);
    const escortValue = escortChanged ? `${todayAgent.relation || ''}（${givenName(todayAgent)}）` : t('guardian.self');
    const plannedArrival = G.localTimes.arrival || '8:30';
    const pickupDirty = !!(G.localTimes.pickup || G.teacherNote);
    // S004/S009: a later day — health is entered on the morning itself; the form can be submitted.
    const futureDay = !!G.selDate && G.selDate > (assignment.date || '2026-12-04');
    const chevRow = `<img class="g-row-chev" src="${ASSET}fig/chev-right.svg" alt="">`;
    // Sub-title and the time-row label are copied verbatim from S001/S007 (both read 登園).
    return `
    ${calendarHTML()}
    <section class="g-form-card">
      <div class="g-card-tabs g-form-tabs" role="tablist">
        <button class="${!pickup ? 'g-card-tab-on' : ''}" data-act="seg" data-v="arrival">${esc(t('guardian.arrivalTab'))}</button>
        <button class="${pickup ? 'g-card-tab-on' : ''}" data-act="seg" data-v="pickup">${esc(t('guardian.pickupTab'))}</button>
      </div>
      <div class="g-form-sub">${esc(ctx.getLang() === 'ko'
        ? t('guardian.escortSub', { date: `${anchor.getMonth() + 1}월 ${anchor.getDate()}일`, kind: t(pickup ? 'guardian.pickupTab' : 'guardian.arrivalTab') })
        : `${anchor.getMonth() + 1}月${anchor.getDate()}日 登園の付き添い`)}</div>
      <div class="g-hero g-hero-form">
        <span class="g-hero-time">${esc(pickup ? pickupTime : plannedArrival)}</span><span>${esc(t(pickup ? 'common.scheduledPickup' : 'guardian.arrivalPlanned'))}</span>
      </div>
      <div class="g-form-rows">
      ${pickup ? '' : `<button class="g-form-row" data-act="toggle-health">
        <span class="g-form-label">${esc(t('guardian.todayCondition'))}</span>
        <span class="g-form-value ${conditionValue ? 'g-form-value-strong' : 'g-form-placeholder'}">${esc(conditionValue || (futureDay ? (ctx.getLang() === 'ko' ? '당일 아침에 입력해 주세요' : '当日の朝に入力してください') : t('guardian.tempOnly')))}</span>
        ${chevRow}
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
        <span class="g-form-value g-form-value-strong">${escortChanged ? avatar(todayAgent, 'g-avatar-xs') : ''}${esc(escortValue)}</span>
        ${chevRow}
      </button>
      <button class="g-form-row" data-act="open-time">
        <span class="g-form-label">${esc(t(pickup && ctx.getLang() === 'ko' ? 'guardian.pickupTimeLabel' : 'guardian.arrivalTimeLabel'))}</span>
        <span class="g-form-value g-form-value-strong">${esc(pickup ? pickupTime : plannedArrival)}</span>
        ${chevRow}
      </button>
      <button class="g-form-row" data-act="open-message">
        <span class="g-form-label">${esc(t('guardian.teacherNoteLabel'))}</span>
        <span class="g-form-value ${G.teacherNote ? 'g-form-value-strong' : 'g-form-placeholder'}">${esc(G.teacherNote || t('common.none'))}</span>
        ${chevRow}
      </button>
      ${G.noteOpen ? `<div class="g-expand-panel">
        <textarea class="g-input g-textarea" rows="3" data-bind="teacherNote" data-focus="teacher-note"
          placeholder="${esc(t('common.noteFromGuardian'))}">${esc(G.teacherNote)}</textarea>
        <button class="g-btn g-btn-ghost g-btn-block" data-act="submit-note">${esc(t('common.sendMessage'))}</button>
      </div>` : ''}
      </div>
      <button class="g-cta g-form-cta" data-act="submit-health" ${(pickup ? !(pickupDirty || futureDay) : !(healthDone || futureDay)) ? 'disabled' : ''}>
        ${esc(t(pickup || healthDone || futureDay ? 'guardian.submitForm' : 'guardian.ctaHealth'))}
      </button>
    </section>`;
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


  // History calendar (S050 weekly calendar expanded): weekday 14 Medium,
  // date 16 Medium, selected day frog 32 + white number, agent dots (IA:
  // days a proxy picked up are marked), absence red dot.
  function histCalendarHTML(anchorYear, anchorMonth) {
    const weekdays = t('guardian.weekdays').split(',');
    const legendAgents = agents.slice(0, 3);
    const selectedIso = G.histDay || (history.find((h) => String(h.date || '').startsWith(G.histMonth || '')) || {}).date || '';
    const first = new Date(anchorYear, anchorMonth - 1, 1);
    const start = new Date(first);
    start.setDate(first.getDate() - first.getDay());
    let cells = '';
    for (let i = 0; i < 42; i++) {
      const d = new Date(start);
      d.setDate(start.getDate() + i);
      if (i >= 35 && d.getMonth() !== anchorMonth - 1) break;
      const iso = isoOf(d);
      const rec = history.find((h) => h.date === iso);
      const selected = iso === selectedIso;
      let dotCls = 'g-dot-none';
      if (rec && rec.status === 'absence') dotCls = 'g-dot-absent';
      else if (rec) {
        const ai = legendAgents.findIndex((a) => a.name === rec.agentName);
        dotCls = ai >= 0 ? 'g-dot-' + (ai + 1) : 'g-dot-attended';
      }
      cells += `<button class="g-cal-cell ${d.getMonth() === anchorMonth - 1 ? '' : 'g-cal-out'} ${selected ? 'g-cal-selected' : ''}"
          data-act="hist-cal-day" data-v="${iso}" aria-label="${iso}">
          ${selected ? `<img class="g-cal-frog" src="${ASSET}frog.png" alt="">` : ''}
          <span class="g-cal-num">${d.getDate()}</span>
          <span class="g-cal-dot ${dotCls}"></span>
        </button>`;
    }
    return `
    <section class="g-card g-cal-card g-hist-cal">
      <div class="g-cal-weekdays">${weekdays.map((w) => `<span>${esc(w)}</span>`).join('')}</div>
      <div class="g-cal-grid">${cells}</div>
      <div class="g-cal-legend">
        ${legendAgents.map((a, i) => `<span class="g-legend-item"><span class="g-legend-dot g-dot-${i + 1}"></span>${esc(a.relation || '')}（${esc(givenName(a))}）</span>`).join('')}
        <span class="g-legend-item"><span class="g-legend-dot g-dot-absent"></span>${esc(t('common.absence'))}</span>
      </div>
    </section>`;
  }

  // Day view (日で見る): S051 record detail composition for one day.
  function histDayHTML() {
    const rec = history.find((h) => h.date === G.histDay) || history[0];
    if (!rec) return `<section class="g-card"><div class="g-empty">${esc(t('common.none'))}</div></section>`;
    if (!G.histDay) G.histDay = rec.date;
    return historyDetailHTML(rec, true);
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
    const anchorMonth = G.histMonth
      ? +G.histMonth.slice(5, 7)
      : (history[0] ? +String(history[0].date).slice(5, 7) : new Date().getMonth() + 1);
    const anchorYear = G.histMonth
      ? +G.histMonth.slice(0, 4)
      : (history[0] ? +String(history[0].date).slice(0, 4) : new Date().getFullYear());
    const weekdayLong = t('guardian.weekdayLong').split(',');
    // S045: month cells 7月..12月 (collapsed) / S047: 1月..12月 (expanded),
    // selected month on the frog. No day calendar in month view.
    const monthCells = G.histMonthsOpen
      ? Array.from({ length: 12 }, (_, i) => `${anchorYear}-${String(i + 1).padStart(2, '0')}`)
      : Array.from({ length: 6 }, (_, i) => {
          const d = new Date(anchorYear, anchorMonth - 6 + i, 1);
          return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
        });
    const shownList = G.histListTab === 'fee' ? list.filter((h) => Number(h.extendedFee || 0) > 0) : list;
    return `
    <section class="g-hist-top">
      <div class="g-hist-head">
        <button class="g-hist-month-title" data-act="hist-months-toggle">${esc(t('guardian.yearMonth', { year: anchorYear, month: anchorMonth }))}<span class="g-hist-chev">⌄</span></button>
        <button class="g-hist-year" data-act="hist-months-toggle">${esc(ko ? '연' : '年')}<span class="g-hist-chev">⌄</span></button>
      </div>
      <div class="g-month-chips">
        ${monthCells.map((m) => `<button class="g-month-chip ${G.histMonth === m ? 'g-month-chip-on' : ''}" data-act="hist-month" data-v="${m}">
          ${G.histMonth === m ? `<img class="g-month-frog" src="${ASSET}frog.png" alt="">` : ''}
          <span>${esc(t('guardian.monthOnly', { month: +m.slice(5, 7) }))}</span></button>`).join('')}
      </div>
      <button class="g-cal-toggle" data-act="hist-months-toggle"
        aria-label="${esc(t(G.histMonthsOpen ? 'guardian.collapseCalendar' : 'guardian.expandCalendar'))}">
        <span class="${G.histMonthsOpen ? 'g-chev-up' : 'g-chev-down'}">⌄</span>
      </button>
      <div class="g-seg-small g-hist-mode">
        <button class="${G.histMode === 'month' ? 'g-seg-small-on' : ''}" data-act="hist-mode" data-v="month">${esc(t('common.month'))}</button>
        <button class="${G.histMode === 'week' ? 'g-seg-small-on' : ''}" data-act="hist-mode" data-v="week">${esc(t('common.week'))}</button>
        <button class="${G.histMode === 'day' ? 'g-seg-small-on' : ''}" data-act="hist-mode" data-v="day">${esc(t('common.day'))}</button>
      </div>
    </section>
    <div class="g-divider-band"></div>
    ${G.histMode === 'week' ? histCalendarHTML(anchorYear, anchorMonth) : ''}
    ${G.histMode === 'day' ? histDayHTML() : `
    <section class="g-summary-section">
      <div class="g-summary-panel">
        <div class="g-summary-title">${esc(t('guardian.attendanceSummary'))}</div>
        <div class="g-hero-row">
          <span class="g-house-box"><img class="g-house" src="${ASSET}fig/house.png" alt=""></span>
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
      </div>
      <div class="g-card-tabs g-hist-tabs" role="tablist">
        <button class="${G.histListTab === 'record' ? 'g-card-tab-on' : ''}" data-act="hist-list-tab" data-v="record">${esc(t('guardian.record'))}</button>
        <button class="g-hist-tab-wide ${G.histListTab === 'fee' ? 'g-card-tab-on' : ''}" data-act="hist-list-tab" data-v="fee">${esc(t('common.extendedFee'))}</button>
      </div>
    </section>
    <section class="g-card g-list-card g-record-list">
      ${shownList.length ? shownList.map((h) => {
        const d = parseISO(h.date);
        const isAbsent = h.status === 'absence';
        return `<button class="g-record-row" data-act="open-history" data-id="${esc(h.id)}">
          <span class="g-record-date"><strong>${d ? d.getDate() : esc(dateLabel(h.date))}</strong>
            <span>${d ? esc(weekdayLong[d.getDay()] || '') : ''}</span></span>
          <span class="g-grow g-left">
            ${isAbsent
              ? `<span class="g-record-absent">${esc(t('common.absence'))}${h.reason ? ` ${esc(h.reason)}` : ''}</span>`
              : `<span class="g-record-times"><strong>${esc(t('guardian.arrivalTab'))} ${esc(h.arrivalTime || '--:--')}</strong>
                   <strong>${esc(t('guardian.pickupTab'))} ${esc(h.pickupTime || '--:--')}</strong></span>`}
          </span>
          ${h.extendedFee ? `<span class="g-record-fee"><strong>+${esc(feeLabel(h.extendedFee))}</strong><span class="g-muted">${esc(t('common.extendedFee'))}</span></span>` : ''}
          ${chev}
        </button>`;
      }).join('') : `<div class="g-empty">${esc(t('common.none'))}</div>`}
    </section>`}`;
  }

  function historyDetailHTML(rec, embedded = false) {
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
    ${embedded ? '' : `<button class="g-back-btn" data-act="back-history">‹ ${esc(t('common.back'))}</button>`}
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
    <section class="g-card g-list-card g-agent-list">
      <div class="g-agent-list-title">${esc(t('common.agentList'))}</div>
      ${agents.length ? agents.map((a) => `
        <button class="g-agent-row" data-act="open-agent" data-id="${esc(a.id)}">
          ${avatar(a, 'g-avatar-md')}
          <span class="g-grow g-left">
            <span class="g-agent-relation">${esc(a.relation || '')}</span>
            <span class="g-agent-name">${esc(a.name || '')}${a.furigana ? ` <span class="g-muted">(${esc(a.furigana)})</span>` : ''}</span>
          </span>
          ${agentVerified(a) ? '' : `<span class="g-unverified-text">${esc(t('common.unverified'))}</span>`}
          ${chev}
        </button>`).join('') : `<div class="g-empty">${esc(t('common.none'))}</div>`}
      <button class="g-add-agent" data-act="start-register">
        <span class="g-add-plus" aria-hidden="true">+</span><span>${esc(t('guardian.addAgent'))}</span>
      </button>
    </section>`;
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
    const birthDisp = (v, style) => {
      const m = String(v || '').match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
      if (!m) return v || '';
      if (style === 'slash') return `${m[1]}/${m[2].padStart(2, '0')}/${m[3].padStart(2, '0')}`;
      return ko ? `${m[1]}년 ${+m[2]}월 ${+m[3]}일` : `${m[1]}年${+m[2]}月${+m[3]}日`;
    };
    const questions = {
      name: ['guardian.qName', 'guardian.hintName'],
      furigana: ['guardian.qFurigana', 'guardian.hintFurigana'],
      relation: ['guardian.qRelation', 'guardian.hintRelation'],
      phone: ['guardian.qPhone', 'guardian.hintPhone'],
      birthDate: ['guardian.qBirth', 'guardian.hintBirth'],
      occupation: ['guardian.qOccupation', 'guardian.hintOccupation'],
    };
    const infoRows = (variant) => FIELDS.map((f, i) => {
      const label = variant === 'final' && f.key === 'phone' ? 'guardian.labelPhone' : f.label;
      const value = f.key === 'birthDate' ? birthDisp(w.data[f.key], variant === 'stacked' ? 'slash' : 'long') : (w.data[f.key] || '');
      return variant === 'stacked'
        ? `<button class="g-wiz-info-row" data-act="wiz-jump" data-v="${i + 1}">
             <span class="g-wiz-info-label">${esc(t(label))}</span>
             <span class="g-wiz-info-value">${esc(value)}</span></button>`
        : `<button class="g-info-row" data-act="wiz-jump" data-v="${i + 1}">
             <span class="g-info-label">${esc(t(label))}</span>
             <span class="g-grow g-left g-info-value">${esc(value)}</span>${chev}</button>`;
    }).join('');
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
        <div class="g-wiz-prepare">${esc(t('guardian.wizPrepare'))}</div>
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
        <div class="g-wiz-field">
          <label class="g-field-label" for="g-wiz-input">${esc(t(f.label))}</label>
          <input id="g-wiz-input" class="g-input g-wiz-input" type="${f.type}" data-bind="wizard.data.${f.key}" data-focus="wiz-${f.key}"
            value="${esc(w.data[f.key] || '')}" autocomplete="off">
          ${w.errors[f.key] ? `<div class="g-error">${esc(t(f.error))}</div>` : ''}
        </div>
        <button class="g-cta" data-act="wiz-next">${esc(t('common.next'))}</button>`;
    } else if (w.step === 7) {
      body = `
        <div class="g-wiz-title">${esc(t('guardian.allFilledQ'))}</div>
        <p class="g-muted">${esc(t('guardian.tapToFix'))}</p>
        <section class="g-wiz-info-list">${infoRows('stacked')}</section>
        <button class="g-cta" data-act="wiz-to-photo">${esc(t('guardian.start'))}</button>`;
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
        <div class="g-photo-result"><img class="g-photo-result-img" src="${ASSET}child.png" alt="">
          <span class="g-photo-check" aria-hidden="true">✓</span></div>
        <div class="g-wiz-title g-center">${esc(t('guardian.faceClear'))}</div>
        <p class="g-muted g-center g-photo-sub">${esc(t('guardian.faceClearSub'))}</p>
        <button class="g-cta" data-act="wiz-photo-use">${esc(t('guardian.usePhotoRegister'))}</button>
        <button class="g-btn g-btn-ghost g-btn-block" data-act="wiz-photo-retry">${esc(t('guardian.chooseAnother'))}</button>`;
    } else if (w.step === 11) {
      body = `
        <div class="g-wiz-title">${esc(t('guardian.finalQ'))}</div>
        <p class="g-muted">${esc(t('guardian.tapToFixFinal'))}</p>
        <div class="g-wiz-info-head"><span>${esc(t('guardian.info'))}</span>
          <span class="g-badge g-badge-gray">${esc(t('guardian.pendingRegister'))}</span></div>
        <section class="g-card g-list-card g-wiz-final-list">${infoRows('final')}</section>
        ${w.error ? `<div class="g-error">${esc(w.error)}</div>` : ''}
        <button class="g-cta" data-act="wiz-register" ${G.busy ? 'disabled' : ''}>${esc(t('guardian.start'))}</button>`;
    } else if (w.step === 12) {
      body = `
        <div class="g-center"><img class="g-done-frog" src="${ASSET}frog.png" alt=""></div>
        <div class="g-wiz-title g-center">${esc(t('guardian.doneTitle2'))}</div>
        <p class="g-muted g-center g-photo-sub">${esc(t('guardian.doneSub'))}</p>
        <div class="g-wiz-prepare">${esc(t('guardian.wizPrepare'))}</div>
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
        <button class="g-cta" data-act="wiz-done">${esc(t('guardian.confirmedDone'))}</button>
        <button class="g-btn g-btn-ghost g-btn-block" data-act="wiz-designate">${esc(t('guardian.designateToday'))}</button>`;
    }
    return `<div class="g-wiz-stack">${body}</div>`;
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

  // Tab icons exported from the Figma originals (assets/fig/tab-*.svg).
  const tabIcon = (k) => `<img class="g-tab-icon" src="${ASSET}fig/tab-${k}${G.tab === k ? '-on' : ''}.svg" alt="">`;

  const escortChangedF = !!(todayAgent && String(assignment.agentId) === String(todayAgent.id) && assignment.changed);
  const figHtml = ctx.getLang() === 'ko' ? null : guardianFigHTML(G, {
    agents, history: stateOf(ctx).history || [],
    cal: {
      today: assignment.date || '2026-12-04',
      escort: escortChangedF ? `${todayAgent.relation || ''}（${givenName(todayAgent)}）` : t('guardian.self'),
      arrival: G.localTimes.arrival || '8:30', pickup: pickupTime,
    },
  });
  if (figHtml) root.innerHTML = `
  <style>${GUARDIAN_CSS}${FIG_CSS}
  .g-phone.g-fig{display:block;overflow-y:auto;overflow-x:hidden;background:#fff}
  .g-phone.g-fig .fig-screen{margin:0 auto}</style>
  <div class="phone g-phone g-fig">
    ${figHtml}
    ${G.toast ? `<div class="g-toast" role="status">${esc(G.toast)}</div>` : ''}
    ${G.error ? `<div class="g-toast g-toast-err" role="alert">${esc(G.error)}</div>` : ''}
  </div>`;
  else root.innerHTML = `
  <style>${GUARDIAN_CSS}</style>
  <div class="phone g-phone ${G.wizard ? '' : 'g-on-' + G.tab}">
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
      if (el.dataset.bind === 'editValue') { G.editError = ''; G.editDirty = true; }
      // frame variants (empty/filled) follow the typed value
      if (el.dataset.bind.startsWith('wizard.') || el.dataset.bind === 'editValue' || el.dataset.bind === 'teacherNote' || el.dataset.bind === 'reasonNote') ctx.rerender();
      // CTA label/enabled state depends on the temperature (required input).
      if (el.dataset.bind === 'health.temp') ctx.rerender();
    });
  });
  root.querySelectorAll('input.fig-input').forEach((el) => {
    el.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' || e.isComposing) return;
      const b = root.querySelector('[data-enter]');
      if (b) { e.preventDefault(); b.click(); }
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
        case 'toggle-health': G.healthPage = true; ctx.rerender(); break; // S028 health page
        case 'health-page-close': G.healthPage = false; ctx.rerender(); break;
        case 'health-page-save': G.healthPage = false; ctx.rerender(); break; // back to S003 with the entered temperature
        case 'sheet-max': G.sheetMax = !G.sheetMax; ctx.rerender(); break;
        case 'time-step': {
          const base = G.newTime || G.localTimes[G.seg] || (G.seg === 'pickup' ? '14:00' : '8:30');
          // picker columns as in S017/S022: hour column steps 1 h, minute column steps 1 min
          const [hh, mm] = base.split(':').map(Number); let m = hh * 60 + mm + (String(v).endsWith('h') ? Number(String(v).slice(0, -1)) * 60 : Number(v));
          m = Math.max(6 * 60, Math.min(20 * 60, m)); G.newTime = `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`;
          ctx.rerender(); break;
        }
        case 'pick-reason': G.reason = v; ctx.rerender(); break;
        case 'pick-first': G.firstAfterIllness = v; ctx.rerender(); break;
        case 'confirm-change-ask': G.confirmModal = true; ctx.rerender(); break;
        case 'confirm-modal-close': G.confirmModal = false; ctx.rerender(); break;
        case 'confirm-modal-ok': {
          G.confirmModal = false;
          try {
            await doAction('change_assignment', { agentId: G.selectedAgentId, reason: G.reason.trim() });
            G.sheet = null; G.reason = ''; toast(t('common.changeDone'));
          } catch (e) { G.error = errText(e); }
          ctx.rerender(); break;
        }
        case 'hist-mode-menu': G.histModeMenu = !G.histModeMenu; ctx.rerender(); break;
        case 'edit-clear': G.editValue = ''; G.editDirty = true; ctx.rerender(); break;
        case 'wiz-clear': if (G.wizard) { G.wizard.data[v] = ''; delete G.wizard.errors[v]; } ctx.rerender(); break;
        case 'wiz-start-fig': if (G.wizard) { G.wizard.consent = true; G.wizard.error = ''; G.wizard.step = 1; } ctx.rerender(); break;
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
          G.wizard = { step: 0, data: { name: '', furigana: '', relation: '', phone: '', birthDate: '', occupation: '' }, errors: {}, consent: false, error: '', photoChoice: null, photoResult: null };
          ctx.rerender(); break;
        case 'open-change-agent':
          G.selectedAgentId = assignment.agentId || (agents[0] && agents[0].id);
          G.sheet = 'changeAgent'; G.error = ''; ctx.rerender(); break;
        case 'pick-agent': G.selectedAgentId = id === 'self' ? null : id; ctx.rerender(); break;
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
          G.sheet = null; G.reason = ''; G.newTime = ''; G.firstAfterIllness = ''; G.reasonNote = ''; toast(t('common.changeDone')); ctx.rerender(); break;
        case 'open-message': G.sheet = 'sendMessage'; ctx.rerender(); break;
        case 'confirm-message':
          view('guardian_send_message');
          if (G.sheet === 'sendMessage' && G.tab === 'schedule') { G.sheet = null; ctx.rerender(); break; } // S027: note kept in the form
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
        case 'hist-months-toggle': G.histMonthsOpen = !G.histMonthsOpen; ctx.rerender(); break;
        case 'hist-list-tab': G.histListTab = v; ctx.rerender(); break;
        case 'hist-mode': G.histModeMenu = false; G.histMode = v; if (v === 'day' && !G.histDay && history[0]) G.histDay = history[0].date; ctx.rerender(); break;
        case 'hist-cal-day': G.histDay = v; G.histMonth = v.slice(0, 7); G.histMode = 'day'; G.histTab = 'record'; ctx.rerender(); break;
        case 'hist-month': G.histMonth = G.histMonth === v ? '' : v; if (G.histMonth) G.histDay = null; ctx.rerender(); break;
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
          G.editField = v; G.editValue = a ? String(a[v] || '') : ''; G.editError = ''; G.editDirty = false;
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
          G.wizard = { step: 0, data: { name: '', furigana: '', relation: '', phone: '', birthDate: '', occupation: '' }, errors: {}, consent: false, error: '', photoChoice: null, photoResult: null };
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
/* Geometry from Untitled.fig (decoded). 402x874 stage. The iOS status bar (0-43)
   and home indicator are device areas: reserved, not drawn. Header 43-97, tabbar 99 fixed. */
.g-phone{position:relative;display:flex;flex-direction:column;width:min(402px,100vw);height:min(874px,100dvh);min-height:0;overflow:hidden;margin:0 auto;background:#F2F4F6;color:#191F28;font-family:var(--bujikaeru-font-family);line-height:1.5;overscroll-behavior:none}
.g-phone :where(button){font:inherit;cursor:pointer;background:none;border:0;color:inherit;padding:0}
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
.g-header{position:relative;height:103px;flex:none;background:#F2F4F6;box-sizing:border-box}
.g-header-compact{height:97px}
.g-header .g-child-switch{position:absolute;left:20px;top:61px;margin:0}
.g-header-compact .g-child-switch{top:62px}
.g-header .g-icon-btn{position:absolute;width:30px;height:30px;top:58px}
.g-header .g-bell-btn{right:68px}.g-header .g-person-btn{right:26px}
.g-header .g-bell,.g-header .g-person{position:absolute;left:8px;top:7px;width:14px;height:16px}
.g-header .g-bell-dot{position:absolute;left:22px;top:3px;width:6px;height:6px;border-radius:50%;background:#DD0707}
.g-header-compact .g-icon-btn{width:30px;height:30px;top:59px}
.g-header-compact .g-bell-btn{right:62px}.g-header-compact .g-person-btn{right:20px}
.g-header-compact .g-bell,.g-header-compact .g-person{left:8px;top:7px;width:14px;height:16px}
.g-header-compact .g-bell-dot{left:22px;top:3px;width:6px;height:6px}
.g-header .g-att-seg{position:absolute;right:20px;top:53px}
.g-header-title{font-size:16px;font-weight:700}
.g-header-right{display:flex;align-items:center;gap:12px}
.g-child-switch{display:flex;align-items:center;gap:2px;font-size:16px;font-weight:700;height:24px;line-height:24px;color:#191F28}
.g-switch-chev{width:24px;height:24px;display:block}
.g-icon-btn{position:relative;display:inline-flex;align-items:center;justify-content:center;width:30px;height:30px;font-size:22px}
.g-profile-btn{width:30px;height:30px;border-radius:50%;overflow:hidden;flex:none;padding:0}
.g-profile-btn img{width:100%;height:100%;object-fit:cover;object-position:top center;display:block}
.g-att-seg{display:flex;background:#E5E8EB;border-radius:6px;padding:4px;width:130px;height:40px;box-sizing:border-box}
.g-att-seg button{flex:1;border-radius:6px;font-size:14px;font-weight:500;color:#6B7684}
.g-att-seg button.g-att-on{background:#fff;color:#191F28}
.g-phone .lang-toggle{padding:2px;gap:2px}
.g-phone .lang-toggle-btn{padding:3px 8px;font-size:11px}
/* home S032/S033 — positions from S033 (frame 0:10662) */
.g-mascot-row{position:relative;z-index:2;height:93px;margin:2px 20px 0;pointer-events:none}
.g-bubble-bg{position:absolute;left:108px;top:0;width:229px;height:69px}
.g-bubble{position:absolute;left:129px;top:13px;width:196px;color:#523A23;font-size:14px;font-weight:700;line-height:21px;white-space:pre-line}
.g-frog{position:absolute;left:14px;top:21px;width:99px;height:101px}
.g-home-card{position:relative;height:362px;box-sizing:border-box;padding:0 20px;box-shadow:0 0 2px rgba(223,226,233,.2)}
.g-card-tabs{position:relative;display:flex;height:44px;margin:0 -20px;padding:0 20px}
.g-card-tabs::after{content:'';position:absolute;left:0;right:0;bottom:-1px;height:1px;background:#F2F4F6;pointer-events:none}
.g-card-tabs .g-card-tab-on::after{content:'';position:absolute;left:0;right:0;bottom:0;height:1px;background:#12B886}
.g-home-arrival .g-card-tab-on::after{height:2px}
.g-home-arrival{height:361px}
.g-home-arrival .g-split-actions{box-shadow:none}
.g-home-arrival+.g-notice-section{margin-top:13px}
.g-card-tabs button,.g-detail-tabs button{position:relative;width:48px;height:44px;padding:12px 0 8px;box-sizing:border-box;font-size:16px;font-weight:500;line-height:24px;color:#6B7684;text-align:center;flex:none}
.g-detail-tabs button{width:auto;padding:0 8px}
/* Active tab: per Untitled.fig the label is #333D4B with a 1px inside #12B886 stroke (reads green);
   the 2px underline is partly covered by the 1px outside divider (1px visible on S033, 2px on S032/S001/S007). */
.g-card-tabs button.g-card-tab-on,.g-detail-tabs button.g-card-tab-on{color:#12B886;font-weight:700}
.g-hero-row{display:flex;align-items:center;gap:4px;margin-top:20px;height:58px}
.g-house-box{width:58px;height:58px;flex:none;display:flex;align-items:center;justify-content:center}
.g-house{width:48.3px;height:48.3px}
.g-hero-texts{display:flex;flex-direction:column;gap:4px;min-width:0}
.g-status-label{font-size:12px;font-weight:500;color:#6B7684;line-height:18px}
.g-hero{line-height:30px}
.g-home-card .g-hero-time{color:#12B886}

.g-split-actions button:disabled{color:#D1D6DB;cursor:default}
.g-timeline{margin-top:12px;display:flex;flex-direction:column;gap:14px}
.g-tl-row{position:relative;display:flex;align-items:center;gap:6px;height:21px;padding-left:24px}
.g-tl-row::before{content:'';position:absolute;left:7.75px;top:21px;height:21px;width:.5px;background:#EFF8F5}
.g-tl-row:nth-child(2)::before{top:23px}
.g-tl-row:last-child::before{display:none}
.g-tl-dot{position:absolute;left:4px;top:6.5px;width:8px;height:8px;border-radius:50%;background:#B7F3DC}
.g-tl-time{width:38px;flex:none;font-size:14px;font-weight:500;line-height:21px;color:#9EA7B1;text-align:center}
.g-tl-label{font-size:14px;font-weight:500;line-height:21px;color:#191F28;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.g-tl-actor{color:#191F28}
.g-inline-notice{background:#EFF8F5;border-radius:8px;padding:12px;font-size:14px;margin-top:12px}
.g-msg-banner{display:flex;align-items:center;justify-content:space-between;gap:10px;width:100%;height:44px;margin-top:12px;padding:0 12px;box-sizing:border-box;border-radius:8px;background:#EFF8F5;font-size:14px;font-weight:500;line-height:21px;color:#6B7684;text-align:left}
.g-chev-img{width:24px;height:24px;flex:none;display:block}
.g-msg-count{color:#12B886;font-weight:700}
.g-split-actions{position:absolute;left:0;right:0;bottom:0;display:flex;align-items:center;height:60px;padding:0 20px;box-shadow:0 -1px 0 #F2F4F6}
.g-split-actions button{flex:1;height:60px;font-size:14px;font-weight:700;line-height:21px;color:#6B7684;text-align:center}
.g-split-divider{width:1px;height:40px;margin:0 10px;background:#F2F4F6;flex:none}
.g-notice-section{margin-top:12px;padding:20px;box-shadow:0 0 2px rgba(223,226,233,.2)}
.g-notice-head{font-size:12px;font-weight:500;line-height:18px;color:#6B7684;margin-bottom:12px}
.g-notice-card{display:flex;flex-direction:column;width:100%;text-align:left;padding:0}
.g-notice-img{width:100%;height:152px;border-radius:10px;display:block}
.g-notice-text{display:flex;flex-direction:column;gap:4px;margin-top:16px;min-width:0}
.g-notice-text strong{font-size:14px;font-weight:500;line-height:21px;color:#191F28;display:flex;align-items:center;gap:4px}
.g-notice-dot{width:6px;height:6px;border-radius:50%;background:#DD0707;flex:none}
.g-notice-body{font-size:12px;font-weight:400;line-height:18px;color:#8B95A1;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.g-notice-divider{height:1px;background:#F2F4F6;margin:12px 0}
.g-notice-more{align-self:center;font-size:16px;font-weight:500;line-height:24px;color:#6B7684;height:24px}
.g-notice-row{display:flex;gap:10px;align-items:center;width:100%;text-align:left;padding:14px 0;font-size:14px}
/* schedule S001/S007 — geometry from frames 0:5095 / 0:5245 */
.g-phone.g-on-schedule .g-header{background:#fff}
.g-cal-card{background:#fff;height:221px;box-sizing:border-box;padding:24px 0 0}
.g-cal-head{display:flex;align-items:center;justify-content:center;height:24px}
.g-cal-month{width:100px;margin:0 4px;text-align:center;font-size:14px;font-weight:700;line-height:21px;color:#191F28}
.g-cal-nav{width:24px;height:24px;display:block}.g-cal-nav img{display:block;width:24px;height:24px}
.g-cal-weekdays{display:grid;grid-template-columns:repeat(7,53.667px);margin:12px 0 0 13.167px;text-align:center;font-size:14px;font-weight:500;line-height:21px;color:#9EA7B1;height:21px}
.g-cal-grid{display:grid;grid-template-columns:repeat(7,53.667px);margin:8px 0 0 13.167px;row-gap:0}
.g-cal-cell{position:relative;display:block;height:46px;padding:0}
.g-cal-num{position:absolute;left:0;right:0;top:8px;font-size:16px;font-weight:500;line-height:24px;color:#8B95A1;text-align:center;z-index:1}
.g-cal-out .g-cal-num,.g-cal-future .g-cal-num{color:#D1D6DB}
.g-cal-past .g-cal-num{color:#8B95A1}
.g-cal-today .g-cal-num{color:#4E5968}
.g-cal-selected .g-cal-num{color:#fff}
.g-cal-frog{position:absolute;left:calc(50% - 16px);top:2px;width:32px;height:32px}
.g-cal-dot{position:absolute;left:calc(50% - 3px);top:40px;width:6px;height:6px;border-radius:50%}
.g-dot-1{background:#5788E3}.g-dot-2{background:#E35C57}.g-dot-3{background:#E3A957}.g-dot-none{background:transparent}
.g-cal-legend{display:flex;justify-content:center;gap:16px;margin-top:16px;height:14px;font-size:12px;font-weight:500;line-height:14px;color:#8B95A1}
.g-legend-item{display:inline-flex;align-items:center;gap:8px}
.g-legend-dot{width:6px;height:6px;border-radius:50%;display:inline-block}
.g-cal-toggle{display:block;width:24px;height:24px;margin:16px auto 0}.g-cal-toggle img{display:block;width:24px;height:24px}
.g-chev-up{transform:rotate(180deg)}
.g-cal-card.g-cal-alt{height:225px}.g-cal-alt .g-cal-legend{margin-top:19px}.g-cal-alt .g-cal-toggle{margin-top:17px}
.g-form-card .g-form-cta:not(:disabled){color:#fff}
.g-cal-alt ~ .g-form-card{min-height:435px}
.g-divider-band{height:12px;background:#F2F4F6;flex:none}
.g-form-card{position:relative;background:#fff;min-height:439px;box-sizing:border-box;padding:0 20px 116px}
.g-form-tabs{height:46px}
.g-form-tabs button{height:46px;padding:13px 0 9px}
.g-form-tabs .g-card-tab-on::after{height:2px}
.g-form-sub{font-size:12px;font-weight:500;line-height:18px;color:#6B7684;margin-top:20px}
.g-hero-form{margin-top:4px;font-size:20px;font-weight:700;line-height:30px;color:#191F28}
.g-hero-form .g-hero-time{color:#12B886;margin-right:4px}
.g-form-rows{display:flex;flex-direction:column;gap:20px;margin-top:16px}
.g-form-row{display:flex;align-items:center;width:100%;height:24px;text-align:left}
.g-form-label{flex:1;font-size:14px;font-weight:500;line-height:21px;color:#8B95A1}
.g-required-badge{font-size:12px;font-weight:700;color:#E35C57}
.g-required-text{color:#E35C57}
.g-form-value{display:inline-flex;align-items:center;gap:6px;font-size:14px;font-weight:500;line-height:21px;color:#8B95A1;text-align:right}
.g-form-value-strong{font-weight:700;color:#191F28}
.g-form-placeholder{color:#8B95A1}
.g-row-chev{display:block;width:24px;height:24px;flex:none}
.g-form-card .g-form-cta{position:absolute;left:20px;right:20px;bottom:32px;width:auto;height:52px;margin:0;border-radius:8px}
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
.g-hist-top{background:#fff;padding:24px 20px 8px}
.g-hist-head{display:flex;align-items:center;justify-content:space-between;gap:10px;height:24px}
.g-hist-month-title{font-size:14px;font-weight:700;color:#191F28;display:inline-flex;align-items:center;gap:4px}
.g-hist-year{font-size:14px;font-weight:500;color:#191F28;display:inline-flex;align-items:center;gap:4px}
.g-hist-chev{color:#B0B8C1;font-size:14px;line-height:1}
.g-hist-mode{margin:8px 0 0 auto;width:fit-content}
.g-seg-small{display:flex;background:#E5E8EB;border-radius:6px;padding:4px}
.g-seg-small button{padding:4px 14px;border-radius:6px;font-size:14px;font-weight:500;color:#6B7684}
.g-seg-small button.g-seg-small-on{background:#fff;color:#191F28}
.g-month-chips{display:grid;grid-template-columns:repeat(6,1fr);padding:16px 0 4px}
.g-month-chip{position:relative;width:40px;height:40px;margin:0 auto;border-radius:50%;color:#8B95A1;font-size:14px;font-weight:500;display:flex;align-items:center;justify-content:center}
.g-month-chip span{position:relative;z-index:1}
.g-month-chip-on{color:#fff;text-shadow:0 1px 3px rgba(9,164,117,.95)}
.g-month-frog{position:absolute;inset:3px;width:34px;height:34px;object-fit:contain}
.g-hist-cal{padding-top:8px}
.g-dot-absent{background:#E35C57}.g-dot-attended{background:#12B886}
.g-summary-section{background:#fff;padding:20px 20px 0}
.g-summary-panel{background:#F2F4F6;border-radius:16px;padding:20px}
.g-summary-title{font-size:16px;font-weight:700;color:#8B95A1}
.g-summary-panel .g-hero-row{margin-top:16px}
.g-hist-tabs{margin-top:8px}
.g-hist-tabs button{width:48px}
.g-hist-tabs .g-hist-tab-wide{width:80px}
.g-record-list,.g-agent-list{margin:0;border-radius:0;padding:8px 20px 20px;display:flex;flex-direction:column;gap:16px}
.g-summary-rows{margin-top:12px;display:flex;flex-direction:column;gap:20px}
.g-summary-row{display:flex;align-items:center;justify-content:space-between;height:24px;font-size:14px}
.g-summary-row span{color:#8B95A1;font-weight:500}
.g-summary-row strong{font-weight:700;color:#191F28}
.g-record-row{display:flex;align-items:center;gap:20px;width:100%;height:51px;padding:0;text-align:left}
.g-record-date{width:36px;flex:none;display:flex;flex-direction:column;gap:4px;text-align:center}
.g-record-date strong{font-size:16px;line-height:1.5}
.g-record-date span{font-size:12px;font-weight:500;color:#8B95A1}
.g-record-times{display:flex;flex-wrap:wrap;gap:4px 8px}
.g-record-times strong{font-size:14px}
.g-record-absent{font-size:14px;font-weight:700;color:#191F28}
.g-record-fee{display:flex;flex-direction:column;align-items:flex-end;flex:none;gap:2px;margin-left:auto}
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
.g-unverified-banner{background:#EFF8F5;border-radius:8px;padding:14px 16px;margin:12px 20px;font-size:14px;font-weight:700;color:#333D4B}
.g-agent-list{padding:20px}
.g-agent-list-title{font-size:16px;font-weight:700;color:#191F28}
.g-agent-row{display:flex;align-items:center;gap:12px;width:100%;min-height:49px;padding:0;text-align:left}
.g-agent-relation{display:block;font-size:16px;font-weight:500;color:#191F28}
.g-agent-name{display:block;font-size:14px;font-weight:500;color:#6B7684}
.g-unverified-text{font-size:12px;font-weight:500;color:#4E5968;background:#D1D6DB;border-radius:6px;padding:4px 8px;flex:none}
.g-add-agent{display:flex;align-items:center;gap:12px;width:100%;margin:0;font-size:16px;font-weight:500;color:#6B7684;text-align:left}
.g-add-plus{width:49px;height:49px;border-radius:50%;background:#F2F4F6;display:inline-flex;align-items:center;justify-content:center;font-size:24px;color:#4E5968;flex:none}
.g-detail-top{display:flex;align-items:center;justify-content:space-between;padding-right:20px}
.g-agent-detail-head{display:flex;align-items:center;gap:14px;margin-top:12px}
.g-agent-detail-name{font-size:20px;font-weight:700}
.g-identity{margin-top:6px;font-size:14px;font-weight:700}
.g-identity-done{color:#12B886}.g-identity-pending{color:#E35C57}
.g-info-row{display:flex;align-items:center;gap:12px;width:100%;min-height:52px;padding:12px 0;border-bottom:1px solid #F2F4F6;text-align:left}
.g-info-row:last-child{border-bottom:0}
.g-info-label{width:84px;flex:none;font-size:14px;font-weight:500;color:#8B95A1}
.g-info-value{font-size:14px;font-weight:700;color:#191F28}
/* wizard */
.g-wiz-back{width:30px;height:30px;font-size:24px;line-height:1;color:#4E5968;text-align:left}
.g-wiz-stack{padding:12px 20px 24px;display:flex;flex-direction:column}
.g-wiz-stack .g-card{margin:0}
.g-wiz-prepare{font-size:14px;font-weight:700;color:#8B95A1;margin:24px 0 12px}
.g-wiz-field{margin-top:24px}
.g-wiz-field .g-field-label{margin:0 0 4px}
.g-wiz-field .g-wiz-input{padding-left:0}
.g-wiz-info-list{display:flex;flex-direction:column;margin-top:16px}
.g-wiz-info-row{display:flex;flex-direction:column;align-items:flex-start;gap:2px;width:100%;padding:10px 0;text-align:left}
.g-wiz-info-label{font-size:12px;font-weight:700;color:#B0B8C1}
.g-wiz-info-value{font-size:16px;font-weight:700;color:#191F28}
.g-wiz-info-head{display:flex;align-items:center;gap:10px;font-size:16px;font-weight:700;color:#191F28;margin:24px 0 8px}
.g-wiz-final-list{padding:4px 0}
.g-photo-sub{font-size:14px}
.g-photo-result{position:relative}
.g-photo-check{position:absolute;left:50%;bottom:12px;transform:translateX(-50%);width:44px;height:44px;border-radius:50%;background:#12B886;color:#fff;font-size:24px;font-weight:700;display:flex;align-items:center;justify-content:center}
.g-wiz-hero{display:block}
.g-wiz-frog{display:none}
.g-wiz-title{font-size:20px;font-weight:700;line-height:1.5;color:#191F28}
.g-wiz-hero p,.g-wiz-stack>p{margin:8px 0 0;font-size:16px;font-weight:500;color:#8B95A1}
.g-flow-row{display:flex;align-items:center;gap:14px;padding:14px 0}
.g-flow-img{width:48px;height:48px;object-fit:cover;object-position:top center;border-radius:12px;background:#EFF8F5;flex:none}
.g-flow-check{width:48px;height:48px;border-radius:12px;background:#EFF8F5;color:#12B886;display:flex;align-items:center;justify-content:center;font-size:22px;font-weight:800;flex:none}
.g-flow-row strong{font-size:16px;font-weight:700}
.g-flow-row .g-muted{font-weight:500}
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
.g-tabbar{display:flex;align-items:flex-start;background:#fff;height:99px;padding:13px 0 0;box-sizing:border-box;flex:none;box-shadow:inset 0 1px 0 #F2F4F6}
.g-tab{flex:1;display:flex;flex-direction:column;align-items:center;gap:2px;font-size:12px;font-weight:500;line-height:18px;color:#191F28;height:44px}
.g-tab-icon{width:24px;height:24px;display:block}
.g-tab-on{color:#12B886}
/* per originals the ホーム label is always Bold; the others are Medium even when active */
.g-tab[data-v=home]{font-weight:700}
`;

// App shell calls module.render(root, ctx).
export const render = renderGuardian;
