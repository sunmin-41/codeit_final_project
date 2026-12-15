// Bujikaeru UT — teacher tablet screens drawn from the original frames
// (S104–S117, Untitled.fig). Copy is the original's (verbatim); only the
// handover child's live state (佐藤 陽翔) and the buttons are bound to the
// session. Buttons reuse teacher.js's data-* action contract.
import { figScreen, registerFig } from './fig.js?v=20261215b';
import { FIG } from './fig-spec-teacher.js?v=20261215b';

registerFig(FIG);

const NAV = [
  { box: [184, 17, 94, 40], go: 'home' },
  { box: [284, 17, 96, 40], go: 'gate' },
  { box: [389, 17, 78, 40], go: 'attendance' },
  { box: [477, 17, 96, 40], go: 'children' },
];
const hot = (box, attr, label) => `<button class="fig-hot" style="left:${box[0]}px;top:${box[1]}px;width:${box[2]}px;height:${box[3]}px" ${attr} aria-label="${label || ''}"></button>`;
const navHot = () => NAV.map((n) => hot(n.box, `data-go="${n.go}"`, n.go)).join('');
const cover = (box, color = '#fff', radius = 0) => ({ box, color, radius });

/**
 * @returns {string|null} screen html, or null when no original frame covers the state
 * v: { screen, modal, segment, hState, staffActive, notice, blocked, error, identityPending, gateWho, talking }
 */
export function teacherFigHTML(v) {
  const prep = ['prep_started', 'gate_opened'].includes(v.hState);
  const handed = v.hState === 'handed_over';
  const atGate = ['verified', 'prep_started', 'gate_opened'].includes(v.hState);
  const toast = (v.blocked || v.error)
    ? `<div class="tf-toast tf-toast-err" role="alert">${escHtml(v.blocked || v.error)}</div>` : '';

  if (v.identityPending && (v.screen === 'gateDetail' || v.modal === 'handover')) return null; // T3 keeps the identity UI

  // ---------- modals over gate detail ----------
  if (v.modal === 'gateOpen') {
    const who = v.gateWho || 'agent';
    const chips = { agent: [345, 425, 256, 56], guardian: [609, 425, 256, 56], visitor: [345, 489, 256, 56], other: [609, 489, 256, 56] };
    return figScreen('S109', {
      // Selected chip styling follows the original (agent selected); other selections move the highlight.
      extra: navHot() + Object.entries(chips).map(([k, b]) => hot(b, `data-gate-who="${k}"`, k)).join('')
        + hot([505, 585, 148, 60], 'data-close-modal-btn', 'cancel') + hot([665, 585, 200, 60], 'data-act="gate-open"', 'open') + toast,
    });
  }
  if (v.modal === 'staff') {
    const keys = ['common.staffWait', 'common.staffBox', 'common.staffComing', 'common.staffRegisterFirst'];
    const rows = [[563, 324, 400, 52], [563, 388, 400, 52], [563, 452, 400, 52], [563, 516, 400, 52]];
    return figScreen('S110', {
      extra: navHot() + rows.map((b, i) => hot(b, `data-staff-msg="${keys[i]}"`, keys[i])).join('')
        + hot([247, 620, 301, 60], 'data-talk', 'talk') + hot([560, 620, 196, 60], 'data-open-gate', 'gate')
        + hot([768, 620, 196, 60], 'data-act="staff-close"', 'end') + toast,
    });
  }
  if (v.modal === 'handover' || v.modal === 'prep') {
    return figScreen('S112', {
      extra: navHot() + hot([505, 546, 148, 60], 'data-close-modal-btn', 'cancel')
        + hot([665, 546, 200, 60], `data-act="${v.modal === 'prep' ? 'prep-confirm' : 'handover'}"`, 'handover') + toast,
    });
  }

  // ---------- full screens ----------
  if (v.screen === 'gateDetail') {
    const sid = v.notice && prep ? 'S111' : 'S108';
    const primary = prep ? 'data-open-handover' : 'data-act="prep-confirm"';
    return figScreen(sid, {
      extra: navHot() + hot([16, 92, 44, 44], 'data-go="gate"', 'back')
        + hot([762, 666, 194, 52], 'data-go="records"', 'records') + hot([968, 666, 194, 52], 'data-open-gate', 'gate')
        + hot([762, 730, 400, 52], primary, 'primary') + toast,
    });
  }
  if (v.screen === 'gate') {
    if (!atGate && !v.staffActive) {
      return figScreen('S106', {
        extra: navHot() + hot([48, 705, 343, 52], 'data-go="records"', 'records') + toast,
      });
    }
    return figScreen('S105', {
      extra: navHot() + hot([742, 210, 420, 77], 'data-go="gateDetail"', 'detail')
        + hot([742, 299, 420, 77], 'data-open-staff', 'staff') + hot([48, 733, 160, 52], 'data-go="records"', 'records')
        + hot([220, 733, 160, 52], 'data-open-gate', 'gate') + hot([392, 733, 286, 52], 'data-open-staff', 'staff')
        + hot([36, 178, 670, 500], 'data-go="gateDetail"', 'camera') + toast,
    });
  }
  if (v.screen === 'records') {
    return figScreen('S107', { extra: navHot() + hot([16, 94, 48, 48], 'data-go="gate"', 'back') + toast });
  }
  if (v.screen === 'attendance') {
    const pickup = v.segment !== 'arrival';
    const segs = hot([206, 104, 61, 32], 'data-segment="arrival"', 'arrival') + hot([267, 104, 61, 32], 'data-segment="pickup"', 'pickup');
    if (!pickup) return figScreen('S113', { extra: navHot() + segs + hot([110, 368, 1076, 60], 'data-child="child-1"', 'child') + toast });
    const primary = atGate && !prep ? 'data-act="prep-confirm"' : prep ? 'data-open-handover' : 'disabled';
    return figScreen('S114', {
      extra: navHot() + segs + hot([110, 440, 660, 60], 'data-child="child-1"', 'child')
        + hot([782, 450, 136, 40], primary, 'primary') + toast,
    });
  }
  if (v.screen === 'children' || v.screen === 'childDetail') {
    if (v.modal === 'childEdit') {
      return figScreen('S117', { extra: navHot() + hot([345, 574, 148, 60], 'data-close-modal-btn', 'cancel') + hot([505, 574, 360, 60], 'data-close-modal-btn', 'save') + toast });
    }
    const sid = v.notice && prep ? 'S116' : 'S115';
    const primary = atGate && !prep ? 'data-act="prep-confirm"' : prep ? 'data-open-handover' : 'disabled';
    return figScreen(sid, {
      extra: navHot() + hot([670, 444, 58, 40], 'data-child-edit', 'edit') + hot([781, 736, 369, 58], primary, 'primary') + toast,
    });
  }
  // home
  const o = { text: {}, style: {}, cover: [] };
  if (prep) {
    o.text['0:1490'] = '佐藤 陽翔 · 準備中';
    o.text['0:1496'] = '引き渡し完了';
    o.text['0:1569'] = '準備中';
  } else if (handed) {
    for (const id of ['0:1490', '0:1492', '0:1493', '0:1494', '0:1496']) o.text[id] = null;
    o.cover.push(cover([48, 633, 422, 64]));
    o.text['0:1464'] = '2';
    o.text['0:1569'] = '降園';
    for (const id of ['0:1559', '0:1563', '0:1565', '0:1566', '0:1569']) o.style[id] = 'color:#E5E8EB';
  } else if (!atGate) {
    for (const id of ['0:1490', '0:1492', '0:1493', '0:1494', '0:1496']) o.text[id] = null;
    o.cover.push(cover([48, 633, 422, 64]));
    o.text['0:1464'] = '2';
    o.text['0:1569'] = '園内';
    o.style['0:1569'] = 'color:#191F28';
  }
  const btn = prep ? 'data-open-handover' : atGate ? 'data-act="prep-confirm"' : 'disabled';
  o.extra = navHot() + hot([36, 190, 446, 225], 'data-go="gate"', 'camera')
    + ((atGate || prep) ? hot([48, 633, 280, 64], 'data-go="gateDetail"', 'detail') + hot([338, 645, 132, 44], btn, 'primary') : '')
    + hot([538, 482, 624, 65], 'data-child="child-1"', 'child') + toast;
  return figScreen('S104', o);
}

function escHtml(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

export const TEACHER_FIG_CSS = `
.tf-toast{position:absolute;left:50%;bottom:32px;transform:translateX(-50%);z-index:70;padding:14px 24px;border-radius:12px;background:rgba(25,31,40,.9);color:#fff;font-size:16px;font-weight:700;white-space:nowrap}
.tf-toast-err{background:#AD0505}
`;
