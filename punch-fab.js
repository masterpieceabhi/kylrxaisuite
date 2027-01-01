/**
 * A round clock button on every signed-in page, for every role, that opens the clock in/out page.
 * A green dot shows when the person is clocked in. Shown for US/CA companies only (India keeps its
 * own attendance screens). Loaded from firebase-config.js.
 */
import { auth, onAuthStateChanged } from './firebase-config.js';

const SKIP = /\/(login|signup|index|punch|kiosk|employee-login|hrms-login|manager-login|onboarding-invite|onboarding-wizard|us-onboarding)\.html$|\/$/;

const SIZE = 60;
const MARGIN = 18;
const POS_KEY = 'punchFabPos';

// Height of whatever sits at the bottom of the page (footer or bottom tab bar), so the default spot is just above it
function bottomBlockHeight() {
  let h = 0;
  document.querySelectorAll('footer, .tabbar, .legal').forEach((el) => {
    const r = el.getBoundingClientRect();
    if (r.height && r.bottom >= window.innerHeight - 2) h = Math.max(h, r.height);
  });
  return h;
}

function clampPos(left, top) {
  const maxLeft = window.innerWidth - SIZE - 4;
  const maxTop = window.innerHeight - SIZE - 4;
  return { left: Math.min(Math.max(4, left), Math.max(4, maxLeft)), top: Math.min(Math.max(4, top), Math.max(4, maxTop)) };
}

function defaultPos() {
  return clampPos(window.innerWidth - SIZE - MARGIN, window.innerHeight - SIZE - MARGIN - bottomBlockHeight());
}

function savedPos() {
  try {
    const p = JSON.parse(localStorage.getItem(POS_KEY) || 'null');
    return p && Number.isFinite(p.left) && Number.isFinite(p.top) ? p : null;
  } catch (_) { return null; }
}

function placeFab(a, pos) {
  const p = clampPos(pos.left, pos.top);
  a.style.left = `${p.left}px`;
  a.style.top = `${p.top}px`;
}

function makeDraggable(a) {
  let start = null;
  let moved = false;
  a.addEventListener('pointerdown', (e) => {
    start = { x: e.clientX, y: e.clientY, left: a.offsetLeft, top: a.offsetTop };
    moved = false;
    a.setPointerCapture(e.pointerId);
  });
  a.addEventListener('pointermove', (e) => {
    if (!start) return;
    const dx = e.clientX - start.x;
    const dy = e.clientY - start.y;
    if (!moved && Math.hypot(dx, dy) < 6) return;
    moved = true;
    placeFab(a, { left: start.left + dx, top: start.top + dy });
  });
  const end = () => {
    if (!start) return;
    if (moved) localStorage.setItem(POS_KEY, JSON.stringify({ left: a.offsetLeft, top: a.offsetTop }));
    start = null;
  };
  a.addEventListener('pointerup', end);
  a.addEventListener('pointercancel', end);
  // a drag should not also open the clock page
  a.addEventListener('click', (e) => { if (moved) { e.preventDefault(); moved = false; } });
  window.addEventListener('resize', () => placeFab(a, savedPos() || defaultPos()));
}

function mount(state) {
  if (document.getElementById('punchFab')) return;
  const a = document.createElement('a');
  a.id = 'punchFab';
  a.href = 'punch.html';
  a.setAttribute('aria-label', state === 'out' ? 'Clock in or out' : 'You are clocked in. Open clock');
  a.style.cssText = `position:fixed;left:0;top:0;z-index:150;width:${SIZE}px;height:${SIZE}px;border-radius:50%;background:#0f172a;color:#fff;display:grid;place-items:center;box-shadow:0 8px 22px rgba(15,23,42,.35);text-decoration:none;touch-action:none;cursor:grab;user-select:none`;
  a.innerHTML = '<svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>'
    + `<span id="punchFabDot" style="position:absolute;top:4px;right:4px;width:16px;height:16px;border-radius:50%;border:2px solid #fff;background:${state === 'out' ? '#94a3b8' : '#22c55e'}"></span>`;
  document.body.appendChild(a);
  placeFab(a, savedPos() || defaultPos());
  makeDraggable(a);
}

// Only on the Home page (us-home.html), never inside the sheet: the clock card on Home is the main place to clock in
if (/\/us-home\.html$/.test(window.location.pathname) && new URLSearchParams(window.location.search).get('embed') !== '1') {
  onAuthStateChanged(auth, async (user) => {
    if (!user) return;
    try {
      const token = await user.getIdToken();
      const res = await fetch('/api/time/status', { headers: { Authorization: `Bearer ${token}` } });
      if (!res.ok) return;
      const json = await res.json();
      if (json.country === 'IN') return;
      mount(json.status.state);
    } catch (_) {}
  });
}
