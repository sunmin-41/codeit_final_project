// Bujikaeru UT — admin console (desktop). Talks to /api/admin/* directly
// through ctx.api; live timeline via SSE on /api/events/stream.
// Module state survives language switches / re-renders.

const ui = {
  auth: 'unknown', // unknown | in | out
  checking: false,
  password: '',
  loginError: null,
  sessions: [],
  listError: null,
  create: { role: 'guardian', task: 'P1', label: '' },
  createdLink: null, // { url, sessionId } — shown once after create/reissue
  copied: false,
  selectedId: null,
  detail: null,
  detailLoading: false,
  detailError: null,
  confirm: null, // { action, labelKey }
  busy: null,
  proxyResult: null, // { ok, text }
  taskResult: null, // { ok, text }
  hint: '',
  score: {
    outcome: 'independent', understanding: 'understood', phoneNeeded: false,
    teacherInterventions: '0', stuckPoint: '', quote: '', safetyOutcome: 'notApplicable',
  },
  scoreLoadedFor: null,
  failedMissions: {}, // sessionId -> [missionIndex] failed via admin (local mark)
  sse: null,
  sseSessionId: null,
  sseConnected: false,
  sseTimer: null,
};

const TASKS_BY_ROLE = {
  guardian: ['P1', 'P2', 'P3', 'P4'],
  kiosk: ['A1', 'A2', 'A3', 'A4'],
  teacher: ['T1', 'T2', 'T3', 'T4'],
};
const PROXY_TYPES = [
  'auth_verified', 'auth_failed', 'unregistered', 'prep_started',
  'gate_opened', 'handed_over', 'staff_response', 'identity_confirmed',
];
const SESSION_ACTIONS = [
  ['reissue', 'common.reissue'],
  ['disable', 'common.disable'],
  ['start', 'common.start'],
  ['end', 'common.end'],
  ['reset', 'common.reset'],
];

function pick(obj, keys) {
  if (!obj) return undefined;
  for (const k of keys) if (obj[k] !== undefined && obj[k] !== null && obj[k] !== '') return obj[k];
  return undefined;
}

function fullUrl(path) {
  if (!path) return null;
  if (/^https?:\/\//.test(path)) return path;
  return window.location.origin + (path.startsWith('/') ? path : `/${path}`);
}

function participantUrlOf(res) {
  return fullUrl(pick(res, ['participantPath', 'participantUrl', 'link', 'url'])
    || pick(res && res.session, ['participantPath', 'participantUrl', 'link', 'url']));
}

export function renderAdmin(root, ctx) {
  const t = ctx.t;
  const esc = ctx.esc;
  const fmt = (iso) => (iso ? esc(ctx.fmtTime(iso)) : '—');

  // ---- data --------------------------------------------------------------
  async function loadSessions() {
    const res = await ctx.api('/api/admin/sessions');
    ui.sessions = Array.isArray(res) ? res : (res.sessions || res.items || []);
    return ui.sessions;
  }

  async function checkAuth() {
    if (ui.checking) return;
    ui.checking = true;
    try {
      await loadSessions();
      ui.auth = 'in';
    } catch (e) {
      ui.auth = 'out';
      if (e && e.status && e.status !== 401) ui.loginError = e.message || t('common.errorGeneric');
    } finally {
      ui.checking = false;
      ctx.rerender();
    }
  }

  function closeSse() {
    if (ui.sse) { try { ui.sse.close(); } catch { /* already closed */ } }
    ui.sse = null;
    ui.sseSessionId = null;
    ui.sseConnected = false;
    if (ui.sseTimer) { clearTimeout(ui.sseTimer); ui.sseTimer = null; }
  }

  function openSse(sessionId) {
    if (ui.sse && ui.sseSessionId === sessionId) return; // no duplicate streams
    closeSse();
    if (typeof EventSource === 'undefined') return;
    const es = new EventSource(`/api/events/stream?sessionId=${encodeURIComponent(sessionId)}`);
    ui.sse = es;
    ui.sseSessionId = sessionId;
    es.onopen = () => { ui.sseConnected = true; ctx.rerender(); };
    es.onmessage = () => {
      // Debounce: refetch the detail snapshot, which is always the truth.
      if (ui.sseTimer) clearTimeout(ui.sseTimer);
      ui.sseTimer = setTimeout(() => {
        if (ui.selectedId === sessionId) loadDetail(sessionId, { quiet: true });
      }, 300);
    };
    es.onerror = () => {
      // EventSource reconnects by itself; just surface the state.
      if (ui.sseConnected) { ui.sseConnected = false; ctx.rerender(); }
    };
  }

  async function loadDetail(id, opts = {}) {
    if (!opts.quiet) { ui.detailLoading = true; ui.detailError = null; ctx.rerender(); }
    try {
      const res = await ctx.api(`/api/admin/sessions/${encodeURIComponent(id)}`);
      if (ui.selectedId !== id) return; // a newer selection won
      ui.detail = res;
      const score = pick(res, ['score', 'scoring', 'taskRecord'])
        || pick(res && res.session, ['score', 'scoring']);
      if (score && ui.scoreLoadedFor !== id) {
        ui.scoreLoadedFor = id;
        ui.score = {
          outcome: score.outcome || ui.score.outcome,
          understanding: score.understanding || ui.score.understanding,
          phoneNeeded: Boolean(score.phoneNeeded),
          teacherInterventions: String(score.teacherInterventions ?? '0'),
          stuckPoint: score.stuckPoint || '',
          quote: score.quote || '',
          safetyOutcome: score.safetyOutcome || ui.score.safetyOutcome,
        };
      }
    } catch (e) {
      if (ui.selectedId === id) ui.detailError = (e && e.message) || t('common.errorGeneric');
    } finally {
      if (ui.selectedId === id) { ui.detailLoading = false; ctx.rerender(); }
    }
  }

  function selectSession(id) {
    if (ui.selectedId !== id) {
      ui.selectedId = id;
      ui.detail = null;
      ui.proxyResult = null;
      ui.taskResult = null;
      ui.scoreLoadedFor = null;
      closeSse();
    }
    openSse(id);
    loadDetail(id);
  }

  async function runBusy(key, fn) {
    if (ui.busy) return;
    ui.busy = key;
    ctx.rerender();
    try { await fn(); }
    finally { ui.busy = null; ctx.rerender(); }
  }

  // ---- fragments ---------------------------------------------------------
  function roleLabel(role) {
    if (role === 'guardian') return t('common.guardian');
    if (role === 'kiosk') return t('common.kioskName');
    return role || '—'; // e.g. teacher: code as-is
  }

  function loginHTML() {
    return `
    <div class="admin-layout a-login-wrap">
      <div class="card stack a-login">
        <div class="row a-between">
          <h1 class="title">${esc(t('common.admin'))}</h1>
          ${ctx.langToggleHTML()}
        </div>
        <div class="field">
          <label class="label" for="a-password">${esc(t('common.password'))}</label>
          <input class="input" id="a-password" type="password" autocomplete="current-password"
            value="${esc(ui.password)}" />
        </div>
        ${ui.loginError ? `<p class="error-text" role="alert">${esc(ui.loginError)}</p>` : ''}
        <button type="button" class="btn btn-primary btn-block" data-login ${ui.busy ? 'disabled' : ''}>
          ${esc(t(ui.busy === 'login' ? 'common.loading' : 'common.login'))}
        </button>
      </div>
    </div>`;
  }

  function createFormHTML() {
    const tasks = TASKS_BY_ROLE[ui.create.role] || [];
    return `
    <div class="card stack">
      <h2 class="subtitle">${esc(t('common.createSession'))}</h2>
      <div class="field">
        <label class="label" for="a-role">${esc(t('common.role'))}</label>
        <select class="input" id="a-role" data-create="role">
          ${Object.keys(TASKS_BY_ROLE).map((r) =>
            `<option value="${r}" ${ui.create.role === r ? 'selected' : ''}>${esc(roleLabel(r))}</option>`).join('')}
        </select>
      </div>
      <div class="field">
        <label class="label" for="a-task">${esc(t('common.task'))}</label>
        <select class="input" id="a-task" data-create="task">
          ${tasks.map((code) =>
            `<option value="${code}" ${ui.create.task === code ? 'selected' : ''}>${code}</option>`).join('')}
        </select>
      </div>
      <div class="field">
        <label class="label" for="a-label">${esc(t('common.label'))}</label>
        <input class="input" id="a-label" type="text" value="${esc(ui.create.label)}" />
      </div>
      <button type="button" class="btn btn-primary btn-block" data-create-session ${ui.busy ? 'disabled' : ''}>
        ${esc(t('common.createSession'))}
      </button>
      ${ui.createdLink ? `
      <div class="notice stack" role="status">
        <strong>${esc(t('common.sessionCreated'))}</strong>
        <span>${esc(t('common.participantLink'))}</span>
        <code class="a-link">${esc(ui.createdLink.url)}</code>
        <span class="error-text">${esc(t('common.linkOnce'))}</span>
        <div class="row">
          <button type="button" class="btn btn-primary" data-copy-link>
            ${esc(t(ui.copied ? 'common.copied' : 'common.copy'))}
          </button>
          <button type="button" class="btn btn-ghost" data-dismiss-link>${esc(t('common.close'))}</button>
        </div>
      </div>` : ''}
    </div>`;
  }

  function sessionListHTML() {
    return `
    <div class="card stack">
      <div class="row a-between">
        <h2 class="subtitle">${esc(t('common.sessions'))}</h2>
        <button type="button" class="btn btn-ghost" data-refresh-list aria-label="${esc(t('common.retry'))}">↻</button>
      </div>
      ${ui.listError ? `<p class="error-text" role="alert">${esc(ui.listError)}</p>` : ''}
      ${ui.sessions.length ? `
      <table class="table a-table">
        <thead><tr>
          <th>${esc(t('common.label'))}</th><th>${esc(t('common.role'))}</th>
          <th>${esc(t('common.task'))}</th><th>${esc(t('common.status'))}</th>
          <th>${esc(t('common.epoch'))}</th><th>${esc(t('common.createdAt'))}</th>
        </tr></thead>
        <tbody>
        ${ui.sessions.map((s) => `
          <tr class="a-session-row ${String(s.id) === String(ui.selectedId) ? 'a-selected' : ''}"
              data-session="${esc(s.id)}" tabindex="0">
            <td>${esc(s.label || String(s.id).slice(0, 8))}</td>
            <td>${esc(roleLabel(s.role))}</td>
            <td>${esc(s.task || '—')}</td>
            <td>${esc(s.status || '—')}</td>
            <td>${esc(s.epoch ?? '—')}</td>
            <td>${fmt(s.createdAt)}</td>
          </tr>`).join('')}
        </tbody>
      </table>` : `<p class="empty">${esc(t('common.none'))}</p>`}
    </div>`;
  }

  function detailParts() {
    const d = ui.detail || {};
    const session = d.session || d;
    const state = d.state || session.state || {};
    const simulation = d.simulation || state.simulation || session.simulation || {};
    const events = d.events || session.events || [];
    return { session, state, simulation, events };
  }

  function fieldRow(label, value) {
    return `<div class="list-row"><span class="muted a-field-label">${esc(label)}</span>
      <span class="a-grow">${esc(value === undefined || value === null || value === '' ? '—' : String(value))}</span></div>`;
  }

  function detailHTML() {
    if (!ui.selectedId) return `<div class="card"><p class="empty">${esc(t('common.select'))}</p></div>`;
    if (ui.detailLoading && !ui.detail)
      return `<div class="card"><p class="empty">${esc(t('common.loading'))}</p></div>`;
    if (ui.detailError && !ui.detail)
      return `<div class="card stack"><p class="error-text" role="alert">${esc(ui.detailError)}</p>
        <button type="button" class="btn btn-ghost" data-retry-detail>${esc(t('common.retry'))}</button></div>`;

    const { session, state, simulation, events } = detailParts();
    const handover = state.handover || {};
    const id = ui.selectedId;
    const simPin = pick(simulation, ['pin', 'pinCode']);
    const simCode = pick(simulation, ['code', 'authCode', 'verificationCode']);
    const simQr = pick(simulation, ['qr', 'qrCode', 'qrPayload']);
    const simAuth = pick(simulation, ['authOutcome', 'authResult', 'result'])
      || pick(state.auth, ['result', 'status']);
    const mission = state.mission || null;
    const missionText = mission
      ? (mission.finished
        ? t('mission.adminFinished')
        : `${mission.index + 1} / ${mission.total} · ${t(`mission.${session.role}${mission.index + 1}`)}`)
      : '—';

    return `
    <div class="stack">
      <div class="card stack">
        <div class="row a-between">
          <h2 class="subtitle">${esc(session.label || String(id).slice(0, 8))}</h2>
          <span class="badge ${ui.sseConnected ? 'badge-green' : 'badge-red'}">
            ${esc(t(ui.sseConnected ? 'common.connected' : 'common.disconnected'))}
          </span>
        </div>
        ${fieldRow(t('common.role'), roleLabel(session.role))}
        ${fieldRow(t('common.task'), session.task)}
        ${fieldRow(t('common.status'), session.status)}
        ${fieldRow(t('common.epoch'), session.epoch)}
        ${fieldRow(t('common.attempt'), pick(session, ['attempt', 'attempts']))}
        ${fieldRow(t('common.createdAt'), session.createdAt ? ctx.fmtTime(session.createdAt) : undefined)}
        ${fieldRow(t('common.handoverTimeline'), handover.state)}
        <div class="row a-actions">
          ${SESSION_ACTIONS.map(([action, key]) => `
            <button type="button" class="btn ${action === 'reset' || action === 'disable' ? 'btn-danger' : 'btn-ghost'}"
              data-session-action="${action}" data-action-label="${esc(t(key))}" ${ui.busy ? 'disabled' : ''}>
              ${esc(t(key))}
            </button>`).join('')}
        </div>
      </div>

      <div class="card stack">
        <h2 class="subtitle">${esc(t('common.simulation'))}</h2>
        ${fieldRow('PIN', simPin)}
        ${fieldRow(t('common.codeTitle'), simCode)}
        ${fieldRow(t('common.qrCode'), simQr)}
        ${fieldRow(t('common.authResult'), simAuth)}
        <p class="muted">${esc(t('common.simulationNote'))}</p>
      </div>

      <div class="card stack">
        <h2 class="subtitle">${esc(t('mission.adminTitle'))}</h2>
        ${fieldRow(t('mission.adminCurrent'), missionText)}
        ${(ui.failedMissions[id] || []).map((i) =>
          `<div><span class="badge badge-red">${esc(t('mission.adminFailedBadge', { n: i + 1 }))}</span></div>`).join('')}
        <div class="row a-actions">
          <button type="button" class="btn btn-ghost" data-proxy="mission_prev" ${ui.busy ? 'disabled' : ''}>${esc(t('mission.adminPrev'))}</button>
          <button type="button" class="btn btn-primary" data-proxy="mission_next" ${ui.busy ? 'disabled' : ''}>${esc(t('mission.adminNext'))}</button>
          <button type="button" class="btn btn-ghost" data-proxy="mission_reset" ${ui.busy ? 'disabled' : ''}>${esc(t('mission.adminReset'))}</button>
          <button type="button" class="btn btn-danger" data-mission-fail ${ui.busy || !mission || mission.finished ? 'disabled' : ''}>${esc(t('mission.adminFailNext'))}</button>
        </div>
      </div>

      <div class="card stack">
        <h2 class="subtitle">${esc(t('common.proxy'))}</h2>
        <div class="row a-actions">
          ${PROXY_TYPES.map((type) => `
            <button type="button" class="btn btn-ghost" data-proxy="${type}" ${ui.busy ? 'disabled' : ''}>${type}</button>`).join('')}
        </div>
        ${ui.proxyResult ? `<p class="${ui.proxyResult.ok ? 'notice' : 'error-text'}" role="status">${esc(ui.proxyResult.text)}</p>` : ''}
      </div>

      <div class="card stack">
        <div class="row a-between">
          <h2 class="subtitle">${esc(t('common.timeline'))}</h2>
          <button type="button" class="btn btn-ghost" data-retry-detail aria-label="${esc(t('common.retry'))}">↻</button>
        </div>
        ${events.length ? `
        <div class="timeline a-timeline">
          ${events.map((ev) => {
            const actor = pick(ev, ['actor', 'actorType', 'source']) || '';
            const actorLabel = /participant/i.test(actor) ? t('common.participant')
              : /system/i.test(actor) ? t('common.system')
              : /admin|proxy/i.test(actor) ? t('common.proxy') : actor;
            return `
            <div class="timeline-item">
              <span class="muted">${fmt(pick(ev, ['time', 'at', 'createdAt']))}</span>
              ${actorLabel ? `<span class="badge badge-gray">${esc(actorLabel)}</span>` : ''}
              <strong>${esc(pick(ev, ['eventType', 'type', 'event', 'kind']) || t('common.event'))}</strong>
              ${ev.detail || ev.message ? `<span class="muted">${esc(ev.detail || ev.message)}</span>` : ''}
            </div>`;
          }).join('')}
        </div>` : `<p class="empty">${esc(t('common.none'))}</p>`}
      </div>

      <div class="card stack">
        <h2 class="subtitle">${esc(t('common.scoring'))}</h2>
        <div class="row a-actions">
          <button type="button" class="btn btn-primary" data-task-start ${ui.busy ? 'disabled' : ''}>
            ${esc(t('common.taskStart'))}
          </button>
        </div>
        <div class="field">
          <label class="label" for="a-hint">${esc(t('common.hint'))}</label>
          <div class="row">
            <input class="input a-grow" id="a-hint" type="text" value="${esc(ui.hint)}" />
            <button type="button" class="btn btn-ghost" data-hint-send ${ui.busy ? 'disabled' : ''}>
              ${esc(t('common.hintSend'))}
            </button>
          </div>
        </div>
        <div class="grid2">
          <div class="field">
            <label class="label" for="a-outcome">${esc(t('common.outcome'))}</label>
            <select class="input" id="a-outcome" data-score="outcome">
              ${[['independent', 'common.independent'], ['hinted', 'common.hinted'], ['failed', 'common.failedOutcome']]
                .map(([v, k]) => `<option value="${v}" ${ui.score.outcome === v ? 'selected' : ''}>${esc(t(k))}</option>`).join('')}
            </select>
          </div>
          <div class="field">
            <label class="label" for="a-understanding">${esc(t('common.understanding'))}</label>
            <select class="input" id="a-understanding" data-score="understanding">
              ${[['understood', 'common.understood'], ['partial', 'common.partial'], ['notUnderstood', 'common.notUnderstood']]
                .map(([v, k]) => `<option value="${v}" ${ui.score.understanding === v ? 'selected' : ''}>${esc(t(k))}</option>`).join('')}
            </select>
          </div>
          <div class="field">
            <label class="label" for="a-safety">${esc(t('common.safetyOutcome'))}</label>
            <select class="input" id="a-safety" data-score="safetyOutcome">
              ${[['safe', 'common.safe'], ['unsafe', 'common.unsafe'], ['notApplicable', 'common.notApplicable']]
                .map(([v, k]) => `<option value="${v}" ${ui.score.safetyOutcome === v ? 'selected' : ''}>${esc(t(k))}</option>`).join('')}
            </select>
          </div>
          <div class="field">
            <label class="label" for="a-phone">${esc(t('common.phoneNeeded'))}</label>
            <select class="input" id="a-phone" data-score="phoneNeeded">
              <option value="no" ${!ui.score.phoneNeeded ? 'selected' : ''}>${esc(t('common.no'))}</option>
              <option value="yes" ${ui.score.phoneNeeded ? 'selected' : ''}>${esc(t('common.yes'))}</option>
            </select>
          </div>
          <div class="field">
            <label class="label" for="a-interventions">${esc(t('common.teacherInterventions'))}</label>
            <input class="input" id="a-interventions" type="number" min="0" step="1"
              data-score="teacherInterventions" value="${esc(ui.score.teacherInterventions)}" />
          </div>
          <div class="field">
            <label class="label" for="a-stuck">${esc(t('common.stuckPoint'))}</label>
            <input class="input" id="a-stuck" type="text" data-score="stuckPoint" value="${esc(ui.score.stuckPoint)}" />
          </div>
        </div>
        <div class="field">
          <label class="label" for="a-quote">${esc(t('common.quote'))}</label>
          <input class="input" id="a-quote" type="text" data-score="quote" value="${esc(ui.score.quote)}" />
        </div>
        ${ui.taskResult ? `<p class="${ui.taskResult.ok ? 'notice' : 'error-text'}" role="status">${esc(ui.taskResult.text)}</p>` : ''}
        <button type="button" class="btn btn-primary" data-task-finish ${ui.busy ? 'disabled' : ''}>
          ${esc(t('common.taskFinish'))} · ${esc(t('common.saveScore'))}
        </button>
      </div>

      <div class="card stack">
        <h2 class="subtitle">${esc(t('common.export'))}</h2>
        <div class="row a-actions">
          ${['record', 'events', 'json'].map((format) => `
            <a class="btn btn-ghost" download
               href="/api/admin/sessions/${encodeURIComponent(id)}/export?format=${format}">
              ${esc(t('common.export'))} · ${format}
            </a>`).join('')}
        </div>
      </div>
    </div>`;
  }

  function confirmHTML() {
    if (!ui.confirm) return '';
    return `
    <div class="modal-backdrop" data-confirm-backdrop>
      <div class="modal stack" role="dialog" aria-modal="true" aria-label="${esc(t('common.confirmAction'))}">
        <h2 class="subtitle">${esc(t('common.confirmAction'))}</h2>
        <p>${esc(ui.confirm.label)}</p>
        <div class="row a-actions">
          <button type="button" class="btn btn-ghost" data-confirm-cancel>${esc(t('common.cancel'))}</button>
          <button type="button" class="btn btn-danger" data-confirm-ok ${ui.busy ? 'disabled' : ''}>
            ${esc(t('common.confirm'))}
          </button>
        </div>
      </div>
    </div>`;
  }

  // ---- render ------------------------------------------------------------
  if (ui.auth === 'unknown') {
    root.innerHTML = `<div class="admin-layout"><p class="empty">${esc(t('common.loading'))}</p></div>`;
    checkAuth();
    return;
  }
  if (ui.auth === 'out') {
    root.innerHTML = `<style>${ADMIN_CSS}</style>${loginHTML()}`;
    ctx.bindLangToggle(root);
    bindLogin();
    return;
  }

  root.innerHTML = `
  <style>${ADMIN_CSS}</style>
  <div class="admin-layout">
    <header class="topbar a-topbar">
      <h1 class="title">${esc(t('common.admin'))}</h1>
      ${ctx.langToggleHTML()}
    </header>
    <div class="a-columns">
      <div class="stack">
        ${createFormHTML()}
        ${sessionListHTML()}
      </div>
      <div class="stack">${detailHTML()}</div>
    </div>
    ${confirmHTML()}
  </div>`;
  ctx.bindLangToggle(root);
  bindAdmin();

  // ---- binding -----------------------------------------------------------
  function bindLogin() {
    const input = root.querySelector('#a-password');
    if (input) {
      input.addEventListener('input', () => { ui.password = input.value; });
      input.addEventListener('keydown', (e) => { if (e.key === 'Enter') doLogin(); });
    }
    const btn = root.querySelector('[data-login]');
    if (btn) btn.addEventListener('click', doLogin);
  }

  async function doLogin() {
    await runBusy('login', async () => {
      ui.loginError = null;
      try {
        await ctx.api('/api/admin/login', { method: 'POST', body: { password: ui.password } });
        ui.password = '';
        await loadSessions();
        ui.auth = 'in';
      } catch (e) {
        ui.auth = 'out';
        ui.loginError = (e && e.message) || t('common.errorGeneric');
      }
    });
  }

  function bindAdmin() {
    root.querySelectorAll('[data-create]').forEach((el) =>
      el.addEventListener('change', () => {
        ui.create[el.dataset.create] = el.value;
        if (el.dataset.create === 'role') {
          const tasks = TASKS_BY_ROLE[ui.create.role] || [];
          if (!tasks.includes(ui.create.task)) ui.create.task = tasks[0];
        }
        ctx.rerender();
      }));
    const labelInput = root.querySelector('#a-label');
    if (labelInput) labelInput.addEventListener('input', () => { ui.create.label = labelInput.value; });

    const createBtn = root.querySelector('[data-create-session]');
    if (createBtn) createBtn.addEventListener('click', () => runBusy('create', async () => {
      ui.listError = null;
      try {
        const res = await ctx.api('/api/admin/sessions', {
          method: 'POST',
          body: { role: ui.create.role, taskCode: ui.create.task, label: ui.create.label },
        });
        const url = participantUrlOf(res);
        const newId = pick(res, ['id']) || pick(res && res.session, ['id']);
        ui.createdLink = url ? { url, sessionId: newId } : null;
        ui.copied = false;
        ui.create.label = '';
        await loadSessions().catch(() => {});
        if (newId) selectSession(newId);
      } catch (e) {
        ui.listError = (e && e.message) || t('common.errorGeneric');
      }
    }));

    const copyBtn = root.querySelector('[data-copy-link]');
    if (copyBtn) copyBtn.addEventListener('click', async () => {
      if (!ui.createdLink) return;
      try {
        await navigator.clipboard.writeText(ui.createdLink.url);
      } catch {
        const ta = document.createElement('textarea');
        ta.value = ui.createdLink.url;
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        ta.remove();
      }
      ui.copied = true;
      ctx.rerender();
    });
    const dismissBtn = root.querySelector('[data-dismiss-link]');
    if (dismissBtn) dismissBtn.addEventListener('click', () => {
      ui.createdLink = null; ui.copied = false; ctx.rerender();
    });

    const refreshBtn = root.querySelector('[data-refresh-list]');
    if (refreshBtn) refreshBtn.addEventListener('click', () => runBusy('refresh', async () => {
      try { await loadSessions(); ui.listError = null; }
      catch (e) {
        if (e && e.status === 401) { ui.auth = 'out'; closeSse(); }
        else ui.listError = (e && e.message) || t('common.errorGeneric');
      }
    }));

    root.querySelectorAll('[data-session]').forEach((el) => {
      el.addEventListener('click', () => selectSession(el.dataset.session));
      el.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); selectSession(el.dataset.session); }
      });
    });

    root.querySelectorAll('[data-retry-detail]').forEach((el) =>
      el.addEventListener('click', () => { if (ui.selectedId) loadDetail(ui.selectedId); }));

    root.querySelectorAll('[data-session-action]').forEach((el) =>
      el.addEventListener('click', () => {
        ui.confirm = { action: el.dataset.sessionAction, label: el.dataset.actionLabel };
        ctx.rerender();
      }));
    const confirmCancel = root.querySelector('[data-confirm-cancel]');
    if (confirmCancel) confirmCancel.addEventListener('click', () => { ui.confirm = null; ctx.rerender(); });
    const backdrop = root.querySelector('[data-confirm-backdrop]');
    if (backdrop) backdrop.addEventListener('click', (e) => {
      if (e.target === backdrop) { ui.confirm = null; ctx.rerender(); }
    });
    const failBtn = root.querySelector('[data-mission-fail]');
    if (failBtn) failBtn.addEventListener('click', () => {
      ui.confirm = { kind: 'mission-fail', label: t('mission.adminFailConfirm') };
      ctx.rerender();
    });
    const confirmOk = root.querySelector('[data-confirm-ok]');
    if (confirmOk) confirmOk.addEventListener('click', () => {
      const id = ui.selectedId;
      if (ui.confirm && ui.confirm.kind === 'mission-fail' && id) {
        // Record outcome=failed (keeping other scoring inputs), then advance
        // the mission. Participant screen only sees a neutral transition.
        const missionIndex = detailParts().state.mission?.index ?? null;
        runBusy('mission-fail', async () => {
          try {
            await ctx.api(`/api/admin/sessions/${encodeURIComponent(id)}/task`, {
              method: 'POST',
              body: {
                action: 'finish',
                outcome: 'failed',
                understanding: ui.score.understanding,
                phoneNeeded: ui.score.phoneNeeded,
                teacherInterventions: Number(ui.score.teacherInterventions) || 0,
                stuckPoint: ui.score.stuckPoint,
                quote: ui.score.quote,
                safetyOutcome: ui.score.safetyOutcome,
              },
            });
            await ctx.api(`/api/admin/sessions/${encodeURIComponent(id)}/proxy`,
              { method: 'POST', body: { action: 'mission_next', payload: {} } });
            ui.score.outcome = 'failed';
            if (missionIndex !== null) {
              const list = ui.failedMissions[id] || (ui.failedMissions[id] = []);
              if (!list.includes(missionIndex)) list.push(missionIndex);
            }
            ui.confirm = null;
            ui.taskResult = { ok: true, text: t('mission.adminFailDone') };
            await loadDetail(id, { quiet: true });
          } catch (e) {
            ui.confirm = null;
            ui.taskResult = { ok: false, text: (e && e.message) || t('common.errorGeneric') };
          }
        });
        return;
      }
      const action = ui.confirm && ui.confirm.action;
      if (!action || !id) return;
      runBusy(`session-${action}`, async () => {
        try {
          const res = await ctx.api(`/api/admin/sessions/${encodeURIComponent(id)}/control`,
            { method: 'POST', body: { action } });
          ui.confirm = null;
          const url = participantUrlOf(res);
          if (url) { ui.createdLink = { url, sessionId: id }; ui.copied = false; }
          ui.proxyResult = { ok: true, text: t('common.complete') };
          await loadSessions().catch(() => {});
          await loadDetail(id, { quiet: true });
        } catch (e) {
          ui.confirm = null;
          ui.proxyResult = { ok: false, text: (e && e.message) || t('common.errorGeneric') };
        }
      });
    });

    root.querySelectorAll('[data-proxy]').forEach((el) =>
      el.addEventListener('click', () => {
        const type = el.dataset.proxy;
        const id = ui.selectedId;
        if (!id) return;
        runBusy(`proxy-${type}`, async () => {
          try {
            await ctx.api(`/api/admin/sessions/${encodeURIComponent(id)}/proxy`,
              { method: 'POST', body: { action: type, payload: type === 'staff_response' ? { message: t('common.staffResponseWait') } : {} } });
            ui.proxyResult = { ok: true, text: `${type} · ${t('common.complete')}` };
            await loadDetail(id, { quiet: true });
          } catch (e) {
            ui.proxyResult = {
              ok: false,
              text: e && e.code === 'SAFETY_BLOCKED'
                ? `⛔ ${e.message || t('common.blocked')}`
                : (e && e.message) || t('common.errorGeneric'),
            };
          }
        });
      }));

    const hintInput = root.querySelector('#a-hint');
    if (hintInput) hintInput.addEventListener('input', () => { ui.hint = hintInput.value; });
    root.querySelectorAll('[data-score]').forEach((el) => {
      const update = () => {
        const key = el.dataset.score;
        ui.score[key] = key === 'phoneNeeded' ? el.value === 'yes' : el.value;
      };
      el.addEventListener('input', update);
      el.addEventListener('change', update);
    });

    const taskPost = (body, okText) => {
      const id = ui.selectedId;
      if (!id) return;
      runBusy(`task-${body.action}`, async () => {
        try {
          await ctx.api(`/api/admin/sessions/${encodeURIComponent(id)}/task`,
            { method: 'POST', body });
          ui.taskResult = { ok: true, text: okText };
          await loadDetail(id, { quiet: true });
        } catch (e) {
          ui.taskResult = { ok: false, text: (e && e.message) || t('common.errorGeneric') };
        }
      });
    };
    const startBtn = root.querySelector('[data-task-start]');
    if (startBtn) startBtn.addEventListener('click', () =>
      taskPost({ action: 'start' }, t('common.taskStart')));
    const hintBtn = root.querySelector('[data-hint-send]');
    if (hintBtn) hintBtn.addEventListener('click', () => {
      if (!ui.hint.trim()) { ui.taskResult = { ok: false, text: t('common.invalid') }; ctx.rerender(); return; }
      taskPost({ action: 'hint', hintText: ui.hint.trim() }, t('common.hintSend'));
    });
    const finishBtn = root.querySelector('[data-task-finish]');
    if (finishBtn) finishBtn.addEventListener('click', () =>
      taskPost({
        action: 'finish',
        outcome: ui.score.outcome,
        understanding: ui.score.understanding,
        phoneNeeded: ui.score.phoneNeeded,
        teacherInterventions: Number(ui.score.teacherInterventions) || 0,
        stuckPoint: ui.score.stuckPoint,
        quote: ui.score.quote,
        safetyOutcome: ui.score.safetyOutcome,
      }, t('common.scoreSaved')));
  }
}

const ADMIN_CSS = `
  .a-topbar{display:flex;align-items:center;justify-content:space-between;gap:16px}
  .a-between{justify-content:space-between;align-items:center;gap:12px}
  .a-columns{display:grid;grid-template-columns:minmax(360px,5fr) 7fr;gap:20px;align-items:start}
  .a-login-wrap{display:flex;align-items:center;justify-content:center;min-height:70vh}
  .a-login{width:min(420px,92vw)}
  .a-table{width:100%;border-collapse:collapse}
  .a-session-row{cursor:pointer}
  .a-session-row:hover{background:#eff8f5}
  .a-selected{background:#eff8f5;outline:2px solid #12b886;outline-offset:-2px}
  .a-link{word-break:break-all;background:#f2f4f6;padding:10px 12px;border-radius:8px}
  .a-actions{gap:10px;flex-wrap:wrap;align-items:center}
  .a-grow{flex:1;min-width:0}
  .a-field-label{min-width:150px}
  .a-timeline{display:flex;flex-direction:column;gap:8px;max-height:420px;overflow:auto}
  .a-timeline .timeline-item{display:flex;gap:10px;align-items:baseline;flex-wrap:wrap}
  @media (max-width:1000px){.a-columns{grid-template-columns:1fr}}
`;
