// Shared UI helpers for guardian / kiosk / teacher / admin screens.

export function esc(s) {
  return String(s ?? '')
    .replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;').replaceAll("'", '&#39;');
}

export function fmtTime(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) {
    const m = String(iso).match(/(\d{1,2}):(\d{2})/);
    return m ? `${m[1].padStart(2, '0')}:${m[2]}` : String(iso);
  }
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

export function fmtDate(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso).slice(0, 10);
  return `${d.getFullYear()}/${String(d.getMonth() + 1).padStart(2, '0')}/${String(d.getDate()).padStart(2, '0')}`;
}

export function avatar(name, size) {
  const initial = esc(String(name ?? '?').trim().charAt(0) || '?');
  const style = size ? ` style="width:${Number(size)}px;height:${Number(size)}px;font-size:${Math.round(Number(size) * 0.42)}px"` : '';
  return `<span class="avatar" aria-hidden="true"${style}>${initial}</span>`;
}

export function badge(text, kind = 'gray') {
  const k = ['green', 'red', 'gray'].includes(kind) ? kind : 'gray';
  return `<span class="badge badge-${k}">${esc(text)}</span>`;
}

let toastTimer = null;
export function toast(msg) {
  if (typeof document === 'undefined') return;
  let el = document.querySelector('.toast');
  if (!el) {
    el = document.createElement('div');
    el.className = 'toast';
    el.setAttribute('role', 'status');
    document.body.appendChild(el);
  }
  el.textContent = String(msg ?? '');
  el.classList.add('is-visible');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('is-visible'), 2600);
}

/**
 * Scale a fixed-size stage (w x h design pixels) down to fit its container.
 * The stage element is expected to have explicit width/height via CSS class
 * (phone / kiosk-stage / teacher-stage); we apply a transform scale and
 * reserve the scaled box size on the wrapper so layout stays correct.
 * Returns a cleanup function that removes the resize listener.
 */
export function fitStage(container, w, h) {
  if (!container || typeof window === 'undefined') return () => {};
  const stage = container.firstElementChild || container;
  const apply = () => {
    const availW = container.clientWidth || window.innerWidth;
    const availH = container.clientHeight || window.innerHeight;
    const scale = Math.min(1, availW / w, availH / h);
    stage.style.transformOrigin = 'top left';
    stage.style.transform = `scale(${scale})`;
    container.style.width = `${Math.round(w * scale)}px`;
    container.style.height = `${Math.round(h * scale)}px`;
    container.dataset.scale = String(scale);
  };
  apply();
  window.addEventListener('resize', apply);
  return () => window.removeEventListener('resize', apply);
}
