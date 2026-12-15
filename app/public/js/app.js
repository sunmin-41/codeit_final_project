// App shell: routing (/, /join, /app, /admin), api wrapper, SSE refresh.
import { t, getLang, setLang, onLangChange, langToggleHTML, bindLangToggle } from './i18n.js?v=20261215b';
import { esc, fmtTime, fmtDate, toast } from './components.js?v=20261215b';
import { renderMission } from './mission.js?v=20261215b';

const root = document.getElementById('app');

export async function api(path, opts = {}) {
  const res = await fetch(path, {
    credentials: 'same-origin',
    ...opts,
    headers: { 'Content-Type': 'application/json', ...(opts.headers || {}) },
    body: opts.body == null || typeof opts.body === 'string' ? opts.body : JSON.stringify(opts.body),
  });
  const text = await res.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch { data = text; }
  if (!res.ok) {
    const err = new Error(data?.error?.message || `HTTP ${res.status}`);
    err.code = data?.error?.code || 'HTTP_ERROR';
    err.status = res.status;
    err.data = data;
    throw err;
  }
  return data;
}

function errorBox(err) {
  return `<div class="notice" role="alert"><strong>${esc(t('common.error'))}</strong><br>${esc(err?.message || t('common.errorGeneric'))}</div>`;
}

// ---------------- landing / join ----------------
function renderLanding(error) {
  root.innerHTML = `
    <main class="landing">
      <div class="row" style="justify-content:flex-end">${langToggleHTML()}</div>
      <h1 class="title">${esc(t('common.landingTitle'))}</h1>
      <p class="subtitle">${esc(t('common.landingSub'))}</p>
      <p class="muted">${esc(t('common.simulationNote'))}</p>
      ${error ? errorBox(error) : ''}
      <form id="join-form" class="stack">
        <div class="field">
          <label class="label" for="token">${esc(t('common.tokenInput'))}</label>
          <input class="input" id="token" name="token" autocomplete="off"
                 placeholder="${esc(t('common.joinSub'))}">
        </div>
        <button class="btn btn-primary btn-block" type="submit">${esc(t('common.joinButton'))}</button>
      </form>
      <p style="text-align:center"><a href="/briefing">${esc(t('briefing.title'))}</a> · <a href="/admin">${esc(t('common.adminEntry'))}</a></p>
    </main>`;
  bindLangToggle(root);
  root.querySelector('#join-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const raw = root.querySelector('#token').value.trim();
    // Accept a full participant link as well as a bare token.
    let token = raw;
    try {
      const u = new URL(raw, location.origin);
      token = new URLSearchParams(u.hash.replace(/^#/, '')).get('token') || u.searchParams.get('token') || raw;
    } catch { /* bare token */ }
    if (!token) { renderLanding(new Error(t('common.invalidLink'))); return; }
    try {
      await api('/api/join', { method: 'POST', body: { token } });
      location.assign('/briefing');
    } catch (err) {
      renderLanding(err.status === 401 ? new Error(t('common.invalidLink')) : err);
    }
  });
}

async function handleJoin() {
  const token = new URLSearchParams(location.hash.replace(/^#/, '')).get('token') || new URLSearchParams(location.search).get('token');
  history.replaceState(null, '', '/join');
  root.innerHTML = `<main class="landing"><p class="subtitle">${esc(t('common.loading'))}</p></main>`;
  if (!token) { renderLanding(new Error(t('common.invalidLink'))); return; }
  try {
    await api('/api/join', { method: 'POST', body: { token } });
    location.replace('/briefing');
  } catch (err) {
    renderLanding(err.status === 401 ? new Error(t('common.invalidLink')) : err);
  }
}


// ---------------- pre-UT briefing ----------------
function renderBriefing() {
  const sections = [1, 2, 3, 4, 5, 6, 7].map((n) => `
    <section class="card briefing-card">
      <div class="briefing-num" aria-hidden="true">${n}</div>
      <div>
        <h2 class="briefing-h">${esc(t(`briefing.s${n}Title`))}</h2>
        <p class="briefing-p">${esc(t(`briefing.s${n}Body`))}</p>
      </div>
    </section>`).join('');
  root.innerHTML = `
    <main class="briefing">
      <div class="row" style="justify-content:flex-end">${langToggleHTML()}</div>
      <header class="briefing-hero">
        <div class="briefing-frog" aria-hidden="true">🐸</div>
        <div>
          <p class="briefing-kicker">${esc(t('briefing.kicker'))}</p>
          <h1 class="title">${esc(t('briefing.title'))}</h1>
          <p class="subtitle">${esc(t('briefing.lead'))}</p>
        </div>
      </header>
      ${sections}
      <label class="card briefing-consent">
        <input type="checkbox" id="briefing-check">
        <span>${esc(t('briefing.consent'))}</span>
      </label>
      <button class="btn btn-primary btn-block" id="briefing-start" disabled>${esc(t('briefing.start'))}</button>
      <p class="muted" id="briefing-hint" style="text-align:center">${esc(t('briefing.readFirst'))}</p>
    </main>`;
  bindLangToggle(root);
  const check = root.querySelector('#briefing-check');
  const start = root.querySelector('#briefing-start');
  check.addEventListener('change', () => {
    start.disabled = !check.checked;
    root.querySelector('#briefing-hint').style.visibility = check.checked ? 'hidden' : 'visible';
  });
  start.addEventListener('click', async () => {
    try {
      await api('/api/me/snapshot');
      location.assign('/app');
    } catch {
      location.assign('/');
    }
  });
}

// ---------------- participant shell ----------------
// Language choice is stored per browser (localStorage), so each device switches on its own.
function mountLangSwitch(role) {
  let el = document.getElementById('lang-switch');
  if (!el) {
    el = document.createElement('div');
    el.id = 'lang-switch';
    document.body.appendChild(el);
  }
  el.dataset.role = role || '';
  el.innerHTML = langToggleHTML();
  bindLangToggle(el);
}

async function renderParticipant() {
  let snapshot = null;
  let module = null;
  let es = null;
  let refreshTimer = null;

  const ctx = {
    get snapshot() { return snapshot; },
    get session() { return snapshot?.session; },
    get state() { return snapshot?.state; },
    t, getLang, setLang, esc, fmtTime, fmtDate, toast, api,
    // One toggle for every participant screen is mounted by the shell (mountLangSwitch),
    // so the role screens do not draw their own.
    langToggleHTML: () => '', bindLangToggle: () => {},
    action: async (type, payload = {}) => {
      const data = await api('/api/me/action', { method: 'POST', body: { type, payload } });
      if (data?.snapshot) snapshot = data.snapshot;
      else if (data?.state || data?.session) snapshot = data;
      else await ctx.refresh();
      ctx.rerender();
      return data;
    },
    refresh: async () => {
      snapshot = await api('/api/me/snapshot');
      return snapshot;
    },
    rerender: () => { if (module && snapshot) { module.render(root, ctx); renderMission(ctx); mountLangSwitch(snapshot.session?.role); } },
  };

  const scheduleRefresh = () => {
    clearTimeout(refreshTimer);
    refreshTimer = setTimeout(async () => {
      try { await ctx.refresh(); ctx.rerender(); } catch { /* keep current screen */ }
    }, 250);
  };

  try {
    await ctx.refresh();
  } catch (err) {
    root.innerHTML = `
      <main class="landing">
        <div class="row" style="justify-content:flex-end">${langToggleHTML()}</div>
        <h1 class="title">${esc(t('common.landingTitle'))}</h1>
        ${errorBox(err.status === 401 ? new Error(t('common.sessionEnded')) : err)}
        <a class="btn btn-primary btn-block" href="/">${esc(t('common.goHome'))}</a>
      </main>`;
    bindLangToggle(root);
    return;
  }

  const role = snapshot?.session?.role;
  const modulePath = { guardian: './guardian.js?v=20261215b', kiosk: './kiosk.js?v=20261215b', teacher: './teacher.js?v=20261215b' }[role];
  if (!modulePath) {
    root.innerHTML = `<main class="landing">${errorBox(new Error(t('common.errorGeneric')))}
      <a class="btn btn-block" href="/">${esc(t('common.goHome'))}</a></main>`;
    return;
  }
  module = await import(modulePath);
  ctx.rerender();

  try {
    es = new EventSource('/api/events/stream');
    es.onmessage = scheduleRefresh;
    es.addEventListener('update', scheduleRefresh);
    es.onerror = () => { /* EventSource auto-reconnects */ };
  } catch { /* SSE unsupported: manual refresh still works */ }

  onLangChange(() => ctx.rerender());
}

// ---------------- admin ----------------
let adminLangBound = false;
async function renderAdminShell() {
  const ctx = {
    t, getLang, setLang, esc, fmtTime, fmtDate, toast, api,
    langToggleHTML, bindLangToggle,
    rerender: () => renderAdminShell(),
  };
  try {
    const { renderAdmin } = await import('./admin.js?v=20261215b');
    await renderAdmin(root, ctx);
  } catch (err) {
    root.innerHTML = `<main class="landing">${errorBox(err)}
      <a class="btn btn-block" href="/">${esc(t('common.goHome'))}</a></main>`;
  }
  if (!adminLangBound) { adminLangBound = true; onLangChange(() => renderAdminShell()); }
}

// ---------------- router ----------------
const path = location.pathname.replace(/\/+$/, '') || '/';
if (path === '/join') handleJoin();
else if (path === '/briefing') { renderBriefing(); onLangChange(() => { if (location.pathname === '/briefing') renderBriefing(); }); }
else if (path === '/app') renderParticipant();
else if (path === '/admin') renderAdminShell();
else {
  renderLanding();
  onLangChange(() => { if ((location.pathname.replace(/\/+$/, '') || '/') === '/') renderLanding(); });
}
