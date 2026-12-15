// Participant mission sheet: shows ONE mission at a time (per the printed
// mission sheet), advances sequentially when completion is detected from
// server state, with a participant "done" button for look-up missions and
// facilitator override from the admin page (mission_next / mission_prev).
// Mission progress lives in session state (state.mission) so admin and
// participant stay in sync over SSE.

export const MISSION_KEYS = {
  guardian: ['mission.guardian1', 'mission.guardian2', 'mission.guardian3', 'mission.guardian4'],
  kiosk: ['mission.kiosk1', 'mission.kiosk2', 'mission.kiosk3', 'mission.kiosk4'],
  teacher: ['mission.teacher1', 'mission.teacher2', 'mission.teacher3'],
};

// Missions where completion is a look-up / understanding check: show a
// participant done-button in addition to (or instead of) auto detection.
const DONE_BUTTON = new Set(['guardian:2', 'guardian:3', 'kiosk:2', 'kiosk:3']);

export function missionBaseline(state) {
  const h = state?.handover || {};
  return {
    agents: state?.agents?.length ?? 0,
    assignmentAgentId: state?.assignment?.agentId ?? null,
    handoverState: h.state ?? null,
    verifiedAt: h.verifiedAt ?? null,
    handedOverAt: h.handedOverAt ?? null,
    staffCallId: state?.staffCall?.id ?? null,
    staffCallStatus: state?.staffCall?.status ?? null,
  };
}

// Pure completion check against the baseline captured when the mission
// was first shown, so a state reached in a previous mission does not
// instantly complete the next one.
export function isMissionComplete(role, index, state, base) {
  if (!state || !base) return false;
  const h = state.handover || {};
  const verifiedNew = Boolean(h.verifiedAt) && h.verifiedAt !== base.verifiedAt;
  const handedNew = h.state === 'handed_over' && h.handedOverAt !== base.handedOverAt;
  const key = `${role}:${index}`;
  switch (key) {
    case 'guardian:0': // P1 register new agent
      return (state.agents?.length ?? 0) > base.agents;
    case 'guardian:1': // P2 change today's assignee
      return Boolean(state.assignment?.agentId) && state.assignment.agentId !== base.assignmentAgentId;
    case 'guardian:2': // P3 check handover progress (admin progresses it)
      return handedNew;
    case 'guardian:3': // P4 look up yesterday's record (done button)
      return false;
    case 'kiosk:0': // A1 normal pickup: identity + authority verified
    case 'kiosk:1': // A2 first visit: code verification completes
      return verifiedNew || handedNew;
    case 'kiosk:2': // A3 auth failure: participant calls staff
      return Boolean(state.staffCall?.id) && state.staffCall.id !== base.staffCallId;
    case 'kiosk:3': // A4 unregistered: guidance shown, done button confirms
      return false;
    case 'teacher:0': // T1 handover complete
    case 'teacher:2': // T3 same-name child handover complete
      return handedNew;
    case 'teacher:1': // T2 staff call answered
      return ['answered', 'closed'].includes(state.staffCall?.status)
        && state.staffCall.status !== base.staffCallStatus;
    default:
      return false;
  }
}

let overlay = null;
let collapsed = false;
let celebrating = false;
let advancing = false;
let lastShownKey = null;
let lastMissionPos = null; // { sessionId, index, finished }
let transitioning = false;
let suppressTransition = false; // set when advance was initiated locally

function baselineFor(sessionId, index, state) {
  const key = `bujikaeru.mission.base.${sessionId}.${index}`;
  try {
    const saved = localStorage.getItem(key);
    if (saved) return JSON.parse(saved);
    const base = missionBaseline(state);
    localStorage.setItem(key, JSON.stringify(base));
    return base;
  } catch {
    return missionBaseline(state);
  }
}

function clearBaseline(sessionId, index) {
  try { localStorage.removeItem(`bujikaeru.mission.base.${sessionId}.${index}`); } catch { /* ignore */ }
}

export function renderMission(ctx) {
  const snapshot = ctx.snapshot;
  const role = snapshot?.session?.role;
  const keys = MISSION_KEYS[role];
  if (!keys) return;
  const mission = snapshot.state?.mission
    || { index: 0, total: keys.length, done: [], finished: false };
  const { t, esc } = ctx;

  if (!overlay) {
    overlay = document.createElement('div');
    overlay.id = 'mission-overlay';
    document.body.appendChild(overlay);
  }
  overlay.className = `mission-overlay mission-${role}`;

  const showKey = `${snapshot.session.id}:${mission.index}:${mission.finished}`;
  if (showKey !== lastShownKey) {
    // Mission advanced externally (facilitator moved on, e.g. after marking
    // the task failed): show a neutral transition, never the word "failed".
    const prev = lastMissionPos;
    const movedForward = prev && prev.sessionId === snapshot.session.id
      && !prev.finished
      && (mission.finished || mission.index > prev.index);
    lastShownKey = showKey;
    collapsed = false; // a new mission always appears expanded
    if (movedForward && !suppressTransition && !celebrating) {
      transitioning = true;
      overlay.innerHTML = `
        <div class="mission-card mission-celebrate" role="status">
          <div class="mission-frog" aria-hidden="true">🐸</div>
          <p class="mission-done-text">${esc(t('mission.transitionNext'))}</p>
        </div>`;
      setTimeout(() => { transitioning = false; ctx.rerender(); }, 1800);
    }
    suppressTransition = false;
  }
  lastMissionPos = { sessionId: snapshot.session.id, index: mission.index, finished: mission.finished };
  if (transitioning) return;

  const base = baselineFor(snapshot.session.id, mission.index, snapshot.state);
  const complete = !mission.finished && !celebrating
    && isMissionComplete(role, mission.index, snapshot.state, base);

  if (complete && !advancing) {
    celebrating = true;
    overlay.innerHTML = `
      <div class="mission-card mission-celebrate" role="status">
        <div class="mission-frog" aria-hidden="true">🐸</div>
        <p class="mission-done-text">${esc(t('mission.completed'))}</p>
      </div>`;
    setTimeout(async () => {
      celebrating = false;
      advancing = true;
      suppressTransition = true;
      clearBaseline(snapshot.session.id, mission.index);
      try { await ctx.action('mission', { op: 'advance', via: 'auto' }); }
      catch { /* facilitator can force-advance from admin */ }
      advancing = false;
      ctx.rerender();
    }, 2200);
    return;
  }
  if (celebrating) return;

  if (mission.finished) {
    overlay.innerHTML = collapsed
      ? `<button type="button" class="mission-pill" data-mission-toggle>🐸 ${esc(t('mission.show'))}</button>`
      : `<div class="mission-card" role="status">
           <div class="mission-head"><span class="mission-label">🐸 ${esc(t('mission.allDoneTitle'))}</span>
             <button type="button" class="mission-toggle" data-mission-toggle>${esc(t('mission.hide'))}</button></div>
           <p class="mission-body">${esc(t('mission.allDoneBody'))}</p>
         </div>`;
  } else if (collapsed) {
    overlay.innerHTML = `<button type="button" class="mission-pill" data-mission-toggle>
      🐸 ${esc(t('mission.label', { current: mission.index + 1, total: mission.total }))} · ${esc(t('mission.show'))}</button>`;
  } else {
    const doneBtn = DONE_BUTTON.has(`${role}:${mission.index}`)
      ? `<button type="button" class="mission-done-btn" data-mission-done>${esc(t('mission.doneButton'))}</button>`
      : '';
    overlay.innerHTML = `
      <div class="mission-card" role="note" aria-label="${esc(t('mission.label', { current: mission.index + 1, total: mission.total }))}">
        <div class="mission-head">
          <span class="mission-label">🐸 ${esc(t('mission.label', { current: mission.index + 1, total: mission.total }))}</span>
          <span class="mission-dots" aria-hidden="true">${keys.map((_, i) =>
            `<span class="mission-dot${mission.done.includes(i) ? ' is-done' : i === mission.index ? ' is-current' : ''}"></span>`).join('')}</span>
          <button type="button" class="mission-toggle" data-mission-toggle>${esc(t('mission.hide'))}</button>
        </div>
        <p class="mission-body">${esc(t(keys[mission.index]))}</p>
        ${doneBtn}
      </div>`;
  }

  overlay.querySelectorAll('[data-mission-toggle]').forEach((el) =>
    el.addEventListener('click', () => { collapsed = !collapsed; renderMission(ctx); }));
  const doneEl = overlay.querySelector('[data-mission-done]');
  if (doneEl) doneEl.addEventListener('click', async () => {
    if (advancing) return;
    advancing = true;
    suppressTransition = true;
    clearBaseline(snapshot.session.id, mission.index);
    try { await ctx.action('mission', { op: 'advance', via: 'participant' }); }
    catch { /* facilitator can force-advance from admin */ }
    advancing = false;
    ctx.rerender();
  });
}
