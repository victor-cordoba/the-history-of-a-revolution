// The History of a Revolution. One canvas is the wall; pages open over it. No dependencies.
const $ = (s, el = document) => el.querySelector(s);
const clamp = (n, a, b) => Math.min(b, Math.max(a, n));
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const coarse = matchMedia('(pointer: coarse)');
const dpr = () => Math.min(devicePixelRatio || 1, 3);
const ease = t => 1 - (1 - t) ** 4;
const EASE = 'cubic-bezier(.32,.72,0,1)';
const esc = s => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
// Only paired ** marks carry emphasis from the exhibition copy.
const rich = s => esc(s).replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
// Language: English by default, Spanish with ?lang=es or /es/. The choice is remembered.
const LANG = (() => {
  const q = new URLSearchParams(location.search).get('lang');
  if (q === 'es' || q === 'en') { try { localStorage.setItem('lang', q); } catch {} history.replaceState(history.state, '', location.pathname + location.hash); return q; }
  try { return localStorage.getItem('lang') === 'es' ? 'es' : 'en'; } catch { return 'en'; }
})();
const ES = {
  'The History of a Revolution': 'La historia de una revolución', 'Entrance': 'Entrada', 'Works': 'Obras', 'Exit': 'Salida',
  'Pinch to zoom · Tap a poster or text': 'Pellizca para acercar · Toca un cartel o un texto',
  'Scroll to zoom · Click a poster or text': 'Usa la rueda para acercar · Pulsa un cartel o un texto',
  'Back': 'Atrás', 'Download': 'Descargar', 'References': 'Referencias', 'Share': 'Compartir', 'Show on wall': 'Ver en el muro',
  'Link copied': 'Enlace copiado', 'Fit wall': 'Ver el muro', 'Close': 'Cerrar', 'Close preview': 'Cerrar vista previa',
  'Original source': 'Fuente original', 'Previous reference': 'Referencia anterior', 'Next reference': 'Referencia siguiente', 'Enlarge': 'Ampliar',
  'Copy': 'Copiar', 'Copied': 'Copiado', 'Copied. Paste in your chat.': 'Copiado. Pégalo en tu chat.', 'Get all 13': 'Descargar los 13',
  'Copy a sticker and paste it into a chat.': 'Copia un sticker y pégalo en un chat.',
  'Press and hold the image to copy or save it, or download the PNG.': 'Mantén pulsada la imagen para copiarla o guardarla, o descarga el PNG.',
  'Copy the link to the stickers': 'Copia el enlace a los stickers', 'view full screen': 'ver a pantalla completa',
  'The exhibition wall with 31 posters, the entrance text and the exit text. Use the list of works to open one.': 'El muro de la exposición con 31 carteles, el texto de entrada y el de salida. Usa la lista de obras para abrir uno.',
};
const t = s => LANG === 'es' ? ES[s] ?? s : s;
const icon = d => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;
const ICON = { back: 'M15 5l-7 7 7 7', down: 'M12 4v11M7.5 11l4.5 4.5 4.5-4.5M5 20h14', out: 'M7 17L17 7M9 7h8v8', wall: 'M4 5h7v9H4zM14 5h6v5h-6zM14 13h6v6h-6zM4 17h7v2H4z', share: 'M12 15V4M8 7.5L12 3.5l4 4M7 11H5v9h14v-9h-2' };

/* ---------- Images: each poster has several sizes; only what the eye needs is loaded ---------- */
const images = {
  held: new Map(), busy: new Set(), failed: new Map(), queue: [], onload: () => {},
  key: (w, s) => `${w.slug}.${w.v}.${s}`,
  url: (w, s) => `art/${w.slug}.${w.v}.${s}.webp`,
  wanted: (w, px, max = Infinity) => w.sizes.find(s => s * 1.25 >= px || s >= max) ?? w.sizes.at(-1),
  // Smallest loaded size that is sharp enough, otherwise the largest one there is.
  best(w, px) {
    let hit;
    for (const s of w.sizes) { const b = this.held.get(this.key(w, s)); if (b) { hit = b; if (s * 1.25 >= px) break; } }
    if (hit) hit.used = performance.now();
    return hit?.bitmap;
  },
  request(list) { this.queue = list.filter(([w, s]) => !this.held.has(this.key(w, s)) && !this.busy.has(this.key(w, s)) && !(this.failed.get(this.key(w, s)) > Date.now())); this.pump(); },
  async pump() {
    while (this.busy.size < 4 && this.queue.length) {
      const [w, s] = this.queue.shift(), key = this.key(w, s);
      this.busy.add(key);
      bitmap(this.url(w, s)).then(bitmap => {
        this.held.set(key, { bitmap, used: performance.now() });
        this.trim(); this.onload();
      }, () => this.failed.set(key, Date.now() + 5000)).finally(() => { this.busy.delete(key); this.pump(); });
    }
  },
  trim() { // keep decoded pixels within what a phone can hold
    const budget = (coarse.matches ? 45 : 110) * 1e6, now = performance.now();
    const all = [...this.held].sort((a, b) => a[1].used - b[1].used);
    let total = all.reduce((n, [, h]) => n + h.bitmap.width * h.bitmap.height, 0);
    for (const [k, h] of all) {
      if (total <= budget) break;
      if (now - h.used < 400) continue;
      total -= h.bitmap.width * h.bitmap.height; h.bitmap.close?.(); this.held.delete(k);
    }
  },
};
async function bitmap(url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${r.status} ${url}`);
  return createImageBitmap(await r.blob());
}

/* ---------- Stage: a camera over a canvas. The wall and the full-screen poster share it ---------- */
// cam = world point at the centre of the screen (x, y) and CSS pixels per world unit (k)
class Stage {
  constructor(canvas, opts) {
    Object.assign(this, { canvas, ctx: canvas.getContext('2d'), cam: { x: 0, y: 0, k: 1 }, touches: new Map(), active: false }, opts);
    const on = (t, f, o) => canvas.addEventListener(t, f, o);
    on('pointerdown', e => this.down(e)); on('pointermove', e => this.move(e));
    on('pointerup', e => this.up(e)); on('pointercancel', e => this.up(e, true));
    on('wheel', e => this.wheel(e), { passive: false });
    on('contextmenu', e => e.preventDefault());
    for (const t of ['gesturestart', 'gesturechange', 'gestureend']) on(t, e => this.pinch(e), { passive: false }); // Safari trackpad
    new ResizeObserver(() => this.resize()).observe(canvas);
  }
  resize() {
    const W = this.canvas.clientWidth, H = this.canvas.clientHeight;
    if (!W || !H || (W === this.W && H === this.H && this.canvas.width === Math.round(W * dpr()))) return;
    const was = this.W && this.fit(), zoomed = was && this.cam.k > was.k * 1.02, ratio = was && this.cam.k / was.k;
    this.W = W; this.H = H;
    this.canvas.width = Math.round(W * dpr()); this.canvas.height = Math.round(H * dpr());
    this.stop();
    this.cam = zoomed ? this.limit({ ...this.cam, k: this.fit().k * ratio }) : this.fit();
    this.paint(); this.changed();
  }
  // Best view of a world rectangle inside the clear part of the screen.
  frame([x0, y0, x1, y1], share = 1) {
    const s = this.safe(), k = Math.min((s.r - s.l) / (x1 - x0), (s.b - s.t) / (y1 - y0)) * share;
    return { k, x: (x0 + x1) / 2 + (this.W / 2 - (s.l + s.r) / 2) / k, y: (y0 + y1) / 2 + (this.H / 2 - (s.t + s.b) / 2) / k };
  }
  fit() { return this.frame(this.content()); }
  minK() { return this.fit().k; }
  zoomed() { return this.cam.k > this.fit().k * 1.04; }
  limit(c) {
    const f = this.fit(), k = clamp(c.k, f.k, this.max()), s = this.safe(), [x0, y0, x1, y1] = this.content();
    const loose = clamp((k / f.k - 1) / 0.4, 0, 1); // at rest the composition is centred; once closer it moves freely
    const axis = (p, a, b, lo, hi, half) => {
      lo += half * 2 * (this.roam || 0) * loose; hi -= half * 2 * (this.roam || 0) * loose; // room to look past the last sheet
      const min = a + (half - lo) / k, max = b + (half - hi) / k; // left edge at lo, right edge at hi
      if (min <= max) return clamp(p, min, max);
      const mid = (min + max) / 2, slack = (min - max) / 2 * loose;
      return clamp(p, mid - slack, mid + slack);
    };
    return { k, x: axis(c.x, x0, x1, s.l, s.r, this.W / 2), y: axis(c.y, y0, y1, s.t, s.b, this.H / 2) };
  }
  soft(c) { // resistance past the edges while a finger is down
    const f = this.minK(), m = this.max();
    const k = c.k < f ? f * (c.k / f) ** 0.35 : c.k > m ? m * (c.k / m) ** 0.25 : c.k, l = this.limit({ ...c, k });
    const give = (p, q) => { const d = (p - q) * k; return q + Math.sign(d) * 90 * (1 - 1 / (Math.abs(d) / 160 + 1)) / k; };
    return { k, x: give(c.x, l.x), y: give(c.y, l.y) };
  }
  set(c) { this.cam = c; this.paint(); this.changed(); }
  world(x, y, c = this.cam) { return [c.x + (x - this.W / 2) / c.k, c.y + (y - this.H / 2) / c.k]; }
  about(x, y, k, from = this.cam) { const [wx, wy] = this.world(x, y, from); return { k, x: wx - (x - this.W / 2) / k, y: wy - (y - this.H / 2) / k }; }
  stop() { cancelAnimationFrame(this.raf); this.raf = 0; this.goal = null; }
  fly(to, ms = 480) {
    this.stop();
    if (calm.matches || !this.W) { this.set(to); return Promise.resolve(); }
    const a = this.cam, t0 = performance.now(); this.goal = to;
    return new Promise(done => {
      const step = now => {
        const t = ease(clamp((now - t0) / ms, 0, 1)), k = a.k * (to.k / a.k) ** t;
        const u = Math.abs(to.k / a.k - 1) < 0.01 ? t : (1 / a.k - 1 / k) / (1 / a.k - 1 / to.k); // keeps the zoom point still
        this.set({ k, x: a.x + (to.x - a.x) * u, y: a.y + (to.y - a.y) * u });
        if (t < 1) this.raf = requestAnimationFrame(step); else { this.raf = 0; this.goal = null; done(); }
      };
      this.raf = requestAnimationFrame(step);
    });
  }
  glide(vx, vy) {
    let last = performance.now();
    const step = now => {
      const dt = Math.min(now - last, 40); last = now;
      const c = { ...this.cam, x: this.cam.x - vx * dt / this.cam.k, y: this.cam.y - vy * dt / this.cam.k }, l = this.limit(c);
      if (l.x !== c.x) vx = 0; if (l.y !== c.y) vy = 0;
      vx *= Math.exp(-dt / 325); vy *= Math.exp(-dt / 325);
      this.set(l);
      if (Math.hypot(vx, vy) > 0.02) this.raf = requestAnimationFrame(step); else this.raf = 0;
    };
    this.raf = requestAnimationFrame(step);
  }
  settle() { const l = this.limit(this.cam); if (Math.abs(l.x - this.cam.x) * l.k + Math.abs(l.y - this.cam.y) * l.k > 0.5 || Math.abs(l.k / this.cam.k - 1) > 0.001) this.fly(l, 380); }

  at(e) { const r = this.canvas.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top, t: e.timeStamp }; }
  grip() { // centre and spread of the fingers
    const p = [...this.touches.values()], n = p.length;
    return { x: p.reduce((s, q) => s + q.x, 0) / n, y: p.reduce((s, q) => s + q.y, 0) / n, d: n > 1 ? Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y) : 0 };
  }
  hold() { this.raw = { ...this.cam }; this.from = this.grip(); this.trail = []; }
  down(e) {
    if (e.button > 0 || this.touches.size > 1) return;
    try { this.canvas.setPointerCapture(e.pointerId); } catch {}
    const moving = !!this.raf;
    this.stop(); this.touches.set(e.pointerId, this.at(e));
    if (this.touches.size === 1) { this.start = this.at(e); this.tapping = !moving; this.panning = false; this.press?.(this.start); }
    else { this.tapping = false; this.panning = true; this.press?.(null); this.gesture?.(); }
    this.hold();
  }
  move(e) {
    if (!this.touches.has(e.pointerId)) { if (e.pointerType === 'mouse') this.hover?.(this.at(e)); return; }
    const p = this.at(e); this.touches.set(e.pointerId, p);
    if (!this.panning) {
      if (Math.hypot(p.x - this.start.x, p.y - this.start.y) < (e.pointerType === 'mouse' ? 4 : 9)) return;
      this.panning = true; this.tapping = false; this.press?.(null); this.gesture?.(); this.canvas.classList.add('dragging'); this.hold(); return;
    }
    const g = this.grip(), f = this.from;
    const k = f.d && g.d ? this.raw.k * g.d / f.d : this.raw.k, [wx, wy] = this.world(f.x, f.y, this.raw);
    this.raw = { k, x: wx - (g.x - this.W / 2) / k, y: wy - (g.y - this.H / 2) / k };
    this.from = g; this.trail.push({ ...g, t: e.timeStamp }); if (this.trail.length > 12) this.trail.shift();
    this.set(this.soft(this.raw));
  }
  up(e, cancelled) {
    if (!this.touches.delete(e.pointerId)) return;
    if (this.touches.size) { this.hold(); this.pinched = e.timeStamp; return; }
    this.canvas.classList.remove('dragging'); this.press?.(null);
    if (this.tapping && !cancelled) return this.tapped(this.start, e);
    if (!this.panning) return this.settle();
    if (!this.zoomed() && this.dismiss && this.raw.k <= this.fit().k * 1.01 && (this.limit(this.raw).y - this.raw.y) * this.raw.k > 90) return this.dismiss();
    const l = this.limit(this.cam), out = Math.abs(l.k / this.cam.k - 1) > 0.001 || Math.hypot(l.x - this.cam.x, l.y - this.cam.y) * l.k > 1;
    const trail = (this.trail || []).filter(p => e.timeStamp - p.t < 90), a = trail[0], b = trail.at(-1);
    if (out || calm.matches || !a || b.t === a.t || e.timeStamp - (this.pinched || 0) < 120) return this.settle();
    const vx = clamp((b.x - a.x) / (b.t - a.t), -5, 5), vy = clamp((b.y - a.y) / (b.t - a.t), -5, 5);
    if (Math.hypot(vx, vy) > 0.08) this.glide(vx, vy);
  }
  // A single tap waits just long enough to know it is not the first half of a double tap.
  tapped(p) {
    const q = this.last;
    if (q && p.t - q.t < 300 && Math.hypot(p.x - q.x, p.y - q.y) < 36) { clearTimeout(this.timer); this.last = null; this.gesture?.(); return this.double(p); }
    this.last = p; this.timer = setTimeout(() => { this.last = null; this.tap?.(p); }, 230);
  }
  wheel(e) {
    e.preventDefault(); if (this.touches.size) return; this.gesture?.();
    const p = this.at(e), notched = !e.ctrlKey && (e.deltaMode !== 0 || (e.deltaX === 0 && Math.abs(e.deltaY) >= 100 && Number.isInteger(e.deltaY)));
    if (notched) { const c = this.goal || this.cam; return this.fly(this.limit(this.about(p.x, p.y, clamp(c.k * (e.deltaY < 0 ? 1.35 : 1 / 1.35), this.minK(), this.max()))), 260); }
    this.stop();
    this.set(this.limit(e.ctrlKey ? this.about(p.x, p.y, clamp(this.cam.k * Math.exp(-clamp(e.deltaY, -50, 50) * 0.011), this.minK(), this.max())) : { ...this.cam, x: this.cam.x + e.deltaX / this.cam.k, y: this.cam.y + e.deltaY / this.cam.k }));
  }
  pinch(e) {
    e.preventDefault(); if (this.touches.size) return;
    if (e.type === 'gesturestart') { this.stop(); this.gesture?.(); this.gk = this.cam.k; }
    else if (e.type === 'gesturechange') { const p = this.at(e); this.set(this.limit(this.about(p.x, p.y, clamp(this.gk * e.scale, this.minK(), this.max())))); }
  }
  key(e) {
    if (e.metaKey || e.ctrlKey || e.altKey) return false;
    const step = 120 / this.cam.k, c = this.goal || this.cam, zoom = f => this.limit({ ...c, k: c.k * f });
    const to = { ArrowLeft: () => this.limit({ ...c, x: c.x - step }), ArrowRight: () => this.limit({ ...c, x: c.x + step }), ArrowUp: () => this.limit({ ...c, y: c.y - step }), ArrowDown: () => this.limit({ ...c, y: c.y + step }), '+': () => zoom(1.5), '=': () => zoom(1.5), '-': () => zoom(1 / 1.5), 0: () => this.fit() }[e.key];
    if (!to) return false;
    e.preventDefault(); this.gesture?.(); this.fly(to(), 300); return true;
  }
  paint() { if (!this.due && this.active) this.due = requestAnimationFrame(() => { this.due = 0; if (this.W && this.active) this.draw(this.ctx, this.cam); }); }
  changed() { clearTimeout(this.idle); this.idle = setTimeout(() => this.active && this.sharpen?.(), 90); if (!this.lastSharp || performance.now() - this.lastSharp > 350) { this.lastSharp = performance.now(); this.active && this.sharpen?.(); } this.onchange?.(); }
}

export default async function start(version) {
  const load = u => `${u}?v=${version}`;
  const data = await (await fetch(load(LANG === 'es' ? 'exhibition.es.json' : 'exhibition.json'))).json();
  if (LANG === 'es') {
    document.documentElement.lang = 'es';
    for (const a of document.querySelectorAll('.rooms a')) a.textContent = t(a.textContent);
    $('#home h1').textContent = t('The History of a Revolution');
    $('#wall').setAttribute('aria-label', t($('#wall').getAttribute('aria-label')));
    $('#fit').lastChild.textContent = t('Fit wall');
    $('#close').setAttribute('aria-label', t('Close'));
  }
  const langLink = $('#lang');
  if (langLink) { const other = LANG === 'es' ? 'en' : 'es'; langLink.href = '?lang=' + other; langLink.textContent = other === 'es' ? 'Español' : 'English'; langLink.lang = other; }
  const { works, wall: W } = data, bySlug = new Map(works.map(w => [w.slug, w]));
  const targets = works.concat(W.panels || []);
  for (const w of targets) {
    const [a, b, c, d, e, f] = w.m, [, , ww, wh] = w.box;
    if (!w.size) w.size = [ww, wh];
    w.ratio = w.size[0] / w.size[1]; w.long = Math.max(ww, wh); w.scale = Math.hypot(a, b);
    w.corners = [[0, 0], [ww, 0], [ww, wh], [0, wh]].map(([x, y]) => [a * x + c * y + e, b * x + d * y + f]);
    const xs = w.corners.map(p => p[0]), ys = w.corners.map(p => p[1]);
    w.rect = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
  }
  const extent = list => list.reduce((r, { rect: q }) => [Math.min(r[0], q[0]), Math.min(r[1], q[1]), Math.max(r[2], q[2]), Math.max(r[3], q[3])], [1e9, 1e9, -1e9, -1e9]);
  // The first view frames the posters; the two texts hang beside them and are reached by panning.
  const bounds = extent(targets), posters = extent(works), panelBySlug = new Map((W.panels || []).map(p => [p.slug, p]));

  /* ---------- The wall ---------- */
  const home = $('#home'), page = $('#page'), fitButton = $('#fit'), hint = $('#hint'), list = $('#posters');
  // The wall handles pan, pinch and tap. The existing nav provides keyboard links.
  for (const w of W.panels || []) {
    const el = w.el = document.createElement('img');
    el.id = 'panel-' + w.slug;
    el.draggable = false;
    el.alt = '';
    el.style.cssText = 'position:absolute;left:0;top:0;transform-origin:0 0;pointer-events:none;user-select:none;background:#fffefa';
    el.hidden = true;
    el.src = load(w.slug + '.svg');
    $('.rooms').before(el);
  }
  let room, atlas, pressed = null, hidden = null, ring = null, current = null;

  const shadow = (() => { // one soft shadow, stretched in nine pieces under every sheet
    const c = document.createElement('canvas'), x = c.getContext('2d'); c.width = c.height = 192;
    for (const [blur, dx, dy, alpha] of [[40, 9, 15, 0.5], [10, 4, 6, 0.5]]) { x.shadowColor = `rgba(38,30,24,${alpha})`; x.shadowBlur = blur; x.shadowOffsetX = 400 + dx; x.shadowOffsetY = dy; x.fillRect(48 - 400, 48, 96, 96); }
    return c;
  })();
  const SH = 15, PX = [0, 88, 104, 192]; // SH: margin in wall millimetres for 48 sprite pixels
  function castShadow(x, w, h) {
    const m = SH * 88 / 48 - SH, gx = [-SH, m, w - m, w + SH], gy = [-SH, m, h - m, h + SH];
    for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) x.drawImage(shadow, PX[i], PX[j], PX[i + 1] - PX[i], PX[j + 1] - PX[j], gx[i], gy[j], gx[i + 1] - gx[i], gy[j + 1] - gy[j]);
  }
  const needs = (w, k) => w.long * w.scale * k * dpr();
  const onScreen = (w, c, s) => { const [x0, y0] = s.world(0, 0, c), [x1, y1] = s.world(s.W, s.H, c); return w.rect[2] > x0 && w.rect[0] < x1 && w.rect[3] > y0 && w.rect[1] < y1; };

  const wall = new Stage($('#wall'), {
    content: () => bounds, roam: 0.36,
    // One real image extent for the room, including during a pinch or inertial pan.
    inPhoto(c) {
      const [rw,rh] = W.room, k = Math.max(c.k, (this.W+2)/rw, (this.H+2)/rh);
      const dx = (this.W/2+1)/k, dy = (this.H/2+1)/k;
      return { k, x: clamp(c.x,dx,rw-dx), y: clamp(c.y,dy,rh-dy) };
    },
    fit() { return this.inPhoto(this.frame(posters)); },
    // Visitors can step back from Fit wall to see the actual ceiling and side aisles.
    minK() { return Math.max((this.W+2)/W.room[0],(this.H+2)/W.room[1]); },
    zoomed() { const f = this.fit(); return Math.abs(this.cam.k / f.k - 1) > 0.025 || Math.hypot(this.cam.x - f.x, this.cam.y - f.y) * this.cam.k > 24; },
    limit(c) {
      const f = this.fit();
      if (c.k < f.k) {
        const k = Math.max(this.minK(), c.k);
        return this.inPhoto({x:f.x,y:f.y,k});
      }
      return this.inPhoto(Stage.prototype.limit.call(this,c));
    },
    set(c) { Stage.prototype.set.call(this,this.inPhoto(c)); },
    max() { return Math.max(this.fit().k * 8, 42); },
    safe() {
      const { W: w, H: h } = this;
      if (h > w) return { l: w * 0.03, r: w * 0.97, t: h * 0.09, b: h * 0.81 };
      return { l: w * 0.07, r: w * 0.93, t: h * 0.172, b: h - Math.max(h * 0.16, Math.min(h * 0.32, 123)) };
    },
    draw(x, c) {
      const d = dpr(), s = d * c.k, ox = d * this.W / 2 - c.x * s, oy = d * this.H / 2 - c.y * s;
      x.setTransform(1, 0, 0, 1, 0, 0); x.fillStyle = '#c8c2bb'; x.fillRect(0, 0, x.canvas.width, x.canvas.height);
      x.imageSmoothingQuality = 'high';
      if (room) {
        x.setTransform(s, 0, 0, s, ox, oy);
        x.drawImage(room, 0, 0, W.room[0], W.room[1]);
      }
      // Resize vector surfaces at the camera resolution. Only skew and translation
      // are left to CSS. The same affine coordinates drive the shadow and hit test.
      for (const w of W.panels || []) {
        w.el.hidden = !onScreen(w, c, this);
        if (w.el.hidden) continue;
        const [a,b,g,h,e,f] = w.m, [, ,bw,bh] = w.box;
        const u = w.scale, v = Math.hypot(g,h), style = w.el.style;
        style.width = (bw*c.k*u) + 'px';
        style.height = (bh*c.k*v) + 'px';
        style.transform = 'matrix(' + [a/u,b/u,g/v,h/v,e*c.k+ox/d,f*c.k+oy/d].join(',') + ')';
        style.opacity = w === pressed ? '.82' : '1';
        x.setTransform(a*s,b*s,g*s,h*s,e*s+ox,f*s+oy);
        castShadow(x,bw,bh);
      }
      for (const w of works) {
        if (!onScreen(w, c, this)) continue;
        const [a, b, e, f, tx, ty] = w.m, [bx, by, bw, bh] = w.box;
        x.setTransform(a * s, b * s, e * s, f * s, tx * s + ox, ty * s + oy);
        if (w === hidden) continue;
        castShadow(x, bw, bh);
        const px = needs(w, c.k), art = px > w.long * W.atlas * 1.1 ? images.best(w, px) : null;
        if (art) x.drawImage(art, 0, 0, bw, bh);
        else if (atlas) { const q = atlas.width / W.w; x.drawImage(atlas, bx * q + 0.7, by * q + 0.7, bw * q - 1.4, bh * q - 1.4, 0, 0, bw, bh); }
        else { x.fillStyle = '#e4dfd7'; x.fillRect(0, 0, bw, bh); }
        if (w === pressed) { x.fillStyle = 'rgba(29,27,25,.16)'; x.fillRect(0, 0, bw, bh); }
        if (w === ring) { const p = 1 / (w.scale * c.k); x.lineJoin = 'round'; x.lineWidth = 6 * p; x.strokeStyle = '#f0efeb'; x.strokeRect(-3 * p, -3 * p, bw + 6 * p, bh + 6 * p); x.lineWidth = 3 * p; x.strokeStyle = '#a63a24'; x.strokeRect(-3 * p, -3 * p, bw + 6 * p, bh + 6 * p); }
      }
    },
    sharpen() {
      const c = this.goal || this.cam, want = [];
      for (const w of works) { const px = needs(w, c.k); if (px > w.long * W.atlas * 1.3 && onScreen(w, c, this)) want.push([w, images.wanted(w, px, 2560), Math.hypot((w.rect[0] + w.rect[2]) / 2 - c.x, (w.rect[1] + w.rect[3]) / 2 - c.y)]); }
      images.request(want.sort((a, b) => a[2] - b[2]));
    },
    press(p) { pressed = p && hit(p); this.paint(); },
    hover(p) { this.canvas.classList.toggle('over', !!hit(p)); },
    tap(p) { const w = hit(p); if (w) { dismissHint(); go('/' + w.slug); } },
    double(p) {
      const w = hit(p), close = w && this.limit(this.frame(w.rect, 0.94));
      if (close && this.cam.k < close.k * 0.9) this.fly(close, 560);
      else if (this.cam.k < this.fit().k * 1.5) this.fly(this.limit(this.about(p.x, p.y, this.cam.k * 3)), 480);
      else this.fly(this.fit(), 520);
    },
    gesture: () => dismissHint(),
    onchange() { const z = this.zoomed(); if (z === fitButton.hidden) fitButton.hidden = !z; },
  });
  // The same matrices that draw the sheets decide which one was touched. Small sheets accept a near miss.
  function hit(p) {
    const [x, y] = wall.world(p.x, p.y), reach = (coarse.matches ? 9 : 3) / wall.cam.k;
    let best = null, near = reach;
    for (const w of targets) {
      const [a, b, c, d, e, f] = w.m, det = a * d - b * c, u = (d * (x - e) - c * (y - f)) / det, v = (a * (y - f) - b * (x - e)) / det;
      const gap = Math.hypot(Math.max(-u, 0, u - w.box[2]), Math.max(-v, 0, v - w.box[3])) * w.scale;
      if (gap === 0) return w;
      if (gap < near) { near = gap; best = w; }
    }
    return best;
  }
  function dismissHint() { hint.classList.add('gone'); }
  hint.textContent = t(coarse.matches ? 'Pinch to zoom · Tap a poster or text' : 'Scroll to zoom · Click a poster or text');
  images.onload = () => { wall.paint(); viewer.paint(); };
  fitButton.onclick = () => { wall.fly(wall.fit(), 560); list.querySelector('a').focus({ preventScroll: true }); ring = null; };

  // Keyboard and screen readers walk the wall through real links.
  list.innerHTML = works.map(w => `<li><a href="#/${w.slug}">${esc(w.title)}, ${esc(w.context)}</a></li>`).join('');
  let typing = false; // the outline belongs to the keyboard, not to fingers
  const keys = on => { typing = on; document.documentElement.classList.toggle('keys', on); };
  addEventListener('keydown', () => keys(true), true); addEventListener('pointerdown', () => keys(false), true);
  list.addEventListener('focusin', e => {
    if (!typing) return;
    ring = bySlug.get(e.target.hash.slice(2)); const r = ring.rect, c = wall.cam, s = wall.safe();
    const inside = [[r[0], r[1]], [r[2], r[3]]].every(([x, y]) => { const px = (x - c.x) * c.k + wall.W / 2, py = (y - c.y) * c.k + wall.H / 2; return px >= s.l - 4 && px <= s.r + 4 && py >= s.t - 4 && py <= s.b + 4; });
    if (!inside) wall.fly(wall.limit({ k: Math.min(c.k, wall.frame(r).k), x: (r[0] + r[2]) / 2, y: (r[1] + r[3]) / 2 }), 350);
    wall.paint();
  });
  list.addEventListener('focusout', () => { ring = null; wall.paint(); });

  /* ---------- Full-screen poster ---------- */
  const zoom = $('#zoom');
  const viewer = new Stage($('canvas', zoom), {
    content: () => [0, 0, current?.ratio ?? 1, 1],
    max() { return Math.max(this.fit().k * 3, current.size[1] / dpr() * 2); },
    safe() { return { l: 0, r: this.W, t: 0, b: this.H }; },
    draw(x, c) {
      const d = dpr(), s = d * c.k, w = current; if (!w) return;
      x.setTransform(1, 0, 0, 1, 0, 0); x.clearRect(0, 0, x.canvas.width, x.canvas.height);
      x.setTransform(s, 0, 0, s, d * this.W / 2 - c.x * s, d * this.H / 2 - c.y * s); x.imageSmoothingQuality = 'high';
      const art = images.best(w, Math.max(w.ratio, 1) * s);
      if (art) x.drawImage(art, 0, 0, w.ratio, 1);
      else if (atlas) { const q = atlas.width / W.w, [bx, by, bw, bh] = w.box; x.drawImage(atlas, bx * q + 1, by * q + 1, bw * q - 2, bh * q - 2, 0, 0, w.ratio, 1); }
    },
    sharpen() { if (current) images.request([[current, images.wanted(current, Math.max(current.ratio, 1) * (this.goal || this.cam).k * dpr())]]); },
    double(p) { this.fly(this.zoomed() ? this.fit() : this.limit(this.about(p.x, p.y, Math.max(this.fit().k * 2.8, this.W / current.ratio))), 480); },
    dismiss: () => back(),
  });
  const heroCam = () => { const r = $('.hero', page).getBoundingClientRect(), k = r.height; return { k, x: (viewer.W / 2 - r.left) / k, y: (viewer.H / 2 - r.top) / k }; };
  async function openZoom(animate) {
    zoom.hidden = false; viewer.active = true; viewer.W = 0; viewer.resize(); page.inert = true;
    $('canvas', zoom).setAttribute('aria-label', current.title);
    if (animate && !calm.matches) { viewer.cam = heroCam(); zoom.animate([{ backgroundColor: 'rgba(240,239,235,0)' }, { backgroundColor: '#f0efeb' }], { duration: 260 }); $('.hero', page).style.visibility = 'hidden'; viewer.fly(viewer.fit(), 480).then(() => { const h = $('.hero', page); if (h) h.style.visibility = ''; }); }
    viewer.paint(); viewer.sharpen(); $('canvas', zoom).focus({ preventScroll: true });
  }
  async function closeZoom(animate) {
    if (zoom.hidden) return;
    const hero = $('.hero', page); page.inert = false;
    if (animate && hero && !calm.matches) {
      hero.style.visibility = 'hidden';
      const bg = zoom.animate([{ backgroundColor: '#f0efeb' }, { backgroundColor: 'rgba(240,239,235,0)' }], { duration: 300, fill: 'forwards' });
      await viewer.fly(heroCam(), 360); hero.style.visibility = ''; bg.cancel();
    }
    if (route().zoom) return;
    viewer.stop(); viewer.active = false; zoom.hidden = true; if (hero) { hero.style.visibility = ''; hero.focus({ preventScroll: true }); }
  }
  $('#close').onclick = () => back();

  /* ---------- Pages ---------- */
  const bar = (right = '') => `<header class="bar"><button class="back">${icon(ICON.back)}${t('Back')}</button>${right}</header>`;
  const megabytes = n => n < 1e6 ? `${Math.round(n / 1e3)} KB` : `${(n / 1e6).toFixed(n < 1e7 ? 1 : 0)} MB`;
  const isAsk = p => p.startsWith('What is it about ') || p.startsWith('¿Qué tiene el ');
  const quote = p => { const [q, by] = p.split('\n— '); return `<blockquote>${esc(q)}<cite>— ${esc(by)}</cite></blockquote>`; };

  const plan = w => `<svg viewBox="0 0 ${W.w} ${W.h}" aria-hidden="true">${works.map(o => `<rect x="${o.box[0]}" y="${o.box[1]}" width="${o.box[2]}" height="${o.box[3]}"${o === w ? ' class="here"' : ''}/>`).join('')}</svg>`;
  const figure = (r, i) => `<figure${r.wide ? ' class="wide"' : ''}><button type="button" class="ref-open" data-i="${i}" aria-haspopup="dialog" aria-label="${t('Enlarge')}: ${esc(r.caption)}"><img src="refs/${r.img}" width="${r.w}" height="${r.h}" loading="lazy" decoding="async" alt=""><figcaption>${esc(r.caption)}</figcaption></button></figure>`;
  // References open in a viewer inside the site; the original source is one button away.
  function refViewer(w) {
    const refs = w.refs, many = refs.length > 1;
    const arrow = (cls, d, label) => `<button type="button" class="rf-${cls}" aria-label="${label}">${icon(d)}</button>`;
    page.insertAdjacentHTML('beforeend', `<dialog class="rf-dialog" aria-labelledby="rf-cap"><button class="st-close" aria-label="${t('Close')}">${icon('M6 6l12 12M18 6L6 18')}</button><div class="rf-stage">${many ? arrow('prev', 'M15 5l-7 7 7 7', t('Previous reference')) : ''}<img alt=""><span class="rf-wait"></span>${many ? arrow('next', 'M9 5l7 7-7 7', t('Next reference')) : ''}</div><p id="rf-cap" class="rf-cap"></p><div class="rf-foot"><span class="rf-count"></span><a class="rf-src pill" target="_blank" rel="noopener">${t('Original source')}${icon(ICON.out)}</a></div></dialog>`);
    const modal = $('.rf-dialog', page), pic = $('.rf-stage img', modal), src = $('.rf-src', modal);
    let at = 0, opener = null;
    function show(i) {
      at = (i + refs.length) % refs.length; const r = refs[at];
      modal.classList.add('loading'); pic.onload = () => modal.classList.remove('loading');
      pic.width = r.w; pic.height = r.h; pic.src = 'refs/' + r.img; if (pic.complete) modal.classList.remove('loading');
      $('.rf-cap', modal).textContent = r.caption;
      $('.rf-count', modal).textContent = many ? `${at + 1} / ${refs.length}` : '';
      src.hidden = !r.url; if (r.url) src.href = r.url;
    }
    const close = () => { if (modal.open) modal.close(); };
    modal.onclose = () => opener?.focus({ preventScroll: true });
    $('.st-close', modal).onclick = close;
    modal.onclick = e => { if (e.target === modal) close(); };
    if (many) { $('.rf-prev', modal).onclick = () => show(at - 1); $('.rf-next', modal).onclick = () => show(at + 1); }
    modal.onkeydown = e => {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); }
      else if (many && e.key === 'ArrowLeft') { e.preventDefault(); e.stopPropagation(); show(at - 1); }
      else if (many && e.key === 'ArrowRight') { e.preventDefault(); e.stopPropagation(); show(at + 1); }
    };
    let sx = null;
    const stage = $('.rf-stage', modal);
    stage.addEventListener('pointerdown', e => { sx = e.clientX; });
    stage.addEventListener('pointerup', e => { if (many && sx !== null && Math.abs(e.clientX - sx) > 50) show(at + (e.clientX < sx ? 1 : -1)); sx = null; });
    for (const b of page.querySelectorAll('.ref-open')) b.onclick = () => { opener = b; show(Number(b.dataset.i)); if (!modal.open) modal.showModal(); };
  }
  function workPage(w) {
    const ext = w.file.split('.').pop(), name = `The History of a Revolution, ${w.title.replace(/[\\/:*?"<>|¿]/g, '')}.${ext}`;
    const side = Math.max(w.size[0], w.size[1]), shown = w.sizes.filter(s => s <= 2560 || s === side && side < 2560);
    const widths = shown.map(s => `${images.url(w, s)} ${Math.round(s * Math.min(1, w.ratio))}w`).join(', ');
    page.innerHTML = `<div class="bg"></div>${bar(`<a class="download" href="${w.file}" download="${esc(name)}" aria-label="${t('Download')} ${esc(w.title)}, ${w.size[0]} × ${w.size[1]} px, ${megabytes(w.bytes)}">${t('Download')}${icon(ICON.down)}</a>`)}
    <main class="work ${w.ratio > 1.25 ? 'wide' : 'tall'}" style="--ar:${w.ratio}">
      <div class="top"><a class="hero" href="#/${w.slug}/zoom" aria-label="${esc(w.title)}, ${t('view full screen')}"><canvas></canvas><img alt="" sizes="(min-width:740px) 50vw, 92vw" srcset="${widths}"></a>
      <article class="label text-in">
        <h1>${esc(w.title)}</h1>
        <p class="context">${esc(w.context)}</p><p class="medium">${esc(w.medium)}</p>
        <div class="story">${w.paragraphs.map(p => `<p>${rich(p)}</p>`).join('')}</div>
        <p class="credit">${esc(w.credit)}</p>
        <div class="plan"><a class="map" href="#/" data-show="${w.slug}" tabindex="-1" aria-hidden="true">${plan(w)}</a>
          <div class="actions"><a href="#/" data-show="${w.slug}">${icon(ICON.wall)}${t('Show on wall')}</a><button class="share">${icon(ICON.share)}${t('Share')}</button></div></div>
      </article></div>
      <section class="sources text-in"><h2>${t('References')}</h2><div class="refs">${w.refs.map(figure).join('')}${(w.notes || []).map(([t, en, src]) => `<div class="note"><b lang="zh-Hant">${t}</b>${esc(en)}<small>${esc(src)}</small></div>`).join('')}</div></section>
    </main>`;
    refViewer(w);
    const img = $('.hero img', page), ready = () => img.classList.add('on');
    img.onload = () => img.decode().then(ready, ready);
    $('.share', page).onclick = async () => {
      const url = location.href.split('#')[0] + '#/' + w.slug;
      try { if (navigator.share && coarse.matches) await navigator.share({ title: w.title, url }); else { await navigator.clipboard.writeText(url); toast(t('Link copied')); } } catch (e) { if (e.name !== 'AbortError') toast(url); }
    };
  }
  // Until the sharp image arrives, the hero shows what the wall already had.
  function heroPreview(w) {
    const c = $('.hero canvas', page), r = $('.hero', page), d = dpr(), x = c.getContext('2d');
    c.width = Math.round(r.clientWidth * d); c.height = Math.round(r.clientHeight * d); x.imageSmoothingQuality = 'high';
    const art = images.best(w, Math.max(c.width, c.height)), q = atlas ? atlas.width / W.w : 1, [bx, by, bw, bh] = w.box;
    if (art) x.drawImage(art, 0, 0, c.width, c.height); else if (atlas) x.drawImage(atlas, bx * q + 1, by * q + 1, bw * q - 2, bh * q - 2, 0, 0, c.width, c.height);
  }
  function listPage() {
    const sorted = [...works].sort((a, b) => a.order - b.order);
    page.innerHTML = `<div class="bg"></div>${bar()}<main class="list text-in"><h1>${t('Works')}</h1><ul>${sorted.map(w => `<li><a href="#/${w.slug}"><i><img src="${images.url(w, 320)}" width="${Math.round(320 * Math.min(1, w.ratio))}" height="${Math.round(320 * Math.min(1, 1 / w.ratio))}" loading="lazy" decoding="async" alt=""></i><span><b>${esc(w.title)}</b><span>${esc(w.context)}</span></span></a></li>`).join('')}</ul><p class="more"><a class="pill to-stickers" href="#/stickers">Stickers${icon('M9 6l6 6-6 6')}</a></p></main>`;
  }
  function stickerPage() {
    const stickers = [["S01","The Last Supper"],["S02","Last Man Standing"],["S04","Silence"],["S06","A Living Wage"],["S07","Beat Hate with Love"],["S08","I Gave Birth to God!"],["S09","Love in Action"],["S11","The First Funky Pontiff"],["S12","Jesus Saw That"],["S13","Haters Gonna Hate"],["S18","Every Means Every"],["S21","Ungroup"],["S23","Jesus Saves"]];
    const source = (id, big=false) => load('stickers/'+(big?'png/'+id+'.png':'thumb/'+id+'.webp'));
    const copyIcon = icon('M9 8h10a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H9a2 2 0 0 1-2-2V10a2 2 0 0 1 2-2ZM16 5V4a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2');
    const down = icon(ICON.down);
    const file = id => 'revolution-'+id.toLowerCase()+'.png';
    const controls = ([id,name]) => `<div class="st-controls"><button type="button" class="st-copy" aria-label="Copy ${esc(name)}">${copyIcon}<span>${t('Copy')}</span></button><a href="${source(id,true)}" download="${file(id)}" aria-label="Download ${esc(name)} as PNG">${down}<span>PNG</span></a></div>`;
    const gallery = stickers.map(([id,name],i) => `<li data-index="${i}"><button type="button" class="st-look" aria-label="Enlarge ${esc(name)}" aria-haspopup="dialog"><img src="${source(id)}" alt="${esc(name)}" width="352" height="352" decoding="async"></button>${controls(stickers[i])}</li>`).join('');
    page.innerHTML = `<div class="bg"></div>${bar('<button class="st-share">'+icon(ICON.share)+t('Share')+'</button>')}
     <main class="st-page text-in">
      <div class="st-title"><h1>Stickers</h1><a class="st-pack" href="${load('stickers/revolution.wastickers')}" download="revolution.wastickers">${down}${t('Get all 13')}</a></div>
      <p class="st-intro">${t('Copy a sticker and paste it into a chat.')}</p>
      <details class="st-help"><summary>How to add the pack to WhatsApp${icon('M6 9l6 6 6-6')}</summary>
       <ol>
        <li>On your phone, install <a href="https://apps.apple.com/app/id1443326857" target="_blank" rel="noopener noreferrer">Sticker Maker Studio for iPhone</a> or <a href="https://play.google.com/store/apps/details?id=com.marsvard.stickermakerforwhatsapp" target="_blank" rel="noopener noreferrer">Sticker maker for Android</a>.</li>
        <li>Tap <strong>Get all 13</strong>. Open <strong>revolution.wastickers</strong> in Downloads. On iPhone, use Share to open it in Sticker Maker Studio. On Android, choose Open with Sticker maker.</li>
        <li>Choose <strong>Add to WhatsApp</strong> and confirm. On your computer? Use Share above to send this page to your phone.</li>
       </ol>
       <p>If a pasted sticker appears as a photo, use the pack instead.</p>
      </details>
      <ul class="st-grid">${gallery}</ul>
     </main>
     <dialog class="st-dialog" aria-labelledby="st-name"><button class="st-close" aria-label="${t('Close preview')}">${icon('M6 6l12 12M18 6L6 18')}</button><div class="st-preview"></div></dialog>`;
    const modal = $('.st-dialog',page), inner = $('.st-preview',modal);
    const tip = t('Press and hold the image to copy or save it, or download the PNG.');
    function preview(i,note='') {
      const [id,name] = stickers[i];
      inner.innerHTML = `<img src="${source(id,true)}" alt="${esc(name)}" width="512" height="512"><h2 id="st-name">${esc(name)}</h2>${controls(stickers[i])}<p role="status">${esc(note)}</p>`;
      if (!modal.open) modal.showModal();
      $('.st-copy',inner).onclick = e => copy(i,e.currentTarget);
    }
    function close() { if (modal.open) modal.close(); }
    $('.st-close',modal).onclick = close;
    modal.onclick = e => { if(e.target===modal)close(); };
    modal.onkeydown = e => { if(e.key==='Escape'){e.preventDefault();e.stopPropagation();close();} };
    const fetching = new Map();
    function getPNG(id) {
      if(!fetching.has(id)) fetching.set(id,fetch(source(id,true)).then(async r=>{
        if(!r.ok) throw Error('Missing PNG');
        const blob = await r.blob();
        if(blob.type!=='image/png') throw Error('Wrong file type');
        return blob;
      }).catch(e=>{fetching.delete(id);throw e;}));
      return fetching.get(id);
    }
    async function copy(i,button) {
      const [id] = stickers[i];
      try {
        if(!navigator.clipboard?.write || !window.ClipboardItem) throw Error('Manual copy');
        // WebKit requires write() in the tap handler. Pass a promise, with no await before write.
        const png = getPNG(id);
        png.catch(()=>{});
        await navigator.clipboard.write([new ClipboardItem({'image/png':png})]);
        if(!button.isConnected)return;
        button.classList.add('st-done');$('span',button).textContent=t('Copied');
        const msg = t('Copied. Paste in your chat.');
        if(modal.open)$('p',inner).textContent=msg;
        else toast(msg);
        clearTimeout(button.resetCopy);button.resetCopy=setTimeout(()=>{button.classList.remove('st-done');$('span',button).textContent=t('Copy');},2150);
      } catch {
        if(!button.isConnected)return;
        if(modal.open)$('p',inner).textContent=tip;
        else preview(i,tip);
      }
    }
    for (const tile of page.querySelectorAll('.st-grid li')) {
      const i = Number(tile.dataset.index);
      $('.st-look',tile).onclick = () => preview(i);
      $('.st-copy',tile).onclick = e => copy(i,e.currentTarget);
    }
    $('.st-pack',page).onclick = () => { $('.st-help',page).open = true; };
    $('.st-share',page).onclick = async () => {
      const url = location.href.split('#')[0]+'#/stickers';
      try {
        if(navigator.share && coarse.matches)await navigator.share({title:t('The History of a Revolution')+' · Stickers',url});
        else {await navigator.clipboard.writeText(url);toast(t('Link copied'));}
      } catch(e) { if(e.name!=='AbortError') window.prompt(t('Copy the link to the stickers'),url); }
    };
  }

  function textPage(kind) {
    const p = data[kind];
    const ask = `<p class="ask">${rich(p.find(isAsk))}</p>`;
    const body = p.filter(x => !isAsk(x) && !x.includes('\n— ') && x !== t('The History of a Revolution')).map(x => `<p>${rich(x)}</p>`).join(''), q = quote(p.find(t => t.includes('\n— ')));
    page.innerHTML = `<div class="bg"></div>${bar()}<main class="text ${kind} text-in">${kind === 'entrance' ? `${q}<h1>${t('The History of a Revolution')}</h1><div class="body">${body}</div>${ask}` : `${ask}<div>${body}</div>${q}`}</main>`;
  }
  let toastTimer;
  function toast(t) { const el = $('#toast'); el.textContent = t; el.classList.add('on'); clearTimeout(toastTimer); toastTimer = setTimeout(() => el.classList.remove('on'), 2200); }

  /* ---------- Moving between the wall and a page ---------- */
  // Matrix that lays the hero exactly over its sheet on the wall.
  function overWall(w, hero) {
    const was = hero.style.transform; hero.style.transform = 'none'; const r = hero.getBoundingClientRect(); hero.style.transform = was;
    const [a, b, c, d, e, f] = w.m, k = wall.cam.k, sx = k * w.box[2] / r.width, sy = k * w.box[3] / r.height;
    return `matrix(${a * sx},${b * sx},${c * sy},${d * sy},${(e - wall.cam.x) * k + wall.W / 2 - r.left},${(f - wall.cam.y) * k + wall.H / 2 - r.top})`;
  }
  let moving = [], turn = 0;
  const animate = (el, frames, o) => { const a = el.animate(frames, { easing: EASE, fill: 'both', ...o }); moving.push(a); return a; };
  const finishMoves = () => { for (const a of moving) a.cancel(); moving = []; };

  async function showPage(r, from, forward) {
    const id = ++turn; finishMoves(); wall.stop();
    const w = r.work; current = w ?? current; hidden = null;
    page.hidden = false; page.inert = false; page.tabIndex = -1;
    if (w) workPage(w); else if (r.name === 'works') listPage(); else if (r.name === 'stickers') stickerPage(); else textPage(r.name);
    page.scrollTop = forward ? 0 : scrolls.get(location.hash) ?? 0;
    home.inert = true; theme('#f0efeb');
    if (w) heroPreview(w);
    page.focus({ preventScroll: true });
    if (calm.matches || !from) { wall.active = false; return; }
    const fromWall = from.name === 'wall';
    if (fromWall) animate($('.bg', page), [{ opacity: 0 }, { opacity: 1 }], { duration: 280, easing: 'ease-out' });
    animate($('.bar', page), [{ opacity: 0 }, { opacity: 1 }], { duration: 240, delay: fromWall ? 120 : 0 });
    for (const el of page.querySelectorAll('.text-in')) animate(el, [{ opacity: 0, transform: 'translateY(14px)' }, { opacity: 1, transform: 'none' }], { duration: 420, delay: w && fromWall ? 140 : 0 });
    if (w && fromWall) { hidden = w; wall.paint(); await animate($('.hero', page), [{ transform: overWall(w, $('.hero', page)) }, { transform: 'none' }], { duration: 460 }).finished.catch(() => {}); }
    else if (w) await animate($('.hero', page), [{ opacity: 0 }, { opacity: 1 }], { duration: 220 }).finished.catch(() => {});
    else await Promise.all(moving.map(a => a.finished)).catch(() => {});
    if (id === turn) { finishMoves(); hidden = null; wall.active = false; }
  }
  async function showWall(from, focus) {
    const id = ++turn; finishMoves();
    wall.active = true; wall.resize(); home.inert = false; theme('#c8c2bb');
    const w = from?.work;
    if (focus) { wall.stop(); const f = wall.frame(focus.rect, 0.5); wall.cam = wall.limit(f); dismissHint(); wall.changed(); }
    wall.paint();
    if (from && !page.hidden) {
      page.inert = true;
      if (!calm.matches) {
        const hero = $('.hero', page), seen = hero && hero.getBoundingClientRect().bottom > 40;
        for (const el of page.querySelectorAll('.text-in,.bar')) animate(el, [{ opacity: 1 }, { opacity: 0 }], { duration: 130, easing: 'linear' });
        const fade = animate($('.bg', page), [{ opacity: 1 }, { opacity: 0 }], { duration: 300, easing: 'ease-in-out' });
        if (seen) { hidden = w; wall.paint(); hero.style.zIndex = 4; await animate(hero, [{ transform: 'none' }, { transform: overWall(w, hero), boxShadow: '0 0 0 transparent' }], { duration: 420 }).finished.catch(() => {}); }
        else { if (hero) animate(hero, [{ opacity: 1 }, { opacity: 0 }], { duration: 130 }); await fade.finished.catch(() => {}); }
      }
      if (id !== turn) return;
      hidden = null; wall.draw(wall.ctx, wall.cam); finishMoves(); page.hidden = true; page.innerHTML = '';
      if (w) list.children[works.indexOf(w)].firstChild.focus({ preventScroll: true });
      if (focus) { ring = focus; wall.paint(); setTimeout(() => { if (!typing && ring === focus) { ring = null; wall.paint(); } }, 1600); }
      else if (!w && from.name !== 'wall') $(`.rooms a[href="#/${from.name}"]`)?.focus({ preventScroll: true });
    }
  }
  const theme = c => { $('meta[name=theme-color]').content = c; };

  /* ---------- Addresses ---------- */
  const scrolls = new Map();
  function route() {
    let [name, sub] = location.hash.replace(/^#\/?/, '').split('/'); try { name = decodeURIComponent(name); } catch {}
    if (['entrance', 'works', 'stickers', 'exit'].includes(name)) return { name };
    const work = bySlug.get(name);
    return work ? { name, work, zoom: sub === 'zoom' } : { name: 'wall' };
  }
  let here = null;
  const depth = () => history.state?.depth ?? 0;
  function go(path, focus) { remember(); history.pushState({ depth: depth() + 1 }, '', '#' + path); render(true, focus); }
  function back() {
    if (depth() > 0) return history.back();
    const r = route(); remember(); history.replaceState({ depth: 0 }, '', r.zoom ? '#/' + r.name : '#/'); render(false);
  }
  const remember = () => { if (here && here.name !== 'wall') scrolls.set(here.hash, page.scrollTop); };
  function render(forward, focus) {
    const from = here, r = route(); r.hash = location.hash; here = r;
    const site = t('The History of a Revolution');
    document.title = r.work ? `${r.work.title} · ${site}` : r.name === 'wall' ? site : `${t(r.name[0].toUpperCase() + r.name.slice(1))} · ${site}`;
    if (from?.name === r.name) { if (r.zoom && !from.zoom) openZoom(true); else if (from.zoom && !r.zoom) closeZoom(true); else if (focus) wall.fly(wall.limit(wall.frame(focus.rect, 0.5))); return; }
    if (from?.zoom) closeZoom(false);
    if (r.name === 'wall') showWall(from, focus);
    else { showPage(r, from, forward); if (r.zoom) openZoom(false); }
  }
  addEventListener('popstate', () => { remember(); render(false); });
  document.addEventListener('click', e => {
    const a = e.target.closest?.('a[href^="#/"]');
    if (e.target.closest?.('.back')) return back();
    if (!a || e.metaKey || e.ctrlKey || e.shiftKey) return;
    e.preventDefault();
    const panel = here?.name === 'wall' && a.closest('.rooms') && panelBySlug.get(a.hash.slice(2));
    if (panel) { // Entrance and Exit first bring their text on the wall into view, then open it
      dismissHint(); const to = wall.limit(wall.frame(panel.rect, 0.55));
      if (calm.matches) { wall.stop(); wall.cam = to; wall.changed(); wall.paint(); return go(a.hash.slice(1)); }
      return wall.fly(to, 520).then(() => { if (here?.name === 'wall') go(a.hash.slice(1)); });
    }
    go(a.hash.slice(1), bySlug.get(a.dataset.show));
  });
  addEventListener('keydown', e => {
    if (here?.zoom) {
      if (e.key === 'Escape') back(); else if (e.key === 'Tab') { e.preventDefault(); (document.activeElement.id === 'close' ? $('canvas', zoom) : $('#close')).focus(); } else viewer.key(e);
    } else if (here?.name === 'wall') { if (e.key === 'Escape') wall.fly(wall.fit()); else wall.key(e); }
    else if (e.key === 'Escape') back();
  });

  /* ---------- A reload finds the visitor where they were ---------- */
  addEventListener('pagehide', () => { if (wall.W) sessionStorage["wall-" + version] = JSON.stringify({ x: wall.cam.x, y: wall.cam.y, z: wall.cam.k / wall.fit().k }); });
  history.scrollRestoration = 'manual';
  history.replaceState({ depth: depth() }, '', location.hash || '#/');
  wall.active = true; wall.resize();
  try { const s = JSON.parse(sessionStorage["wall-" + version]); if (s.z > 1.04 || (s.z > 0 && s.z < 0.975)) { wall.cam = wall.limit({ x: s.x, y: s.y, k: s.z * wall.fit().k }); dismissHint(); wall.changed(); } } catch {}
  render(true);
  const show = (wallFile, roomFile) => Promise.all([
    bitmap(load(wallFile)).then(b => { atlas = b; wall.paint(); viewer.paint(); if (here.work && !$('.hero img.on', page)) heroPreview(here.work); }),
    bitmap(load(roomFile)).then(b => { room = b; wall.paint(); }),
  ]).catch(() => {});
  await show('wall-s.webp', 'room-s.webp');
  await show('wall.webp', 'room.webp');
}
