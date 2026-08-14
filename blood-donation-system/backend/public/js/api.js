// ===== Shared helpers used across all pages =====

const API = {
  base: '/api',
  headers() {
    const token = localStorage.getItem('token');
    const h = { 'Content-Type': 'application/json' };
    if (token) h['Authorization'] = 'Bearer ' + token;
    return h;
  },
  async get(path) {
    const r = await fetch(this.base + path, { headers: this.headers() });
    return handle(r);
  },
  async post(path, body) {
    const r = await fetch(this.base + path, { method: 'POST', headers: this.headers(), body: JSON.stringify(body) });
    return handle(r);
  },
  async put(path, body) {
    const r = await fetch(this.base + path, { method: 'PUT', headers: this.headers(), body: JSON.stringify(body) });
    return handle(r);
  },
  async patch(path, body) {
    const r = await fetch(this.base + path, { method: 'PATCH', headers: this.headers(), body: JSON.stringify(body) });
    return handle(r);
  },
  async del(path) {
    const r = await fetch(this.base + path, { method: 'DELETE', headers: this.headers() });
    return handle(r);
  }
};

async function handle(r) {
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(data.error || 'Request failed');
  return data;
}

function getUser() {
  try { return JSON.parse(localStorage.getItem('user')); } catch { return null; }
}
function isLoggedIn() { return !!localStorage.getItem('token'); }
function logout() { localStorage.removeItem('token'); localStorage.removeItem('user'); window.location.href = 'index.html'; }

function toast(msg, type = 'success') {
  let el = document.querySelector('.toast');
  if (!el) {
    el = document.createElement('div');
    el.className = 'toast';
    document.body.appendChild(el);
  }
  el.textContent = msg;
  el.className = 'toast show ' + type;
  clearTimeout(el._t);
  el._t = setTimeout(() => el.classList.remove('show'), 3200);
}

// ---- Shared nav bar rendering ----
function renderNav(active) {
  const user = getUser();
  const container = document.getElementById('nav-root');
  if (!container) return;

  const links = [
    ['index.html', 'Home'],
    ['donors.html', 'Find Donors'],
    ['request.html', 'Request Blood'],
  ];
  if (isLoggedIn() && user?.role === 'donor') links.push(['dashboard.html', 'My Dashboard']);
  if (isLoggedIn() && user?.role === 'admin') links.push(['admin.html', 'Admin Panel']);

  const linksHtml = links.map(([href, label]) =>
    `<a href="${href}" class="${active === href ? 'active' : ''}">${label}</a>`
  ).join('');

  const ctaHtml = isLoggedIn()
    ? `<span class="muted mono" style="font-size:.8rem">${user.name}</span><button class="btn btn-outline btn-sm" onclick="logout()">Log out</button>`
    : `<a href="login.html" class="btn btn-outline btn-sm">Log in</a><a href="register.html" class="btn btn-primary btn-sm">Become a donor</a>`;

  container.innerHTML = `
    <div class="nav-inner">
      <a href="index.html" class="brand"><span class="dot"></span>RaktoLink</a>
      <button class="hamburger" onclick="document.querySelector('.nav-links').classList.toggle('open')">&#9776;</button>
      <div class="nav-links">${linksHtml}</div>
      <div class="nav-cta">${ctaHtml}</div>
    </div>`;
}

// ---- Signature ECG pulse-line SVG (used as hero art + section dividers) ----
function pulseSVG(w = 560, h = 160, className = 'pulse-line') {
  const mid = h / 2;
  const d = `M0,${mid} L${w*0.14},${mid} L${w*0.20},${mid-14} L${w*0.24},${mid+14} L${w*0.28},${mid} L${w*0.36},${mid} L${w*0.40},${mid-h*0.38} L${w*0.44},${mid+h*0.34} L${w*0.48},${mid} L${w*0.60},${mid} L${w*0.65},${mid-10} L${w*0.70},${mid+10} L${w*0.74},${mid} L${w},${mid}`;
  return `<svg class="${className}" viewBox="0 0 ${w} ${h}" xmlns="http://www.w3.org/2000/svg" preserveAspectRatio="none">
    <path d="${d}" />
  </svg>`;
}

function dividerPulse() {
  return pulseSVG(1000, 28, 'divider-pulse path-only');
}

// ---- District & blood group constants ----
const DISTRICTS = ['Dhaka','Chattogram','Sylhet','Rajshahi','Khulna','Barishal','Rangpur','Mymensingh','Comilla','Gazipur'];
const BLOOD_GROUPS = ['A+','A-','B+','B-','AB+','AB-','O+','O-'];

function fillSelect(select, items, placeholder) {
  select.innerHTML = (placeholder ? `<option value="">${placeholder}</option>` : '') +
    items.map(i => `<option value="${i}">${i}</option>`).join('');
}

function fmtDate(d) {
  if (!d) return '—';
  return new Date(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
}

function requireAuth(role) {
  if (!isLoggedIn()) { window.location.href = 'login.html'; return false; }
  if (role && getUser()?.role !== role) { window.location.href = 'index.html'; return false; }
  return true;
}
